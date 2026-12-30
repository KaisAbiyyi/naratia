CREATE TABLE "chapter_votes" (
	"chapter_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"choice" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chapter_votes_pkey" PRIMARY KEY("chapter_id","voter_id"),
	CONSTRAINT "chapter_votes_choice_check" CHECK ("chapter_votes"."choice" in ('continue', 'end'))
);
--> statement-breakpoint
ALTER TABLE "chapter_votes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"story_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"story_slug" text NOT NULL,
	"story_title" text NOT NULL,
	"round_number" integer NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_kind_check" CHECK ("notifications"."kind" in ('round_won', 'round_closing_soon'))
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chapters" ADD COLUMN "voting_closes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chapters" ADD COLUMN "next_holder_id" uuid;--> statement-breakpoint
ALTER TABLE "chapters" ADD COLUMN "voting_outcome" text;--> statement-breakpoint
ALTER TABLE "chapters" ADD COLUMN "continue_votes" integer;--> statement-breakpoint
ALTER TABLE "chapters" ADD COLUMN "end_votes" integer;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "holder_configured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "closing_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chapter_votes" ADD CONSTRAINT "chapter_votes_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_votes" ADD CONSTRAINT "chapter_votes_voter_id_profiles_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chapter_votes_voter_idx" ON "chapter_votes" USING btree ("voter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_unique_event_key" ON "notifications" USING btree ("user_id","kind","round_id");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_user_unread_idx" ON "notifications" USING btree ("user_id") WHERE "notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_story_idx" ON "notifications" USING btree ("story_id");--> statement-breakpoint
CREATE INDEX "notifications_round_idx" ON "notifications" USING btree ("round_id");--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_next_holder_id_profiles_id_fk" FOREIGN KEY ("next_holder_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chapters_voting_closes_idx" ON "chapters" USING btree ("voting_closes_at") WHERE "chapters"."status" = 'voting';--> statement-breakpoint
CREATE INDEX "paragraphs_story_author_idx" ON "paragraphs" USING btree ("story_id","author_id");--> statement-breakpoint
CREATE INDEX "rounds_open_closing_notif_idx" ON "rounds" USING btree ("closes_at") WHERE "rounds"."status" = 'open' and "rounds"."closing_notified_at" is null and "rounds"."pick_until" is null;--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_voting_outcome_check" CHECK ("chapters"."voting_outcome" is null or "chapters"."voting_outcome" in ('continue', 'end'));--> statement-breakpoint
CREATE POLICY "chapter_votes_select_own" ON "chapter_votes" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("chapter_votes"."voter_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "notifications_select_own" ON "notifications" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_id" = (select auth.uid()));


-- ---------------------------------------------------------------------------
-- WP-05 · Pemegang estafet, bab cerita kolaborasi & notifikasi dalam aplikasi.
-- Bagian 1 (di atas) dihasilkan Drizzle; bagian 2 (di bawah) aturan game & hak.
-- ---------------------------------------------------------------------------

revoke insert, update, delete, truncate on public.chapter_votes, public.notifications
	from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Angka konfigurasi WP-05 di satu tempat (private.round_config).
-- ---------------------------------------------------------------------------
alter table private.round_config
	add column min_paragraphs_for_constraint integer not null default 3
		check (min_paragraphs_for_constraint >= 1),
	add column chapter_vote_duration interval not null default '24 hours',
	add column closing_notice_kilat interval not null default '15 minutes',
	add column closing_notice_default interval not null default '1 hour';

-- Bab yang sudah dalam status voting sebelum migrasi ini (mis. Pasar Malam Terakhir).
update public.chapters c
set
	voting_closes_at = now() + (select cfg.chapter_vote_duration from private.round_config cfg),
	next_holder_id = (
		select p.author_id from public.paragraphs p
		where p.chapter_id = c.id
		order by p.idx desc
		limit 1
	)
where c.status = 'voting' and c.voting_closes_at is null;

