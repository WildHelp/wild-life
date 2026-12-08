# Paid case reward catalog — source audit (2026-12-08)

Source: DEV wild-life.html (drawCase30, draw49 wrapper, roll511, showPending505, show511, price504, priceXP505, eqSale510) and knowledge550.js (expandedLoot550 and final wrappers). This is a specification for later server implementation, not a change to the game.

## Premium case (100 coins)
Independent draws:
- XP 1–10: 50%; 11–20: 30%; 21–35: 15%; 36–50: 5%. Uniform integer within each range.
- Item tier 0 (none): 65%; tier 1: 20%; tier 4: 10%; tier 2: 4.5%; tier 3: 0.5%.
- If tier is nonzero, uniform choice from six base items: shoes, textbook, calculator, notebook, headphones, watch.
- XP accompanies item results. Existing sale rule rewardPrice506 uses price504 when tier > 1; otherwise trade508(priceXP505(xp)), where priceXP505 clamps ceil(xp/5) to 1–10. Do not silently change tier 1 sale behavior.
- price504 uses tier 1 floor(base price * .35), tier 4 = 50, tier 2 = 600, tier 3 = 1400, all passed through trade508 (skill-dependent).

## Equipment case (500 coins)
| Outcome | Probability | Range |
|---|---:|---|
| XP, rarity 0 | 35% | 25–150 |
| Coins, rarity 0 | 20% | 50–75 |
| Item, rarity 0 | 15% | 7 slots |
| Coins, rarity 1 | 10% | 100–200 |
| Item, rarity 1 | 10% | 7 slots |
| Coins, rarity 2 | 4% | 700 |
| Item, rarity 2 | 5% | 7 slots |
| Coins, rarity 3 | 0.5% | 1500 |
| Item, rarity 3 | 0.5% | 7 slots |

Uniform integer ranges and uniform slot selection. Equipment base prices by slot: 350, 250, 150, 800, 600, 450, 450. Final eqSale510: rarity 0 min(200,floor(base*.35)), rarity 1 350, rarity 2 600, rarity 3 1400. User can toggle sale before confirming; coin/XP rewards are granted on confirmation.

## DEV-only expansion
knowledge550.js gates expandedLoot550 on testMode AND knowledge550().testLoot === true. Equipment item slot selection expands to 11; premium item selection is replaced with one of 8 knowledge items with conditional probability 8/14. This is not the ordinary production catalog. Do not expose a client-controlled flag on a paid server endpoint.

## Implementation constraints
Server must select and persist outcomes atomically with case consumption; retries return the same outcome. Claim must persist keep/sell decision and grant effects once; mismatching retries must be rejected. Skill-dependent sale and XP allocation need authoritative state, not client input. Batch sizes 1/5/10 must remain supported. Current SQL fixtures are synthetic, not production rewards. Display the actual randomized reward odds before purchase; review Play policy before enabling checkout. No pricing or odds changed in this audit.
