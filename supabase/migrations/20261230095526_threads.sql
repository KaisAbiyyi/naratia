CREATE TABLE "thread_bonuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"paragraph_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" integer NOT NULL,
	"stale_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thread_bonuses_kind_check" CHECK ("thread_bonuses"."kind" in ('touch_normal', 'touch_stale', 'touch_cross_chapter', 'close', 'proposer_reward')),
	CONSTRAINT "thread_bonuses_amount_check" CHECK ("thread_bonuses"."amount" > 0),
	CONSTRAINT "thread_bonuses_status_check" CHECK ("thread_bonuses"."status" in ('pending', 'paid'))
);
--> statement-breakpoint
ALTER TABLE "thread_bonuses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "thread_mentions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"paragraph_id" uuid NOT NULL,
	"start_offset" integer NOT NULL,
	"end_offset" integer NOT NULL,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thread_mentions_offsets" CHECK ("thread_mentions"."start_offset" >= 0 and "thread_mentions"."end_offset" > "thread_mentions"."start_offset"),
	CONSTRAINT "thread_mentions_action_check" CHECK ("thread_mentions"."action" in ('open', 'touch', 'close'))
);
--> statement-breakpoint
ALTER TABLE "thread_mentions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "thread_supports" (
	"thread_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thread_supports_pkey" PRIMARY KEY("thread_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "thread_supports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'normal' NOT NULL,
	"status" text NOT NULL,
	"source" text NOT NULL,
	"opened_by" uuid NOT NULL,
	"proposer_id" uuid,
	"proposer_rewarded_at" timestamp with time zone,
	"opened_paragraph_id" uuid NOT NULL,
	"opened_paragraph_idx" integer NOT NULL,
	"opened_chapter_number" integer NOT NULL,
	"origin_start" integer NOT NULL,
	"origin_end" integer NOT NULL,
	"origin_quote" text NOT NULL,
	"last_paragraph_id" uuid NOT NULL,
	"last_paragraph_idx" integer NOT NULL,
	"last_chapter_number" integer NOT NULL,
	"proposed_at_paragraph_count" integer DEFAULT 0 NOT NULL,
	"support_count" integer DEFAULT 0 NOT NULL,
	"promoted_at" timestamp with time zone,
	"closed_paragraph_id" uuid,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "threads_kind_check" CHECK ("threads"."kind" in ('normal', 'plot_hole')),
	CONSTRAINT "threads_status_check" CHECK ("threads"."status" in ('proposed', 'open', 'closed', 'expired')),
	CONSTRAINT "threads_source_check" CHECK ("threads"."source" in ('author', 'reader')),
	CONSTRAINT "threads_name_length" CHECK (char_length("threads"."name") between 2 and 80),
	CONSTRAINT "threads_origin_offsets" CHECK ("threads"."origin_start" >= 0 and "threads"."origin_end" > "threads"."origin_start"),
	CONSTRAINT "threads_origin_quote_length" CHECK (char_length("threads"."origin_quote") between 1 and 1000),
	CONSTRAINT "threads_support_count_check" CHECK ("threads"."support_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "thread_bonuses" ADD CONSTRAINT "thread_bonuses_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_bonuses" ADD CONSTRAINT "thread_bonuses_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_bonuses" ADD CONSTRAINT "thread_bonuses_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_bonuses" ADD CONSTRAINT "thread_bonuses_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_bonuses" ADD CONSTRAINT "thread_bonuses_recipient_id_profiles_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_mentions" ADD CONSTRAINT "thread_mentions_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_mentions" ADD CONSTRAINT "thread_mentions_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_supports" ADD CONSTRAINT "thread_supports_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_supports" ADD CONSTRAINT "thread_supports_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_opened_by_profiles_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_proposer_id_profiles_id_fk" FOREIGN KEY ("proposer_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_opened_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("opened_paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_last_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("last_paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_closed_paragraph_id_paragraphs_id_fk" FOREIGN KEY ("closed_paragraph_id") REFERENCES "public"."paragraphs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_closed_by_profiles_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "thread_bonuses_unique_key" ON "thread_bonuses" USING btree ("round_id","thread_id","recipient_id","kind");--> statement-breakpoint
CREATE INDEX "thread_bonuses_round_idx" ON "thread_bonuses" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "thread_bonuses_recipient_idx" ON "thread_bonuses" USING btree ("recipient_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "thread_mentions_thread_para_key" ON "thread_mentions" USING btree ("thread_id","paragraph_id");--> statement-breakpoint
CREATE INDEX "thread_mentions_paragraph_idx" ON "thread_mentions" USING btree ("paragraph_id","start_offset");--> statement-breakpoint
CREATE INDEX "thread_supports_user_idx" ON "thread_supports" USING btree ("user_id","thread_id");--> statement-breakpoint
CREATE INDEX "threads_story_board_idx" ON "threads" USING btree ("story_id","status","last_paragraph_idx","support_count" DESC NULLS LAST,"created_at","id");--> statement-breakpoint
CREATE INDEX "threads_opened_paragraph_idx" ON "threads" USING btree ("opened_paragraph_id","status");--> statement-breakpoint
CREATE INDEX "threads_story_proposed_idx" ON "threads" USING btree ("story_id","proposed_at_paragraph_count") WHERE "threads"."status" = 'proposed';--> statement-breakpoint
CREATE POLICY "thread_bonuses_select_all" ON "thread_bonuses" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "thread_mentions_select_all" ON "thread_mentions" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "thread_supports_select_own" ON "thread_supports" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "threads_select_all" ON "threads" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);



-- ---------------------------------------------------------------------------
-- WP-07 · Threads (docs/design.md §3, docs/work-packages.md WP-07).
-- Bagian 1 (di atas) dihasilkan Drizzle; bagian 2 (di bawah) aturan game & hak.
-- ---------------------------------------------------------------------------

revoke insert, update, delete, truncate on
	public.threads, public.thread_supports, public.thread_mentions, public.thread_bonuses
	from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Angka konfigurasi thread di satu tempat (private.thread_config).
-- Harus sama dengan src/lib/game/threads.ts (dicek oleh test).
-- ---------------------------------------------------------------------------
create table private.thread_config (
	id boolean primary key default true check (id),
	support_threshold integer not null default 3 check (support_threshold >= 1),
	proposal_expire_paragraphs integer not null default 20 check (proposal_expire_paragraphs >= 1),
	max_claims_per_paragraph integer not null default 2 check (max_claims_per_paragraph >= 1),
	max_marks_per_paragraph integer not null default 2 check (max_marks_per_paragraph >= 1),
	stale_threshold integer not null default 5 check (stale_threshold >= 1),
	bonus_touch_normal integer not null default 5 check (bonus_touch_normal > 0),
	bonus_touch_stale integer not null default 15 check (bonus_touch_stale > 0),
	bonus_touch_cross_chapter integer not null default 30 check (bonus_touch_cross_chapter > 0),
	bonus_close integer not null default 10 check (bonus_close > 0),
	bonus_proposer integer not null default 10 check (bonus_proposer > 0)
);
insert into private.thread_config default values;
alter table private.thread_config enable row level security;
revoke all on private.thread_config from public, anon, authenticated;

-- HOOK WP-08: biaya usul thread (-3) dan buat cerita kolaborasi (-40). Kosong di WP-07.
create or replace function private.hook_thread_proposed(
	p_story_id uuid,
	p_thread_id uuid,
	p_proposer_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
begin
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
begin
end;
$$;

-- ---------------------------------------------------------------------------
-- Utilitas UTF-16 & pencocokan kata penting nama thread (sama dengan TS).
-- ---------------------------------------------------------------------------
create or replace function private.utf16_length(p_text text)
returns integer
language sql
immutable
set search_path = ''
as $$
	select case
		when p_text is null or p_text = '' then 0
		else (
			select coalesce(sum(case when ascii(ch) > 65535 then 2 else 1 end), 0)::integer
			from regexp_split_to_table(p_text, '') ch
		)
	end;
$$;

create or replace function private.utf16_find(p_haystack text, p_needle text)
returns table (start_offset integer, end_offset integer)
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_pos integer;
	v_prefix text;
	v_slice text;
	v_start integer;
	v_len integer;
begin
	if p_haystack is null or p_needle is null or p_needle = '' then
		return;
	end if;
	v_pos := strpos(lower(p_haystack), lower(p_needle));
	if v_pos <= 0 then
		return;
	end if;
	v_prefix := substr(p_haystack, 1, v_pos - 1);
	v_slice := substr(p_haystack, v_pos, char_length(p_needle));
	v_start := private.utf16_length(v_prefix);
	v_len := private.utf16_length(v_slice);
	if v_len <= 0 then
		return;
	end if;
	return query select v_start, v_start + v_len;
end;
$$;

create or replace function private.thread_keywords(p_name text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
	c_stopwords constant text[] := array[
		'yang', 'dan', 'atau', 'dari', 'dengan', 'untuk', 'pada', 'dalam', 'tidak', 'bukan',
		'sudah', 'akan', 'bisa', 'ada', 'ini', 'itu', 'nya', 'oleh', 'sebuah', 'seorang',
		'para', 'adalah', 'ialah', 'juga', 'lagi', 'masih', 'telah', 'harus', 'dapat', 'sangat',
		'lebih', 'paling', 'seperti', 'ketika', 'saat', 'tentang', 'antara', 'setiap', 'tiap',
		'siapa', 'apa', 'mengapa', 'kenapa', 'bagaimana', 'mana', 'kapan', 'berapa', 'dia',
		'mereka', 'kami', 'kita', 'kamu', 'aku', 'saya', 'bahwa', 'karena', 'sebab', 'maka',
		'lalu', 'kemudian', 'tapi', 'tetapi', 'namun', 'melainkan', 'bila', 'kalau', 'jika',
		'agar', 'supaya', 'hingga', 'sampai', 'baru', 'lama', 'saja', 'pun', 'kah', 'lah'
	];
	v_tokens text[];
begin
	if p_name is null or btrim(p_name) = '' then
		return '{}';
	end if;

	select coalesce(array_agg(tok order by first_ord), '{}')
	into v_tokens
	from (
		select tok, min(ord) as first_ord
		from regexp_split_to_table(lower(p_name), '[^a-z0-9]+') with ordinality t (tok, ord)
		where char_length(tok) >= 3 and not (tok = any (c_stopwords))
		group by tok
	) x;

	if coalesce(cardinality(v_tokens), 0) > 0 then
		return v_tokens;
	end if;

	-- Fallback kalau semua kata pendek/stopword: ambil token minimal 2 huruf.
	select coalesce(array_agg(tok order by first_ord), '{}')
	into v_tokens
	from (
		select tok, min(ord) as first_ord
		from regexp_split_to_table(lower(p_name), '[^a-z0-9]+') with ordinality t (tok, ord)
		where char_length(tok) >= 2
		group by tok
	) x;

	return coalesce(v_tokens, '{}');
end;
$$;

create or replace function private.body_mentions_thread(p_body text, p_thread_name text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_kws text[] := private.thread_keywords(p_thread_name);
	v_lower text;
begin
	if p_body is null or coalesce(cardinality(v_kws), 0) = 0 then
		return false;
	end if;
	v_lower := lower(p_body);
	return exists (
		select 1 from unnest(v_kws) as kw
		where v_lower ~ ('\m' || kw)
	);
end;
$$;

create or replace function private.find_thread_mention_span(p_body text, p_thread_name text)
returns table (start_offset integer, end_offset integer)
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_span record;
	v_kws text[];
	v_kw text;
	v_word text;
begin
	select f.start_offset, f.end_offset into v_span
	from private.utf16_find(p_body, p_thread_name) f
	limit 1;
	if found then
		return query select v_span.start_offset, v_span.end_offset;
		return;
	end if;

	v_kws := private.thread_keywords(p_thread_name);
	foreach v_kw in array v_kws loop
		v_word := (regexp_match(lower(p_body), '\m' || v_kw || '[a-z0-9]*'))[1];
		if v_word is not null then
			select f.start_offset, f.end_offset into v_span
			from private.utf16_find(p_body, v_word) f
			limit 1;
			if found then
				return query select v_span.start_offset, v_span.end_offset;
				return;
			end if;
		end if;
	end loop;
end;
$$;

create or replace function private.clean_thread_label(p_text text, p_error text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_out text;
begin
	if p_text is null or octet_length(p_text) > 400 then
		raise exception '%', p_error using errcode = '22023';
	end if;
	v_out := btrim(regexp_replace(p_text, '\s+', ' ', 'g'), ' ');
	if char_length(v_out) < 2 or char_length(v_out) > 80 or v_out ~ '[[:cntrl:]]' then
		raise exception '%', p_error using errcode = '22023';
	end if;
	return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- Validasi klaim & tanda thread pada saat kirim kandidat / paragraf solo / buat cerita.
-- Bentuk elemen:
--   {"kind":"claim","thread_id":"<uuid>","action":"touch"|"close"}
--   {"kind":"open","phrase":"...","name":"..."} (server melengkapi start & end UTF-16)
-- ---------------------------------------------------------------------------
create or replace function private.clean_thread_claims(
	p_story_id uuid,
	p_author_id uuid,
	p_body text,
	p_claims jsonb,
	p_allow_claims boolean default true
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	v_cfg private.thread_config;
	v_item jsonb;
	v_kind text;
	v_thread_id uuid;
	v_action text;
	v_thread public.threads;
	v_phrase text;
	v_name text;
	v_span record;
	v_claims_count integer := 0;
	v_marks_count integer := 0;
	v_seen_threads uuid[] := '{}';
	v_mark_starts integer[] := '{}';
	v_mark_ends integer[] := '{}';
	v_i integer;
	v_out jsonb := '[]'::jsonb;
begin
	if p_claims is null then
		return '[]'::jsonb;
	end if;
	if jsonb_typeof(p_claims) <> 'array' then
		raise exception 'invalid_thread_claims' using errcode = '22023';
	end if;

	select * into v_cfg from private.thread_config;
	if jsonb_array_length(p_claims) > v_cfg.max_claims_per_paragraph + v_cfg.max_marks_per_paragraph then
		raise exception 'invalid_thread_claims' using errcode = '22023';
	end if;

	for v_item in select value from jsonb_array_elements(p_claims) loop
		if jsonb_typeof(v_item) <> 'object' then
			raise exception 'invalid_thread_claims' using errcode = '22023';
		end if;
		v_kind := v_item ->> 'kind';

		if v_kind = 'claim' then
			if not p_allow_claims or p_story_id is null then
				raise exception 'invalid_thread_claims' using errcode = '22023';
			end if;
			v_claims_count := v_claims_count + 1;
			if v_claims_count > v_cfg.max_claims_per_paragraph then
				raise exception 'too_many_thread_claims' using errcode = '22023';
			end if;
			if jsonb_typeof(v_item -> 'thread_id') is distinct from 'string'
				or (v_item ->> 'thread_id') !~*
					'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
				raise exception 'invalid_thread_claims' using errcode = '22023';
			end if;
			v_thread_id := (v_item ->> 'thread_id')::uuid;
			v_action := v_item ->> 'action';
			if v_action is null or v_action not in ('touch', 'close') then
				raise exception 'invalid_thread_claims' using errcode = '22023';
			end if;
			if v_thread_id = any (v_seen_threads) then
				raise exception 'duplicate_thread_claim' using errcode = '22023';
			end if;
			v_seen_threads := array_append(v_seen_threads, v_thread_id);

			select * into v_thread
			from public.threads t
			where t.id = v_thread_id and t.story_id = p_story_id and t.status = 'open';
			if not found then
				raise exception 'thread_not_open' using errcode = 'P0001';
			end if;

			-- Syarat kartu (design.md §3): punya kartu pada paragraf asal yang tumpang tindih kutipan asal.
			if not exists (
				select 1 from public.cards c
				where c.user_id = p_author_id
					and c.paragraph_id = v_thread.opened_paragraph_id
					and c.start_offset < v_thread.origin_end
					and c.end_offset > v_thread.origin_start
			) then
				raise exception 'thread_card_required' using errcode = '42501';
			end if;

			v_out := v_out || jsonb_build_array(
				jsonb_build_object('kind', 'claim', 'thread_id', v_thread_id, 'action', v_action)
			);

		elsif v_kind = 'open' then
			v_marks_count := v_marks_count + 1;
			if v_marks_count > v_cfg.max_marks_per_paragraph then
				raise exception 'too_many_thread_marks' using errcode = '22023';
			end if;
			if jsonb_typeof(v_item -> 'phrase') is distinct from 'string' then
				raise exception 'invalid_thread_phrase' using errcode = '22023';
			end if;
			v_phrase := private.clean_thread_label(v_item ->> 'phrase', 'invalid_thread_phrase');
			if v_item ? 'name' and jsonb_typeof(v_item -> 'name') = 'string'
				and btrim(v_item ->> 'name') <> '' then
				v_name := private.clean_thread_label(v_item ->> 'name', 'invalid_thread_name');
			else
				v_name := v_phrase;
			end if;

			select f.start_offset, f.end_offset into v_span
			from private.utf16_find(p_body, v_phrase) f
			limit 1;
			if not found then
				raise exception 'invalid_thread_phrase' using errcode = '22023';
			end if;

			for v_i in 1..coalesce(cardinality(v_mark_starts), 0) loop
				if v_mark_starts[v_i] < v_span.end_offset and v_mark_ends[v_i] > v_span.start_offset then
					raise exception 'overlapping_thread_marks' using errcode = '22023';
				end if;
			end loop;
			v_mark_starts := array_append(v_mark_starts, v_span.start_offset);
			v_mark_ends := array_append(v_mark_ends, v_span.end_offset);

			v_out := v_out || jsonb_build_array(
				jsonb_build_object(
					'kind', 'open',
					'phrase', v_phrase,
					'name', v_name,
					'start', v_span.start_offset,
					'end', v_span.end_offset
				)
			);
		else
			raise exception 'invalid_thread_claims' using errcode = '22023';
		end if;
	end loop;

	return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- Terapkan perubahan thread saat sebuah paragraf masuk narasi (kolaborasi & solo).
-- Tingkat basi dan lintas bab dihitung dari keadaan SEBELUM paragraf baru masuk.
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

		-- Server yang memutuskan: klaim hanya berlaku kalau paragraf menyebut kata penting nama thread.
		if not private.body_mentions_thread(p_body, v_thread.name) then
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

-- Isi hook WP-07 yang dipanggil finish_round setelah paragraf pemenang masuk narasi.
create or replace function private.hook_apply_threads(p_candidate_id uuid, p_paragraph_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_cand record;
	v_voted boolean;
begin
	select c.round_id, r.story_id, c.author_id, c.body, c.thread_claims
	into v_cand
	from public.candidates c
	join public.rounds r on r.id = c.round_id
	where c.id = p_candidate_id;
	if not found then
		return;
	end if;

	-- Tanpa satu pun suara, thread tetap diperbarui tapi bonusnya tidak dicatat (design.md §7).
	-- cast_vote menolak suara untuk tulisan sendiri, jadi suara selalu dari orang lain.
	v_voted := exists (
		select 1 from public.votes v
		where v.round_id = v_cand.round_id and v.candidate_id = p_candidate_id
	);

	perform private.apply_paragraph_threads(
		v_cand.story_id,
		p_paragraph_id,
		v_cand.author_id,
		v_cand.body,
		v_cand.thread_claims,
		case when v_voted then v_cand.round_id end
	);
end;
$$;

-- ---------------------------------------------------------------------------
-- Usulkan thread dari kartu milik sendiri & dukung usulan pembaca.
-- ---------------------------------------------------------------------------
create or replace function public.propose_thread(p_card_id uuid, p_name text)
returns table (thread_id uuid, status text, support_count integer, merged boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
	v_uid uuid := auth.uid();
	v_cfg private.thread_config;
	v_name text;
	v_card public.cards;
	v_para record;
	v_existing public.threads;
	v_new_id uuid;
	v_added boolean;
	v_status text;
	v_supports integer;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;

	v_name := private.clean_thread_label(p_name, 'invalid_thread_name');
	select * into v_cfg from private.thread_config;

	select * into v_card from public.cards c where c.id = p_card_id and c.user_id = v_uid;
	if not found then
		raise exception 'card_not_found' using errcode = 'P0002';
	end if;

	select p.id, p.story_id, p.idx, ch.number as chapter_number, s.status as story_status,
		s.paragraph_count, s.mode
	into v_para
	from public.paragraphs p
	join public.chapters ch on ch.id = p.chapter_id
	join public.stories s on s.id = p.story_id
	where p.id = v_card.paragraph_id;
	if not found then
		raise exception 'paragraph_not_found' using errcode = 'P0002';
	end if;
	if v_para.story_status <> 'active' then
		raise exception 'story_not_active' using errcode = '55000';
	end if;

	-- Kunci per cerita agar usulan tumpang tindih yang datang bersamaan tergabung deterministik.
	perform pg_advisory_xact_lock(hashtextextended('naratia.threads:' || v_para.story_id::text, 0));
	perform private.hit_rate_limit('propose_thread', 20, interval '1 hour');

	-- Cek tumpang tindih dengan thread resmi/usulan yang sudah ada di paragraf ini.
	select t.* into v_existing
	from public.threads t
	where t.story_id = v_para.story_id
		and t.status in ('open', 'proposed')
		and (
			(t.opened_paragraph_id = v_card.paragraph_id
				and t.origin_start < v_card.end_offset
				and t.origin_end > v_card.start_offset)
			or exists (
				select 1 from public.thread_mentions m
				where m.thread_id = t.id
					and m.paragraph_id = v_card.paragraph_id
					and m.start_offset < v_card.end_offset
					and m.end_offset > v_card.start_offset
			)
		)
	order by (t.status = 'open') desc, t.created_at, t.id
	limit 1
	for update of t;

	if found then
		if v_existing.status = 'open' then
			return query select v_existing.id, v_existing.status, v_existing.support_count, true;
			return;
		end if;

		-- Gabung ke usulan yang ada: dihitung sebagai dukungan (1 dukungan per orang).
		insert into public.thread_supports (thread_id, user_id)
		values (v_existing.id, v_uid)
		on conflict (thread_id, user_id) do nothing;
		get diagnostics v_added = row_count;

		v_supports := v_existing.support_count + case when v_added then 1 else 0 end;
		v_status := case when v_supports >= v_cfg.support_threshold then 'open' else 'proposed' end;

		if v_added then
			update public.threads
			set
				support_count = v_supports,
				status = v_status,
				promoted_at = case when v_status = 'open' then coalesce(promoted_at, now()) else promoted_at end,
				updated_at = now()
			where id = v_existing.id;

			if v_status = 'open' then
				insert into public.thread_mentions (thread_id, paragraph_id, start_offset, end_offset, action)
				values (
					v_existing.id, v_existing.opened_paragraph_id,
					v_existing.origin_start, v_existing.origin_end, 'open'
				)
				on conflict (thread_id, paragraph_id) do nothing;
			end if;
		end if;

		return query select v_existing.id, v_status, v_supports, true;
		return;
	end if;

	insert into public.threads (
		story_id, name, kind, status, source, opened_by, proposer_id,
		opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
		origin_start, origin_end, origin_quote,
		last_paragraph_id, last_paragraph_idx, last_chapter_number,
		proposed_at_paragraph_count, support_count
	)
	values (
		v_para.story_id, v_name, 'normal', 'proposed', 'reader', v_uid, v_uid,
		v_card.paragraph_id, v_para.idx, v_para.chapter_number,
		v_card.start_offset, v_card.end_offset, v_card.snapshot,
		v_card.paragraph_id, v_para.idx, v_para.chapter_number,
		v_para.paragraph_count, 1
	)
	returning id into v_new_id;

	-- Pengusul dihitung sebagai dukungan pertama (1 dari 3).
	insert into public.thread_supports (thread_id, user_id)
	values (v_new_id, v_uid);

	perform private.hook_thread_proposed(v_para.story_id, v_new_id, v_uid);

	return query select v_new_id, 'proposed'::text, 1, false;
end;
$$;

create or replace function public.support_thread(p_thread_id uuid)
returns table (thread_id uuid, status text, support_count integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
	v_uid uuid := auth.uid();
	v_cfg private.thread_config;
	v_thread public.threads;
	v_story record;
	v_supports integer;
	v_status text;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;

	select * into v_cfg from private.thread_config;

	select * into v_thread from public.threads t where t.id = p_thread_id for update;
	if not found then
		raise exception 'thread_not_found' using errcode = 'P0002';
	end if;
	if v_thread.status <> 'proposed' then
		raise exception 'thread_not_proposed' using errcode = 'P0001';
	end if;

	select s.status, s.paragraph_count into v_story
	from public.stories s where s.id = v_thread.story_id;
	if v_story.status <> 'active' then
		raise exception 'story_not_active' using errcode = '55000';
	end if;

	if (v_story.paragraph_count - v_thread.proposed_at_paragraph_count) >= v_cfg.proposal_expire_paragraphs then
		update public.threads set status = 'expired', updated_at = now() where id = p_thread_id;
		raise exception 'thread_expired' using errcode = 'P0001';
	end if;

	perform private.hit_rate_limit('support_thread', 60, interval '1 hour');

	begin
		insert into public.thread_supports (thread_id, user_id)
		values (p_thread_id, v_uid);
	exception when unique_violation then
		raise exception 'already_supported' using errcode = '23505';
	end;

	v_supports := v_thread.support_count + 1;
	v_status := case when v_supports >= v_cfg.support_threshold then 'open' else 'proposed' end;

	update public.threads
	set
		support_count = v_supports,
		status = v_status,
		promoted_at = case when v_status = 'open' then coalesce(promoted_at, now()) else promoted_at end,
		updated_at = now()
	where id = p_thread_id;

	if v_status = 'open' then
		insert into public.thread_mentions (thread_id, paragraph_id, start_offset, end_offset, action)
		values (
			v_thread.id, v_thread.opened_paragraph_id,
			v_thread.origin_start, v_thread.origin_end, 'open'
		)
		on conflict (thread_id, paragraph_id) do nothing;
	end if;

	return query select p_thread_id, v_status, v_supports;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perbarui submit_candidate, append_solo_paragraph, dan create_story dengan
-- parameter opsional ber-DEFAULT tanpa membuat overload ganda (DROP + CREATE
-- dalam satu transaksi migrasi sehingga panggilan lama 3/6 argumen tetap jalan).
-- ---------------------------------------------------------------------------
drop function public.submit_candidate(uuid, text, jsonb);

create function public.submit_candidate(
	p_round_id uuid,
	p_body text,
	p_process jsonb,
	p_thread_claims jsonb default '[]'::jsonb
)
returns uuid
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
	v_body text;
	v_process jsonb;
	v_claims jsonb;
	v_id uuid;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;

	select * into v_cfg from private.round_config;
	v_body := private.clean_paragraph(p_body);
	v_process := private.clean_process(p_process);

	select * into v_round from public.rounds r where r.id = p_round_id for update;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	select s.mode, s.status into v_mode, v_story_status
	from public.stories s where s.id = v_round.story_id;
	if v_mode <> 'collab' then
		raise exception 'not_collab' using errcode = 'P0001';
	end if;
	if v_round.status <> 'open' or v_story_status <> 'active'
		or v_round.closes_at <= clock_timestamp() then
		raise exception 'round_closed' using errcode = 'P0001';
	end if;

	v_claims := private.clean_thread_claims(v_round.story_id, v_uid, v_body, p_thread_claims, true);
	perform private.hit_rate_limit('submit_candidate', v_cfg.submit_limit, v_cfg.submit_window);

	begin
		insert into public.candidates (round_id, author_id, body, process_json, thread_claims)
		values (p_round_id, v_uid, v_body, v_process, v_claims)
		returning id into v_id;
	exception when unique_violation then
		raise exception 'candidate_exists' using errcode = '23505';
	end;

	update public.rounds set candidate_count = candidate_count + 1 where id = p_round_id;
	perform private.hook_candidate_submitted(v_id);
	return v_id;
end;
$$;

drop function public.append_solo_paragraph(uuid, text, jsonb);

create function public.append_solo_paragraph(
	p_story_id uuid,
	p_body text,
	p_process jsonb,
	p_thread_claims jsonb default '[]'::jsonb
)
returns table (paragraph_idx integer, chapter_number integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_story public.stories;
	v_body text;
	v_process jsonb;
	v_claims jsonb;
	v_chapter_id uuid;
	v_chapter_number integer;
	v_idx integer;
	v_paragraph_id uuid;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	v_body := private.clean_paragraph(p_body);
	v_process := private.clean_process(p_process);

	select s.* into v_story from public.stories s where s.id = p_story_id for update;
	if not found then
		raise exception 'story_not_found' using errcode = 'P0002';
	end if;
	if v_story.created_by <> v_uid then
		raise exception 'not_owner' using errcode = '42501';
	end if;
	if v_story.mode <> 'solo' then
		raise exception 'not_solo' using errcode = '42501';
	end if;
	if v_story.status <> 'active' then
		raise exception 'story_not_active' using errcode = '55000';
	end if;
	if exists (
		select 1 from public.paragraphs p
		where p.story_id = v_story.id and p.idx = v_story.paragraph_count and p.body = v_body
	) then
		raise exception 'duplicate_paragraph' using errcode = '23505';
	end if;

	v_claims := private.clean_thread_claims(v_story.id, v_uid, v_body, p_thread_claims, true);
	perform private.hit_rate_limit('append_paragraph', 20, interval '10 minutes');

	select c.id, c.number into v_chapter_id, v_chapter_number
	from public.chapters c
	where c.story_id = v_story.id
	order by c.number desc
	limit 1;

	if (select count(*) from public.paragraphs p where p.chapter_id = v_chapter_id)
		>= v_story.chapter_size then
		update public.chapters c set status = 'closed' where c.id = v_chapter_id;
		v_chapter_number := v_chapter_number + 1;
		insert into public.chapters (story_id, number)
		values (v_story.id, v_chapter_number)
		returning id into v_chapter_id;
	end if;

	v_idx := v_story.paragraph_count + 1;
	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, process_json)
	values (v_story.id, v_chapter_id, v_idx, v_uid, v_body, v_process)
	returning id into v_paragraph_id;

	update public.stories s
	set paragraph_count = v_idx, updated_at = now()
	where s.id = v_story.id;

	perform private.apply_paragraph_threads(v_story.id, v_paragraph_id, v_uid, v_body, v_claims, null);

	return query select v_idx, v_chapter_number;
end;
$$;

drop function public.create_story(text, text, text, text, jsonb, boolean);

create function public.create_story(
	p_title text,
	p_genre text,
	p_mode text,
	p_body text,
	p_process jsonb,
	p_share_cc boolean default false,
	p_thread_marks jsonb default '[]'::jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_title text;
	v_body text;
	v_process jsonb;
	v_marks jsonb;
	v_slug text;
	v_story uuid;
	v_chapter uuid;
	v_paragraph uuid;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'no_profile' using errcode = '42501';
	end if;

	if p_title is null or octet_length(p_title) > 400 then
		raise exception 'invalid_title' using errcode = '22023';
	end if;
	v_title := btrim(regexp_replace(p_title, '\s+', ' ', 'g'), ' ');
	if char_length(v_title) < 3 or char_length(v_title) > 80 or v_title ~ '[[:cntrl:]]' then
		raise exception 'invalid_title' using errcode = '22023';
	end if;
	if p_genre is null or p_genre not in ('Misteri', 'Drama', 'Fantasi', 'Fiksi ilmiah', 'Horor',
		'Romansa', 'Petualangan', 'Komedi', 'Keseharian') then
		raise exception 'invalid_genre' using errcode = '22023';
	end if;
	if p_mode is null or p_mode not in ('solo', 'collab') then
		raise exception 'invalid_mode' using errcode = '22023';
	end if;
	v_body := private.clean_paragraph(p_body);
	v_process := private.clean_process(p_process);
	v_marks := private.clean_thread_claims(null, v_uid, v_body, p_thread_marks, false);

	perform private.hit_rate_limit('create_story', 10, interval '1 hour');

	v_slug := btrim(left(btrim(regexp_replace(lower(v_title), '[^a-z0-9]+', '-', 'g'), '-'), 48), '-');
	v_slug := coalesce(nullif(v_slug, ''), 'cerita') || '-'
		|| left(replace(gen_random_uuid()::text, '-', ''), 8);

	insert into public.stories (slug, title, genre, mode, license, created_by, paragraph_count)
	values (
		v_slug, v_title, p_genre, p_mode,
		case
			when p_mode = 'collab' or coalesce(p_share_cc, false) then 'CC BY-NC-SA 4.0'
			else 'Semua hak dilindungi'
		end,
		v_uid, 1
	)
	returning id into v_story;

	insert into public.chapters (story_id, number) values (v_story, 1) returning id into v_chapter;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, process_json)
	values (v_story, v_chapter, 1, v_uid, v_body, v_process)
	returning id into v_paragraph;

	if p_mode = 'collab' then
		insert into public.rounds (story_id, number, holder_id, preset, closes_at)
		values (v_story, 1, v_uid, 'normal', now() + interval '24 hours');
	end if;

	perform private.apply_paragraph_threads(v_story, v_paragraph, v_uid, v_body, v_marks, null);
	perform private.hook_story_created(v_story, v_uid, p_mode);

	return v_slug;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perbarui seed_sample (dimulai dari versi 20261230052206) dengan menambahkan
-- 3 thread resmi & 1 usulan pembaca di Mercusuar Pulau Garam (sesuai prototipe).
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
	v_p1 uuid;
	v_p2 uuid;
	v_p4 uuid;
	v_p5 uuid;
	v_p6 uuid;
	v_t1 uuid;
	v_t2 uuid;
	v_t3 uuid;
	v_tp uuid;
	v_b1 text := 'Raka tiba di Pulau Garam dengan kapal pos terakhir musim itu. Penjaga mercusuar sudah tiga minggu hilang, dan satu-satunya yang ia tinggalkan di meja hanyalah sebuah kunci kuningan yang dingin, seperti baru diangkat dari laut. Tidak ada satu pun pintu di rumah itu yang cocok dengan kunci tersebut.';
	v_b2 text := 'Warga pulau tidak mau bicara banyak. Mereka hanya bilang lampu mercusuar masih menyala setiap Kamis malam, padahal tidak ada seorang pun yang naik ke atas. Raka mencatatnya di buku kecil, lalu menggarisbawahinya dua kali.';
	v_b4 text := 'Kamis tiba, dan Raka menunggu di bawah menara sejak senja. Tepat tengah malam, lampu di puncak menyala sendiri, berputar pelan, lalu padam lagi. Ketika ia berlari ke tangga, pintu menuju ruang lampu ternyata terkunci dari dalam.';
	v_b5 text := 'Pagi harinya ia memeriksa pintu itu. Lubang kuncinya baru dan mengilap, sangat berbeda dengan engselnya yang sudah berkarat. Di lantai depan pintu ada jejak pasir basah yang mengarah ke tebing utara.';
	v_b6 text := 'Jejak itu berhenti di bibir tebing, tepat di atas batu-batu hitam yang dihantam ombak. Raka hampir berbalik ketika melihat sesuatu tersangkut di semak: sebuah syal merah yang masih basah. Di ujungnya, sebuah huruf S dijahit dengan benang putih.';
	v_s1 record;
	v_s2 record;
	v_s4 record;
	v_s5 record;
	v_s6 record;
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

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at)
	values (v_story, v_chapter, 1, v_ombak, v_b1, now() - interval '6 days')
	returning id into v_p1;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at)
	values (v_story, v_chapter, 2, v_lentera, v_b2, now() - interval '5 days')
	returning id into v_p2;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at) values (
		v_story, v_chapter, 3, v_ombak,
		'Di dapur, Raka menemukan foto lama: sang penjaga berdiri di samping seorang gadis kecil. Di baliknya tertulis dengan tinta pudar: Sekar, ulang tahun ketujuh. Ibu pemilik warung kemudian bercerita bahwa Sekar adalah putri tunggal sang penjaga, dan ia meninggalkan pulau sepuluh tahun lalu.',
		now() - interval '4 days'
	);

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at)
	values (v_story, v_chapter, 4, v_lentera, v_b4, now() - interval '3 days')
	returning id into v_p4;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at)
	values (v_story, v_chapter, 5, v_ombak, v_b5, now() - interval '2 days')
	returning id into v_p5;

	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, created_at)
	values (v_story, v_chapter, 6, v_lentera, v_b6, now() - interval '1 day')
	returning id into v_p6;

	-- Thread contoh sesuai prototipe: 3 resmi + 1 usulan pembaca (2 dari 3 dukungan).
	select * into v_s1 from private.utf16_find(v_b1, 'kunci kuningan');
	select * into v_s2 from private.utf16_find(v_b2, 'menyala setiap Kamis malam');
	select * into v_s4 from private.utf16_find(v_b4, 'lampu di puncak menyala sendiri');
	select * into v_s5 from private.utf16_find(v_b5, 'Lubang kuncinya baru dan mengilap, sangat berbeda dengan engselnya yang sudah berkarat.');
	select * into v_s6 from private.utf16_find(v_b6, 'syal merah');

	insert into public.threads (
		story_id, name, kind, status, source, opened_by, proposer_id,
		opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
		origin_start, origin_end, origin_quote,
		last_paragraph_id, last_paragraph_idx, last_chapter_number,
		proposed_at_paragraph_count, support_count, promoted_at, created_at
	)
	values (
		v_story, 'Kunci kuningan', 'normal', 'open', 'author', v_ombak, null,
		v_p1, 1, 1, v_s1.start_offset, v_s1.end_offset, 'kunci kuningan',
		v_p1, 1, 1, 1, 0, now() - interval '6 days', now() - interval '6 days'
	)
	returning id into v_t1;

	insert into public.threads (
		story_id, name, kind, status, source, opened_by, proposer_id,
		opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
		origin_start, origin_end, origin_quote,
		last_paragraph_id, last_paragraph_idx, last_chapter_number,
		proposed_at_paragraph_count, support_count, promoted_at, created_at
	)
	values (
		v_story, 'Lampu menyala tiap Kamis', 'normal', 'open', 'author', v_lentera, null,
		v_p2, 2, 1, v_s2.start_offset, v_s2.end_offset, 'menyala setiap Kamis malam',
		v_p4, 4, 1, 2, 0, now() - interval '5 days', now() - interval '5 days'
	)
	returning id into v_t2;

	insert into public.threads (
		story_id, name, kind, status, source, opened_by, proposer_id,
		opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
		origin_start, origin_end, origin_quote,
		last_paragraph_id, last_paragraph_idx, last_chapter_number,
		proposed_at_paragraph_count, support_count, promoted_at, created_at
	)
	values (
		v_story, 'Syal merah berinisial S', 'normal', 'open', 'author', v_lentera, null,
		v_p6, 6, 1, v_s6.start_offset, v_s6.end_offset, 'syal merah',
		v_p6, 6, 1, 6, 0, now() - interval '1 day', now() - interval '1 day'
	)
	returning id into v_t3;

	insert into public.thread_mentions (thread_id, paragraph_id, start_offset, end_offset, action) values
		(v_t1, v_p1, v_s1.start_offset, v_s1.end_offset, 'open'),
		(v_t2, v_p2, v_s2.start_offset, v_s2.end_offset, 'open'),
		(v_t2, v_p4, v_s4.start_offset, v_s4.end_offset, 'touch'),
		(v_t3, v_p6, v_s6.start_offset, v_s6.end_offset, 'open');

	insert into public.threads (
		story_id, name, kind, status, source, opened_by, proposer_id,
		opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
		origin_start, origin_end, origin_quote,
		last_paragraph_id, last_paragraph_idx, last_chapter_number,
		proposed_at_paragraph_count, support_count, created_at
	)
	values (
		v_story, 'Siapa yang mengganti kunci pintu ruang lampu?', 'normal', 'proposed', 'reader',
		v_ombak, v_ombak,
		v_p5, 5, 1, v_s5.start_offset, v_s5.end_offset,
		'Lubang kuncinya baru dan mengilap, sangat berbeda dengan engselnya yang sudah berkarat.',
		v_p5, 5, 1, 6, 2, now() - interval '12 hours'
	)
	returning id into v_tp;

	insert into public.thread_supports (thread_id, user_id) values
		(v_tp, v_ombak),
		(v_tp, v_lentera);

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

-- ---------------------------------------------------------------------------
-- Hak akses fungsi baru & yang diperbarui.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;

revoke execute on function
	public.propose_thread(uuid, text),
	public.support_thread(uuid),
	public.submit_candidate(uuid, text, jsonb, jsonb),
	public.append_solo_paragraph(uuid, text, jsonb, jsonb),
	public.create_story(text, text, text, text, jsonb, boolean, jsonb)
	from public, anon, authenticated;

grant execute on function
	public.propose_thread(uuid, text),
	public.support_thread(uuid),
	public.submit_candidate(uuid, text, jsonb, jsonb),
	public.append_solo_paragraph(uuid, text, jsonb, jsonb),
	public.create_story(text, text, text, text, jsonb, boolean, jsonb)
	to authenticated;
