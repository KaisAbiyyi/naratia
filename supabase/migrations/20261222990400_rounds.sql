-- WP-04 · Ronde, suara & penutupan ronde (docs/design.md §2, docs/tech-plan.md §5).
-- Semua tulis lewat fungsi security definer. Pesan galat = kunci yang dipetakan UI.

-- ---------------------------------------------------------------------------
-- Kolom ronde baru.
--   vote_extended : ronde sudah sekali diperpanjang karena tidak ada suara (berikutnya diundi).
--   pick_until    : ronde sudah habis waktunya dan menunggu pemegang estafet memilih.
-- ---------------------------------------------------------------------------
alter table public.rounds add column vote_extended boolean not null default false;
alter table public.rounds add column pick_until timestamptz;

-- Satu kandidat aktif per penulis per ronde. Kandidat yang gugur (WP-09) boleh dikirim ulang.
create unique index candidates_one_active_per_author
	on public.candidates (round_id, author_id) where status = 'active';

-- ---------------------------------------------------------------------------
-- Satu-satunya tempat angka ronde. Yang ditandai [TBD] di design.md boleh di-tuning.
-- ---------------------------------------------------------------------------
create table private.round_config (
	id boolean primary key default true check (id),
	body_min integer not null default 300,                      -- [TBD]
	body_max integer not null default 1000,                     -- [TBD]
	holder_pick_window interval not null default '12 hours',    -- [TBD]
	max_empty_extensions integer not null default 3,            -- [TBD] lalu cerita "tidur"
	submit_limit integer not null default 10,                   -- kiriman per pengguna ...
	submit_window interval not null default '1 hour',           -- ... per jendela waktu
	duration_kilat interval not null default '1 hour',
	duration_normal interval not null default '24 hours',
	duration_panjang interval not null default '3 days'
);
insert into private.round_config default values;

-- Satu baris per pengguna per aksi: tidak tumbuh dengan riwayat.
create table private.rate_limits (
	user_id uuid not null references public.profiles (id) on delete cascade,
	action text not null,
	window_start timestamptz not null,
	hits integer not null,
	primary key (user_id, action)
);

create function private.round_duration(p_preset text)
returns interval
language sql
stable
set search_path = ''
as $$
	select case p_preset
		when 'kilat' then c.duration_kilat
		when 'panjang' then c.duration_panjang
		else c.duration_normal
	end
	from private.round_config c;
$$;

create function private.hit_rate_limit(p_user uuid, p_action text, p_limit integer, p_window interval)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_hits integer;
begin
	insert into private.rate_limits as r (user_id, action, window_start, hits)
	values (p_user, p_action, now(), 1)
	on conflict (user_id, action) do update set
		window_start = case when r.window_start <= now() - p_window then now() else r.window_start end,
		hits = case when r.window_start <= now() - p_window then 1 else r.hits + 1 end
	returning hits into v_hits;

	if v_hits > p_limit then
		raise exception 'rate_limited' using errcode = 'P0001';
	end if;
end;
$$;

-- ===========================================================================
-- TITIK KAIT. Kosong di WP-04. WP berikutnya mengisinya dengan `create or replace`.
-- Semuanya berjalan di dalam transaksi pemanggil, dengan baris ronde sudah terkunci.
-- ===========================================================================

-- HOOK WP-06 (gerbang membaca), WP-07 (klaim thread), WP-08 (tinta -10).
create function private.hook_candidate_submitted(p_candidate_id uuid)
returns void language plpgsql set search_path = '' as $$ begin end $$;

-- HOOK WP-06 (gerbang membaca), WP-08 (tinta +3, batas harian).
create function private.hook_vote_cast(p_round_id uuid, p_voter_id uuid)
returns void language plpgsql set search_path = '' as $$ begin end $$;

-- HOOK WP-09: putus keberatan, gugurkan kandidat dengan keberatan sah (status 'disqualified',
-- kurangi rounds.candidate_count), tandai sengketa. Dipanggil sebelum suara dihitung.
create function private.hook_resolve_objections(p_round_id uuid)
returns void language plpgsql set search_path = '' as $$ begin end $$;

