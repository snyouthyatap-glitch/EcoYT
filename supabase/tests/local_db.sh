#!/usr/bin/env bash
# 로컬 PostgreSQL에 Supabase 흉내(auth.users, 역할)를 만들고 마이그레이션·예시 데이터를 넣는다.
# 사용: PGURL=postgres://postgres@localhost:54329/jigurobge_test supabase/tests/local_db.sh [시드 날짜]
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${PGURL:?PGURL을 지정해 주세요}"
DB=$(basename "${PGURL%%\?*}")
ADMIN_URL="${PGURL%/*}/postgres"
psql -q "$ADMIN_URL" -c "drop database if exists $DB" -c "create database $DB"
psql -q -v ON_ERROR_STOP=1 "$PGURL" <<'SQL'
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
SQL
for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 "$PGURL" -f "$f"; done
node supabase/seed/generate_demo.mjs "${1:-$(date +%F)}" | psql -q -v ON_ERROR_STOP=1 "$PGURL"
echo "loaded $DB"