-- ---------------------------------------------------------------------------
-- Penghitung notifikasi belum dibaca per pengguna, supaya badge AppBar O(1)
-- dan tidak memindai riwayat tabel notifications. Dijaga trigger statement-level.
-- ---------------------------------------------------------------------------
create table private.notification_counters (
	user_id uuid primary key references public.profiles (id) on delete cascade,
	unread_count integer not null default 0 check (unread_count >= 0)
);
alter table private.notification_counters enable row level security;
revoke all on private.notification_counters from public, anon, authenticated;

create or replace function private.count_notifications_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	insert into private.notification_counters as c (user_id, unread_count)
	select n.user_id, count(*)::integer
	from new_rows n
	where n.read_at is null
	group by n.user_id
	order by n.user_id -- urutan kunci tetap, menghindari deadlock
	on conflict (user_id) do update
		set unread_count = c.unread_count + excluded.unread_count;
	return null;
end;
$$;

create or replace function private.count_notifications_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	with delta as (
		select
			n.user_id,
			sum(
				case
					when o.read_at is null and n.read_at is not null then -1
					when o.read_at is not null and n.read_at is null then 1
					else 0
				end
			)::integer as diff
		from new_rows n
		join old_rows o on o.id = n.id
		group by n.user_id
	)
	update private.notification_counters c
	set unread_count = greatest(0, c.unread_count + d.diff)
	from delta d
	where c.user_id = d.user_id and d.diff <> 0;
	return null;
end;
$$;

create or replace function private.count_notifications_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	update private.notification_counters c
	set unread_count = greatest(0, c.unread_count - d.n)
	from (
		select o.user_id, count(*)::integer as n
		from old_rows o
		where o.read_at is null
		group by o.user_id
	) d
	where c.user_id = d.user_id;
	return null;
end;
$$;

create trigger notifications_count_insert
	after insert on public.notifications
	referencing new table as new_rows
	for each statement execute function private.count_notifications_inserted();

create trigger notifications_count_update
	after update on public.notifications
	referencing old table as old_rows new table as new_rows
	for each statement execute function private.count_notifications_updated();

create trigger notifications_count_delete
	after delete on public.notifications
	referencing old table as old_rows
	for each statement execute function private.count_notifications_deleted();

-- ---------------------------------------------------------------------------
-- Hak pemegang estafet: mengatur durasi & constraint ronde berikutnya 1x saja,
-- hanya sebelum ada kandidat masuk. Constraint butuh >= 3 paragraf di cerita
-- ini (diperiksa dengan LIMIT 3 pada paragraphs_story_author_idx, jadi O(1)).
-- ---------------------------------------------------------------------------
create or replace function public.configure_round(
	p_round_id uuid,
	p_preset text,
	p_constraint_key text default null
)
returns public.rounds
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_cfg private.round_config;
	v_round public.rounds;
	v_mode text;
	v_story_status text;
	v_constraint text := nullif(btrim(coalesce(p_constraint_key, '')), '');
	v_now timestamptz;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;
	if p_preset is null or p_preset not in ('kilat', 'normal', 'panjang') then
		raise exception 'invalid_preset' using errcode = '22023';
	end if;
	-- Daftar sama dengan src/lib/game/constraints.ts.
	if v_constraint is not null and v_constraint not in (
		'tanpa_dialog', 'pov_lain', 'maks_satu_tokoh_baru', 'kilas_balik', 'tanpa_tiba_tiba'
	) then
		raise exception 'invalid_constraint' using errcode = '22023';
	end if;

	select * into v_cfg from private.round_config;

	select * into v_round from public.rounds r where r.id = p_round_id for update;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	select s.mode, s.status into v_mode, v_story_status
	from public.stories s where s.id = v_round.story_id;
	if v_mode <> 'collab' then
		raise exception 'not_collab' using errcode = 'P0001';
	end if;
	v_now := clock_timestamp();
	if v_round.status <> 'open' or v_story_status <> 'active'
		or v_round.pick_until is not null or v_round.closes_at <= v_now then
		raise exception 'round_closed' using errcode = 'P0001';
	end if;
	if v_round.holder_id is distinct from v_uid then
		raise exception 'not_holder' using errcode = '42501';
	end if;
	if v_round.holder_configured_at is not null then
		raise exception 'round_already_configured' using errcode = 'P0001';
	end if;
	if v_round.candidate_count > 0 or exists (
		select 1 from public.candidates c
		where c.round_id = p_round_id and c.status = 'active'
	) then
		raise exception 'round_has_candidates' using errcode = 'P0001';
	end if;

	if v_constraint is not null then
		if (select count(*) from (
			select 1 from public.paragraphs p
			where p.story_id = v_round.story_id and p.author_id = v_uid
			limit v_cfg.min_paragraphs_for_constraint
		) x) < v_cfg.min_paragraphs_for_constraint then
			raise exception 'constraint_locked' using errcode = '42501';
		end if;
	end if;

	perform private.hit_rate_limit('configure_round', 20, interval '1 hour');

	update public.rounds
	set
		preset = p_preset,
		constraint_key = v_constraint,
		closes_at = v_now + private.round_duration(p_preset),
		holder_configured_at = v_now,
		closing_notified_at = null
	where id = p_round_id
	returning * into v_round;

	return v_round;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bab cerita kolaborasi: saat isi bab >= chapter_size, bab masuk status voting
