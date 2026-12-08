# WILD LIFE — Stage 5 rewarded AdMob engineering plan

Prepared while the stage 4 signed Android CI runs. No SDK or ad activation in this document.

## Scope
Voluntary rewarded ads only; no banners, interstitials, automatic launch ads or forced advertising. Approved placements: (A) 10 ordinary game coins per verified ad, up to 5 ads per UTC day (50 coins); (B) one free golden case after 3 independently opted-in verified ads per UTC day, with visible 0/3 through 3/3 progress. No attempt-restoration placement. The two daily counters are separate: at most 8 reward-bearing ads per account/day for coins and golden case combined; a view cannot increment both. (C) Each of the six existing single-use items (shoes, textbook, calculator, notebook, headphones, watch) can be earned separately for one verified ad, up to 5 verified views per item per UTC day. Keep separate counters keyed by account, UTC day, placement and item; 30 temporary rewards maximum per day, 38 rewarded views total across all placements. Display each item's remaining quota independently. Grant one ordinary-tier temporary item to its existing inventory; never grant permanent ownership. Keep existing discipline restrictions and one-item-per-question rule. No auto-play or parallel ad sessions; ad network availability and anti-fraud checks still apply. Partial case progress resets with the UTC daily period. Display the reset time in local time. Use separate server-authoritative free reward entitlements, not purchased coins or paid-wallet debt. Clearly disclose the three-view requirement before starting; never auto-play subsequent ads. The golden case is the existing golden-case reward distribution, not a paid-wallet case; disclose its chance-based contents. The player may decline each ad and continue ordinary gameplay. Do not introduce a real-money equivalent or add rewards to a paid case ledger.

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
