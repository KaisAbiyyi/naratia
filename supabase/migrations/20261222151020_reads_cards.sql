-- WP-06 · Gerbang membaca & kartu kutipan.
-- Bagian 1 (tabel) sama dengan schema.ts. Bagian 2 (fungsi, trigger, hak) ditulis tangan.
CREATE TABLE "cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"paragraph_id" uuid NOT NULL,
	"start_offset" integer NOT NULL,
	"end_offset" integer NOT NULL,
	"snapshot" text NOT NULL,
	"value" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cards_offsets_check" CHECK ("cards"."start_offset" >= 0 and "cards"."end_offset" > "cards"."start_offset"),
	CONSTRAINT "cards_snapshot_length" CHECK (char_length("cards"."snapshot") between 1 and 1000),
	CONSTRAINT "cards_value_check" CHECK ("cards"."value" >= 1)
);
--> statement-breakpoint
ALTER TABLE "cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reads" (
	"user_id" uuid NOT NULL,
	"paragraph_id" uuid NOT NULL,
	"story_id" uuid NOT NULL,
	"dwell_ms" integer NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reads_pkey" PRIMARY KEY("user_id","paragraph_id"),
	CONSTRAINT "reads_dwell_range" CHECK ("reads"."dwell_ms" between 0 and 3600000)
);
--> statement-breakpoint
ALTER TABLE "reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reads" ADD CONSTRAINT "reads_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reads" ADD CONSTRAINT "reads_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cards_user_range_key" ON "cards" USING btree ("user_id","paragraph_id","start_offset","end_offset");--> statement-breakpoint
CREATE INDEX "cards_user_created_idx" ON "cards" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "cards_paragraph_user_idx" ON "cards" USING btree ("paragraph_id","user_id");--> statement-breakpoint
CREATE INDEX "reads_paragraph_idx" ON "reads" USING btree ("paragraph_id","user_id");--> statement-breakpoint
CREATE POLICY "cards_select_own" ON "cards" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "reads_select_own" ON "reads" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_id" = (select auth.uid()));--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Hak akses: klien hanya membaca barisnya sendiri (RLS), tidak pernah menulis.
-- ---------------------------------------------------------------------------
revoke insert, update, delete, truncate on public.reads, public.cards from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Penghitung per pengguna per cerita, supaya gerbang membaca O(1).
-- Dijaga trigger di `reads`, jadi hanya baris yang benar-benar masuk yang dihitung.
-- ---------------------------------------------------------------------------
create table private.read_progress (
	user_id uuid not null references public.profiles (id) on delete cascade,
	story_id uuid not null references public.stories (id) on delete cascade,
	read_count integer not null check (read_count >= 0),
	primary key (user_id, story_id)
);
create index read_progress_story_idx on private.read_progress (story_id);
alter table private.read_progress enable row level security;

-- "Jam baca" per pengguna untuk cek kewajaran record_reads (lihat di bawah).
create table private.read_budgets (
	user_id uuid primary key references public.profiles (id) on delete cascade,
	credit_ms integer not null check (credit_ms >= 0),
	refreshed_at timestamptz not null
);
alter table private.read_budgets enable row level security;

create or replace function private.count_reads_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	insert into private.read_progress as p (user_id, story_id, read_count)
	select n.user_id, n.story_id, count(*)::integer
	from new_rows n
	group by n.user_id, n.story_id
	order by n.user_id, n.story_id -- urutan kunci tetap, menghindari deadlock
	on conflict (user_id, story_id) do update set read_count = p.read_count + excluded.read_count;
	return null;
end;
$$;

create or replace function private.count_reads_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	update private.read_progress p
	set read_count = greatest(0, p.read_count - d.n)
	from (
		select o.user_id, o.story_id, count(*)::integer as n
		from old_rows o
		group by o.user_id, o.story_id
	) d
	where p.user_id = d.user_id and p.story_id = d.story_id;
	return null;
end;
$$;

create trigger reads_count_insert
	after insert on public.reads
	referencing new table as new_rows
	for each statement execute function private.count_reads_inserted();

create trigger reads_count_delete
	after delete on public.reads
	referencing old table as old_rows
	for each statement execute function private.count_reads_deleted();

-- Paragraf sendiri dihitung sudah dibaca (keputusan WP-06): penulis tidak perlu "membaca"
-- tulisannya untuk membuka Pilih/Tulis. dwell_ms = 0, tidak lewat record_reads, jadi tidak dibayar.
create or replace function private.mark_own_paragraphs_read()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	insert into public.reads (user_id, paragraph_id, story_id, dwell_ms)
	select n.author_id, n.id, n.story_id, 0
	from new_rows n
	on conflict (user_id, paragraph_id) do nothing;
	return null;
end;
$$;

create trigger paragraphs_mark_own_read
	after insert on public.paragraphs
	referencing new table as new_rows
	for each statement execute function private.mark_own_paragraphs_read();

