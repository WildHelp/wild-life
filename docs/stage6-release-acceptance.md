# WILD LIFE — final release gate (stage 6)

No production activation from this checklist alone. Preserve the existing upload key, LIVE branch and confirmed DEV checkpoints.

## Engineering evidence
- Verify the exact release commit includes the latest successful paid wallet, refund, rewarded-ad and Android regressions. No unverified code between acceptance and release.
- Validate paid-wallet and ad candidate SQL together against the existing isolated cloud schema, including both independent delivery lineage constraints, Google reward backup/restore and account deletion.
- Validate actual hosted schema and legacy receipts before deployment. Require explicit approval and a rollback/recovery plan; never revoke or replace legacy receipt processing without reconciliation.
- Confirm player package com.wildhelp.wildlife, incremented versionCode versus Play Console, current target SDK requirements, upload key fingerprint and signed AAB verification. Keep DEV package separate.
- Verify production bundle contains no sample AdMob application/ad unit IDs, no DEV tools, no test-only bypasses, no service-account keys or Supabase service credentials. Real identifiers/configuration must be provided and verified, not guessed.
- Update privacy policy, Ads declaration, Data Safety, consent/age treatment and in-app purchases declarations based on final SDK and actual behavior.
- Deploy only after explicit controlled-environment authorization; keep purchase/ad flags closed until backend readiness, scheduler, RTDN, SSV and device acceptance pass.
- Complete stage 4 and stage 5 device acceptance matrices with actual license-test purchases/refunds and test-mode rewarded ads. No real payments or developer live ad clicks required.
- Exercise login/logout, save/restore, all five disciplines, cases, all six temporary items, account switch, offline recovery, and app restart on the signed player test bundle.
- Produce WILD-LIFE-RELEASE.aab only after final acceptance, sign with existing upload key, verify signature and record SHA-256, versionCode, commit, CI run and artifact. Keep previous known-good test artifact.
- Publishing to production is a separate user-approved action.

## Owner prerequisites
The project needs the correct AdMob app ID and rewarded unit ID, configured SSV callback with reward amount 1 / wild_reward, UMP messages and test device setup. The Play Console account must be able to upload an internal-test bundle and provide a license testing account. Do not send secrets through chat; configure them in the appropriate server or console secret store.

A successful engineering build is not proof of real store or advertising acceptance. Record PASS/FAIL evidence for each gate before declaring the final release ready.

## Single internal acceptance build
Do not send the normal disabled-feature APK as a full monetization test. The Google Auth Test workflow has explicit manual input internal_test=true and an unused Play versionCode. The manual internal-test step defaults to the owner's verified public AdMob App ID and rewarded unit ID; optional Actions variables WILD_TEST_ADMOB_APP_ID and WILD_TEST_ADMOB_UNIT_ID can override these together. Use explicit manual app_test_mode=true only after the owner confirms AdMob Test apps mode for exact version 5.5.0-TEST. In that mode the SDK device hash is optional; the generated Android code checks the exact installed version instead of the local SDK device list. This does not prove runtime ad test status: confirm the Test Ad/Test Mode label before interaction and stop if absent. Without this explicit input, the WILD_TEST_ADMOB_DEVICE_ID secret remains mandatory. Keep the real ad unit and server allowlist; do not turn off app-level test mode while the test build is in use. No sample ID fallback. The runner changes only its disposable workspace. Internal AAB/APK artifacts are named WILD-LIFE-INTERNAL-MONETIZATION-AAB/APK, with app label WILD LIFE TEST and version 5.5.0-TEST; never publish to production. The default push build stays disabled. Keep the existing player package and upload key for Play Billing.

Backend must use WILD_MONETIZATION_MODE=internal and WILD_MONETIZATION_TEST_USER_IDS as a comma-separated list of exact authenticated Supabase UUIDs. Paid actions, checkout readiness and ad attempt issuance fail closed for any other account. Verify-play-purchase requires Google's purchaseType=0; this is a post-purchase protection, NOT a guarantee Google will not offer a real charge. Confirm the Play account is a license tester BEFORE opening checkout; use only Google's Test instrument, never a real card. The AdMob native SDK requires either the registered SDK test-device hash or the explicitly confirmed app-version test mode, and a real configured unit in test mode, not sample SSV. No production bypass is included. Do not activate these flags until all relevant backend services and permissions are ready.

Read-only hosted preflight on 08.12.2026: legacy receipt count 0; one existing cloud save; paid wallet and ad attempt tables absent; no development branch reported. Do not overwrite the existing save. Hosted DDL/deployment, server secrets, scheduler and RTDN remain separate steps; review them before enabling the test build. The combined isolated SQL fixture checks paid XP and ad reward lineage on the same save and that refund debt does not touch ordinary gameplay currency.

