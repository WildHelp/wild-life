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
Do not send the normal disabled-feature APK as a full monetization test. The Google Auth Test workflow has explicit manual input internal_test=true and an unused Play versionCode. Configure repository Actions variables WILD_TEST_ADMOB_APP_ID and WILD_TEST_ADMOB_UNIT_ID, and secret WILD_TEST_ADMOB_DEVICE_ID (SDK test-device hash, not advertising ID). All three are required; no sample ID fallback. The runner changes only its disposable workspace. Internal AAB/APK artifacts are named WILD-LIFE-INTERNAL-MONETIZATION-AAB/APK, with app label WILD LIFE TEST and version 5.5.0-TEST; never publish to production. The default push build stays disabled. Keep the existing player package and upload key for Play Billing.

Backend must use WILD_MONETIZATION_MODE=internal and WILD_MONETIZATION_TEST_USER_IDS as a comma-separated list of exact authenticated Supabase UUIDs. Paid actions, checkout readiness and ad attempt issuance fail closed for any other account. Verify-play-purchase requires Google's purchaseType=0; this is a post-purchase protection, NOT a guarantee Google will not offer a real charge. Confirm the Play account is a license tester BEFORE opening checkout; use only Google's Test instrument, never a real card. The AdMob native SDK requires its registered test device and a real configured unit in test mode, not sample SSV. No production bypass is included. Do not activate these flags until all relevant backend services and permissions are ready.

Read-only hosted preflight on 08.12.2026: legacy receipt count 0; one existing cloud save; paid wallet and ad attempt tables absent; no development branch reported. Do not overwrite the existing save. Hosted DDL/deployment, server secrets, scheduler and RTDN remain separate steps; review them before enabling the test build. The combined isolated SQL fixture checks paid XP and ad reward lineage on the same save and that refund debt does not touch ordinary gameplay currency.

Owner phone sequence: open Play Console and confirm license testing account, products and unused versionCode; set up AdMob app/unit and test device; configure SSV, consent and server-only credentials; install one signed internal player APK (license testers may sideload if package matches) or the internal-test AAB via Play. Test the complete stage 4 and stage 5 matrices in that one build. Don't install the normal disabled-feature artifact for this purpose.
Official references: https://developer.android.com/google/play/billing/test ; https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products ; https://developers.google.com/admob/android/next-gen/test-ads ; https://developers.google.com/admob/android/next-gen/ssv .
