# Paid coins — delivery contract (DEV, 2026-12-08)

Status: design only; checkout disabled. Existing local economy and Google reward remain unchanged.

## Finding
`wild-life.html` uses mutable `s.coins` for item/case/skill/equipment purchases and persists it in `wildlife1`. `wild-account550.js` can restore an older snapshot or undo a restore. The existing wallet combines server credits; a paid credit copied into local coins with a local receipt marker is not durable against rollback, and a cumulative purchase total alone cannot distinguish spending from restoring. Never reuse the free Google reward delivery as a repeatable paid credit mechanism.

## Candidate architecture
- Keep verified Play purchase tokens in the authoritative server ledger; one token credits exactly one account/product/quantity. Keep paid balance logically separate from free Google rewards. Do not infer paid balance from the mixed wallet total.
- For signed-in users, paid spending must be an online server-authorized operation with immutable operation ID, account binding, server-defined price, atomic debit and durable entitlement/receipt. Same ID with different parameters fails; concurrent debits cannot overdraw. No client-authorized positive paid delta, no offline paid spending.
- Present a combined balance only if purchase actions can reliably use the server-backed portion. Preserve guest/local earned-coin behavior. Initially prefer earned coins for local purchases; do not silently change costs, rewards or gameplay.
- Paid-funded entitlements need durable identity and reconciliation independent of the replaceable save: case opening, consumable use, resale and upgrades must not be replayable by restoring a pre-operation save. Mixed-funded actions require a defined atomic protocol; do not ship partial support as full integration. Never trust arbitrary client-supplied save payloads as proof of entitlement or spending.
- On retry or reinstall, fetch authoritative balance and outstanding operation results, reconcile by account and immutable receipt. Restore/undo must not replace the paid ledger or resurrect a consumed entitlement. Account switch clears cached paid state. Network loss fails closed for paid actions without removing earned progress.
- Verify Play purchase before durable credit; consume after credit; retry consumption idempotently. Pending purchases do not credit. Refund/void reconciliation must use authoritative Google data and idempotent reversal; if already spent, track deficit separately and prevent further paid spending until resolved. Do not silently remove earned currency or inventory.

## Required implementation gates
1. Inspect current server wallet and purchase schema, cloud RPCs and all coin spending/entitlement paths; define paid/free accounting including historical purchases without double counting.
2. Implement and test isolated ledger/operation primitives, cross-account denial, concurrent debit, replay, crash recovery and refunds. No production deployment until reviewed.
3. Implement per-action durable entitlement and restore integration; test all current coin sinks, rollback, undo, reinstall, account switch, network loss, and existing guest behavior. If this requires broader economy migration, keep checkout disabled until complete.
4. Native Play Billing integration, four existing product IDs, localized Play price, pending and recovery handling; signed test build and real license-tester purchase/refund tests.

This contract is not a claim that the current client or server implements these guarantees.
