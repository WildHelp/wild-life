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
