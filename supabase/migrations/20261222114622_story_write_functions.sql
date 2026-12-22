-- WP-03 · Membuat cerita dan menambah paragraf cerita solo. Semua aditif.

-- ---------------------------------------------------------------------------
-- Rate limit sederhana: satu baris per (pengguna, aksi), jendela tetap. O(1) per panggilan.
-- Hanya tulis yang berhasil yang terhitung (galat membatalkan transaksinya).
-- ---------------------------------------------------------------------------
create table private.rate_limits (
	user_id uuid not null references auth.users (id) on delete cascade,
	action text not null,
	window_start timestamptz not null default now(),
	hits integer not null default 1,
	primary key (user_id, action)
);
alter table private.rate_limits enable row level security;

create or replace function private.hit_rate_limit(p_action text, p_max integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_hits integer;
begin
	insert into private.rate_limits as r (user_id, action)
	values (auth.uid(), p_action)
	on conflict (user_id, action) do update set
		hits = case when r.window_start <= now() - p_window then 1 else r.hits + 1 end,
		window_start = case when r.window_start <= now() - p_window then now() else r.window_start end
	returning r.hits into v_hits;

	if v_hits > p_max then
		raise exception 'rate_limited' using errcode = '54000';
	end if;
end;
$$;

revoke all on function private.hit_rate_limit(text, integer, interval) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Validasi isi paragraf dan catatan proses (keduanya tidak dipercaya).
-- Aturan yang sama ada di src/lib/editor/paragraph.ts untuk penghitung di layar.
-- ---------------------------------------------------------------------------
create or replace function private.clean_paragraph(p_body text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_body text;
begin
	-- Batas kasar dulu, supaya regex tidak dijalankan pada kiriman raksasa.
	if p_body is null or octet_length(p_body) > 8000 then
		raise exception 'invalid_length' using errcode = '22023';
	end if;
	v_body := btrim(regexp_replace(p_body, '\s+', ' ', 'g'), ' ');
	if char_length(v_body) < 300 or char_length(v_body) > 1000 then
		raise exception 'invalid_length' using errcode = '22023';
	end if;
	return v_body;
end;
$$;

revoke all on function private.clean_paragraph(text) from public, anon, authenticated;

create or replace function private.clean_process(p_process jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_duration numeric;
	v_revisions numeric;
begin
	-- Bentuk persis: {"durationMs": bilangan, "revisions": bilangan}. Tidak ada kunci lain.
	if p_process is null or pg_column_size(p_process) > 200 or jsonb_typeof(p_process) <> 'object' then
		raise exception 'invalid_process' using errcode = '22023';
	end if;
	if (select count(*) from jsonb_object_keys(p_process)) <> 2
		or jsonb_typeof(p_process -> 'durationMs') is distinct from 'number'
		or jsonb_typeof(p_process -> 'revisions') is distinct from 'number' then
		raise exception 'invalid_process' using errcode = '22023';
	end if;
	v_duration := (p_process ->> 'durationMs')::numeric;
	v_revisions := (p_process ->> 'revisions')::numeric;
	if v_duration <> trunc(v_duration) or v_duration < 0 or v_duration > 86400000
		or v_revisions <> trunc(v_revisions) or v_revisions < 0 or v_revisions > 100000 then
		raise exception 'invalid_process' using errcode = '22023';
	end if;
	return jsonb_build_object('durationMs', v_duration::bigint, 'revisions', v_revisions::integer);
end;
$$;

revoke all on function private.clean_process(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Buat cerita: cerita + bab 1 + paragraf pembuka (+ ronde 1 untuk kolaborasi).
-- ---------------------------------------------------------------------------
create or replace function public.create_story(
	p_title text,
	p_genre text,
	p_mode text,
	p_body text,
	p_process jsonb,
	p_share_cc boolean default false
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
	v_slug text;
	v_story uuid;
	v_chapter uuid;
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
	-- Daftar yang sama dengan src/lib/game/genres.ts.
	if p_genre is null or p_genre not in ('Misteri', 'Drama', 'Fantasi', 'Fiksi ilmiah', 'Horor',
		'Romansa', 'Petualangan', 'Komedi', 'Keseharian') then
		raise exception 'invalid_genre' using errcode = '22023';
	end if;
	if p_mode is null or p_mode not in ('solo', 'collab') then
		raise exception 'invalid_mode' using errcode = '22023';
	end if;
	v_body := private.clean_paragraph(p_body);
	v_process := private.clean_process(p_process);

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
	values (v_story, v_chapter, 1, v_uid, v_body, v_process);

	if p_mode = 'collab' then
		insert into public.rounds (story_id, number, holder_id, preset, closes_at)
		values (v_story, 1, v_uid, 'normal', now() + interval '24 hours');
	end if;

	return v_slug;
end;
$$;

revoke execute on function public.create_story(text, text, text, text, jsonb, boolean) from public, anon;
grant execute on function public.create_story(text, text, text, text, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Tambah paragraf di cerita solo. Baris cerita dikunci, jadi dua kiriman bersamaan
-- antre: nomor paragraf, penghitung, dan pergantian bab tidak bisa bertabrakan.
-- Biaya: index lookup + hitung paragraf satu bab (maksimal chapter_size <= 100).
-- ---------------------------------------------------------------------------
create or replace function public.append_solo_paragraph(
	p_story_id uuid,
	p_body text,
	p_process jsonb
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
	v_chapter_id uuid;
	v_chapter_number integer;
	v_idx integer;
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
	-- Kiriman ganda (tombol diketuk dua kali) tidak menjadi dua paragraf.
	if exists (
		select 1 from public.paragraphs p
		where p.story_id = v_story.id and p.idx = v_story.paragraph_count and p.body = v_body
	) then
		raise exception 'duplicate_paragraph' using errcode = '23505';
	end if;

	perform private.hit_rate_limit('append_paragraph', 20, interval '10 minutes');

	select c.id, c.number into v_chapter_id, v_chapter_number
	from public.chapters c
	where c.story_id = v_story.id
	order by c.number desc
	limit 1;

	-- Bab penuh: tutup dan buka bab baru. (Voting akhir bab untuk kolaborasi ada di WP-05.)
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
	values (v_story.id, v_chapter_id, v_idx, v_uid, v_body, v_process);

	update public.stories s
	set paragraph_count = v_idx, updated_at = now()
	where s.id = v_story.id;

	return query select v_idx, v_chapter_number;
end;
$$;

revoke execute on function public.append_solo_paragraph(uuid, text, jsonb) from public, anon;
grant execute on function public.append_solo_paragraph(uuid, text, jsonb) to authenticated;
