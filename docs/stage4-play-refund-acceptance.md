# WILD LIFE — Stage 4 payment and refund acceptance

DEV engineering candidate. Do not deploy or enable charging from this document alone.
Preserve LIVE/main and the existing upload key. All native rollout constants and server flags remain disabled.

## Refund policy
Each verified purchase token credits once. A Google-confirmed void is permanently recorded even if credit has not arrived or the original account was deleted. The wallet atomically removes up to the original purchased amount and records the uncovered remainder as paid-wallet debt. Later paid credits and eligible paid coin rewards compensate debt first. Ordinary gameplay and free currency remain separate. Do not interpret debt as a real-world money debt. Reconciliation only revokes entitlements where Google reports a void; a refund without revocation is different. Multi-quantity purchases are unsupported and must stay disabled in Play Console.

## Staged activation order (after explicit approval)
1. Inspect existing hosted schema, legacy purchase ledger, migration and grants; use an isolated database/project first. Do not apply the DEV candidate blindly if existing data needs migration.
2. Configure the four single-quantity products in Play Console; restrict test access to designated license testers. Verify player applicationId and upload signature.
3. Configure the existing publisher service account with minimum required Play permissions. Store its JSON only in server secrets, never in the APK or GitHub source.
4. Deploy the paid wallet RPCs, verify-play-purchase, paid-case-action and reconcile-play-voids together. Configure server-only WILD_VOID_RECONCILE_SECRET (random at least 32 chars), WILD_RTDN_PUSH_EMAIL, WILD_RTDN_AUDIENCE and WILD_RTDN_SUBSCRIPTION. The RTDN/scheduler endpoint must use its own authenticated request checks; if deployed without gateway JWT verification, do that only for this endpoint, not the user-authenticated functions.
5. Configure an hourly trusted server scheduler invoking POST reconcile-play-voids with its secret. Google Play Voided Purchases API is a rolling 30-day source. Configure authenticated Pub/Sub push to the same endpoint with exact subscription, OIDC service account and audience. RTDN is only a signal; the server independently queries Google. Keep periodic scanning even with RTDN. Alert on failed/incomplete scans or outages. Checkout fails closed if the last complete scan exceeds six hours. If a scan outage spans more than 29 days, the history gap is not covered by the API retention window; do not reset the checkpoint or reopen checkout until a manual reconciliation of missing orders has been documented and approved.
6. In a controlled test environment only, enable the server flags and run a complete scan. Confirm wild_paid_checkout_ready returns true. Native checkout requires its own flag plus receipt and case rollout flags and the authenticated server readiness request. Do not enable the player build before end-to-end acceptance.
7. Upload a signed test AAB to the internal test track with a new versionCode. Install through Play using a license-testing account. Never use a real payment method for the test.
8. Verify all four packs, canceled and pending transactions, network interruption after payment, server credit before consume, repeat receipt, app restart, account change, unconsumed receipt recovery. Verify the paid balance and no duplicate reward.
9. Refund with entitlement revocation in Play Console. Verify RTDN trigger or scheduled scan, unspent and partially spent balances, debt offset and repeat void. Confirm ordinary gameplay is unaffected. Test reconciliation outage and checkout refusal.
10. Record evidence and rollback procedure. Disable checkout if any acceptance fails. Real player launch and hosted activation require separate approval.

## Acceptance matrix (license testing only)

Run on a dedicated test Google/Play account and record the starting paid wallet balance. Never select an actual payment card. Each scenario must be verified against the authoritative wallet, not the local gameplay coin counter.

| Scenario | Expected result |
|---|---|
| Successful 100 / 250 / 500 / 1650 coin purchase | Paid wallet increases by that pack's amount exactly once, net of any existing paid-wallet debt. |
| Cancel or decline the Play payment | No credit; ordinary game remains usable. |
| Pending payment | No credit until Google reports PURCHASED. |
| Network loss after successful payment | On reconnection / Play receipt rediscovery, same receipt recovers the original credit; no extra coins. |
| Consume response lost after database credit | Database credit remains, retry does not duplicate it, and already-consumed receipt cannot create new credit. |
| Sign out or switch accounts mid-recovery | No credit to the other account; original owner can recover. |
| Refund and revoke untouched 250 pack (baseline 0) | Paid wallet returns from 250 to 0, debt 0. |
| Refund and revoke 250 after spending 100 (baseline 0) | Paid wallet 0, debt 100; ordinary gameplay coins unchanged. |
| Repeated refund event or repeated poll | No second debit or debt increase. |
| Next 250 pack after debt 100 | Paid wallet 150, debt 0. |
| Refund recorded before delayed receipt verification | No credit; token remains permanently revoked. |
| Reconciliation unavailable or last complete scan too old | Checkout refuses new launch; retry/recovery of existing purchases remains available when server is reachable. |
| Scan outage beyond retention | Checkout stays closed pending documented manual reconciliation. |

Record the Play order ID, product ID, timestamp, masked receipt reference, before/after paid balance and debt, and whether the user received a success/decline/pending message. Do not store raw purchase tokens, access tokens, customer payment details or service account credentials in test notes. A successful test requires exact server balance, expected UI behavior and no unauthorized access. If there is an unexplained discrepancy, disable checkout and retain the ledger for reconciliation rather than deleting receipts.

References:
- https://developers.google.com/android-publisher/voided-purchases
- https://developer.android.com/google/play/billing/rtdn-reference
- https://cloud.google.com/pubsub/docs/authenticate-push-subscriptions
- https://developer.android.com/google/play/billing/test

## Acceptance evidence (do not record raw purchase tokens)
For every test, record build commit/versionCode, test-track account label, product ID, expected/actual server paid balance and debt, Play order status, whether a receipt is pending/consumed, and PASS/FAIL. Use masked order IDs only; never include service-account credentials, auth tokens or full receipt tokens in screenshots or GitHub logs.

| Case | Expected result | Device evidence |
| --- | --- | --- |
| Four packs 100/250/500/1650 | Exactly the configured quantity, price from Play, once per purchase | Not run |
| Cancel or declined payment | No credit; retry remains possible | Not run |
| Pending purchase | No credit until PURCHASED | Not run |
| Loss of connection after payment | Play rediscovery and one authoritative credit | Not run |
| Credit succeeds but consume fails | Same receipt retries without extra credit | Not run |
| Successful credit and consume, then response lost | Wallet refreshed from server, no extra credit | Not run |
| Restart/reinstall before verification | Recover completed unconsumed receipt for the original account | Not run |
| Switch accounts | Never transfer another account's receipt | Not run |
| Refund unspent 250 coins | Reverse 250; paid available 0, debt 0 | Not run |
| Refund 250 after spending 100 | Reverse available 150; debt 100; free gameplay unchanged | Not run |
| Future credit 250 with debt 100 | Debt 0; available rises by 150 | Not run |
| Duplicate void / void-before-credit | No second reversal or new credit | Not run |
| Delayed or malformed reconciliation | Stale checkout refused; existing receipt recovery still possible | Not run |
| Restore connection and complete scan | Checkout readiness restored only after successful scan | Not run |

A passed CI and signed test bundle are engineering evidence, not evidence that real Google Play payments or hosted refunds have succeeded.
