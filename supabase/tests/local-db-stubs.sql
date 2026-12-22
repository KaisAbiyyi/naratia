-- HANYA untuk database test lokal (scripts local-db.sh). Image supabase/postgres tidak membawa
-- bagian auth yang di Supabase dibuat oleh GoTrue. Jangan pernah diterapkan ke project Supabase.
alter table auth.users add column if not exists email_confirmed_at timestamptz;
alter table auth.users add column if not exists email_change_token_new varchar(255);

create table if not exists auth.identities (
	id uuid primary key,
	user_id uuid not null references auth.users (id) on delete cascade,
	provider_id text not null,
	identity_data jsonb not null,
	provider text not null,
	last_sign_in_at timestamptz,
	created_at timestamptz,
	updated_at timestamptz
);

create or replace function auth.jwt() returns jsonb language sql stable as $$
	select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

create or replace function auth.uid() returns uuid language sql stable as $$
	select nullif(auth.jwt() ->> 'sub', '')::uuid;
$$;

grant usage on schema auth to anon, authenticated, postgres;
grant execute on function auth.jwt(), auth.uid() to anon, authenticated, postgres;
grant all on auth.users, auth.identities to postgres;