-- HOOK WP-07: perbarui thread yang disentuh atau ditutup oleh paragraf pemenang.
create function private.hook_apply_threads(p_candidate_id uuid, p_paragraph_id uuid)
returns void language plpgsql set search_path = '' as $$ begin end $$;

-- HOOK WP-08: bayar menang x pengali, pengembalian 5, bonus thread, bounty, keberatan.
-- p_winner_candidate_id null = ronde ditutup tanpa pemenang (cerita tidur, bounty kembali).
create function private.hook_pay_ink(p_round_id uuid, p_winner_candidate_id uuid)
returns void language plpgsql set search_path = '' as $$ begin end $$;

-- HOOK WP-05: akhir bab (status 'voting', bab baru) atau cerita tamat. Kalau hook ini membuat
-- cerita tidak lagi 'active', ronde berikutnya tidak dibuka.
create function private.hook_paragraph_appended(p_story_id uuid, p_chapter_id uuid, p_paragraph_id uuid)
returns void language plpgsql set search_path = '' as $$ begin end $$;

-- ---------------------------------------------------------------------------
-- Kirim kandidat. O(log n).
-- ---------------------------------------------------------------------------
create function public.submit_candidate(p_round_id uuid, p_body text, p_process jsonb default null)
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
	v_id uuid;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;

	select * into v_cfg from private.round_config;
	v_body := regexp_replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), '^\s+|\s+$', '', 'g');
	if char_length(v_body) not between v_cfg.body_min and v_cfg.body_max then
		raise exception 'invalid_length' using errcode = '22023';
	end if;
	if p_process is not null
		and (jsonb_typeof(p_process) <> 'object' or octet_length(p_process::text) > 1000) then
		raise exception 'invalid_process' using errcode = '22023';
	end if;

	select * into v_round from public.rounds r where r.id = p_round_id for update;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	select s.mode, s.status into v_mode, v_story_status
	from public.stories s where s.id = v_round.story_id;
	if v_mode <> 'collab' then
		raise exception 'not_collab' using errcode = 'P0001';
	end if;
	-- clock_timestamp, bukan now(): waktu setelah kunci didapat.
	if v_round.status <> 'open' or v_story_status <> 'active'
		or v_round.closes_at <= clock_timestamp() then
		raise exception 'round_closed' using errcode = 'P0001';
	end if;

	perform private.hit_rate_limit(v_uid, 'submit_candidate', v_cfg.submit_limit, v_cfg.submit_window);

	begin
		insert into public.candidates (round_id, author_id, body, process_json)
		values (p_round_id, v_uid, v_body, p_process)
		returning id into v_id;
	exception when unique_violation then
		raise exception 'candidate_exists' using errcode = '23505';
	end;

	update public.rounds set candidate_count = candidate_count + 1 where id = p_round_id;
	perform private.hook_candidate_submitted(v_id);
	return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Beri suara. O(log n). Kunci `for share`: pemilih tidak saling menunggu, tapi