-- (24 jam). Termasuk kalau chapter_size diperkecil di bawah isi bab sekarang:
-- bab masuk voting begitu paragraf berikutnya diterima.
-- ---------------------------------------------------------------------------
create or replace function private.hook_paragraph_appended(
	p_story_id uuid,
	p_chapter_id uuid,
	p_paragraph_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.round_config;
	v_story public.stories;
	v_author uuid;
	v_in_chapter integer;
begin
	select * into v_story from public.stories s where s.id = p_story_id;
	if not found or v_story.mode <> 'collab' or v_story.status <> 'active' then
		return;
	end if;

	select count(*)::integer into v_in_chapter
	from public.paragraphs p
	where p.chapter_id = p_chapter_id;

	if v_in_chapter >= v_story.chapter_size then
		select * into v_cfg from private.round_config;
		select p.author_id into v_author from public.paragraphs p where p.id = p_paragraph_id;
		update public.chapters c
		set
			status = 'voting',
			voting_closes_at = now() + v_cfg.chapter_vote_duration,
			next_holder_id = v_author
		where c.id = p_chapter_id and c.status = 'open';
	end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pembaruan finish_round: memakai bab 'open' terakhir, mencatat notifikasi
-- menang ronde (idempoten), dan TIDAK membuka ronde baru selama bab sedang voting.
-- Signature sama persis dengan WP-04.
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
begin
	update public.candidates
	set status = case when id = p_winner then 'won' else 'lost' end
	where round_id = p_round.id and status = 'active';

	update public.rounds
	set status = 'closed', winner_candidate_id = p_winner, pick_until = null
	where id = p_round.id;

	if p_winner is null then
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
-- Voting akhir bab: lanjut atau tamat.
-- Kunci FOR SHARE di cast_chapter_vote dan FOR UPDATE di close_chapter_vote:
-- pemilih tidak saling tunggu, penutupan menunggu semua suara yang berjalan.
-- ---------------------------------------------------------------------------
create or replace function public.cast_chapter_vote(p_chapter_id uuid, p_choice text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_chapter public.chapters;
	v_mode text;
	v_story_status text;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;
	if p_choice is null or p_choice not in ('continue', 'end') then
		raise exception 'invalid_chapter_choice' using errcode = '22023';
	end if;

	select * into v_chapter from public.chapters c where c.id = p_chapter_id for share;
	if not found then
		raise exception 'chapter_not_found' using errcode = 'P0002';
	end if;
	select s.mode, s.status into v_mode, v_story_status
	from public.stories s where s.id = v_chapter.story_id;
	if v_mode <> 'collab' then
		raise exception 'not_collab' using errcode = 'P0001';
	end if;
	if v_chapter.status <> 'voting' or v_story_status <> 'active'
		or (v_chapter.voting_closes_at is not null and v_chapter.voting_closes_at <= clock_timestamp()) then
		raise exception 'chapter_vote_closed' using errcode = 'P0001';
	end if;

	-- Hanya pengguna yang sudah membaca seluruh paragraf cerita ini yang boleh memilih.
	perform private.assert_read_gate(v_chapter.story_id, v_uid);
	perform private.hit_rate_limit('cast_chapter_vote', 30, interval '1 hour');

	begin
		insert into public.chapter_votes (chapter_id, voter_id, choice)
		values (p_chapter_id, v_uid, p_choice);
	exception when unique_violation then
		raise exception 'already_voted_chapter' using errcode = '23505';
	end;
end;
$$;

create or replace function private.close_chapter_vote(p_chapter_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
	v_chapter public.chapters;
	v_story public.stories;
	v_continue integer;
	v_end integer;
	v_holder uuid;
	v_next_round integer;
begin
	select * into v_chapter from public.chapters c where c.id = p_chapter_id for update;
	if not found then
		raise exception 'chapter_not_found' using errcode = 'P0002';
	end if;
	if v_chapter.status <> 'voting' then
		return 'already_closed';
	end if;
	if v_chapter.voting_closes_at is null or v_chapter.voting_closes_at > now() then
		return 'not_due';
	end if;

	select * into v_story from public.stories s where s.id = v_chapter.story_id for update;

	select
		count(*) filter (where v.choice = 'continue')::integer,
		count(*) filter (where v.choice = 'end')::integer
	into v_continue, v_end
	from public.chapter_votes v
	where v.chapter_id = p_chapter_id;

	-- Tamat hanya menang kalau suaranya lebih banyak. Seri atau kosong berarti lanjut.
	if v_end > v_continue then
		update public.chapters
		set
			status = 'closed',
			voting_outcome = 'end',
			continue_votes = v_continue,
			end_votes = v_end
		where id = p_chapter_id;

		update public.stories
		set status = 'ended', updated_at = now()
		where id = v_chapter.story_id and status = 'active';

		return 'ended';
	end if;

	update public.chapters
	set
		status = 'closed',
		voting_outcome = 'continue',
		continue_votes = v_continue,
		end_votes = v_end
	where id = p_chapter_id;

	insert into public.chapters (story_id, number)
	values (v_chapter.story_id, v_chapter.number + 1);

	-- Hak estafet pemenang terakhir berlaku di ronde pertama bab baru.
	v_holder := coalesce(
		v_chapter.next_holder_id,
		(
			select p.author_id from public.paragraphs p
			where p.story_id = v_chapter.story_id
			order by p.idx desc
			limit 1
		)
	);
	select coalesce(max(r.number), 0) + 1 into v_next_round
	from public.rounds r
	where r.story_id = v_chapter.story_id;

	if v_story.status = 'active' then
		insert into public.rounds (story_id, number, holder_id, preset, closes_at)
		values (
			v_chapter.story_id, v_next_round, v_holder, 'normal',
			now() + private.round_duration('normal')
		);
		update public.stories set updated_at = now() where id = v_chapter.story_id;
	end if;

	return 'continued';
end;
$$;

-- Penutupan malas saat halaman dibuka. Aman untuk tamu: tidak bisa menutup lebih awal.
create or replace function public.close_chapter_vote(p_chapter_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_chapter public.chapters;
begin
	select * into v_chapter from public.chapters c where c.id = p_chapter_id;
	if not found then
		raise exception 'chapter_not_found' using errcode = 'P0002';
	end if;
	if v_chapter.status <> 'voting' then
		return 'already_closed';
	end if;
	if v_chapter.voting_closes_at is null or v_chapter.voting_closes_at > now() then
		return 'not_due';
	end if;
	return private.close_chapter_vote(p_chapter_id);
end;
$$;

create or replace function private.try_close_chapter_vote(p_chapter_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
begin
	return private.close_chapter_vote(p_chapter_id);
exception when others then
	raise warning 'close_chapter_vote % gagal: %', p_chapter_id, sqlerrm;
	return 'error';
end;
$$;

create or replace function private.close_due_chapter_votes()
returns integer
language sql
security definer
set search_path = ''
as $$
	select count(private.try_close_chapter_vote(due.id))::integer
	from (
		select c.id from public.chapters c
		where c.status = 'voting' and c.voting_closes_at is not null and c.voting_closes_at <= now()
		order by c.voting_closes_at
		limit 200
		for update skip locked
	) due;
$$;

-- ---------------------------------------------------------------------------
-- Notifikasi "ronde hampir ditutup": berbasis himpunan, sekali per ronde.
-- 1 jam sebelum tutup (15 menit untuk Kilat), ke penulis di cerita itu yang belum memilih.
-- ---------------------------------------------------------------------------
create or replace function private.notify_closing_rounds()
returns integer
language sql
security definer
set search_path = ''
as $$
	with cfg as (
		select closing_notice_kilat, closing_notice_default
		from private.round_config
	),
	picked as (
		select r.id
		from public.rounds r
		cross join cfg
		where r.status = 'open'
			and r.pick_until is null
			and r.closing_notified_at is null
			and r.closes_at > now()
			and r.closes_at <= now() + (
				case when r.preset = 'kilat' then cfg.closing_notice_kilat else cfg.closing_notice_default end
			)
		order by r.closes_at
		limit 200
		for update of r skip locked
	),
	marked as (
		update public.rounds r
		set closing_notified_at = now()
		from picked p
		where r.id = p.id
		returning r.id, r.story_id, r.number
	),
	inserted as (
		insert into public.notifications (
			user_id, kind, story_id, round_id, story_slug, story_title, round_number
		)
		select distinct
			pa.author_id, 'round_closing_soon', m.story_id, m.id, s.slug, s.title, m.number
		from marked m
		join public.stories s on s.id = m.story_id and s.status = 'active'
		join public.paragraphs pa on pa.story_id = m.story_id
		where not exists (
			select 1 from public.votes v
			where v.round_id = m.id and v.voter_id = pa.author_id
		)
		on conflict (user_id, kind, round_id) do nothing
		returning id
	)
	select count(*)::integer from inserted;
$$;

-- ---------------------------------------------------------------------------
-- Baca jumlah notifikasi belum dibaca (O(1)) & tandai dibaca.
-- ---------------------------------------------------------------------------
create or replace function public.unread_notification_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(
		(select c.unread_count from private.notification_counters c where c.user_id = auth.uid()),
		0
	);
$$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_updated integer;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if p_ids is not null and coalesce(cardinality(p_ids), 0) > 100 then
		raise exception 'invalid_batch' using errcode = '22023';
	end if;

	perform private.hit_rate_limit('mark_notifications_read', 60, interval '1 minute');

	if p_ids is null then
		update public.notifications n
		set read_at = now()
		where n.user_id = v_uid and n.read_at is null;
	else
		update public.notifications n
		set read_at = now()
		where n.user_id = v_uid and n.id = any (p_ids) and n.read_at is null;
	end if;

	get diagnostics v_updated = row_count;
	return v_updated;
end;
$$;

-- ---------------------------------------------------------------------------
-- Alat /dev WP-05: hanya untuk akun uji dan cerita contoh (flag dev_tools aktif).
-- ---------------------------------------------------------------------------
create or replace function private.require_dev_sample_story(p_story_id uuid)
returns public.stories
language plpgsql
set search_path = ''
as $$
declare
	v_story public.stories;
begin
	if not coalesce((select f.value from private.app_flags f where f.key = 'dev_tools'), false) then
		raise exception 'dev_tools_disabled' using errcode = '42501';
	end if;
	if coalesce((auth.jwt() -> 'app_metadata' ->> 'test_account')::boolean, false) is not true then
		raise exception 'test_account_required' using errcode = '42501';
	end if;

	select s.* into v_story
	from public.stories s
	where s.id = p_story_id
		and s.slug in ('mercusuar-pulau-garam', 'pasar-malam-terakhir', 'kota-yang-lupa-hujan');
	if not found then
		raise exception 'story_not_allowed' using errcode = '42501';
	end if;
	return v_story;
end;
$$;

create or replace function public.dev_set_chapter_size(p_story_id uuid, p_size integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
	if p_size is null or p_size not in (5, 20) then
		raise exception 'invalid_chapter_size' using errcode = '22023';
	end if;
	perform private.require_dev_sample_story(p_story_id);

	update public.stories
	set chapter_size = p_size
	where id = p_story_id;

	return p_size;
end;
$$;

create or replace function public.dev_close_chapter_vote(p_story_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_chapter uuid;
begin
	perform private.require_dev_sample_story(p_story_id);

	select c.id into v_chapter
	from public.chapters c
	where c.story_id = p_story_id and c.status = 'voting'
	order by c.number desc
	limit 1
	for update;
	if not found then
		raise exception 'chapter_vote_not_found' using errcode = 'P0002';
	end if;

	update public.chapters
	set voting_closes_at = least(coalesce(voting_closes_at, now()), now())
	where id = v_chapter;

	return private.close_chapter_vote(v_chapter);
end;
$$;

-- ---------------------------------------------------------------------------
-- Perbarui seed_sample & dev_reset_sample supaya voting bab Pasar Malam Terakhir
-- punya tenggat & next_holder_id, dan reset membersihkan notifikasi akun uji.
-- ---------------------------------------------------------------------------
create or replace function private.seed_sample()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_kamu uuid;
	v_lentera uuid;
	v_ombak uuid;
	v_story uuid;
	v_chapter uuid;
	v_round uuid;
	v_cand uuid;
	v_vote_dur interval;
begin
	select id into v_kamu from public.profiles where username = 'kamu_uji';
	select id into v_lentera from public.profiles where username = 'lentera';
	select id into v_ombak from public.profiles where username = 'ombak';
	if v_kamu is null or v_lentera is null or v_ombak is null then
		raise exception 'akun uji belum ada, jalankan private.seed_test_users dulu';
	end if;
	select chapter_vote_duration into v_vote_dur from private.round_config;

	-- Hanya cerita contoh yang dihapus. Cerita buatan pengguna tidak disentuh.
	delete from public.stories
	where slug in ('mercusuar-pulau-garam', 'pasar-malam-terakhir', 'kota-yang-lupa-hujan');

	-- 1. Mercusuar Pulau Garam: 6 paragraf dari prototipe, ronde 7 terbuka dengan 2 kandidat.
	insert into public.stories (slug, title, genre, mode, license, created_by, paragraph_count, updated_at)
	values ('mercusuar-pulau-garam', 'Mercusuar Pulau Garam', 'Misteri', 'collab', 'CC BY-NC-SA 4.0',
		v_ombak, 6, now() - interval '3 hours')
	returning id into v_story;

	insert into public.chapters (story_id, number) values (v_story, 1) returning id into v_chapter;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at) values
	(v_story, v_chapter, 1, v_ombak,
		'Raka tiba di Pulau Garam dengan kapal pos terakhir musim itu. Penjaga mercusuar sudah tiga minggu hilang, dan satu-satunya yang ia tinggalkan di meja hanyalah sebuah kunci kuningan yang dingin, seperti baru diangkat dari laut. Tidak ada satu pun pintu di rumah itu yang cocok dengan kunci tersebut.',
		now() - interval '6 days'),
	(v_story, v_chapter, 2, v_lentera,
		'Warga pulau tidak mau bicara banyak. Mereka hanya bilang lampu mercusuar masih menyala setiap Kamis malam, padahal tidak ada seorang pun yang naik ke atas. Raka mencatatnya di buku kecil, lalu menggarisbawahinya dua kali.',
		now() - interval '5 days'),
	(v_story, v_chapter, 3, v_ombak,
		'Di dapur, Raka menemukan foto lama: sang penjaga berdiri di samping seorang gadis kecil. Di baliknya tertulis dengan tinta pudar: Sekar, ulang tahun ketujuh. Ibu pemilik warung kemudian bercerita bahwa Sekar adalah putri tunggal sang penjaga, dan ia meninggalkan pulau sepuluh tahun lalu.',
		now() - interval '4 days'),
	(v_story, v_chapter, 4, v_lentera,
		'Kamis tiba, dan Raka menunggu di bawah menara sejak senja. Tepat tengah malam, lampu di puncak menyala sendiri, berputar pelan, lalu padam lagi. Ketika ia berlari ke tangga, pintu menuju ruang lampu ternyata terkunci dari dalam.',
		now() - interval '3 days'),
	(v_story, v_chapter, 5, v_ombak,
		'Pagi harinya ia memeriksa pintu itu. Lubang kuncinya baru dan mengilap, sangat berbeda dengan engselnya yang sudah berkarat. Di lantai depan pintu ada jejak pasir basah yang mengarah ke tebing utara.',
		now() - interval '2 days'),
	(v_story, v_chapter, 6, v_lentera,
		'Jejak itu berhenti di bibir tebing, tepat di atas batu-batu hitam yang dihantam ombak. Raka hampir berbalik ketika melihat sesuatu tersangkut di semak: sebuah syal merah yang masih basah. Di ujungnya, sebuah huruf S dijahit dengan benang putih.',
		now() - interval '1 day');

	insert into public.rounds (story_id, number, holder_id, preset, constraint_key, opens_at, closes_at, candidate_count)
	values (v_story, 7, v_lentera, 'normal', 'tanpa_dialog', now() - interval '3 hours',
		now() + interval '21 hours', 2)
	returning id into v_round;

	insert into public.candidates (round_id, author_id, body, created_at) values
	(v_round, v_lentera,
		'Raka memungut syal itu. Baunya asin, tapi ada bau lain yang ia kenal: minyak tanah, sama persis dengan bau di tangga mercusuar. Ia menatap menara dari bibir tebing dan untuk pertama kalinya bertanya-tanya apakah yang menyalakan lampu setiap Kamis bukan hantu, melainkan seseorang yang tidak ingin ditemukan.',
		now() - interval '2 hours'),
	(v_round, v_ombak,
		'Raka teringat cerita ibu pemilik warung tentang Seruni, putri tunggal sang penjaga yang pergi sepuluh tahun lalu. Huruf S di syal itu pasti miliknya. Ia melipat syal itu hati-hati, memasukkannya ke saku jaket, lalu bergegas kembali ke rumah penjaga untuk mencari petunjuk ke mana Seruni pergi.',
		now() - interval '1 hour');

	-- 2. Pasar Malam Terakhir: bab pertama selesai, pembaca sedang voting lanjut/tamat.
	insert into public.stories (slug, title, genre, mode, license, created_by, chapter_size, paragraph_count, updated_at)
	values ('pasar-malam-terakhir', 'Pasar Malam Terakhir', 'Drama', 'collab', 'CC BY-NC-SA 4.0',
		v_lentera, 3, 3, now() - interval '1 day')
	returning id into v_story;

	insert into public.chapters (story_id, number, status, voting_closes_at, next_holder_id)
	values (v_story, 1, 'voting', now() + v_vote_dur, v_lentera)
	returning id into v_chapter;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at) values
	(v_story, v_chapter, 1, v_lentera,
		'Pasar malam di lapangan kecamatan akan ditutup selamanya setelah malam ini. Bu Ratmi tetap menyalakan lampu petromaks di kios gulali, walaupun sejak sore belum ada satu pun pembeli yang mampir.',
		now() - interval '3 days'),
	(v_story, v_chapter, 2, v_ombak,
		'Menjelang pukul sepuluh, seorang anak laki-laki berdiri lama di depan kios. Ia tidak membawa uang, hanya sebuah karcis komidi putar yang sudah lusuh, bertanggal dua puluh tahun lalu.',
		now() - interval '2 days'),
	(v_story, v_chapter, 3, v_lentera,
		'Bu Ratmi mengenali tulisan tangan di balik karcis itu. Tulisan suaminya, yang dulu menjaga komidi putar sebelum menghilang pada malam penutupan pasar yang pertama.',
		now() - interval '1 day');

	-- Riwayat ronde 3 tertutup supaya ronde pertama Bab 2 (setelah voting lanjut) bernomor 4.
	insert into public.rounds (story_id, number, holder_id, preset, opens_at, closes_at, status, candidate_count)
	values (v_story, 3, v_ombak, 'normal', now() - interval '2 days', now() - interval '1 day', 'closed', 1)
	returning id into v_round;

	insert into public.candidates (round_id, author_id, body, status, created_at)
	values (v_round, v_lentera,
		'Bu Ratmi mengenali tulisan tangan di balik karcis itu. Tulisan suaminya, yang dulu menjaga komidi putar sebelum menghilang pada malam penutupan pasar yang pertama.',
		'won', now() - interval '1 day')
	returning id into v_cand;

	update public.rounds set winner_candidate_id = v_cand where id = v_round;

	-- 3. Kota yang Lupa Hujan: ronde 2 terbuka tapi belum ada kandidat.
	insert into public.stories (slug, title, genre, mode, license, created_by, paragraph_count, updated_at)
	values ('kota-yang-lupa-hujan', 'Kota yang Lupa Hujan', 'Fantasi', 'collab', 'CC BY-NC-SA 4.0',
		v_ombak, 1, now() - interval '2 days')
	returning id into v_story;

	insert into public.chapters (story_id, number) values (v_story, 1) returning id into v_chapter;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at) values
	(v_story, v_chapter, 1, v_ombak,
		'Sudah tujuh tahun hujan tidak turun di Kota Saga. Anak-anak yang lahir setelahnya hanya mengenal hujan dari lagu, dan para tetua mulai lupa bunyinya. Suatu pagi, Laras menemukan payung basah tersandar di depan pintu rumahnya.',
		now() - interval '2 days');

	insert into public.rounds (story_id, number, holder_id, preset, opens_at, closes_at)
	values (v_story, 2, v_ombak, 'panjang', now() - interval '1 day', now() + interval '2 days');
end;
$$;

create or replace function public.dev_reset_sample()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_test uuid[];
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

	perform private.seed_sample();
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak akses fungsi baru & penjadwal pg_cron.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;

revoke execute on function
	public.configure_round(uuid, text, text),
	public.cast_chapter_vote(uuid, text),
	public.close_chapter_vote(uuid),
	public.unread_notification_count(),
	public.mark_notifications_read(uuid[]),
	public.dev_set_chapter_size(uuid, integer),
	public.dev_close_chapter_vote(uuid),
	public.dev_reset_sample()
	from public, anon, authenticated;

grant execute on function
	public.configure_round(uuid, text, text),
	public.cast_chapter_vote(uuid, text),
	public.unread_notification_count(),
	public.mark_notifications_read(uuid[]),
	public.dev_set_chapter_size(uuid, integer),
	public.dev_close_chapter_vote(uuid),
	public.dev_reset_sample()
	to authenticated;

grant execute on function public.close_chapter_vote(uuid)
	to anon, authenticated;

select cron.schedule(
	'naratia-close-chapter-votes', '* * * * *', 'select private.close_due_chapter_votes()'
);

select cron.schedule(
	'naratia-notify-closing-rounds', '* * * * *', 'select private.notify_closing_rounds()'
);
