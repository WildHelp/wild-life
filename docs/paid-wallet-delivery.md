# Paid wallet delivery — DEV design gate

2026-12-08. Candidate design, not deployed. Existing s.coins is mutable local gameplay currency and is included in manually restorable saves; existing wild_wallets includes the Google reward. Do not add paid credits to s.coins or treat local save markers as authoritative. Do not change existing free reward semantics.

## Contract
Separate paid entitlement ledger from legacy wallet/free rewards. Each verified Play token credits exactly once, atomically with its receipt; migration must reconcile existing receipts and balances before enabling, never mint a second credit. Server owns paid available balance, spend operations and refund adjustments. Clients cannot supply credited amount, overwrite balance, or change account ownership. Bind purchases and spend requests to authenticated account; require live session for sensitive operations. Use unique operation IDs scoped to account, with immutable request fingerprint and stored outcome. Serialize balance changes. Refunds are idempotent by purchase identity; if already spent, record outstanding debt separately and prevent further paid spending until reconciled. Never blindly subtract from earned local currency.

## Gameplay integration gate
Existing s.coins mutations cover shop items, cases, upgrades, career, missions, sales, business and hero reset. A simple balance accessor or save-time delta observer is not sufficient: a restored inventory can be sold to repeat monetized benefits, and a local save can be edited. Paid-funded actions must commit their authoritative effect and debit together, with deterministic stored outcomes for random cases. Restores must not roll back paid-funded effects or replay sales of paid-funded items. Until a verified reconciliation model exists, keep paid checkout disabled; preserve offline earned gameplay unchanged. Do not claim that separate display alone makes paid coins usable.

## Acceptance cases
- Same purchase token concurrently, retries after timeout, token/account mismatch; exactly one credit.
- Same spend operation concurrently or after network loss; exactly one debit and one effect, stable result; altered payload rejected.
- Two devices spending last funds: at most one succeeds; restore old save cannot recredit or recreate a sold paid-funded item.
- Sign-out, account switch, deleted account, offline, interrupted save and reset: no cross-account paid balance or unintended debit.
- Refund before/after spend and repeated refund; debt and balance reconcile without altering free earned balance.
- Legacy reward and all existing gameplay regressions remain green. Test disposable fixtures before any hosted migration. Real licensed Play test remains necessary.

Next: implement and test isolated paid ledger and idempotent spending primitive, then map authoritative gameplay effects before exposing checkout. No main/LIVE or hosted mutation authorized by this design note.
