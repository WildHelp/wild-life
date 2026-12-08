# WILD LIFE — Stage 5 rewarded ads acceptance

DEV candidate; do not enable real ad traffic from this document alone. Preserve LIVE/main and signed upload key. No forced placements.

## Confirmed reward contract
- Coins: 10 ordinary in-game coins per verified view; five per UTC day.
- Golden case: three independent verified opt-ins for one ordinary golden case per UTC day; partial progress resets at UTC midnight. The actual case is added to s.cases and opens through the existing game case workflow.
- Six temporary items: each item has its own five-view quota per UTC day; one ordinary-tier, single-use item per verified view. No permanent item grant.
- Theoretical maximum 38 verified views/day; 36 transferable grants. No paid currency or paid-debt mutation.
- Server records the issue-day UTC bucket; a valid delayed callback uses that bucket. An abandoned attempt expires after five minutes. A delayed callback is honored within the timestamp window and available quota; a cap-exhausted callback cannot create an extra grant.
- Google callbacks are verified using its published P-256 keys, exact signed query bytes, unit, reward fields, opaque attempt UUID and unique transaction ID. No local reward on the SDK's earned callback.
- Rewards persist until authenticated delivery to the existing exact-revision cloud save. The client automatically claims verified entitlements when an existing cloud revision matches; a conflict stops automatic retries for that entitlement/revision and prompts the player to back up current progress or recover. Manual retry remains available. Local pending journal preserves gameplay and protects against stale restore. Local ordinary gameplay is not a tamper-proof server wallet.

## Activation prerequisites
1. Inspect the hosted schema and cloud-save RPCs, and test candidate paid and ad SQL together in an isolated database before applying to any hosted project. No blind migration.
2. Register the player package in AdMob. Configure the real application ID and rewarded unit. The DEV candidate contains Google's sample IDs only and a false native rollout switch. Keep production rollout disabled. Pin GMA Next-Gen 1.7.0 and UMP 4.0.0 as tested, or revalidate any dependency upgrade.
3. Configure consent messages, privacy options and the intended age classification before enabling SDK initialization. Review Play Data Safety and privacy policy for advertising identifier, SDK data collection and consent. Ordinary gameplay must remain available if consent is denied or ads are unavailable.
4. Configure the real rewarded ad unit's reward amount **1**, reward item **wild_reward**, and SSV callback URL of the rewarded-ad Edge Function. Use the exact ad_unit value from Google's verified callback in WILD_ADMOB_SSV_UNIT (not an assumed format). Never use the sample unit as proof of real SSV integration.
5. Deploy the isolated-tested SQL and Edge Function. The callback endpoint must accept unsigned gateway GET requests because Google has no Supabase JWT; the function itself verifies Google's ECDSA signature before writing. All player POST requests authenticate through auth.getUser. Restrict the gateway exception to rewarded-ad only. WILD_REWARDED_ADS_READY remains false until configuration is approved.
6. Test UI with Google's sample rewarded unit and then test the configured real unit with registered test devices/test mode and AdMob SSV testing tool. Never generate real impressions from developers or automated tests. Do not activate real ads before acceptance.
7. Release only after passing signed bundle checks and device tests, with correct real IDs, age/privacy settings and production flag review.

## Device and integration acceptance (all not run until real device/configuration available)

| Scenario | Expected |
| --- | --- |
| First launch / consent required | UMP flow before ad initialization; no ad forced |
| Declined consent or unavailable ad | Normal gameplay remains available |
| Privacy options entry | Visible when UMP requires it; consent choices can change |
| Five coin views then sixth | 50 ordinary coins total, sixth blocked |
| Three golden views | One case; no reward after first two except progress |
| Six individual item counters | Five of each; sixth for same item blocked, others independent |
| Ad closes early / no fill | No reward from client; state may show pending until expiration |
| Native earned callback without signed SSV | No grant |
| Valid SSV with duplicated transaction | One grant |
| Bad signature, unit, attempt or timestamp | No grant |
| Background / rapid repeated tap | No second or background ad |
| Account switch during load | No cross-account reward or show |
| Midnight reset | Separate UTC-day caps; local reset time shown |
| Lost connection after completed view | Entitlement available on server after valid SSV |
| Save conflict / reload / duplicate delivery | Preserve local progress, grant once, recover safely |
| Existing paid balance | Unchanged by free ad rewards |
| Final signed release | Correct real IDs, policy and test evidence; no sample IDs in production |

References:
- https://developers.google.com/admob/android/next-gen/rewarded
- https://developers.google.com/admob/android/next-gen/rewarded/single-load
- https://developers.google.com/admob/android/next-gen/privacy
- https://developers.google.com/admob/android/ssv
- https://developers.google.com/admob/android/next-gen/test-ads
- https://developers.google.com/admob/android/next-gen/rel-notes