-- Paragraf yang sudah ada sebelum migrasi ini.
insert into public.reads (user_id, paragraph_id, story_id, dwell_ms)
select p.author_id, p.id, p.story_id, 0
from public.paragraphs p
on conflict (user_id, paragraph_id) do nothing;

-- ---------------------------------------------------------------------------
-- Waktu baca minimum. Angkanya harus sama dengan src/lib/reading/constants.ts
-- (dicek oleh test). p_chars = jumlah karakter (code point), bukan panjang UTF-16.
-- ---------------------------------------------------------------------------
create or replace function private.read_min_ms(p_chars integer)
returns integer
language sql
immutable
set search_path = ''
as $$
	select greatest(4000 /* READ_MIN_MS */, p_chars * 15 /* READ_MS_PER_CHAR */)
$$;

-- ---------------------------------------------------------------------------
-- record_reads: p_reads = [{"paragraph_id": uuid, "dwell_ms": int}, ...], maks 50.
-- Mengembalikan id dari batch yang SEKARANG berstatus terbaca (termasuk yang sudah lama).
-- Id yang tidak dikembalikan boleh dikirim ulang nanti.
--
-- Cek kewajaran: dwell_ms datang dari klien dan bisa dipalsukan. Server memberi tiap
-- pengguna kredit waktu yang terisi 1 ms per ms jam dinding, maksimum 30 detik. Paragraf
-- baru hanya diterima selama jumlah waktu minimumnya muat di kredit. Batasnya: skrip
-- masih bisa mengaku membaca tanpa membaca asal mau menunggu selama waktu minimum, dan
-- cerita yang total waktu minimumnya <= 30 detik bisa diklaim dalam satu panggilan.
-- Pembaca biasa jauh lebih lambat dari 15 ms/karakter, jadi tidak terkena.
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
	v_refreshed timestamptz;
	v_credit integer;
	v_spent integer;
	v_new integer;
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

	-- Kunci baris kredit: panggilan serentak dari pengguna yang sama diproses bergantian.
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

	-- Diterima: belum terbaca, dwell cukup, dan jumlah berjalan (urutan baca) muat di kredit.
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
	select count(*)::integer, coalesce(sum(k.min_ms), 0)::integer
	into v_new, v_spent
	from inserted i
	join ranked k on k.id = i.paragraph_id;

	update private.read_budgets
	set credit_ms = greatest(0, v_credit - v_spent), refreshed_at = clock_timestamp()
	where user_id = v_uid;

	-- HOOK WP-08: bayar tinta "baca paragraf baru" di sini untuk v_new paragraf
	-- (hanya baris yang baru masuk, jadi panggilan ulang tidak membayar dua kali).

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