-- penutupan ronde menunggu semua suara yang sedang berjalan.
-- ---------------------------------------------------------------------------
create function public.cast_vote(p_round_id uuid, p_candidate_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_round public.rounds;
	v_mode text;
	v_story_status text;
	v_author uuid;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;
	if not exists (select 1 from public.profiles p where p.id = v_uid) then
		raise exception 'profile_required' using errcode = '42501';
	end if;

	select * into v_round from public.rounds r where r.id = p_round_id for share;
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

	select c.author_id into v_author from public.candidates c
	where c.id = p_candidate_id and c.round_id = p_round_id and c.status = 'active';
	if not found then
		raise exception 'invalid_candidate' using errcode = '22023';
	end if;
	if v_author = v_uid then
		raise exception 'own_candidate' using errcode = '42501';
	end if;

	begin
		insert into public.votes (round_id, voter_id, candidate_id)
		values (p_round_id, v_uid, p_candidate_id);
	exception when unique_violation then
		raise exception 'already_voted' using errcode = '23505';
	end;

	perform private.hook_vote_cast(p_round_id, v_uid);
end;
$$;

-- ---------------------------------------------------------------------------
-- Selesaikan ronde. Pemanggil WAJIB sudah mengunci baris ronde dengan `for update`.
-- p_winner null = tidak ada kandidat sampai batas perpanjangan: cerita tidur.
-- O(k log n), k = kandidat di ronde ini.
-- ---------------------------------------------------------------------------
create function private.finish_round(p_round public.rounds, p_winner uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_winner public.candidates;
	v_idx integer;
	v_chapter uuid;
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
	returning paragraph_count into v_idx;

	select ch.id into v_chapter from public.chapters ch
	where ch.story_id = p_round.story_id
	order by ch.number desc limit 1;

	-- Penanda "kapan ditulis" = waktu kandidat dikirim.
	insert into public.paragraphs (story_id, chapter_id, idx, author_id, body, process_json, created_at)
	values (p_round.story_id, v_chapter, v_idx, v_winner.author_id, v_winner.body,
		v_winner.process_json, v_winner.created_at)
	returning id into v_paragraph;

	perform private.hook_apply_threads(p_winner, v_paragraph);
	perform private.hook_pay_ink(p_round.id, p_winner);
	perform private.hook_paragraph_appended(p_round.story_id, v_chapter, v_paragraph);

	-- Ronde berikutnya: pemenang jadi pemegang estafet. Preset Normal sampai dia memilih (WP-05).
	insert into public.rounds (story_id, number, holder_id, preset, closes_at)
	select p_round.story_id, p_round.number + 1, v_winner.author_id, 'normal',
		now() + private.round_duration('normal')
	from public.stories s
	where s.id = p_round.story_id and s.status = 'active';
end;
$$;

-- ---------------------------------------------------------------------------
-- Aturan penutupan (tabel design.md §2). Idempoten: baris ronde dikunci lalu
-- statusnya diperiksa ulang. O((k + v) log n), k = kandidat, v = suara ronde ini.
-- ---------------------------------------------------------------------------
create function private.close_round(p_round_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
	v_round public.rounds;
	v_cfg private.round_config;
	v_winner uuid;
	v_votes bigint;
	v_count bigint;
begin
	select * into v_round from public.rounds r where r.id = p_round_id for update;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	if v_round.status <> 'open' then
		return 'already_closed';
	end if;
	if coalesce(v_round.pick_until, v_round.closes_at) > now() then
		return case when v_round.pick_until is null then 'not_due' else 'awaiting_pick' end;
	end if;

	select * into v_cfg from private.round_config;
	perform private.hook_resolve_objections(p_round_id);

	-- Suara terbanyak, seri → kiriman paling awal. Hanya kandidat aktif.
	select c.id, coalesce(t.n, 0), count(*) over ()
	into v_winner, v_votes, v_count
	from public.candidates c
	left join (
		select v.candidate_id, count(*) as n from public.votes v
		where v.round_id = p_round_id group by v.candidate_id
	) t on t.candidate_id = c.id
	where c.round_id = p_round_id and c.status = 'active'
	order by coalesce(t.n, 0) desc, c.created_at, c.id
	limit 1;

	if not found then
		-- Tidak ada kandidat: perpanjang, setelah batasnya cerita tidur.
		if v_round.extended_count - v_round.vote_extended::integer < v_cfg.max_empty_extensions then
			update public.rounds
			set closes_at = now() + private.round_duration(preset),
				extended_count = extended_count + 1, pick_until = null
			where id = p_round_id;
			return 'extended';
		end if;
		perform private.finish_round(v_round, null);
		return 'sleeping';
	end if;

	-- Ada suara, atau cuma satu kandidat.
	if v_votes > 0 or v_count = 1 then
		perform private.finish_round(v_round, v_winner);
		return 'won';
	end if;

	-- Beberapa kandidat tanpa suara, sudah pernah diperpanjang: diundi.
	if v_round.vote_extended then
		select c.id into v_winner from public.candidates c
		where c.round_id = p_round_id and c.status = 'active'
		order by random() limit 1;
		perform private.finish_round(v_round, v_winner);
		return 'won';
	end if;

	-- Pemegang estafet memilih dulu, kalau ada dan bukan kandidat.
	if v_round.pick_until is null and v_round.holder_id is not null and not exists (
		select 1 from public.candidates c
		where c.round_id = p_round_id and c.author_id = v_round.holder_id and c.status = 'active'
	) then
		update public.rounds set pick_until = now() + v_cfg.holder_pick_window where id = p_round_id;
		return 'awaiting_pick';
	end if;

	-- Pemegang estafet ikut menulis, tidak ada, atau tidak memilih: perpanjang sekali.
	update public.rounds
	set closes_at = now() + private.round_duration(preset),
		extended_count = extended_count + 1, vote_extended = true, pick_until = null
	where id = p_round_id;
	return 'extended';
end;
$$;

-- Penutupan malas saat halaman dibuka. Aman untuk tamu: tidak bisa menutup lebih awal.
-- Kalau belum waktunya, tidak mengunci apa pun.
create function public.close_round(p_round_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_round public.rounds;
begin
	select * into v_round from public.rounds r where r.id = p_round_id;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	if v_round.status <> 'open' then
		return 'already_closed';
	end if;
	if coalesce(v_round.pick_until, v_round.closes_at) > now() then
		return case when v_round.pick_until is null then 'not_due' else 'awaiting_pick' end;
	end if;
	return private.close_round(p_round_id);
end;
$$;

-- Dipanggil pg_cron tiap menit. Satu pernyataan memilih dan mengunci semua ronde jatuh tempo
-- (index parsial rounds_open_closes_idx), melewati yang sedang ditangani transaksi lain.
-- Ronde yang gagal dibatalkan sendiri (subtransaksi) tanpa menggagalkan yang lain.
create function private.try_close_round(p_round_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
begin
	return private.close_round(p_round_id);
exception when others then
	raise warning 'close_round % gagal: %', p_round_id, sqlerrm;
	return 'error';
end;
$$;

create function private.close_due_rounds()
returns integer
language sql
security definer
set search_path = ''
as $$
	select count(private.try_close_round(due.id))::integer
	from (
		select r.id from public.rounds r
		where r.status = 'open' and r.closes_at <= now()
			and (r.pick_until is null or r.pick_until <= now())
		order by r.closes_at
		limit 200
		for update skip locked
	) due;
$$;

-- ---------------------------------------------------------------------------
-- Pemegang estafet memilih pemenang (hanya saat ronde menunggu pilihannya).
-- ---------------------------------------------------------------------------
create function public.pick_winner(p_round_id uuid, p_candidate_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := auth.uid();
	v_round public.rounds;
begin
	if v_uid is null then
		raise exception 'not_authenticated' using errcode = '28000';
	end if;

	select * into v_round from public.rounds r where r.id = p_round_id for update;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	if v_round.holder_id is distinct from v_uid then
		raise exception 'not_holder' using errcode = '42501';
	end if;
	if v_round.status <> 'open' or v_round.pick_until is null
		or v_round.pick_until <= clock_timestamp() then
		raise exception 'pick_not_allowed' using errcode = 'P0001';
	end if;
	if not exists (
		select 1 from public.candidates c
		where c.id = p_candidate_id and c.round_id = p_round_id and c.status = 'active'
	) then
		raise exception 'invalid_candidate' using errcode = '22023';
	end if;

	perform private.finish_round(v_round, p_candidate_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Membaca hasil. Penulis dan jumlah suara HANYA setelah ronde ditutup.
-- ---------------------------------------------------------------------------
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
	created_at timestamptz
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
		coalesce(t.n, 0)::integer, c.id is not distinct from v_winner, c.created_at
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

-- Kandidat milik pemanggil (untuk mematikan tombol Pilih pada tulisan sendiri).
create function public.my_candidate_ids(p_round_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
	select c.id from public.candidates c
	where c.round_id = p_round_id and c.author_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Alat /dev. Gerbang sama dengan dev_reset_sample (flag + akun uji), dan hanya
-- untuk cerita contoh atau cerita buatan akun uji. Mengembalikan id ronde terbuka.
-- ---------------------------------------------------------------------------
create function private.require_dev_round(p_story_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
	v_round uuid;
begin
	if not coalesce((select f.value from private.app_flags f where f.key = 'dev_tools'), false) then
		raise exception 'dev_tools_disabled' using errcode = '42501';
	end if;
	if coalesce((auth.jwt() -> 'app_metadata' ->> 'test_account')::boolean, false) is not true then
		raise exception 'test_account_required' using errcode = '42501';
	end if;
	if not exists (
		select 1 from public.stories s
		join auth.users u on u.id = s.created_by
		where s.id = p_story_id and (
			s.slug in ('mercusuar-pulau-garam', 'pasar-malam-terakhir', 'kota-yang-lupa-hujan')
			or u.raw_app_meta_data ->> 'test_account' = 'true'
		)
	) then
		raise exception 'story_not_allowed' using errcode = '42501';
	end if;

	select r.id into v_round from public.rounds r
	where r.story_id = p_story_id and r.status = 'open'
	for update;
	if not found then
		raise exception 'round_not_found' using errcode = 'P0002';
	end if;
	return v_round;
end;
$$;

-- "Tutup ronde sekarang". Saat menunggu pemegang estafet, ini menghabiskan waktu pilihnya.
create function public.dev_close_round(p_story_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_round uuid := private.require_dev_round(p_story_id);
begin
	update public.rounds
	set closes_at = least(closes_at, now()),
		pick_until = case when pick_until is null then null else now() end
	where id = v_round;
	return private.close_round(v_round);
end;
$$;

-- "Majukan waktu 1 jam".
create function public.dev_advance_time(p_story_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_round uuid := private.require_dev_round(p_story_id);
begin
	update public.rounds
	set opens_at = opens_at - interval '1 hour',
		closes_at = closes_at - interval '1 hour',
		pick_until = pick_until - interval '1 hour'
	where id = v_round;
	return private.close_round(v_round);
end;
$$;

-- "Tambah kandidat dari akun uji": akun uji yang belum punya kandidat, selain pemanggil lebih dulu.
create function public.dev_add_test_candidate(p_story_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_round uuid := private.require_dev_round(p_story_id);
	v_author uuid;
	v_name text;
	v_id uuid;
begin
	if exists (select 1 from public.rounds r where r.id = v_round and r.closes_at <= clock_timestamp()) then
		raise exception 'round_closed' using errcode = 'P0001';
	end if;

	select p.id, p.username into v_author, v_name
	from public.profiles p
	join auth.users u on u.id = p.id
	where u.raw_app_meta_data ->> 'test_account' = 'true'
		and not exists (
			select 1 from public.candidates c
			where c.round_id = v_round and c.author_id = p.id and c.status = 'active'
		)
	order by (p.id = auth.uid()), p.username
	limit 1;
	if not found then
		raise exception 'no_test_account_left' using errcode = 'P0001';
	end if;

	insert into public.candidates (round_id, author_id, body)
	values (v_round, v_author, format(
		'Kandidat uji dari %s. ', v_name) || repeat(
		'Angin malam membawa bau garam, dan cerita ini menunggu seseorang melanjutkannya. ', 4))
	returning id into v_id;

	update public.rounds set candidate_count = candidate_count + 1 where id = v_round;
	return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak akses. Skema private sudah tertutup; execute dicabut juga sebagai lapis kedua.
-- ---------------------------------------------------------------------------
revoke all on private.round_config, private.rate_limits from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

revoke execute on function
	public.submit_candidate(uuid, text, jsonb),
	public.cast_vote(uuid, uuid),
	public.pick_winner(uuid, uuid),
	public.my_candidate_ids(uuid),
	public.close_round(uuid),
	public.get_round_results(uuid),
	public.dev_close_round(uuid),
	public.dev_advance_time(uuid),
	public.dev_add_test_candidate(uuid)
	from public, anon, authenticated;

grant execute on function
	public.submit_candidate(uuid, text, jsonb),
	public.cast_vote(uuid, uuid),
	public.pick_winner(uuid, uuid),
	public.my_candidate_ids(uuid),
	public.dev_close_round(uuid),
	public.dev_advance_time(uuid),
	public.dev_add_test_candidate(uuid)
	to authenticated;

grant execute on function public.close_round(uuid), public.get_round_results(uuid)
	to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Penjadwal. cron.schedule dengan nama yang sama memperbarui job, bukan menggandakan.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('naratia-close-rounds', '* * * * *', 'select private.close_due_rounds()');

-- Riwayat pg_cron bertambah 1440 baris per hari: simpan 7 hari saja.
select cron.schedule(
	'naratia-cron-history', '17 3 * * *',
	$$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
