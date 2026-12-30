CREATE TABLE "daily_progress" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"read_vote_tinta" integer DEFAULT 0 NOT NULL,
	"tasks_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_progress_pkey" PRIMARY KEY("user_id","day"),
	CONSTRAINT "daily_progress_read_vote_nonneg" CHECK ("daily_progress"."read_vote_tinta" >= 0)
);
--> statement-breakpoint
ALTER TABLE "daily_progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ledger" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ledger_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"reason" text NOT NULL,
	"label" text NOT NULL,
	"ref_type" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_delta_nonzero" CHECK ("ledger"."delta" <> 0),
	CONSTRAINT "ledger_balance_nonneg" CHECK ("ledger"."balance_after" >= 0),
	CONSTRAINT "ledger_reason_check" CHECK ("ledger"."reason" in (
				'initial_balance',
				'read_paragraph',
				'cast_vote',
				'candidate_submit',
				'sprint_bonus',
				'round_win',
				'candidate_refund',
				'thread_propose',
				'thread_touch_normal',
				'thread_touch_stale',
				'thread_touch_cross_chapter',
				'thread_close',
				'thread_proposer_reward',
				'story_create'
			))
);
--> statement-breakpoint
ALTER TABLE "ledger" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "daily_progress" ADD CONSTRAINT "daily_progress_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_user_id_desc_idx" ON "ledger" USING btree ("user_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_user_idempotency_key" ON "ledger" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE POLICY "daily_progress_select_own" ON "daily_progress" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "ledger_select_own" ON "ledger" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_id" = (select auth.uid()));



-- ---------------------------------------------------------------------------
-- WP-08 · Tinta & ledger (docs/design.md §7, docs/tech-plan.md §3–5).
-- Bagian 1 (di atas) dihasilkan Drizzle; bagian 2 (di bawah) aturan ekonomi & hak.
-- ---------------------------------------------------------------------------

revoke insert, update, delete, truncate on public.ledger, public.daily_progress
	from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Satu tempat angka ekonomi di SQL. Harus sama dengan src/lib/game/economy.ts
-- (dicek otomatis oleh economy.spec.ts).
-- ---------------------------------------------------------------------------
create table private.economy_config (
	id boolean primary key default true check (id),
	initial_balance integer not null default 50 check (initial_balance >= 0),
	read_paragraph integer not null default 2 check (read_paragraph > 0),
	vote_cast integer not null default 3 check (vote_cast > 0),
	daily_read_vote_cap integer not null default 25 check (daily_read_vote_cap > 0),
	candidate_submit_cost integer not null default 10 check (candidate_submit_cost > 0),
	candidate_clean_loss_refund integer not null default 5 check (candidate_clean_loss_refund > 0),
	round_win_base integer not null default 30 check (round_win_base > 0),
	mult_kilat numeric(4, 2) not null default 1.50 check (mult_kilat > 0),
	mult_normal numeric(4, 2) not null default 1.00 check (mult_normal > 0),
	mult_panjang numeric(4, 2) not null default 0.80 check (mult_panjang > 0),
	sprint_bonus integer not null default 5 check (sprint_bonus > 0),
	sprint_max_ms integer not null default 600000 check (sprint_max_ms > 0),
	thread_propose_cost integer not null default 3 check (thread_propose_cost > 0),
	story_create_collab_cost integer not null default 40 check (story_create_collab_cost > 0)
);
insert into private.economy_config default values;
alter table private.economy_config enable row level security;
revoke all on private.economy_config from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ledger append-only: tolak UPDATE selalu, dan tolak DELETE langsung (kecuali
-- cascade saat akun dihapus atau reset data contoh akun uji di fungsi dev terkunci).
-- ---------------------------------------------------------------------------
create or replace function private.guard_ledger_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	if tg_op = 'UPDATE' then
		raise exception 'ledger_immutable' using errcode = '42501';
	end if;
	if tg_op = 'DELETE' then
		if exists (select 1 from public.profiles p where p.id = old.user_id)
			and current_setting('naratia.dev_ledger_reset', true) is distinct from 'on' then
			raise exception 'ledger_immutable' using errcode = '42501';
		end if;
		return old;
	end if;
	return null;
end;
$$;

create trigger ledger_append_only
	before update or delete on public.ledger
	for each row execute function private.guard_ledger_append_only();

-- ---------------------------------------------------------------------------
-- Hari WIB (Asia/Jakarta, UTC+7) & penguncian deterministik per pengguna.
-- ---------------------------------------------------------------------------
create or replace function private.wib_today(p_at timestamptz default clock_timestamp())
returns date
language sql
stable
set search_path = ''
as $$
	select (p_at at time zone 'Asia/Jakarta')::date;
$$;

create or replace function private.lock_ink_users(p_user_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_uid uuid;
begin
	if p_user_ids is null then
		return;
	end if;
	for v_uid in
		select distinct u
		from unnest(p_user_ids) as u
		where u is not null
		order by u asc
	loop
		perform pg_advisory_xact_lock(hashtextextended('naratia.ink:' || v_uid::text, 0));
	end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Saldo awal 50: otomatis saat profil dibuat, dan diisi untuk semua pengguna yang sudah ada.
-- ---------------------------------------------------------------------------
create or replace function private.ensure_initial_ink(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_cfg private.economy_config;
	v_bal integer;
begin
	perform pg_advisory_xact_lock(hashtextextended('naratia.ink:' || p_user_id::text, 0));

	select l.balance_after into v_bal
	from public.ledger l
	where l.user_id = p_user_id
	order by l.id desc
	limit 1;
	if found then
		return v_bal;
	end if;

	select * into v_cfg from private.economy_config;
	insert into public.ledger (
		user_id, delta, balance_after, reason, label, ref_type, ref_id, idempotency_key
	)
	values (
		p_user_id, v_cfg.initial_balance, v_cfg.initial_balance,
		'initial_balance', 'Saldo awal', 'profile', p_user_id, 'initial_balance'
	)
	on conflict (user_id, idempotency_key) do nothing;

	select l.balance_after into v_bal
	from public.ledger l
	where l.user_id = p_user_id
	order by l.id desc
	limit 1;
	return coalesce(v_bal, v_cfg.initial_balance);
end;
$$;

create or replace function private.trigger_grant_initial_ink()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	perform private.ensure_initial_ink(new.id);
	return new;
end;
$$;

create trigger profiles_grant_initial_ink
	after insert on public.profiles
	for each row execute function private.trigger_grant_initial_ink();

-- Backfill saldo awal 50 untuk seluruh pengguna yang sudah terdaftar sebelum WP-08.
insert into public.ledger (
	user_id, delta, balance_after, reason, label, ref_type, ref_id, idempotency_key
)
select
	p.id, cfg.initial_balance, cfg.initial_balance,
	'initial_balance', 'Saldo awal', 'profile', p.id, 'initial_balance'
from public.profiles p
cross join private.economy_config cfg
on conflict (user_id, idempotency_key) do nothing;

-- ---------------------------------------------------------------------------
-- Catat satu mutasi tinta secara atomik, terkunci per pengguna, idempoten,
-- dan tidak pernah minus. O(1) via ledger_user_id_desc_idx tanpa SUM.
-- ---------------------------------------------------------------------------
create or replace function private.post_ledger(
	p_user_id uuid,
	p_delta integer,
	p_reason text,
	p_label text,
	p_ref_type text,
	p_ref_id uuid,
	p_idempotency_key text
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	v_bal integer;
	v_next integer;
begin
	if p_delta is null or p_delta = 0 then
		raise exception 'invalid_ink_delta' using errcode = '22023';
	end if;

	perform pg_advisory_xact_lock(hashtextextended('naratia.ink:' || p_user_id::text, 0));

	-- Idempoten: jika sudah pernah dicatat, kembalikan saldo barisnya tanpa menulis ulang.
	select l.balance_after into v_bal
	from public.ledger l
	where l.user_id = p_user_id and l.idempotency_key = p_idempotency_key;
	if found then
		return v_bal;
	end if;

	v_bal := private.ensure_initial_ink(p_user_id);
	v_next := v_bal + p_delta;
	if v_next < 0 then
		raise exception 'insufficient_ink'
			using errcode = 'P0001', detail = v_bal::text;
	end if;

	insert into public.ledger (
		user_id, delta, balance_after, reason, label, ref_type, ref_id, idempotency_key
	)
	values (
		p_user_id, p_delta, v_next, p_reason, p_label, p_ref_type, p_ref_id, p_idempotency_key
	)
	on conflict (user_id, idempotency_key) do nothing;

	return v_next;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hadiah harian baca (+2) dan suara (+3) dengan batas gabungan 25/hari WIB.
-- Kalau sisa jatah < hadiah, bayar sisanya. Kalau habis, kembalikan 0.
-- ---------------------------------------------------------------------------
create or replace function private.award_daily_ink(
	p_user_id uuid,
	p_amount integer,
	p_reason text,
	p_label text,
	p_ref_type text,
	p_ref_id uuid,
	p_idempotency_key text,
	p_at timestamptz default clock_timestamp()
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.economy_config;
	v_day date;
	v_used integer;
	v_pay integer;
begin
	perform pg_advisory_xact_lock(hashtextextended('naratia.ink:' || p_user_id::text, 0));

	if exists (
		select 1 from public.ledger l
		where l.user_id = p_user_id and l.idempotency_key = p_idempotency_key
	) then
		return 0;
	end if;

	select * into v_cfg from private.economy_config;
	v_day := private.wib_today(p_at);

	insert into public.daily_progress (user_id, day, read_vote_tinta)
	values (p_user_id, v_day, 0)
	on conflict (user_id, day) do nothing;

	select dp.read_vote_tinta into v_used
	from public.daily_progress dp
	where dp.user_id = p_user_id and dp.day = v_day
	for update;

	v_pay := least(p_amount, greatest(0, v_cfg.daily_read_vote_cap - v_used));
	if v_pay <= 0 then
		return 0;
	end if;

	update public.daily_progress
	set read_vote_tinta = v_used + v_pay, updated_at = now()
	where user_id = p_user_id and day = v_day;

	perform private.post_ledger(
		p_user_id, v_pay, p_reason, p_label, p_ref_type, p_ref_id, p_idempotency_key
	);
	return v_pay;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perbarui record_reads: isi HOOK WP-08 untuk membayar +2 per paragraf baru
-- (maks 25/hari WIB gabungan dengan suara). Gerbang membaca selalu tetap jalan.
-- ---------------------------------------------------------------------------
create or replace function public.record_reads(p_reads jsonb)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
	c_max_batch constant integer := 50;
	c_max_dwell constant numeric := 3600000;
	c_max_credit constant integer := 30000;
	v_uid uuid := auth.uid();
	v_cfg private.economy_config;
	v_refreshed timestamptz;
	v_credit integer;
	v_spent integer;
	v_new_ids uuid[];
	v_para_id uuid;
	v_result uuid[];
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;
	if p_reads is null or jsonb_typeof(p_reads) <> 'array' then
		raise exception 'invalid_batch' using errcode = '22023';
	end if;
	if jsonb_array_length(p_reads) > c_max_batch then
		raise exception 'batch_too_large' using errcode = '22023';
	end if;
	if exists (
		select 1
		from jsonb_array_elements(p_reads) e (item)
		where case
			when jsonb_typeof(e.item) <> 'object' then true
			when jsonb_typeof(e.item -> 'paragraph_id') is distinct from 'string' then true
			when jsonb_typeof(e.item -> 'dwell_ms') is distinct from 'number' then true
			when (e.item ->> 'paragraph_id') !~*
				'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
			else (e.item ->> 'dwell_ms')::numeric not between 0 and c_max_dwell
				or (e.item ->> 'dwell_ms')::numeric % 1 <> 0
		end
	) then
		raise exception 'invalid_batch' using errcode = '22023';
	end if;

	insert into private.read_budgets (user_id, credit_ms, refreshed_at)
	values (v_uid, c_max_credit, clock_timestamp())
	on conflict (user_id) do nothing;

	select b.credit_ms, b.refreshed_at into v_credit, v_refreshed
	from private.read_budgets b
	where b.user_id = v_uid
	for update;

	v_credit := least(
		c_max_credit,
		v_credit + greatest(0, floor(extract(epoch from (clock_timestamp() - v_refreshed)) * 1000))
	)::integer;

	with batch as (
		select (e.item ->> 'paragraph_id')::uuid as id, max((e.item ->> 'dwell_ms')::numeric)::integer as dwell
		from jsonb_array_elements(p_reads) e (item)
		group by 1
	),
	eligible as (
		select p.id, p.story_id, b.dwell, p.idx, private.read_min_ms(char_length(p.body)) as min_ms
		from batch b
		join public.paragraphs p on p.id = b.id
		where b.dwell >= private.read_min_ms(char_length(p.body))
			and not exists (
				select 1 from public.reads r where r.user_id = v_uid and r.paragraph_id = p.id
			)
	),
	ranked as (
		select el.*, sum(el.min_ms) over (order by el.story_id, el.idx) as running_ms
		from eligible el
	),
	inserted as (
		insert into public.reads (user_id, paragraph_id, story_id, dwell_ms)
		select v_uid, k.id, k.story_id, k.dwell
		from ranked k
		where k.running_ms <= v_credit
		on conflict (user_id, paragraph_id) do nothing
		returning paragraph_id
	)
	select
		coalesce(array_agg(i.paragraph_id order by k.story_id, k.idx), '{}'),
		coalesce(sum(k.min_ms), 0)::integer
	into v_new_ids, v_spent
	from inserted i
	join ranked k on k.id = i.paragraph_id;

	update private.read_budgets
	set credit_ms = greatest(0, v_credit - v_spent), refreshed_at = clock_timestamp()
	where user_id = v_uid;

	-- HOOK WP-08: bayar +2 tinta per paragraf baru yang masuk, mengikuti batas harian WIB.
	if coalesce(cardinality(v_new_ids), 0) > 0 then
		select * into v_cfg from private.economy_config;
		foreach v_para_id in array v_new_ids loop
			perform private.award_daily_ink(
				v_uid,
				v_cfg.read_paragraph,
				'read_paragraph',
				'Membaca paragraf baru',
				'read',
				v_para_id,
				'read:' || v_para_id::text
			);
		end loop;
	end if;

	select coalesce(array_agg(r.paragraph_id), '{}')
	into v_result
	from public.reads r
	where r.user_id = v_uid
		and r.paragraph_id in (
			select (e.item ->> 'paragraph_id')::uuid from jsonb_array_elements(p_reads) e (item)
		);

	return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Isi semua hook ekonomi WP-08.
-- ---------------------------------------------------------------------------
create or replace function private.hook_vote_cast(p_round_id uuid, p_voter_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.economy_config;
	v_story uuid;
begin
	select r.story_id into v_story from public.rounds r where r.id = p_round_id;
	perform private.assert_read_gate(v_story, p_voter_id);

	select * into v_cfg from private.economy_config;
	perform private.award_daily_ink(
		p_voter_id,
		v_cfg.vote_cast,
		'cast_vote',
		'Memberi suara',
		'vote',
		p_round_id,
		'vote:' || p_round_id::text
	);
end;
$$;

create or replace function private.hook_candidate_submitted(p_candidate_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.economy_config;
	v_story uuid;
	v_author uuid;
	v_process jsonb;
	v_duration bigint;
begin
	select r.story_id, c.author_id, c.process_json
	into v_story, v_author, v_process
	from public.candidates c
	join public.rounds r on r.id = c.round_id
	where c.id = p_candidate_id;

	perform private.assert_read_gate(v_story, v_author);

	select * into v_cfg from private.economy_config;
	-- Potong -10 dulu sebelum bonus sprint, supaya saldo < 10 tetap ditolak.
	perform private.post_ledger(
		v_author,
		-v_cfg.candidate_submit_cost,
		'candidate_submit',
		'Mengirim kandidat',
		'candidate',
		p_candidate_id,
		'candidate_submit:' || p_candidate_id::text
	);

	if v_process is not null and jsonb_typeof(v_process -> 'durationMs') = 'number' then
		v_duration := (v_process ->> 'durationMs')::bigint;
		if v_duration >= 0 and v_duration < v_cfg.sprint_max_ms then
			perform private.post_ledger(
				v_author,
				v_cfg.sprint_bonus,
				'sprint_bonus',
				'Bonus sprint (di bawah 10 menit)',
				'candidate',
				p_candidate_id,
				'sprint_bonus:' || p_candidate_id::text
			);
		end if;
	end if;
end;
$$;

create or replace function private.hook_thread_proposed(
	p_story_id uuid,
	p_thread_id uuid,
	p_proposer_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.economy_config;
	v_mode text;
	v_name text;
begin
	select s.mode into v_mode from public.stories s where s.id = p_story_id;
	if v_mode <> 'collab' then
		return;
	end if;
	select t.name into v_name from public.threads t where t.id = p_thread_id;
	select * into v_cfg from private.economy_config;

	perform private.post_ledger(
		p_proposer_id,
		-v_cfg.thread_propose_cost,
		'thread_propose',
		'Mengusulkan thread: ' || coalesce(v_name, 'Thread'),
		'thread',
		p_thread_id,
		'thread_propose:' || p_thread_id::text
	);
end;
$$;

create or replace function private.hook_story_created(
	p_story_id uuid,
	p_creator_id uuid,
	p_mode text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.economy_config;
	v_title text;
begin
	if p_mode <> 'collab' then
		return;
	end if;
	select s.title into v_title from public.stories s where s.id = p_story_id;
	select * into v_cfg from private.economy_config;

	perform private.post_ledger(
		p_creator_id,
		-v_cfg.story_create_collab_cost,
		'story_create',
		'Membuat cerita kolaborasi: ' || coalesce(v_title, 'Cerita'),
		'story',
		p_story_id,
		'story_create:' || p_story_id::text
	);
end;
$$;

create or replace function private.hook_pay_ink(p_round_id uuid, p_winner_candidate_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.economy_config;
	v_round public.rounds;
	v_winner public.candidates;
	v_users uuid[];
	v_mult numeric(4, 2);
	v_preset_label text;
	v_win_amount integer;
	v_loser record;
	v_bonus record;
	v_reason text;
	v_label text;
begin
	if p_winner_candidate_id is null then
		return;
	end if;

	select * into v_cfg from private.economy_config;
	select * into v_round from public.rounds r where r.id = p_round_id;
	if not found then
		return;
	end if;
	select * into v_winner from public.candidates c where c.id = p_winner_candidate_id;
	if not found then
		return;
	end if;

	-- Ambil kunci untuk seluruh penerima bayaran dengan urutan user_id tetap (anti-deadlock).
	select coalesce(array_agg(distinct u), '{}')
	into v_users
	from (
		select v_winner.author_id as u
		union all
		select c.author_id as u
		from public.candidates c
		where c.round_id = p_round_id and c.status = 'lost'
		union all
		select b.recipient_id as u
		from public.thread_bonuses b
		where b.round_id = p_round_id and b.status = 'pending'
	) recipients;
	perform private.lock_ink_users(v_users);

	-- 1. Hadiah pemenang ronde (30 x pengali preset).
	if v_round.preset = 'kilat' then
		v_mult := v_cfg.mult_kilat;
		v_preset_label := 'Kilat ×1,5';
	elsif v_round.preset = 'panjang' then
		v_mult := v_cfg.mult_panjang;
		v_preset_label := 'Panjang ×0,8';
	else
		v_mult := v_cfg.mult_normal;
		v_preset_label := 'Normal ×1';
	end if;
	v_win_amount := round(v_cfg.round_win_base * v_mult)::integer;

	-- Hadiah penuh hanya kalau pemenang mendapat minimal satu suara (selalu dari orang lain).
	-- Menang tanpa suara diperlakukan seperti kalah bersih, supaya tinta tidak bisa dicetak sendirian.
	if exists (
		select 1 from public.votes v
		where v.round_id = p_round_id and v.candidate_id = p_winner_candidate_id
	) then
		perform private.post_ledger(
			v_winner.author_id,
			v_win_amount,
			'round_win',
			format('Menang ronde %s (%s)', v_round.number, v_preset_label),
			'round',
			p_round_id,
			'round_win:' || p_round_id::text
		);
	else
		perform private.post_ledger(
			v_winner.author_id,
			v_cfg.candidate_clean_loss_refund,
			'candidate_refund',
			format('Menang ronde %s tanpa suara', v_round.number),
			'candidate',
			v_winner.id,
			'round_refund:' || v_winner.id::text
		);
	end if;

	-- 2. Kalah bersih (+5 kembali). Kandidat disqualified tidak mendapat pengembalian.
	for v_loser in
		select c.id, c.author_id
		from public.candidates c
		where c.round_id = p_round_id and c.status = 'lost'
		order by c.author_id, c.id
	loop
		perform private.post_ledger(
			v_loser.author_id,
			v_cfg.candidate_clean_loss_refund,
			'candidate_refund',
			format('Pengembalian kandidat ronde %s', v_round.number),
			'candidate',
			v_loser.id,
			'round_refund:' || v_loser.id::text
		);
	end loop;

	-- 3. Bonus thread yang dicatat hook_apply_threads (touch, close, proposer_reward).
	for v_bonus in
		select b.id, b.recipient_id, b.kind, b.amount, t.name as thread_name
		from public.thread_bonuses b
		join public.threads t on t.id = b.thread_id
		where b.round_id = p_round_id and b.status = 'pending'
		order by b.created_at, b.id
	loop
		v_reason := 'thread_' || v_bonus.kind;
		v_label := case v_bonus.kind
			when 'touch_cross_chapter' then 'Menyentuh thread lintas bab: ' || v_bonus.thread_name
			when 'touch_stale' then 'Menyentuh thread basi: ' || v_bonus.thread_name
			when 'touch_normal' then 'Menyentuh thread: ' || v_bonus.thread_name
			when 'close' then 'Menutup thread: ' || v_bonus.thread_name
			when 'proposer_reward' then 'Usulan thread diambil: ' || v_bonus.thread_name
			else 'Bonus thread: ' || v_bonus.thread_name
		end;

		perform private.post_ledger(
			v_bonus.recipient_id,
			v_bonus.amount,
			v_reason,
			v_label,
			'thread_bonus',
			v_bonus.id,
			'thread_bonus:' || v_bonus.id::text
		);

		update public.thread_bonuses
		set status = 'paid', paid_at = now()
		where id = v_bonus.id;
	end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hasil ronde + tinta yang benar-benar dibayar per kandidat (0 untuk ronde sebelum WP-08).
-- Dua pencarian di ledger_user_idempotency_key per kandidat, tanpa memindai riwayat.
-- ---------------------------------------------------------------------------
drop function public.get_round_results(uuid);

create function public.get_round_results(p_round_id uuid)
returns table (
	candidate_id uuid,
	author_id uuid,
	author_username text,
	body text,
	process_json jsonb,
	status text,
	vote_count integer,
	is_winner boolean,
	created_at timestamptz,
	ink_paid integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
	v_status text;
	v_winner uuid;
begin
	select r.status, r.winner_candidate_id into v_status, v_winner
	from public.rounds r where r.id = p_round_id;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	if v_status <> 'closed' then
		raise exception 'round_open' using errcode = 'P0001';
	end if;

	return query
	select c.id, c.author_id, p.username, c.body, c.process_json, c.status,
		coalesce(t.n, 0)::integer, c.id is not distinct from v_winner, c.created_at,
		coalesce((
			select sum(l.delta) from public.ledger l
			where l.user_id = c.author_id
				and l.idempotency_key in ('round_win:' || p_round_id::text, 'round_refund:' || c.id::text)
				and (l.reason <> 'round_win' or c.id = v_winner)
		), 0)::integer
	from public.candidates c
	join public.profiles p on p.id = c.author_id
	left join (
		select v.candidate_id, count(*) as n from public.votes v
		where v.round_id = p_round_id group by v.candidate_id
	) t on t.candidate_id = c.id
	where c.round_id = p_round_id
	order by c.created_at, c.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Baca saldo terkini O(1) (satu baris dari ledger_user_id_desc_idx, tanpa SUM).
-- ---------------------------------------------------------------------------
create or replace function public.my_ink_balance()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(
		(
			select l.balance_after
			from public.ledger l
			where l.user_id = auth.uid()
			order by l.id desc
			limit 1
		),
		(select cfg.initial_balance from private.economy_config cfg)
	);
$$;

-- ---------------------------------------------------------------------------
-- Perbarui dev_reset_sample (dari 20261230052206) agar juga mereset ledger,
-- daily_progress, dan read_budgets akun uji lalu mengisi saldo awal 50.
-- ---------------------------------------------------------------------------
create or replace function public.dev_reset_sample()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_test uuid[];
	v_cfg private.economy_config;
	v_uid uuid;
begin
	if not coalesce((select f.value from private.app_flags f where f.key = 'dev_tools'), false) then
		raise exception 'dev_tools_disabled' using errcode = '42501';
	end if;
	if coalesce((auth.jwt() -> 'app_metadata' ->> 'test_account')::boolean, false) is not true then
		raise exception 'test_account_required' using errcode = '42501';
	end if;

	select coalesce(array_agg(u.id), '{}') into v_test
	from auth.users u
	where u.email in ('kamu_uji@naratia.test', 'lentera@naratia.test', 'ombak@naratia.test')
		and (u.raw_app_meta_data ->> 'test_account')::boolean;

	delete from public.stories s
	where s.created_by = any (v_test)
		and not exists (
			select 1 from public.paragraphs p
			where p.story_id = s.id and p.author_id <> all (v_test)
		)
		and not exists (
			select 1 from public.rounds r
			join public.candidates c on c.round_id = r.id
			where r.story_id = s.id and c.author_id <> all (v_test)
		);

	delete from public.notifications n where n.user_id = any (v_test);
	delete from private.rate_limits l where l.user_id = any (v_test);
	delete from private.read_budgets b where b.user_id = any (v_test);

	-- Reset ledger & batas harian khusus akun uji (dikunci flag sesi lokal).
	perform private.lock_ink_users(v_test);
	perform set_config('naratia.dev_ledger_reset', 'on', true);
	delete from public.ledger l where l.user_id = any (v_test);
	delete from public.daily_progress dp where dp.user_id = any (v_test);

	select * into v_cfg from private.economy_config;
	foreach v_uid in array v_test loop
		insert into public.ledger (
			user_id, delta, balance_after, reason, label, ref_type, ref_id, idempotency_key
		)
		values (
			v_uid, v_cfg.initial_balance, v_cfg.initial_balance,
			'initial_balance', 'Saldo awal', 'profile', v_uid, 'initial_balance'
		)
		on conflict (user_id, idempotency_key) do nothing;
	end loop;

	perform private.seed_sample();
end;
$$;

-- ---------------------------------------------------------------------------
-- /dev: "Jalankan skenario prototipe" (tanpa keberatan -> saldo akhir 105).
-- Menjalankan fungsi game asli: record_reads, save_card, cast_vote,
-- submit_candidate (sprint + klaim thread basi Kunci kuningan), close_round.
-- ---------------------------------------------------------------------------
create or replace function public.dev_run_prototype_scenario()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_orig_claims text := current_setting('request.jwt.claims', true);
	v_kamu uuid;
	v_lentera uuid;
	v_ombak uuid;
	v_story uuid;
	v_round uuid;
	v_cand_a uuid;
	v_cand_c uuid;
	v_p1 record;
	v_t1 uuid;
	v_reads jsonb;
	v_start integer;
	v_end integer;
	v_balance integer;
	v_entries jsonb;
	c_sample constant text := 'Raka membawa syal itu pulang dan meletakkannya di meja, tepat di samping kunci kuningan yang belum juga menemukan pintunya. Lama ia memandangi keduanya. Lalu ia teringat lubang kunci yang baru dan mengilap di pintu ruang lampu. Ia belum pernah mencoba kunci itu di sana. Malam itu ia menunggu sampai seluruh pulau gelap, lalu menaiki tangga menara dengan kunci di tangan dan jantung yang berdegup terlalu keras untuk orang yang mengaku tidak percaya hantu.';
begin
	if not coalesce((select f.value from private.app_flags f where f.key = 'dev_tools'), false) then
		raise exception 'dev_tools_disabled' using errcode = '42501';
	end if;
	if coalesce((auth.jwt() -> 'app_metadata' ->> 'test_account')::boolean, false) is not true then
		raise exception 'test_account_required' using errcode = '42501';
	end if;

	perform public.dev_reset_sample();

	select id into v_kamu from public.profiles where username = 'kamu_uji';
	select id into v_lentera from public.profiles where username = 'lentera';
	select id into v_ombak from public.profiles where username = 'ombak';

	select s.id into v_story from public.stories s where s.slug = 'mercusuar-pulau-garam';
	select r.id into v_round from public.rounds r where r.story_id = v_story and r.status = 'open';
	select c.id into v_cand_a from public.candidates c where c.round_id = v_round order by c.created_at, c.id limit 1;
	select p.id, p.body into v_p1 from public.paragraphs p where p.story_id = v_story and p.idx = 1;
	select t.id into v_t1 from public.threads t where t.story_id = v_story and t.name = 'Kunci kuningan' limit 1;

	select jsonb_agg(jsonb_build_object('paragraph_id', p.id, 'dwell_ms', 12000) order by p.idx)
	into v_reads
	from public.paragraphs p
	where p.story_id = v_story;

	begin
		-- 1. Jalankan langkah kamu_uji memakai fungsi game asli.
		perform set_config(
			'request.jwt.claims',
			json_build_object('sub', v_kamu, 'app_metadata', json_build_object('test_account', true))::text,
			true
		);

		-- Baca ¶1..¶6 (+12 tinta -> 62).
		perform public.record_reads(v_reads);

		-- Simpan kartu dari kalimat ¶1 yang memuat "kunci kuningan".
		select f.start_offset, f.end_offset into v_start, v_end
		from private.utf16_find(
			v_p1.body,
			'Penjaga mercusuar sudah tiga minggu hilang, dan satu-satunya yang ia tinggalkan di meja hanyalah sebuah kunci kuningan yang dingin, seperti baru diangkat dari laut.'
		) f
		limit 1;
		perform public.save_card(v_p1.id, v_start, v_end);

		-- Pilih Kandidat A (+3 tinta -> 65).
		perform public.cast_vote(v_round, v_cand_a);

		-- Kirim Kandidat C: -10 kirim, +5 sprint (< 10 menit), klaim thread basi Kunci kuningan (-> 60).
		v_cand_c := public.submit_candidate(
			v_round,
			c_sample,
			jsonb_build_object('durationMs', 180000, 'revisions', 2),
			jsonb_build_array(jsonb_build_object('kind', 'claim', 'thread_id', v_t1, 'action', 'touch'))
		);

		-- 2. lentera dan ombak membaca lalu memilih Kandidat C supaya kamu_uji menang ronde 7.
		perform set_config(
			'request.jwt.claims',
			json_build_object('sub', v_lentera, 'app_metadata', json_build_object('test_account', true))::text,
			true
		);
		perform public.record_reads(v_reads);
		perform public.cast_vote(v_round, v_cand_c);

		perform set_config(
			'request.jwt.claims',
			json_build_object('sub', v_ombak, 'app_metadata', json_build_object('test_account', true))::text,
			true
		);
		perform public.record_reads(v_reads);
		perform public.cast_vote(v_round, v_cand_c);

		-- 3. Tutup ronde 7: menang Normal x1 (+30 -> 90) + thread basi Kunci kuningan (+15 -> 105).
		update public.rounds set closes_at = least(closes_at, now()) where id = v_round;
		perform private.close_round(v_round);
	exception when others then
		perform set_config('request.jwt.claims', coalesce(v_orig_claims, ''), true);
		raise;
	end;

	perform set_config('request.jwt.claims', coalesce(v_orig_claims, ''), true);

	select l.balance_after into v_balance
	from public.ledger l
	where l.user_id = v_kamu
	order by l.id desc
	limit 1;

	select coalesce(
		jsonb_agg(
			jsonb_build_object(
				'id', l.id,
				'delta', l.delta,
				'balanceAfter', l.balance_after,
				'reason', l.reason,
				'label', l.label
			)
			order by l.id asc
		),
		'[]'::jsonb
	)
	into v_entries
	from public.ledger l
	where l.user_id = v_kamu;

	return jsonb_build_object(
		'storySlug', 'mercusuar-pulau-garam',
		'roundId', v_round,
		'balance', v_balance,
		'entries', v_entries
	);
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak akses fungsi baru & yang diperbarui.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;

revoke execute on function
	public.my_ink_balance(),
	public.dev_reset_sample(),
	public.dev_run_prototype_scenario()
	from public, anon, authenticated;

grant execute on function
	public.my_ink_balance(),
	public.dev_reset_sample(),
	public.dev_run_prototype_scenario()
	to authenticated;

revoke execute on function public.get_round_results(uuid) from public;
grant execute on function public.get_round_results(uuid) to anon, authenticated;