Owner phone sequence: open Play Console and confirm license testing account, products and unused versionCode; set up AdMob app/unit and test device; configure SSV, consent and server-only credentials; install one signed internal player APK (license testers may sideload if package matches) or the internal-test AAB via Play. Test the complete stage 4 and stage 5 matrices in that one build. Don't install the normal disabled-feature artifact for this purpose.
Official references: https://developer.android.com/google/play/billing/test ; https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products ; https://developers.google.com/admob/android/next-gen/test-ads ; https://developers.google.com/admob/android/next-gen/ssv .


## Hosted migration gate — 2026-12-08
Read-only checks on existing hosted project:
- Four catalog rows match the expected coin counts 100/250/500/1650.
- Legacy purchase receipts: 0; nonzero legacy wallets: 1. Preserve legacy wallet and its existing ordinary-reward behavior; do not copy its balance into the paid wallet.
- Existing cloud saves: 1; invalid revision/payload/size: 0; pre-existing paid/ad lineage markers: 0.
- Legacy credit RPC still executable by service_role. The paid candidate deliberately revokes that privilege, so coordinate replacement of the legacy verification function while checkout is disabled; preserve the legacy RPC and record its original grants for recovery.
- Candidate paid-wallet blob a645037b118860cc405bd2fe1d48f11e0536a5c7; rewarded-ad blob 2155c106864370c67c429394660875756da7951d. Combined fixture already passed isolated CI 48072058893. Recheck hashes before deployment.
- No hosted DDL, grant changes, function deployments or data writes performed by this gate.

Deployment sequence (controlled test only):
1. Recheck actual receipt count and schema immediately before migration. Save a protected recovery copy of the existing database schema, relevant grants, cloud save and legacy balances via the owner-controlled backup mechanism; never put player payloads or credentials in GitHub. Record existing edge-function versions and verify recoverability.
2. Keep checkout and rewarded-ad readiness disabled; take an exclusive deployment window to avoid legacy requests racing the switch. Verify the current legacy endpoint cannot accept new real purchases during the migration.
3. Apply the reviewed paid candidate and ad candidate in one atomic transaction, stripping ONLY their outer BEGIN/COMMIT wrappers, never inner PL/pgSQL blocks; abort on any failure. Use a tracked hosted migration, not blind re-runs. Verify original row counts, existing save revision and payload integrity against the protected baseline, old ordinary wallet unchanged, new tables empty, RLS enabled and all monetization RPCs inaccessible to anon/authenticated roles.
4. Deploy reviewed server functions with readiness false and explicit internal allowlist; only rewarded-ad callback and other documented webhook endpoints may bypass gateway JWT, and each must independently authenticate its intended caller. Check unauthorized/invalid requests fail closed.
5. Configure server-only credentials, Google refund reconciliation/RTDN, SSV, real unit and test device hash; validate with test tools before opening checkout or ad attempts. No production activation.
6. Recovery before any test transaction: disable readiness, restore original legacy endpoint/grants as needed and revert only reviewed schema additions after confirming no new records. After any transaction, disable readiness and reconcile instead of deleting receipt/reward history or blindly reverting a database snapshot. Never overwrite a newer cloud save.


## Signed 55005 device acceptance record — 2026-12-08
Candidate: 5.5.0-TEST, versionCode 55005, CI 48122740167 attempt 2 SUCCESS. Play Console accepted the bundle and showed only the deobfuscation warning; actual availability/install from the internal track is not yet evidenced. Do not create a new build merely to retry Google permissions.

Read-only hosted audit PASS: all 16 paid/ad tables have RLS and no direct INSERT/UPDATE/DELETE for anon/authenticated; all nine inspected ad/credit/void/checkout RPC names deny anon/authenticated EXECUTE. Checkout readiness false, paid receipts/ad attempts/ad transactions/ad deliveries all zero, hourly refund job inactive. These checks do not substitute for runtime acceptance. Google Publisher API still returns 401 permissionDenied with verified identity; retry after propagation, no broad admin grants.

### Entry gates (all must pass before testing the corresponding feature)
- Confirm installed Play version 55005, exact Google Play license tester account and exact allowlisted Supabase account. Stop if a real payment method or non-test checkout is shown. Do not share credentials, order tokens, or screenshots containing payment details.
- For payments: verify successful authenticated Publisher read, complete reconciliation heartbeat, reviewed internal-only functions and readiness configuration; activate scheduler only after verified secure transport and appropriate server configuration. Confirm the non-allowlisted account remains denied.
- For ads: confirm current privacy policy and disclosures, exact 5.5.0-TEST app-level AdMob testing remains enabled, valid consent/age configuration, and reviewed server-only reward path. Stop if ad is not explicitly marked Test Ad/Test Mode; do not click advertising links. Google console signature probe passed but actual device unit/reward callback is still unverified.
- Record initial ordinary coins, paid coins, XP, inventory, save revision and server counts using minimal aggregate evidence. Do not clear or overwrite the existing player save.

