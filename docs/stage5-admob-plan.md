# WILD LIFE — Stage 5 rewarded AdMob engineering plan

Prepared while the stage 4 signed Android CI runs. No SDK or ad activation in this document.

## Scope
Voluntary rewarded ads only; no banners, interstitials, automatic launch ads or forced advertising. The proposed placements are 10 ordinary game coins up to 3 times per day, an additional daily case, and restoration of a discipline attempt. Use separate server-authoritative free reward entitlements, not purchased coins or paid-wallet debt. The latter two placements need a precise gameplay cap and recovery contract before enabling them. Do not introduce a real-money equivalent or add rewards to a paid case ledger.

## Implementation order
1. Pin the official Google Mobile Ads Next-Gen Android SDK and UMP dependencies compatible with minSdk 26. Use Google's documented sample app and rewarded unit IDs in a test-only flavor; production ads remain disabled until a real app/ad unit is configured and release approval is recorded.
2. Request UMP consent information on each app launch; show the required consent form and a privacy options entry where required. Request ads only when canRequestAds is true. Never require ad consent to play ordinary gameplay.
3. Implement an Android-native rewarded-ad lifecycle with one explicit user tap, one in-flight ad, loading/error/dismissal handling, activity/session checks, and no automatic ad show. Disable buttons if the placement is unavailable.
4. Bind each offered reward to an authenticated account, placement, and a server-generated unique attempt. Set SSV custom data before show. Server verifies Google's exact callback signature and trusted public key, validates unit/placement/attempt, and atomically deduplicates by transaction ID and attempt. No reward from the WebView callback alone.
5. Persist completed free rewards; enforce daily caps server-side and restore pending rewards across app restart/network loss. Use explicit game-save lineage for local gameplay delivery. A dismiss/fail without completion does not grant a reward. Keep guest play fully functional without ads.
6. Test official demo ads and signed SSV test callbacks. Tests: duplicate callback, wrong account, bad signature, exhausted daily cap, early close, no fill, consent rejection, lost connection, account switch, repeated tap, recovery. Update privacy/data safety declarations before release.
7. Signed AAB build and device acceptance remain separate gates. No real-ad traffic in automated tests.

## Official references
- https://developers.google.com/admob/android/next-gen/quick-start
- https://developers.google.com/admob/android/next-gen/rewarded
- https://developers.google.com/admob/android/next-gen/privacy
- https://developers.google.com/admob/android/next-gen/ssv
- https://developers.google.com/admob/android/next-gen/test-ads
