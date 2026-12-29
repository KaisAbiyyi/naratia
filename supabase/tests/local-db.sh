#!/usr/bin/env bash
# Database test lokal untuk src/lib/server/db/rounds.integration.spec.ts.
#   bash supabase/tests/local-db.sh up     # buat ulang dan terapkan semua migrasi
#   bash supabase/tests/local-db.sh down   # hapus container
set -euo pipefail

NAME=naratia-wp04-db
IMAGE=public.ecr.aws/supabase/postgres:17.12.0.000
DIR="$(cd "$(dirname "$0")/.." && pwd)"

sql() { docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$1" -d postgres >/dev/null; }

docker rm -f "$NAME" >/dev/null 2>&1 || true
[ "${1:-up}" = down ] && exit 0

docker run -d --name "$NAME" -p 127.0.0.1:55404:5432 -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
	sleep 2
	docker exec "$NAME" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break
done

sql supabase_admin <"$DIR/tests/local-db-stubs.sql"
for file in "$DIR"/migrations/*.sql; do
	echo "migrasi: $(basename "$file")"
	sql postgres <"$file"
done
echo "siap."
