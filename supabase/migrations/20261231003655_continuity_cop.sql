CREATE TABLE "objection_evidences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"objection_id" uuid NOT NULL,
	"side" text NOT NULL,
	"paragraph_id" uuid NOT NULL,
	"paragraph_idx" integer NOT NULL,
	"start_offset" integer NOT NULL,
	"end_offset" integer NOT NULL,
	"snapshot" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "objection_evidences_side_check" CHECK ("objection_evidences"."side" in ('reporter', 'defense')),
	CONSTRAINT "objection_evidences_para_idx_check" CHECK ("objection_evidences"."paragraph_idx" >= 1),
	CONSTRAINT "objection_evidences_offsets_check" CHECK ("objection_evidences"."start_offset" >= 0 and "objection_evidences"."end_offset" > "objection_evidences"."start_offset"),
	CONSTRAINT "objection_evidences_snapshot_length" CHECK (char_length("objection_evidences"."snapshot") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "objection_evidences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "objection_rulings" (
	"objection_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"verdict" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "objection_rulings_pkey" PRIMARY KEY("objection_id","user_id"),
	CONSTRAINT "objection_rulings_verdict_check" CHECK ("objection_rulings"."verdict" in ('valid', 'invalid'))
);
--> statement-breakpoint
ALTER TABLE "objection_rulings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "objections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"paragraph_id" uuid,
	"reporter_id" uuid NOT NULL,
	"reason_key" text NOT NULL,
	"reason_text" text NOT NULL,
	"stake" integer DEFAULT 10 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"valid_count" integer DEFAULT 0 NOT NULL,
	"invalid_count" integer DEFAULT 0 NOT NULL,
	"defense_note" text,
	"defended_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"resolved_phase" text,
	"wound_thread_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "objections_reason_key_check" CHECK ("objections"."reason_key" in ('nama_tokoh', 'waktu_tidak_cocok', 'tokoh_dua_tempat', 'langgar_constraint', 'klaim_thread_palsu', 'kontinuitas_lain')),
	CONSTRAINT "objections_reason_text_length" CHECK (char_length("objections"."reason_text") between 10 and 200),
	CONSTRAINT "objections_stake_check" CHECK ("objections"."stake" > 0),
	CONSTRAINT "objections_status_check" CHECK ("objections"."status" in ('open', 'valid', 'invalid', 'dispute', 'dismissed')),
	CONSTRAINT "objections_valid_count_check" CHECK ("objections"."valid_count" >= 0),
	CONSTRAINT "objections_invalid_count_check" CHECK ("objections"."invalid_count" >= 0),
	CONSTRAINT "objections_defense_note_length" CHECK ("objections"."defense_note" is null or char_length("objections"."defense_note") between 5 and 200),
	CONSTRAINT "objections_resolved_phase_check" CHECK ("objections"."resolved_phase" is null or "objections"."resolved_phase" in ('in_round', 'close_round', 'post_round'))
);
--> statement-breakpoint
ALTER TABLE "objections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ledger" DROP CONSTRAINT "ledger_reason_check";--> statement-breakpoint
ALTER TABLE "thread_bonuses" DROP CONSTRAINT "thread_bonuses_kind_check";--> statement-breakpoint
ALTER TABLE "objection_evidences" ADD CONSTRAINT "objection_evidences_objection_id_objections_id_fk" FOREIGN KEY ("objection_id") REFERENCES "public"."objections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objection_evidences" ADD CONSTRAINT "objection_evidences_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objection_rulings" ADD CONSTRAINT "objection_rulings_objection_id_objections_id_fk" FOREIGN KEY ("objection_id") REFERENCES "public"."objections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objection_rulings" ADD CONSTRAINT "objection_rulings_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_reporter_id_profiles_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_wound_thread_id_threads_id_fk" FOREIGN KEY ("wound_thread_id") REFERENCES "public"."threads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "objection_evidences_unique_span" ON "objection_evidences" USING btree ("objection_id","side","paragraph_id","start_offset","end_offset");--> statement-breakpoint
CREATE INDEX "objection_evidences_objection_idx" ON "objection_evidences" USING btree ("objection_id","side","created_at");--> statement-breakpoint
CREATE INDEX "objection_evidences_paragraph_idx" ON "objection_evidences" USING btree ("paragraph_id");--> statement-breakpoint
CREATE INDEX "objection_rulings_user_idx" ON "objection_rulings" USING btree ("user_id","objection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "objections_one_open_per_candidate" ON "objections" USING btree ("candidate_id") WHERE "objections"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "objections_candidate_reporter_key" ON "objections" USING btree ("candidate_id","reporter_id");--> statement-breakpoint
CREATE INDEX "objections_round_idx" ON "objections" USING btree ("round_id","created_at");--> statement-breakpoint
CREATE INDEX "objections_paragraph_idx" ON "objections" USING btree ("paragraph_id","created_at") WHERE "objections"."paragraph_id" is not null;--> statement-breakpoint
CREATE INDEX "objections_story_status_idx" ON "objections" USING btree ("story_id","status","created_at");--> statement-breakpoint
CREATE INDEX "objections_reporter_idx" ON "objections" USING btree ("reporter_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_reason_check" CHECK ("ledger"."reason" in (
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
				'thread_close_plot_hole',
				'thread_proposer_reward',
				'story_create',
				'objection_stake',
				'objection_valid',
				'objection_invalid_award',
				'objection_refund'
			));--> statement-breakpoint
ALTER TABLE "thread_bonuses" ADD CONSTRAINT "thread_bonuses_kind_check" CHECK ("thread_bonuses"."kind" in ('touch_normal', 'touch_stale', 'touch_cross_chapter', 'close', 'close_plot_hole', 'proposer_reward'));--> statement-breakpoint
CREATE POLICY "objection_evidences_select_all" ON "objection_evidences" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "objection_rulings_select_own" ON "objection_rulings" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "objections_select_all" ON "objections" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);



-- ---------------------------------------------------------------------------
-- WP-09 · Continuity Cop (docs/design.md §4, docs/tech-plan.md §4–5).
-- Bagian 1 (di atas) dihasilkan Drizzle; bagian 2 (di bawah) aturan game & hak.
-- ---------------------------------------------------------------------------

revoke insert, update, delete, truncate on
	public.objections, public.objection_evidences, public.objection_rulings
	from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tambah angka ekonomi & kuorum Continuity Cop ke private.economy_config.
-- Harus sama dengan src/lib/game/economy.ts & src/lib/game/continuity.ts.
-- ---------------------------------------------------------------------------
alter table private.economy_config
	add column objection_stake integer not null default 10 check (objection_stake > 0),
	add column objection_valid_reward integer not null default 15 check (objection_valid_reward > 0),
	add column plot_hole_close_bonus integer not null default 40 check (plot_hole_close_bonus > 0),
	add column objection_min_rulings integer not null default 2 check (objection_min_rulings >= 2);

-- ---------------------------------------------------------------------------
-- Utilitas teks & potongan UTF-16 di server (snapshot tidak pernah dari klien).
-- ---------------------------------------------------------------------------
create or replace function private.clean_objection_text(
	p_text text,
	p_min integer,
	p_max integer,
	p_error text
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_out text;
begin
	if p_text is null or octet_length(p_text) > 2000 then
		raise exception '%', p_error using errcode = '22023';
	end if;
	v_out := btrim(regexp_replace(p_text, '\s+', ' ', 'g'), ' ');
	if char_length(v_out) < p_min or char_length(v_out) > p_max or v_out ~ '[[:cntrl:]]' then
		raise exception '%', p_error using errcode = '22023';
	end if;
	return v_out;
end;
$$;

create or replace function private.slice_paragraph_utf16(
	p_body text,
	p_start integer,
	p_end integer
)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
	c_max_units constant integer := 1000;
	v_units integer;
	v_snapshot text;
	v_start_ok boolean;
	v_end_ok boolean;
begin
	if p_body is null or p_start is null or p_end is null or p_start < 0 or p_end <= p_start then
		raise exception 'invalid_offsets' using errcode = '22023';
	end if;
	if p_end - p_start > c_max_units then
		raise exception 'quote_too_long' using errcode = '22023';
	end if;

	with chars as (
		select
			t.ch,
			t.ord,
			case when ascii(t.ch) > 65535 then 2 else 1 end as width
		from regexp_split_to_table(p_body, '') with ordinality t (ch, ord)
	),
	positions as (
		select c.ch, c.ord, c.width, (sum(c.width) over (order by c.ord))::integer as unit_end
		from chars c
	)
	select
		max(q.unit_end),
		string_agg(q.ch, '' order by q.ord) filter (where q.unit_end > p_start and q.unit_end <= p_end),
		p_start = 0 or coalesce(bool_or(q.unit_end = p_start), false),
		coalesce(bool_or(q.unit_end = p_end), false)
	into v_units, v_snapshot, v_start_ok, v_end_ok
	from positions q;

	if v_units is null or p_end > v_units or not v_start_ok or not v_end_ok then
		raise exception 'invalid_offsets' using errcode = '22023';
	end if;
	if v_snapshot is null or v_snapshot !~ '[^[:space:]]' then
		raise exception 'empty_quote' using errcode = '22023';
	end if;

	return v_snapshot;
end;
$$;

-- ---------------------------------------------------------------------------
-- Validasi 1..3 bukti dari kartu milik pengguna ATAU kalimat langsung dari
-- paragraf cerita itu (snapshot diambil server). Jika p_auto_save_card = true,
-- kutipan langsung juga dicoba disimpan sebagai kartu kutipan pengguna.
-- ---------------------------------------------------------------------------
create or replace function private.resolve_evidence_items(
	p_story_id uuid,
	p_uid uuid,
	p_items jsonb,
	p_auto_save_card boolean default false
)
returns table (
	paragraph_id uuid,
	paragraph_idx integer,
	start_offset integer,
	end_offset integer,
	snapshot text
)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
	c_max_evidences constant integer := 3;
	c_max_cards constant integer := 500;
	c_uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
	v_item jsonb;
	v_card_id uuid;
	v_para_id uuid;
	v_para_idx integer;
	v_para_body text;
	v_story_count integer;
	v_start integer;
	v_end integer;
	v_snap text;
	v_others integer;
	v_seen text[] := '{}';
	v_key text;
begin
	if p_items is null or jsonb_typeof(p_items) <> 'array' then
		raise exception 'invalid_evidence' using errcode = '22023';
	end if;
	if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > c_max_evidences then
		raise exception 'invalid_evidence' using errcode = '22023';
	end if;

	for v_item in select value from jsonb_array_elements(p_items) loop
		if jsonb_typeof(v_item) <> 'object' then
			raise exception 'invalid_evidence' using errcode = '22023';
		end if;

		if v_item ? 'card_id' and v_item ->> 'card_id' is not null then
			if jsonb_typeof(v_item -> 'card_id') <> 'string'
				or (v_item ->> 'card_id') !~* c_uuid_re then
				raise exception 'invalid_evidence' using errcode = '22023';
			end if;
			v_card_id := (v_item ->> 'card_id')::uuid;

			select c.paragraph_id, p.idx, c.start_offset, c.end_offset, c.snapshot
			into v_para_id, v_para_idx, v_start, v_end, v_snap
			from public.cards c
			join public.paragraphs p on p.id = c.paragraph_id
			where c.id = v_card_id
				and c.user_id = p_uid
				and p.story_id = p_story_id;
			if not found then
				raise exception 'card_not_found' using errcode = 'P0002';
			end if;
		else
			if jsonb_typeof(v_item -> 'paragraph_id') is distinct from 'string'
				or (v_item ->> 'paragraph_id') !~* c_uuid_re
				or jsonb_typeof(v_item -> 'start') is distinct from 'number'
				or jsonb_typeof(v_item -> 'end') is distinct from 'number' then
				raise exception 'invalid_evidence' using errcode = '22023';
			end if;
			if (v_item ->> 'start')::numeric % 1 <> 0 or (v_item ->> 'end')::numeric % 1 <> 0
				or (v_item ->> 'start')::numeric not between 0 and 100000
				or (v_item ->> 'end')::numeric not between 1 and 100000 then
				raise exception 'invalid_offsets' using errcode = '22023';
			end if;
			v_para_id := (v_item ->> 'paragraph_id')::uuid;
			v_start := ((v_item ->> 'start')::numeric)::integer;
			v_end := ((v_item ->> 'end')::numeric)::integer;

			select p.idx, p.body, s.paragraph_count
			into v_para_idx, v_para_body, v_story_count
			from public.paragraphs p
			join public.stories s on s.id = p.story_id
			where p.id = v_para_id and p.story_id = p_story_id;
			if not found then
				raise exception 'paragraph_not_found' using errcode = 'P0002';
			end if;

			v_snap := private.slice_paragraph_utf16(v_para_body, v_start, v_end);

			-- Simpan juga sebagai kartu kutipan (best-effort, tidak menggagalkan kalau sudah 500).
			if p_auto_save_card then
				perform pg_advisory_xact_lock(hashtextextended('naratia.cards:' || p_uid::text, 0));
				if not exists (
					select 1 from public.cards c
					where c.user_id = p_uid
						and c.paragraph_id = v_para_id
						and c.start_offset = v_start
						and c.end_offset = v_end
				) and (
					select count(*) from (
						select 1 from public.cards c where c.user_id = p_uid limit c_max_cards
					) x
				) < c_max_cards then
					select count(*)::integer into v_others
					from (
						select distinct c.user_id
						from public.cards c
						where c.paragraph_id = v_para_id and c.user_id <> p_uid
						limit 5
					) x;

					insert into public.cards (user_id, paragraph_id, start_offset, end_offset, snapshot, value)
					values (
						p_uid, v_para_id, v_start, v_end, v_snap,
						greatest(1, 3 + least(greatest(v_story_count - v_para_idx, 0), 20) - v_others)
					)
					on conflict (user_id, paragraph_id, start_offset, end_offset) do nothing;
				end if;
			end if;
		end if;

		v_key := v_para_id::text || ':' || v_start::text || ':' || v_end::text;
		if v_key = any (v_seen) then
			raise exception 'duplicate_evidence' using errcode = '22023';
		end if;
		v_seen := array_append(v_seen, v_key);

		return query select v_para_id, v_para_idx, v_start, v_end, v_snap;
	end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Penyelesaian keberatan secara atomik & idempoten.
-- Pemanggil WAJIB sudah mengunci baris objection (dan round bila in_round/close_round).
-- ---------------------------------------------------------------------------
create or replace function private.settle_objection(
	p_objection_id uuid,
	p_outcome text,
	p_phase text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_obj public.objections;
	v_cand public.candidates;
	v_round public.rounds;
	v_cfg private.economy_config;
	v_para record;
	v_origin_quote text;
	v_origin_end integer;
	v_thread_name text;
	v_thread_id uuid;
begin
	select * into v_obj from public.objections o where o.id = p_objection_id for update;
	if not found or v_obj.status not in ('open', 'dispute') then
		return;
	end if;

	select * into v_cand from public.candidates c where c.id = v_obj.candidate_id;
	select * into v_round from public.rounds r where r.id = v_obj.round_id;
	select * into v_cfg from private.economy_config;

	-- Kunci saldo pelapor & penulis kandidat dalam urutan deterministik (anti-deadlock).
	perform private.lock_ink_users(array[v_obj.reporter_id, v_cand.author_id]);

	if p_outcome = 'valid' then
		update public.objections
		set
			status = 'valid',
			resolved_at = now(),
			resolved_phase = p_phase
		where id = p_objection_id;

		-- Pelapor mendapat taruhan 10 kembali + hadiah 15 (total +25).
		-- Label tidak pernah mencantumkan nama penulis kandidat (menjaga anonimitas).
		perform private.post_ledger(
			v_obj.reporter_id,
			v_obj.stake + v_cfg.objection_valid_reward,
			'objection_valid',
			format('Keberatan sah (Ronde %s)', v_round.number),
			'objection',
			p_objection_id,
			'objection_valid:' || p_objection_id::text
		);

		if p_phase in ('in_round', 'close_round') then
			update public.candidates
			set status = 'disqualified'
			where id = v_obj.candidate_id and status = 'active';
			if found then
				update public.rounds
				set candidate_count = greatest(0, candidate_count - 1)
				where id = v_obj.round_id;
			end if;
		elsif p_phase = 'post_round' and v_obj.paragraph_id is not null then
			update public.paragraphs
			set wound = true
			where id = v_obj.paragraph_id;

			if v_obj.wound_thread_id is null then
				select p.id, p.story_id, p.idx, p.body, ch.number as chapter_number
				into v_para
				from public.paragraphs p
				join public.chapters ch on ch.id = p.chapter_id
				where p.id = v_obj.paragraph_id;

				if found then
					v_origin_quote := left(v_para.body, 1000);
					v_origin_end := greatest(1, private.utf16_length(v_origin_quote));
					v_thread_name := btrim(left(v_obj.reason_text, 80));
					if char_length(v_thread_name) < 2 then
						v_thread_name := format('Luka kontinuitas ¶%s', v_para.idx);
					end if;

					insert into public.threads (
						story_id, name, kind, status, source, opened_by, proposer_id,
						opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
						origin_start, origin_end, origin_quote,
						last_paragraph_id, last_paragraph_idx, last_chapter_number,
						proposed_at_paragraph_count, support_count, promoted_at
					)
					values (
						v_para.story_id, v_thread_name, 'plot_hole', 'open', 'reader',
						v_obj.reporter_id, null,
						v_para.id, v_para.idx, v_para.chapter_number,
						0, v_origin_end, v_origin_quote,
						v_para.id, v_para.idx, v_para.chapter_number,
						v_para.idx, 0, now()
					)
					returning id into v_thread_id;

					update public.objections
					set wound_thread_id = v_thread_id
					where id = p_objection_id;
				end if;
			end if;
		end if;

	elsif p_outcome = 'invalid' then
		update public.objections
		set
			status = 'invalid',
			resolved_at = now(),
			resolved_phase = p_phase
		where id = p_objection_id;

		-- Taruhan 10 pindah ke penulis kandidat (ledger hanya terbaca pemiliknya via RLS).
		perform private.post_ledger(
			v_cand.author_id,
			v_obj.stake,
			'objection_invalid_award',
			format('Taruhan keberatan tidak sah (Ronde %s)', v_round.number),
			'objection',
			p_objection_id,
			'objection_invalid:' || p_objection_id::text
		);

	elsif p_outcome = 'dismissed' then
		update public.objections
		set
			status = 'dismissed',
			resolved_at = now(),
			resolved_phase = 'close_round'
		where id = p_objection_id;

		-- Kandidat bersengketa tidak masuk narasi: kembalikan taruhan 10 ke pelapor.
		perform private.post_ledger(
			v_obj.reporter_id,
			v_obj.stake,
			'objection_refund',
			format('Taruhan keberatan kembali (Ronde %s)', v_round.number),
			'objection',
			p_objection_id,
			'objection_refund:' || p_objection_id::text
		);
	end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ajukan keberatan terhadap kandidat aktif selama ronde berjalan.
-- Taruhan 10 tinta dipotong atomik; bukti 1..3 dari kartu atau kalimat cerita.
-- ---------------------------------------------------------------------------
create or replace function public.file_objection(
	p_candidate_id uuid,
	p_reason_key text,
	p_reason_text text,
	p_evidences jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_cfg private.economy_config;
	v_reason_text text;
	v_round_id uuid;
	v_round public.rounds;
	v_cand public.candidates;
	v_mode text;
	v_story_status text;
	v_id uuid;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;
	if p_reason_key is null or p_reason_key not in (
		'nama_tokoh', 'waktu_tidak_cocok', 'tokoh_dua_tempat',
		'langgar_constraint', 'klaim_thread_palsu', 'kontinuitas_lain'
	) then
		raise exception 'invalid_objection_reason' using errcode = '22023';
	end if;
	v_reason_text := private.clean_objection_text(p_reason_text, 10, 200, 'invalid_objection_text');

	select c.round_id into v_round_id from public.candidates c where c.id = p_candidate_id;
	if not found then
		raise exception 'invalid_candidate' using errcode = '22023';
	end if;

	-- Kunci round FOR SHARE dulu, lalu candidate FOR UPDATE (urutan sama dengan close_round).
	select * into v_round from public.rounds r where r.id = v_round_id for share;
	select * into v_cand from public.candidates c where c.id = p_candidate_id for update;

	select s.mode, s.status into v_mode, v_story_status
	from public.stories s where s.id = v_round.story_id;
	if v_mode <> 'collab' then
		raise exception 'not_collab' using errcode = 'P0001';
	end if;
	if v_round.status <> 'open' or v_story_status <> 'active'
		or v_round.pick_until is not null or v_round.closes_at <= clock_timestamp() then
		raise exception 'round_closed' using errcode = 'P0001';
	end if;
	if v_cand.status <> 'active' then
		raise exception 'invalid_candidate' using errcode = '22023';
	end if;
	if v_cand.author_id = v_uid then
		raise exception 'own_candidate' using errcode = '42501';
	end if;

	perform private.hit_rate_limit('file_objection', 10, interval '1 hour');

	select * into v_cfg from private.economy_config;

	begin
		insert into public.objections (
			story_id, round_id, candidate_id, reporter_id, reason_key, reason_text, stake
		)
		values (
			v_round.story_id, v_round.id, p_candidate_id, v_uid,
			p_reason_key, v_reason_text, v_cfg.objection_stake
		)
		returning id into v_id;
	exception when unique_violation then
		if exists (
			select 1 from public.objections o
			where o.candidate_id = p_candidate_id and o.reporter_id = v_uid
		) then
			raise exception 'already_objected' using errcode = '23505';
		end if;
		raise exception 'objection_exists' using errcode = '23505';
	end;

	insert into public.objection_evidences (
		objection_id, side, paragraph_id, paragraph_idx, start_offset, end_offset, snapshot
	)
	select v_id, 'reporter', ev.paragraph_id, ev.paragraph_idx, ev.start_offset, ev.end_offset, ev.snapshot
	from private.resolve_evidence_items(v_round.story_id, v_uid, p_evidences, true) ev;

	perform private.post_ledger(
		v_uid,
		-v_cfg.objection_stake,
		'objection_stake',
		'Taruhan keberatan',
		'objection',
		v_id,
		'objection_stake:' || v_id::text
	);

	return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Penulis kandidat membela diri dengan 1..3 kartu tandingan + catatan opsional.
-- Tidak menulis user_id ke tabel publik: anonimitas penulis tetap terjaga.
-- ---------------------------------------------------------------------------
create or replace function public.defend_objection(
	p_objection_id uuid,
	p_evidences jsonb,
	p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_round_id uuid;
	v_init_status text;
	v_round public.rounds;
	v_obj public.objections;
	v_author uuid;
	v_note text;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;

	if p_note is not null and btrim(p_note) <> '' then
		v_note := private.clean_objection_text(p_note, 5, 200, 'invalid_defense_note');
	else
		v_note := null;
	end if;

	select o.round_id, o.status into v_round_id, v_init_status
	from public.objections o where o.id = p_objection_id;
	if not found then
		raise exception 'objection_not_found' using errcode = 'P0002';
	end if;

	if v_init_status = 'open' then
		select * into v_round from public.rounds r where r.id = v_round_id for share;
	end if;
	select * into v_obj from public.objections o where o.id = p_objection_id for update;

	if v_obj.status = 'open' then
		if v_round.id is null then
			select * into v_round from public.rounds r where r.id = v_obj.round_id for share;
		end if;
		if v_round.status <> 'open' or v_round.pick_until is not null
			or v_round.closes_at <= clock_timestamp() then
			raise exception 'round_closed' using errcode = 'P0001';
		end if;
	elsif v_obj.status <> 'dispute' or v_obj.paragraph_id is null then
		raise exception 'objection_closed' using errcode = 'P0001';
	end if;

	select c.author_id into v_author from public.candidates c where c.id = v_obj.candidate_id;
	if v_author is distinct from v_uid then
		raise exception 'not_candidate_author' using errcode = '42501';
	end if;
	if v_obj.defended_at is not null then
		raise exception 'already_defended' using errcode = '23505';
	end if;

	perform private.hit_rate_limit('defend_objection', 20, interval '1 hour');

	insert into public.objection_evidences (
		objection_id, side, paragraph_id, paragraph_idx, start_offset, end_offset, snapshot
	)
	select p_objection_id, 'defense', ev.paragraph_id, ev.paragraph_idx, ev.start_offset, ev.end_offset, ev.snapshot
	from private.resolve_evidence_items(v_obj.story_id, v_uid, p_evidences, false) ev;

	update public.objections
	set defense_note = v_note, defended_at = now()
	where id = p_objection_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pembaca memberi putusan sah / tidak sah (unik per orang).
-- Pelapor dan penulis kandidat tidak boleh ikut memutus.
-- Putus langsung saat kuorum >= 2 & mayoritas ketat (menghindari curang 1 akun).
-- ---------------------------------------------------------------------------
create or replace function public.rule_objection(
	p_objection_id uuid,
	p_verdict text
)
returns table (
	status text,
	valid_count integer,
	invalid_count integer,
	wound_thread_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
	v_uid uuid := auth.uid();
	v_cfg private.economy_config;
	v_round_id uuid;
	v_init_status text;
	v_round public.rounds;
	v_obj public.objections;
	v_author uuid;
	v_valid integer;
	v_invalid integer;
	v_phase text;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;
	if p_verdict is null or p_verdict not in ('valid', 'invalid') then
		raise exception 'invalid_verdict' using errcode = '22023';
	end if;

	select o.round_id, o.status into v_round_id, v_init_status
	from public.objections o where o.id = p_objection_id;
	if not found then
		raise exception 'objection_not_found' using errcode = 'P0002';
	end if;

	-- Kunci round FOR UPDATE sebelum objection (urutan sama dengan close_round).
	if v_init_status = 'open' then
		select * into v_round from public.rounds r where r.id = v_round_id for update;
	end if;
	select * into v_obj from public.objections o where o.id = p_objection_id for update;

	if v_obj.status = 'open' then
		if v_round.id is null then
			select * into v_round from public.rounds r where r.id = v_obj.round_id for update;
		end if;
		if v_round.status <> 'open' or v_round.pick_until is not null
			or v_round.closes_at <= clock_timestamp() then
			raise exception 'round_closed' using errcode = 'P0001';
		end if;
		v_phase := 'in_round';
	elsif v_obj.status = 'dispute' and v_obj.paragraph_id is not null then
		v_phase := 'post_round';
	else
		raise exception 'objection_closed' using errcode = 'P0001';
	end if;

	if v_obj.reporter_id = v_uid then
		raise exception 'own_objection' using errcode = '42501';
	end if;
	select c.author_id into v_author from public.candidates c where c.id = v_obj.candidate_id;
	if v_author = v_uid then
		raise exception 'own_candidate' using errcode = '42501';
	end if;

	perform private.hit_rate_limit('rule_objection', 60, interval '1 hour');

	begin
		insert into public.objection_rulings (objection_id, user_id, verdict)
		values (p_objection_id, v_uid, p_verdict);
	exception when unique_violation then
		raise exception 'already_ruled' using errcode = '23505';
	end;

	update public.objections
	set
		valid_count = valid_count + case when p_verdict = 'valid' then 1 else 0 end,
		invalid_count = invalid_count + case when p_verdict = 'invalid' then 1 else 0 end
	where id = p_objection_id
	returning objections.valid_count, objections.invalid_count into v_valid, v_invalid;

	select * into v_cfg from private.economy_config;

	if v_valid >= v_cfg.objection_min_rulings and v_valid > v_invalid then
		perform private.settle_objection(p_objection_id, 'valid', v_phase);
	elsif v_invalid >= v_cfg.objection_min_rulings and v_invalid > v_valid then
		perform private.settle_objection(p_objection_id, 'invalid', v_phase);
	end if;

	return query
	select o.status, o.valid_count, o.invalid_count, o.wound_thread_id
	from public.objections o
	where o.id = p_objection_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Isi HOOK WP-09 di close_round (urutan tech-plan §5 langkah 1):
--   - Mayoritas ketat -> sah (kandidat gugur, +25 pelapor) atau tidak sah (taruhan -> penulis).
--   - Tanpa putusan (0 vs 0) atau seri (mis. 1 vs 1) -> tetap 'open'. Ronde bisa diperpanjang,
--     dan selama itu keberatan masih bisa dibela dan diputus. Baru jadi sengketa di finish_round.
-- ---------------------------------------------------------------------------
-- Kunci saldo semua calon penerima ronde ini sekaligus, urut user_id: penulis kandidat,
-- pelapor keberatan, pengusul thread yang diklaim kandidat dan belum dibayar, serta penerima
-- thread_bonuses pending. Dengan begitu settle_objection dan hook_pay_ink tidak pernah meminta
-- kunci baru di luar himpunan ini (mencegah deadlock AB-BA).
create or replace function private.lock_round_ink_users(p_round_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
	perform private.lock_ink_users(array(
		select c.author_id
		from public.candidates c
		where c.round_id = p_round_id
		union
		select o.reporter_id
		from public.objections o
		where o.round_id = p_round_id
		union
		select t.proposer_id
		from public.candidates c
		cross join lateral jsonb_array_elements(
			case
				when jsonb_typeof(c.thread_claims) = 'array' then c.thread_claims
				else '[]'::jsonb
			end
		) as cl (item)
		join public.threads t
			on t.id = case
				when cl.item ->> 'kind' = 'claim'
					and cl.item ->> 'thread_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
				then (cl.item ->> 'thread_id')::uuid
			end
		where c.round_id = p_round_id
			and t.status = 'open'
			and t.proposer_id is not null
			and t.proposer_id <> c.author_id
			and t.proposer_rewarded_at is null
		union
		select b.recipient_id
		from public.thread_bonuses b
		where b.round_id = p_round_id and b.status = 'pending'
	));
end;
$$;

create or replace function private.hook_resolve_objections(p_round_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_obj public.objections;
begin
	-- Hanya ambil kunci saldo kalau memang ada keberatan 'open' bermayoritas yang akan diputus.
	if not exists (
		select 1
		from public.objections o
		where o.round_id = p_round_id
			and o.status = 'open'
			and o.valid_count <> o.invalid_count
	) then
		return;
	end if;

	perform private.lock_round_ink_users(p_round_id);
	for v_obj in
		select *
		from public.objections o
		where o.round_id = p_round_id and o.status = 'open'
		order by o.created_at, o.id
		for update
	loop
		if v_obj.valid_count > v_obj.invalid_count then
			perform private.settle_objection(v_obj.id, 'valid', 'close_round');
		elsif v_obj.invalid_count > v_obj.valid_count then
			perform private.settle_objection(v_obj.id, 'invalid', 'close_round');
		end if;
	end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perbarui finish_round (dari versi terbaru 20261230052206_estafet_chapters_notifications):
--   - Sengketa pada pemenang ikut menempel ke paragraf baru (paragraph_id).
--   - Sengketa pada kandidat yang kalah (tidak masuk narasi) dibatalkan dan taruhan 10 kembali.
-- ---------------------------------------------------------------------------
create or replace function private.finish_round(p_round public.rounds, p_winner uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_winner public.candidates;
	v_story public.stories;
	v_idx integer;
	v_chapter uuid;
	v_chapter_status text;
	v_paragraph uuid;
	v_disp_id uuid;
begin
	-- Jalur pick_winner tidak lewat hook_resolve_objections, jadi kunci di sini juga.
	perform private.lock_round_ink_users(p_round.id);

	update public.candidates
	set status = case when id = p_winner then 'won' else 'lost' end
	where round_id = p_round.id and status = 'active';

	update public.rounds
	set status = 'closed', winner_candidate_id = p_winner, pick_until = null
	where id = p_round.id;

	if p_winner is null then
		for v_disp_id in
			select o.id from public.objections o
			where o.round_id = p_round.id and o.status in ('open', 'dispute')
			order by o.created_at, o.id
			for update
		loop
			perform private.settle_objection(v_disp_id, 'dismissed', 'close_round');
		end loop;

		-- updated_at sengaja tidak diubah: cerita tidur tidak naik ke atas Beranda.
		update public.stories set status = 'sleeping'
		where id = p_round.story_id and status = 'active';
		perform private.hook_pay_ink(p_round.id, null);
		return;
	end if;

	select * into v_winner from public.candidates where id = p_winner;

	-- Kunci baris cerita sekaligus ambil nomor paragraf dari penghitung.
	update public.stories
	set paragraph_count = paragraph_count + 1, updated_at = now()
	where id = p_round.story_id
	returning * into v_story;
	v_idx := v_story.paragraph_count;

	select ch.id into v_chapter from public.chapters ch
	where ch.story_id = p_round.story_id and ch.status = 'open'
	order by ch.number desc limit 1;
	if v_chapter is null then
		raise exception 'no_open_chapter' using errcode = '55000';
	end if;

	-- Penanda "kapan ditulis" = waktu kandidat dikirim.
	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, process_json, created_at)
	values (p_round.story_id, v_chapter, v_idx, v_winner.author_id, v_winner.body,
		v_winner.process_json, v_winner.created_at)
	returning id into v_paragraph;

	-- Sengketa pada pemenang ikut menempel ke paragraf baru; sengketa kandidat lain dibatalkan.
	update public.objections
	set status = 'dispute', paragraph_id = v_paragraph
	where round_id = p_round.id
		and candidate_id = p_winner
		and status in ('open', 'dispute');

	for v_disp_id in
		select o.id from public.objections o
		where o.round_id = p_round.id
			and o.candidate_id <> p_winner
			and o.status in ('open', 'dispute')
		order by o.created_at, o.id
		for update
	loop
		perform private.settle_objection(v_disp_id, 'dismissed', 'close_round');
	end loop;

	-- Notifikasi menang ronde (idempoten via unique index user_id, kind, round_id).
	insert into public.notifications (
		user_id, kind, story_id, round_id, story_slug, story_title, round_number
	)
	values (
		v_winner.author_id, 'round_won', p_round.story_id, p_round.id,
		v_story.slug, v_story.title, p_round.number
	)
	on conflict (user_id, kind, round_id) do nothing;

	perform private.hook_apply_threads(p_winner, v_paragraph);
	perform private.hook_pay_ink(p_round.id, p_winner);
	perform private.hook_paragraph_appended(p_round.story_id, v_chapter, v_paragraph);

	select ch.status into v_chapter_status from public.chapters ch where ch.id = v_chapter;

	-- Ronde berikutnya hanya dibuka kalau cerita masih aktif DAN bab tidak masuk voting.
	if v_chapter_status = 'open' then
		insert into public.rounds (story_id, number, holder_id, preset, closes_at)
		select p_round.story_id, p_round.number + 1, v_winner.author_id, 'normal',
			now() + private.round_duration('normal')
		from public.stories s
		where s.id = p_round.story_id and s.status = 'active';
	end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perbarui apply_paragraph_threads (dari versi terbaru 20261230095526_threads):
--   - Menutup thread berjenis plot_hole membayar +40 (close_plot_hole) menggantikan
--     bonus sentuh + tutup biasa.
--   - Pencocokan kata penting untuk plot_hole juga menerima kata dari kutipan asal.
-- ---------------------------------------------------------------------------
create or replace function private.apply_paragraph_threads(
	p_story_id uuid,
	p_paragraph_id uuid,
	p_author_id uuid,
	p_body text,
	p_claims jsonb,
	p_round_id uuid default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.thread_config;
	v_eco private.economy_config;
	v_mode text;
	v_para_idx integer;
	v_chapter_number integer;
	v_prev_idx integer;
	v_item jsonb;
	v_kind text;
	v_thread public.threads;
	v_action text;
	v_stale integer;
	v_cross_chapter boolean;
	v_bonus_kind text;
	v_bonus_amount integer;
	v_span record;
	v_new_thread_id uuid;
begin
	select * into v_cfg from private.thread_config;
	select * into v_eco from private.economy_config;

	select s.mode, p.idx, ch.number
	into v_mode, v_para_idx, v_chapter_number
	from public.paragraphs p
	join public.stories s on s.id = p.story_id
	join public.chapters ch on ch.id = p.chapter_id
	where p.id = p_paragraph_id and p.story_id = p_story_id;
	if not found then
		return;
	end if;

	v_prev_idx := greatest(0, v_para_idx - 1);

	-- Usulan pembaca yang belum resmi kedaluwarsa setelah 20 paragraf baru masuk.
	update public.threads
	set status = 'expired', updated_at = now()
	where story_id = p_story_id
		and status = 'proposed'
		and (v_para_idx - proposed_at_paragraph_count) >= v_cfg.proposal_expire_paragraphs;

	if p_claims is null or jsonb_typeof(p_claims) <> 'array' or jsonb_array_length(p_claims) = 0 then
		return;
	end if;

	-- 1. Klaim ambil/tutup thread resmi yang sudah ada.
	for v_item in select value from jsonb_array_elements(p_claims) loop
		v_kind := v_item ->> 'kind';
		if v_kind <> 'claim' then
			continue;
		end if;

		select * into v_thread
		from public.threads t
		where t.id = (v_item ->> 'thread_id')::uuid
			and t.story_id = p_story_id
			and t.status = 'open'
		for update;
		if not found then
			continue;
		end if;

		-- Server yang memutuskan: klaim hanya berlaku kalau paragraf menyebut kata penting thread.
		if not private.body_mentions_thread(p_body, v_thread.name)
			and not (
				v_thread.kind = 'plot_hole'
				and private.body_mentions_thread(p_body, v_thread.origin_quote)
			) then
			continue;
		end if;

		v_action := v_item ->> 'action';
		v_stale := greatest(0, v_prev_idx - v_thread.last_paragraph_idx);
		v_cross_chapter := v_chapter_number > v_thread.last_chapter_number;

		-- Sorotan pink di paragraf baru.
		select f.start_offset, f.end_offset into v_span
		from private.find_thread_mention_span(p_body, v_thread.name) f
		limit 1;
		if found then
			insert into public.thread_mentions (thread_id, paragraph_id, start_offset, end_offset, action)
			values (v_thread.id, p_paragraph_id, v_span.start_offset, v_span.end_offset, v_action)
			on conflict (thread_id, paragraph_id) do nothing;
		end if;

		update public.threads
		set
			last_paragraph_id = p_paragraph_id,
			last_paragraph_idx = v_para_idx,
			last_chapter_number = v_chapter_number,
			status = case when v_action = 'close' then 'closed' else status end,
			closed_paragraph_id = case when v_action = 'close' then p_paragraph_id else closed_paragraph_id end,
			closed_by = case when v_action = 'close' then p_author_id else closed_by end,
			closed_at = case when v_action = 'close' then now() else closed_at end,
			updated_at = now()
		where id = v_thread.id;

		-- Catat bonus untuk cerita kolaborasi (solo gratis & tanpa perpindahan tinta).
		if v_mode = 'collab' and p_round_id is not null then
			if v_thread.kind = 'plot_hole' and v_action = 'close' then
				insert into public.thread_bonuses (
					story_id, round_id, paragraph_id, thread_id, recipient_id, kind, amount, stale_count, status
				)
				values (
					p_story_id, p_round_id, p_paragraph_id, v_thread.id, p_author_id,
					'close_plot_hole', v_eco.plot_hole_close_bonus, v_stale, 'pending'
				)
				on conflict (round_id, thread_id, recipient_id, kind) do nothing;
			else
				if v_cross_chapter then
					v_bonus_kind := 'touch_cross_chapter';
					v_bonus_amount := v_cfg.bonus_touch_cross_chapter;
				elsif v_stale >= v_cfg.stale_threshold then
					v_bonus_kind := 'touch_stale';
					v_bonus_amount := v_cfg.bonus_touch_stale;
				else
					v_bonus_kind := 'touch_normal';
					v_bonus_amount := v_cfg.bonus_touch_normal;
				end if;

				insert into public.thread_bonuses (
					story_id, round_id, paragraph_id, thread_id, recipient_id, kind, amount, stale_count, status
				)
				values (
					p_story_id, p_round_id, p_paragraph_id, v_thread.id, p_author_id,
					v_bonus_kind, v_bonus_amount, v_stale, 'pending'
				)
				on conflict (round_id, thread_id, recipient_id, kind) do nothing;

				if v_action = 'close' then
					insert into public.thread_bonuses (
						story_id, round_id, paragraph_id, thread_id, recipient_id, kind, amount, stale_count, status
					)
					values (
						p_story_id, p_round_id, p_paragraph_id, v_thread.id, p_author_id,
						'close', v_cfg.bonus_close, v_stale, 'pending'
					)
					on conflict (round_id, thread_id, recipient_id, kind) do nothing;
				end if;
			end if;

			-- Pengusul dapat +10 saat thread usulannya PERTAMA kali diambil orang lain.
			if v_thread.proposer_id is not null
				and v_thread.proposer_id <> p_author_id
				and v_thread.proposer_rewarded_at is null then
				update public.threads
				set proposer_rewarded_at = now()
				where id = v_thread.id;

				insert into public.thread_bonuses (
					story_id, round_id, paragraph_id, thread_id, recipient_id, kind, amount, stale_count, status
				)
				values (
					p_story_id, p_round_id, p_paragraph_id, v_thread.id, v_thread.proposer_id,
					'proposer_reward', v_cfg.bonus_proposer, v_stale, 'pending'
				)
				on conflict (round_id, thread_id, recipient_id, kind) do nothing;
			end if;
		end if;
	end loop;

	-- 2. Frasa yang ditandai penulis sebagai thread baru (gratis, langsung resmi saat masuk narasi).
	for v_item in select value from jsonb_array_elements(p_claims) loop
		v_kind := v_item ->> 'kind';
		if v_kind <> 'open' then
			continue;
		end if;

		insert into public.threads (
			story_id, name, kind, status, source, opened_by, proposer_id,
			opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
			origin_start, origin_end, origin_quote,
			last_paragraph_id, last_paragraph_idx, last_chapter_number,
			proposed_at_paragraph_count, support_count, promoted_at
		)
		values (
			p_story_id,
			v_item ->> 'name',
			'normal',
			'open',
			'author',
			p_author_id,
			null,
			p_paragraph_id,
			v_para_idx,
			v_chapter_number,
			(v_item ->> 'start')::integer,
			(v_item ->> 'end')::integer,
			v_item ->> 'phrase',
			p_paragraph_id,
			v_para_idx,
			v_chapter_number,
			v_para_idx,
			0,
			now()
		)
		returning id into v_new_thread_id;

		insert into public.thread_mentions (thread_id, paragraph_id, start_offset, end_offset, action)
		values (
			v_new_thread_id, p_paragraph_id,
			(v_item ->> 'start')::integer, (v_item ->> 'end')::integer, 'open'
		)
		on conflict (thread_id, paragraph_id) do nothing;
	end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perbarui hook_pay_ink (dari versi terbaru 20261230100650_ink_ledger):
--   - Tambah label untuk bonus close_plot_hole (+40).
-- ---------------------------------------------------------------------------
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

	-- 3. Bonus thread yang dicatat hook_apply_threads (touch, close, close_plot_hole, proposer_reward).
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
			when 'close_plot_hole' then 'Menambal luka kontinuitas: ' || v_bonus.thread_name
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
-- Perbarui dev_reset_sample (dari 20261230100650_ink_ledger) agar juga
-- membersihkan seluruh data Continuity Cop (objections, objection_evidences,
-- objection_rulings) dan pembaca bantu skenario dev (senja_pembaca).
-- ---------------------------------------------------------------------------
create or replace function public.dev_reset_sample()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_test uuid[];
	v_helper uuid;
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

	select u.id into v_helper
	from auth.users u
	where u.email = 'senja_pembaca@naratia.test'
		and coalesce((u.raw_app_meta_data ->> 'dev_helper')::boolean, false) is true;

	delete from public.objection_rulings r
	where r.user_id = any (v_test) or (v_helper is not null and r.user_id = v_helper);
	delete from public.objections o
	where o.reporter_id = any (v_test) or (v_helper is not null and o.reporter_id = v_helper);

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
	delete from private.rate_limits l
	where l.user_id = any (v_test) or (v_helper is not null and l.user_id = v_helper);
	delete from private.read_budgets b
	where b.user_id = any (v_test) or (v_helper is not null and b.user_id = v_helper);

	-- Reset ledger & batas harian khusus akun uji (dikunci flag sesi lokal).
	perform private.lock_ink_users(
		case when v_helper is not null then array_append(v_test, v_helper) else v_test end
	);
	perform set_config('naratia.dev_ledger_reset', 'on', true);
	delete from public.ledger l
	where l.user_id = any (v_test) or (v_helper is not null and l.user_id = v_helper);
	delete from public.daily_progress dp
	where dp.user_id = any (v_test) or (v_helper is not null and dp.user_id = v_helper);

	if v_helper is not null then
		delete from auth.users where id = v_helper;
	end if;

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
-- /dev: Skenario WP-09 · Continuity Cop untuk 3 poin "Cek di aplikasi":
--   - 'valid'   : Langkah 5-6 prototipe (Seruni vs Sekar), keberatan sah +25, saldo kamu_uji = 120.
--   - 'invalid' : Keberatan tidak sah atas Kandidat A + pembelaan lentera -> taruhan 10 ke lentera.
--   - 'dispute' : Keberatan tanpa putusan -> Kandidat B menang jadi ¶7 dengan sengketa (+1 putusan
--                 dari senja_pembaca, siap diputus 1 klik oleh lentera jadi luka kontinuitas).
-- Skenario prototipe WP-08 (dev_run_prototype_scenario -> 105) tidak disentuh.
-- ---------------------------------------------------------------------------
create or replace function public.dev_run_continuity_scenario(p_case text)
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
	v_helper uuid;
	v_story uuid;
	v_round uuid;
	v_cand_a uuid;
	v_cand_b uuid;
	v_cand_c uuid;
	v_p1 record;
	v_p2 record;
	v_p3 record;
	v_p4 record;
	v_t1 uuid;
	v_obj_id uuid;
	v_reads jsonb;
	v_start integer;
	v_end integer;
	v_kamu_bal integer;
	v_lentera_bal integer;
	v_entries jsonb;
	c_sample constant text := 'Raka membawa syal itu pulang dan meletakkannya di meja, tepat di samping kunci kuningan yang belum juga menemukan pintunya. Lama ia memandangi keduanya. Lalu ia teringat lubang kunci yang baru dan mengilap di pintu ruang lampu. Ia belum pernah mencoba kunci itu di sana. Malam itu ia menunggu sampai seluruh pulau gelap, lalu menaiki tangga menara dengan kunci di tangan dan jantung yang berdegup terlalu keras untuk orang yang mengaku tidak percaya hantu.';
begin
	if not coalesce((select f.value from private.app_flags f where f.key = 'dev_tools'), false) then
		raise exception 'dev_tools_disabled' using errcode = '42501';
	end if;
	if coalesce((auth.jwt() -> 'app_metadata' ->> 'test_account')::boolean, false) is not true then
		raise exception 'test_account_required' using errcode = '42501';
	end if;
	if p_case is null or p_case not in ('valid', 'invalid', 'dispute') then
		raise exception 'invalid_scenario' using errcode = '22023';
	end if;

	perform public.dev_reset_sample();

	select id into v_kamu from public.profiles where username = 'kamu_uji';
	select id into v_lentera from public.profiles where username = 'lentera';
	select id into v_ombak from public.profiles where username = 'ombak';

	select s.id into v_story from public.stories s where s.slug = 'mercusuar-pulau-garam';
	select r.id into v_round from public.rounds r where r.story_id = v_story and r.status = 'open';
	select c.id into v_cand_a from public.candidates c where c.round_id = v_round order by c.created_at, c.id limit 1;
	select c.id into v_cand_b from public.candidates c where c.round_id = v_round order by c.created_at, c.id offset 1 limit 1;
	select p.id, p.body into v_p1 from public.paragraphs p where p.story_id = v_story and p.idx = 1;
	select p.id, p.body into v_p2 from public.paragraphs p where p.story_id = v_story and p.idx = 2;
	select p.id, p.body into v_p3 from public.paragraphs p where p.story_id = v_story and p.idx = 3;
	select p.id, p.body into v_p4 from public.paragraphs p where p.story_id = v_story and p.idx = 4;
	select t.id into v_t1 from public.threads t where t.story_id = v_story and t.name = 'Kunci kuningan' limit 1;

	select jsonb_agg(jsonb_build_object('paragraph_id', p.id, 'dwell_ms', 12000) order by p.idx)
	into v_reads
	from public.paragraphs p
	where p.story_id = v_story;

	begin
		if p_case = 'valid' then
			-- Langkah 5-6 prototipe (Seruni vs Sekar): saldo akhir kamu_uji persis 120!
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_kamu, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			perform public.record_reads(v_reads);

			select f.start_offset, f.end_offset into v_start, v_end
			from private.utf16_find(
				v_p1.body,
				'Penjaga mercusuar sudah tiga minggu hilang, dan satu-satunya yang ia tinggalkan di meja hanyalah sebuah kunci kuningan yang dingin, seperti baru diangkat dari laut.'
			) f
			limit 1;
			perform public.save_card(v_p1.id, v_start, v_end);

			select f.start_offset, f.end_offset into v_start, v_end
			from private.utf16_find(
				v_p3.body,
				'Ibu pemilik warung kemudian bercerita bahwa Sekar adalah putri tunggal sang penjaga, dan ia meninggalkan pulau sepuluh tahun lalu.'
			) f
			limit 1;
			v_obj_id := public.file_objection(
				v_cand_b,
				'nama_tokoh',
				'Putri tunggal sang penjaga di ¶3 bernama Sekar, bukan Seruni.',
				jsonb_build_array(jsonb_build_object('paragraph_id', v_p3.id, 'start', v_start, 'end', v_end))
			);

			perform public.cast_vote(v_round, v_cand_a);
			v_cand_c := public.submit_candidate(
				v_round,
				c_sample,
				jsonb_build_object('durationMs', 180000, 'revisions', 2),
				jsonb_build_array(jsonb_build_object('kind', 'claim', 'thread_id', v_t1, 'action', 'touch'))
			);

			-- lentera membaca, memutus keberatan sah, dan memilih Kandidat C.
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_lentera, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			perform public.record_reads(v_reads);
			perform public.rule_objection(v_obj_id, 'valid');
			perform public.cast_vote(v_round, v_cand_c);

			-- ombak membaca dan memilih Kandidat C.
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_ombak, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			perform public.record_reads(v_reads);
			perform public.cast_vote(v_round, v_cand_c);

			update public.rounds set closes_at = least(closes_at, now()) where id = v_round;
			perform private.close_round(v_round);

		elsif p_case = 'invalid' then
			-- Keberatan tidak sah atas Kandidat A (lentera) + pembelaan kartu tandingan -> taruhan 10 ke lentera.
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_kamu, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			perform public.record_reads(v_reads);

			select f.start_offset, f.end_offset into v_start, v_end
			from private.utf16_find(
				v_p2.body,
				'Mereka hanya bilang lampu mercusuar masih menyala setiap Kamis malam, padahal tidak ada seorang pun yang naik ke atas.'
			) f
			limit 1;
			v_obj_id := public.file_objection(
				v_cand_a,
				'waktu_tidak_cocok',
				'Kandidat A menyinggung minyak tanah padahal warga bilang tidak ada yang naik ke menara.',
				jsonb_build_array(jsonb_build_object('paragraph_id', v_p2.id, 'start', v_start, 'end', v_end))
			);

			-- lentera membela diri dengan kartu tandingan dari ¶4.
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_lentera, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			select f.start_offset, f.end_offset into v_start, v_end
			from private.utf16_find(
				v_p4.body,
				'Tepat tengah malam, lampu di puncak menyala sendiri, berputar pelan, lalu padam lagi.'
			) f
			limit 1;
			perform public.defend_objection(
				v_obj_id,
				jsonb_build_array(jsonb_build_object('paragraph_id', v_p4.id, 'start', v_start, 'end', v_end)),
				'Justru di ¶4 lampu menyala setiap Kamis, jadi Raka curiga ada orang yang menyalakannya.'
			);

			-- ombak menilai keberatan tidak sah dan memilih Kandidat A.
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_ombak, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			perform public.record_reads(v_reads);
			perform public.rule_objection(v_obj_id, 'invalid');
			perform public.cast_vote(v_round, v_cand_a);

			update public.rounds set closes_at = least(closes_at, now()) where id = v_round;
			perform private.close_round(v_round);

		elsif p_case = 'dispute' then
			-- Keberatan tanpa putusan -> Kandidat B menang jadi ¶7 dengan status sengketa.
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_kamu, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			perform public.record_reads(v_reads);

			select f.start_offset, f.end_offset into v_start, v_end
			from private.utf16_find(
				v_p3.body,
				'Ibu pemilik warung kemudian bercerita bahwa Sekar adalah putri tunggal sang penjaga, dan ia meninggalkan pulau sepuluh tahun lalu.'
			) f
			limit 1;
			v_obj_id := public.file_objection(
				v_cand_b,
				'nama_tokoh',
				'Putri tunggal sang penjaga di ¶3 bernama Sekar, bukan Seruni.',
				jsonb_build_array(jsonb_build_object('paragraph_id', v_p3.id, 'start', v_start, 'end', v_end))
			);

			-- lentera memilih Kandidat B tanpa memutus keberatannya.
			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_lentera, 'app_metadata', json_build_object('test_account', true))::text,
				true
			);
			perform public.record_reads(v_reads);
			perform public.cast_vote(v_round, v_cand_b);

			-- Tutup ronde: keberatan jadi sengketa dan menempel di ¶7.
			update public.rounds set closes_at = least(closes_at, now()) where id = v_round;
			perform private.close_round(v_round);

			-- Pembaca bantu non-test (senja_pembaca) memberi 1 putusan sah supaya
			-- tinggal 1 klik sebagai lentera di halaman cerita untuk memicu luka kontinuitas!
			v_helper := gen_random_uuid();
			insert into auth.users (
				instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
				raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
				confirmation_token, email_change, email_change_token_new, recovery_token
			) values (
				'00000000-0000-0000-0000-000000000000', v_helper, 'authenticated', 'authenticated',
				'senja_pembaca@naratia.test', '', now(),
				'{"provider":"email","providers":["email"],"test_account":false,"dev_helper":true}'::jsonb,
				'{}'::jsonb, now(), now(), '', '', '', ''
			);
			insert into public.profiles (id, username) values (v_helper, 'senja_pembaca');

			perform set_config(
				'request.jwt.claims',
				json_build_object('sub', v_helper, 'app_metadata', json_build_object('test_account', false))::text,
				true
			);
			perform public.rule_objection(v_obj_id, 'valid');
		end if;
	exception when others then
		perform set_config('request.jwt.claims', coalesce(v_orig_claims, ''), true);
		raise;
	end;

	perform set_config('request.jwt.claims', coalesce(v_orig_claims, ''), true);

	select l.balance_after into v_kamu_bal
	from public.ledger l where l.user_id = v_kamu order by l.id desc limit 1;
	select l.balance_after into v_lentera_bal
	from public.ledger l where l.user_id = v_lentera order by l.id desc limit 1;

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
	where l.user_id = case when p_case = 'invalid' then v_lentera else v_kamu end;

	return jsonb_build_object(
		'case', p_case,
		'storySlug', 'mercusuar-pulau-garam',
		'roundId', v_round,
		'objectionId', v_obj_id,
		'balance', v_kamu_bal,
		'authorBalance', v_lentera_bal,
		'entries', v_entries
	);
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak akses fungsi baru & yang diperbarui.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;

revoke execute on function
	public.file_objection(uuid, text, text, jsonb),
	public.defend_objection(uuid, jsonb, text),
	public.rule_objection(uuid, text),
	public.dev_reset_sample(),
	public.dev_run_continuity_scenario(text)
	from public, anon, authenticated;

grant execute on function
	public.file_objection(uuid, text, text, jsonb),
	public.defend_objection(uuid, jsonb, text),
	public.rule_objection(uuid, text),
	public.dev_reset_sample(),
	public.dev_run_continuity_scenario(text)
	to authenticated;
