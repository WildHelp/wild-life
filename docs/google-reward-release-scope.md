# Google reward: narrow release integration (DEV proposal)
The existing Google reward is credited once to wild_wallets, not s.coins.
Do not copy balance or coins_added into the restorable local save: both replay and lost-response failure are possible.
For 5.5.0 prefer a bounded server-wallet purchase feature rather than migrating all gameplay coins. Display the two balances distinctly and explain how to use the reward. Guest gameplay and existing local prices remain intact.
A suitable first product must have durable account-scoped ownership, a useful gameplay effect, no sale/consumption/transfer, and a server-validated fixed price at or below 100. No existing sellable equipment or helper item qualifies automatically. Do not invent or enable a new product without owner approval. Alternatively a full server-backed economy or server-authoritative save/coin reconciliation is a larger scope, not a simple login fix.
If the owner requires the exact +100 in the existing spendable local balance, a trusted atomic account-save transfer plus rollback protection is required; client-only flags cannot guarantee it.
Before enabling any purchase: test account isolation, retry, lost response, sign-out, restored saves, existing local balance preservation, and server entitlement recovery. Do not deploy to hosted Supabase until explicitly authorized.

## Release boundary for local rollback
The current game deliberately permits offline play and local rollback. A server transfer receipt can prevent a second server debit/credit but cannot distinguish legitimate local earnings from restored or edited coins. Do not promise anti-replay of the existing local economy.
For the free Google reward only, the product choice is between (A) maintaining existing local mechanics and accepting the same rollback limitations as other free local coins, with one server transfer per account and explicit restore confirmation, or (B) retaining server-only funds until a server-authoritative purchase path exists. Paid funds must never use A.
Neither policy is activated by the candidate. A requires owner acceptance of the rollback limitation; B does not meet the requested main-balance behavior. Do not start a full economy rewrite merely to hide this tradeoff.