revoke execute on function public.record_reads(jsonb) from public, anon;
grant execute on function public.record_reads(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Gerbang membaca. Memakai stories.paragraph_count (dijaga fungsi tulis paragraf)
-- dan private.read_progress, jadi O(1) berapa pun panjang ceritanya.
-- ---------------------------------------------------------------------------
create or replace function private.read_gate(p_story_id uuid, p_user_id uuid)
returns table (total_count integer, read_count integer, remaining integer)
language sql
stable
set search_path = ''
as $$
	select
		s.paragraph_count,
		least(coalesce(p.read_count, 0), s.paragraph_count),
		greatest(0, s.paragraph_count - coalesce(p.read_count, 0))
	from public.stories s
	left join private.read_progress p on p.story_id = s.id and p.user_id = p_user_id
	where s.id = p_story_id
$$;

create or replace function public.reading_gate(p_story_id uuid)
returns table (total_count integer, read_count integer, remaining integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	return query select * from private.read_gate(p_story_id, v_uid);
	if not found then
		raise exception 'story_not_found' using errcode = 'P0002';
	end if;
end;
$$;

revoke execute on function public.reading_gate(uuid) from public, anon;
grant execute on function public.reading_gate(uuid) to authenticated;

-- Dipanggil dari fungsi security definer lain (WP-04: submit_candidate, cast_vote):
--   perform private.assert_read_gate(v_story_id, v_uid);
create or replace function private.assert_read_gate(p_story_id uuid, p_user_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
	v_remaining integer;
begin
	select g.remaining into v_remaining from private.read_gate(p_story_id, p_user_id) g;
	if v_remaining is null then
		raise exception 'story_not_found' using errcode = 'P0002';
	end if;
	if v_remaining > 0 then
		raise exception 'reading_incomplete'
			using errcode = '42501', detail = v_remaining::text;
	end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Kartu kutipan. Offset [p_start, p_end) dalam satuan UTF-16 (indeks string JavaScript);
-- emoji di luar BMP memakan 2 satuan. Offset di tengah emoji ditolak.
-- Snapshot selalu dipotong server dari isi paragraf.
--
-- Nilai (asumsi, dibekukan saat disimpan):
--   3 + min(jarak dari paragraf terbaru, 20) - min(pembaca lain yang mengutip paragraf ini, 5),
--   minimal 1. Pengutip lain dihitung dengan LIMIT, tanpa memindai semua kartu.
-- ---------------------------------------------------------------------------
create or replace function public.save_card(p_paragraph_id uuid, p_start integer, p_end integer)
returns public.cards
language plpgsql
security definer
set search_path = ''
as $$
declare
	c_max_units constant integer := 1000;
	c_max_cards constant integer := 500;
	c_per_minute constant integer := 30;
	v_uid uuid := auth.uid();
	v_body text;
	v_idx integer;
	v_count integer;
	v_units integer;
	v_snapshot text;
	v_start_ok boolean;
	v_end_ok boolean;
	v_others integer;
	v_row public.cards;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;
	if p_start is null or p_end is null or p_start < 0 or p_end <= p_start then
		raise exception 'invalid_offsets' using errcode = '22023';
	end if;
	if p_end - p_start > c_max_units then
		raise exception 'quote_too_long' using errcode = '22023';
	end if;

	select p.body, p.idx, s.paragraph_count
	into v_body, v_idx, v_count
	from public.paragraphs p
	join public.stories s on s.id = p.story_id
	where p.id = p_paragraph_id;
	if not found then
		raise exception 'paragraph_not_found' using errcode = 'P0002';
	end if;

	with chars as (
		select
			t.ch,
			t.ord,
			case when ascii(t.ch) > 65535 then 2 else 1 end as width
		from regexp_split_to_table(v_body, '') with ordinality t (ch, ord)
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

	if p_end > v_units or not v_start_ok or not v_end_ok then
		raise exception 'invalid_offsets' using errcode = '22023';
	end if;
	if v_snapshot !~ '[^[:space:]]' then
		raise exception 'empty_quote' using errcode = '22023';
	end if;

	-- Satu penulisan kartu per pengguna pada satu waktu: duplikat dan batas tidak bisa dibalap.
	perform pg_advisory_xact_lock(hashtextextended('naratia.cards:' || v_uid::text, 0));

	select * into v_row
	from public.cards c
	where c.user_id = v_uid and c.paragraph_id = p_paragraph_id
		and c.start_offset = p_start and c.end_offset = p_end;
	if found then
		return v_row;
	end if;

	if (select count(*) from (
		select 1 from public.cards c where c.user_id = v_uid limit c_max_cards
	) x) >= c_max_cards then
		raise exception 'card_limit_reached' using errcode = '54000';
	end if;
	if (select count(*) from (
		select 1 from public.cards c
		where c.user_id = v_uid and c.created_at > now() - interval '1 minute'
		limit c_per_minute
	) x) >= c_per_minute then
		raise exception 'rate_limited' using errcode = '54000';
	end if;

	select count(*)::integer into v_others
	from (
		select distinct c.user_id
		from public.cards c
		where c.paragraph_id = p_paragraph_id and c.user_id <> v_uid
		limit 5
	) x;

	insert into public.cards (user_id, paragraph_id, start_offset, end_offset, snapshot, value)
	values (
		v_uid, p_paragraph_id, p_start, p_end, v_snapshot,
		greatest(1, 3 + least(greatest(v_count - v_idx, 0), 20) - v_others)
	)
	returning * into v_row;

	return v_row;
end;
$$;

revoke execute on function public.save_card(uuid, integer, integer) from public, anon;
grant execute on function public.save_card(uuid, integer, integer) to authenticated;

-- true kalau kartu milik sendiri terhapus. Kartu orang lain diperlakukan seperti tidak ada.
create or replace function public.delete_card(p_card_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	delete from public.cards c where c.id = p_card_id and c.user_id = v_uid;
	return found;
end;
$$;

revoke execute on function public.delete_card(uuid) from public, anon;
grant execute on function public.delete_card(uuid) to authenticated;

revoke all on function
	private.count_reads_inserted(),
	private.count_reads_deleted(),
	private.mark_own_paragraphs_read(),
	private.read_min_ms(integer),
	private.read_gate(uuid, uuid),
	private.assert_read_gate(uuid, uuid)
	from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Sambungan ke ronde (WP-04). Hook dipanggil di dalam transaksi submit_candidate dan cast_vote,
-- jadi galat di sini membatalkan kandidat atau suaranya. Pemegang estafet yang memilih pemenang
-- (pick_winner) dan alat /dev tidak lewat gerbang ini.
-- ---------------------------------------------------------------------------
create or replace function private.hook_candidate_submitted(p_candidate_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_story uuid;
	v_author uuid;
begin
	select r.story_id, c.author_id into v_story, v_author
	from public.candidates c
	join public.rounds r on r.id = c.round_id
	where c.id = p_candidate_id;
	perform private.assert_read_gate(v_story, v_author);
	-- HOOK WP-07 (klaim thread), WP-08 (tinta -10).
end;
$$;

create or replace function private.hook_vote_cast(p_round_id uuid, p_voter_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
	perform private.assert_read_gate(
		(select r.story_id from public.rounds r where r.id = p_round_id), p_voter_id
	);
	-- HOOK WP-08 (tinta +3, batas harian).
end;
$$;
