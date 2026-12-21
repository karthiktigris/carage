#!/usr/bin/env bash
# Apply every migration to a scratch PostgreSQL database and run the SQL tests.
# Needs DATABASE_URL pointing at an empty database you can drop and recreate,
# e.g. postgres://postgres:postgres@localhost:5432/carage_test
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL to a scratch database}"
cd "$(dirname "$0")/../.."

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c 'drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists extensions cascade; drop schema if exists storage cascade; create schema public;'
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do
  echo "applying $f"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$f"
done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/rls_test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/roles_test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/check_in_test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/crm_test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/drvyn_test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/billing_test.sql
