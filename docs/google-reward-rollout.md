# WILD LIFE 5.5.0 — automatic Google reward rollout

Status: isolated SQL and Android tests passed; hosted deployment not authorized or executed.
Validated SQL run: 47840318648. Signed DEV and player build: 47839150825.

## Deployment order (single transaction)
1. Confirm target project and current schema, existing wallet/reward/cloud-save prerequisites, grants, and no conflicting reward RPC or tables.
2. Apply only supabase/sql/wild_google_reward_transfer_candidate.sql followed by supabase/sql/wild_google_reward_auto_candidate.sql. Do not apply the manual pilot candidate, wallet purchase candidate or equipment candidate as part of this change.
3. Verify global switch false, auto test allowlist empty, RLS enabled on new private tables, no table access for anon/authenticated, no EXECUTE on direct internal candidate functions, authenticated-only public invoker RPC. Verify required private schema usage and PostgREST route availability without transferring funds.
4. Run security advisors and compare with pre-deployment baseline.

## Device acceptance
After owner explicitly approves hosted changes, enroll only an owner-approved test account UUID. Keep global switch false and player bridge disabled. Install signed DEV APK. Verify Google sign-in, a single +100 spendable coin increment, popup, app restart, repeated sign-in, preserved XP and inventory. Inspect only the test account receipt/wallet/cloud state as needed. A DEV APK is not proof of a separate hosted backend.

## Disable / recovery
Remove pilot enrollment and set global switch false. Keep immutable transfer receipts and existing cloud saves; never reset claims, refund blindly, delete receipts or rerun a transfer to fix a failed visual notification. Disabling prevents new requests, not necessarily requests already in flight. Investigate pending receipts before any global activation.

## Final activation
Requires successful real-device acceptance, approved global rollout, player bridge activation in DEV branch, combined tests, signed final APK/AAB and owner acceptance. LIVE/main remains untouched until expressly authorized. Offline save rollback is not fully tamper-proof; paid wallet reserve must never enter local economy.
