#!/usr/bin/env bash
# Only the disposable CI database may be used.
set -euo pipefail
[[ "${PGDATABASE:-}" == wallet_test && "${PGHOST:-}" == 127.0.0.1 ]]
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# Reuse the tested fixture and commit it in the disposable database.
sed 's/^rollback;$/commit;/' wallet_purchase_isolated.sql > "$tmp/fixture.sql"
# Resolve the candidate path explicitly because the temporary fixture is elsewhere.
sed -i "s|^\\\\ir ../supabase/sql/|\\\\i $(pwd)/../supabase/sql/|" "$tmp/fixture.sql"
psql -X -v ON_ERROR_STOP=1 -f "$tmp/fixture.sql"
u=00000000-0000-0000-0000-000000000001
op1=00000000-0000-0000-0000-000000000021
op2=00000000-0000-0000-0000-000000000022
sql() { psql -X -v ON_ERROR_STOP=1 -Atqc "$1"; }
reset_wallet() {
  sql "delete from wild_internal.wallet_purchases where user_id='$u'; update public.wild_wallets set balance=100 where user_id='$u';"
}
purchase() {
  sql "set statement_timeout='10s'; set request.jwt.claim.sub='$u'; select wild_internal.purchase_wallet_product('$1','test-a');"
}
race() {
  # A held row lock forces both requests to queue before either debit.
  PGAPPNAME=wallet-test-lock psql -X -v ON_ERROR_STOP=1 -Atqc "begin; select balance from public.wild_wallets where user_id='$u' for update; select pg_sleep(4); commit;" >"$tmp/lock" 2>&1 &
  local locker=$!
  local ready=0
  for i in {1..40}; do
    if [[ "$(sql "select count(*) from pg_stat_activity where application_name='wallet-test-lock' and wait_event='PgSleep'")" == 1 ]]; then ready=1; break; fi
    sleep 0.05
  done
  [[ "$ready" == 1 ]]
  PGAPPNAME=wallet-test-a purchase "$1" >"$tmp/a" 2>&1 & local a=$!
  PGAPPNAME=wallet-test-b purchase "$2" >"$tmp/b" 2>&1 & local b=$!
  local queued=0
  for i in {1..40}; do
    if [[ "$(sql "select count(*) from pg_stat_activity where application_name in ('wallet-test-a','wallet-test-b') and wait_event_type='Lock'")" == 2 ]]; then queued=1; break; fi
    sleep 0.05
  done
  wait "$locker"
  local ra=0 rb=0
  wait "$a" || ra=$?
  wait "$b" || rb=$?
  [[ "$queued" == 1 ]]
  [[ "$(sql "select balance from public.wild_wallets where user_id='$u'")" == 40 ]]
  [[ "$(sql "select count(*) from wild_internal.wallet_purchases where user_id='$u'")" == 1 ]]
  if [[ "$1" == "$2" ]]; then
    [[ "$ra" == 0 && "$rb" == 0 ]]
    grep -q '"replayed": true' "$tmp/a" "$tmp/b"
    grep -q '"replayed": false' "$tmp/a" "$tmp/b"
  else
    [[ ( "$ra" == 0 && "$rb" != 0 ) || ( "$ra" != 0 && "$rb" == 0 ) ]]
    grep -q 'Insufficient balance' "$tmp/a" "$tmp/b"
  fi
}
reset_wallet
race "$op1" "$op2"
reset_wallet
race "$op1" "$op1"
echo 'Concurrent wallet regression passed'