### Purchase matrix (all PENDING runtime)
| ID | Action | Expected |
|---|---|---|
| P1 | Open catalog with eligible test account | Four products and Play localized checkout prices; compare UA intended 89/150/300/900 UAH, do not use hardcoded prices as evidence |
| P2 | Successful license-test purchase 100 | Paid coins +100 once, verified owner/product/quantity and consumption |
| P3 | Successful license-test purchase 250 | Paid coins +250 once |
| P4 | Successful license-test purchase 500 | Paid coins +500 once |
| P5 | Successful license-test purchase 1650 | Paid coins +1650 once |
| P6 | Cancel / declined test instrument / pending test payment | No credit until verified completed purchase |
| P7 | Network interruption after payment, retry and restart | Recover same receipt exactly once; consumed token cannot create fresh credit |
| P8 | Spend paid coins, equip/sell item, deliver paid XP; restart | Authoritative paid wallet/inventory and cloud delivery agree; ordinary balances isolated |
| P9 | Refund selected license-test order via approved Play test workflow | Google void scan records once; paid balance or debt reflects refund, ordinary currency unchanged |
| P10 | Switch account / sign out / restore | No cross-account credit, inventory or entitlement leakage |

### Rewarded ad matrix (all PENDING runtime)
Current hosted SQL explicitly defines coins: 10 ordinary coins per completion, cap 5/day; golden: progress for first two completions, one golden case on third, cap 3/day; temporary: one tier-1 item per completion, cap 5/day per item (six supported item types). Day is UTC. These are observed implementation values, not a newly approved balance change. Confirm intended limits before production; do not silently substitute earlier brainstorming values.
| ID | Action | Expected |
|---|---|---|
| A1 | Voluntarily select coin ad, verify Test label and complete | +10 ordinary coins only after verified SSV and one delivery |
| A2 | Close early / no fill / consent unavailable | No completed reward or local credit |
| A3 | Restart/network interruption during delivery | Same attempt restores at most once |
| A4 | Reach five coin completions in same UTC day | Sixth request denied by server cap |
| A5 | Complete three golden placements | Progress 1/3, 2/3, one case on third; fourth denied |
| A6 | Complete temporary placement for each of six item types | Correct tier-1 item, cap enforced per type |
| A7 | Duplicate/tampered callback, incorrect unit or expired event | No extra credit; validate through isolated automated fixtures, never fabricate Google callbacks against hosted endpoint |
| A8 | Switch account while reward is pending | No cross-account delivery; server verifies ownership |
| A9 | Earn ordinary ad reward alongside paid purchase and restore | Independent lineage; no duplicate XP/coins/items |
| A10 | Privacy options and test-ad age treatment | No forced ads, G rating and conservative under-age treatment retained; no ad requests if unavailable |

Stop on unexpected balance, absent test marker, real-payment offer or wrong identity. Record PASS/FAIL and minimal evidence before next step. Final release remains blocked until actual device tests and policy review pass.


### Advertising policy and release stop gate — 2026-12-08
- Current Android source uses GMA Next-Gen SDK `com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk:1.7.0`, G max content rating and conservative TFUA treatment. Google official test-ad guide explicitly supports app-level test mode: https://developers.google.com/admob/android/next-gen/test-ads . Actual Test Ad label remains a device acceptance gate.
- The official Families self-certified list https://support.google.com/googleplay/android-developer/answer/12955712 explicitly lists `com.google.android.gms:play-services-ads` (legacy), not the Next-Gen Maven artifact. Do not infer that Next-Gen is certified merely from the AdMob name. With declared audience 13–15, assess actual applicable child age rules and Play audience scope; if Families applies, verify exact SDK certification or use certified SDK/no ads to children with compliant age handling. G/TFUA alone does not prove Families compliance. Keep public ad rollout closed pending resolution. This is a conditional production policy gate, not a finding that 55005 is rejected.
- Verified privacy.html source in studio repository main, blob 321d5647dfbb90b29bf92bcef6abf2e83e3dac48, includes AdMob and UMP. Public URL could not be fetched through web verification; owner should confirm it opens publicly and displays current text before advertising activation.
- Client code review: checkout uses native session ownership and server `checkout_ready`, Play purchase request sets obfuscated account ID, receipt processing gates on matching owner. No new code defect confirmed in this focused review. No new AAB needed for these documentation checks.
