-- WP-03 · Aditif terhadap fungsi dev yang sudah ada.
-- ---------------------------------------------------------------------------
-- Reset data contoh sekarang juga membersihkan cerita buatan akun uji (dan rate limit mereka).
-- Cerita yang sudah diisi orang lain (paragraf atau kandidat) tidak dihapus.
-- ---------------------------------------------------------------------------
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

	delete from private.rate_limits l where l.user_id = any (v_test);

	perform private.seed_sample();
end;
$$;

revoke execute on function public.dev_reset_sample() from public, anon;
grant execute on function public.dev_reset_sample() to authenticated;
