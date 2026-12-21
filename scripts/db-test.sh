#!/usr/bin/env bash
# Apply every migration to a throwaway local Postgres, then run the SQL tests.
#
#   scripts/db-test.sh            # migrations + all supabase/tests/*_test.sql
#   KEEP=1 scripts/db-test.sh     # leave the server running for poking around
#
# Needs a local PostgreSQL server (initdb/pg_ctl on PATH or under
# /usr/lib/postgresql/*/bin). Supabase-only pieces (auth, storage roles) are
# stubbed by supabase/tests/_stubs.sql; pg_cron/pg_net/vault are absent, and the
# migrations already skip their cron blocks when those extensions are missing.
# Never touches a real Supabase project.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="$(dirname "$(command -v initdb 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/initdb | sort -V | tail -1)")"
PORT="${PGTEST_PORT:-54329}"
WORK="$(mktemp -d)"
DATA="$WORK/data"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  # Postgres refuses to run as root.
  chown -R postgres "$WORK"
  RUN_AS=(runuser -u postgres --)
fi

cleanup() {
  if [ -z "${KEEP:-}" ]; then
    "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true
    rm -rf "$WORK"
  else
    echo "Server left running on port $PORT (data: $DATA)."
  fi
}
trap cleanup EXIT

"${RUN_AS[@]}" "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)

"${PSQL[@]}" -f "$ROOT/supabase/tests/_stubs.sql" >/dev/null
# 007 backfills columns that 002 grants on, and says it must run right after 001.
ORDERED=("$ROOT/supabase/migrations/001_initial.sql" "$ROOT/supabase/migrations/007_backfill_undocumented_schema.sql")
for f in "$ROOT"/supabase/migrations/*.sql; do
  case "$(basename "$f")" in 001_initial.sql|007_backfill_undocumented_schema.sql) ;; *) ORDERED+=("$f") ;; esac
done
for f in "${ORDERED[@]}"; do
  if ! out="$("${PSQL[@]}" -f "$f" 2>&1)"; then
    echo "FAIL migration $(basename "$f")"
    echo "$out" | grep -v NOTICE | tail -20
    exit 1
  fi
done
echo "ok  migrations applied ($(ls "$ROOT"/supabase/migrations/*.sql | wc -l))"

# The newest migration must be safe to re-run.
LAST="${ORDERED[${#ORDERED[@]}-1]}"
if ! out="$("${PSQL[@]}" -f "$LAST" 2>&1)"; then
  echo "FAIL re-applying $(basename "$LAST")"
  echo "$out" | grep -v NOTICE | tail -20
  exit 1
fi
echo "ok  $(basename "$LAST") re-applies cleanly"

fails=0
for t in "$ROOT"/supabase/tests/*_test.sql; do
  [ -e "$t" ] || continue
  # Each test file runs in its own transaction and is rolled back.
  if out="$( (echo 'begin;'; cat "$ROOT/supabase/tests/_fixtures.sql" "$t"; echo 'rollback;') | "${PSQL[@]}" 2>&1)"; then
    echo "ok  $(basename "$t")"
  else
    echo "FAIL $(basename "$t")"
    echo "$out" | grep -v NOTICE | tail -15
    fails=$((fails + 1))
  fi
done

if [ "$fails" -gt 0 ]; then
  echo "$fails SQL test file(s) failed."
  exit 1
fi
echo "All SQL tests passed."
