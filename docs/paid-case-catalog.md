# Paid case catalog — DEV audit, 2026-12-08

Source: wild-life.html (drawCase30, draw49 wrapper, roll511, showPending505, show511), knowledge550.js (oldDraw550, oldRoll550, expandedLoot550, grant550). This is an audit, not a runtime change.

## Premium (100 coins)

XP roll, independent of item roll: 50% inclusive 1–10; 30% 11–20; 15% 21–35; 5% 36–50. Uniform integer within each range.

Item roll: tier 3 0.5%, tier 2 4.5%, tier 4 10%, tier 1 20%, no item 65%. Uniform choice among six base items when item awarded. Base item prices in index order: 600,350,150,250,450,800. Purchase/open quantities 1,5,10.

Keep: XP plus temporary item if awarded. Sell choice: tier >1 uses price504 (tier 4=50, tier 2=600, tier 3=1400, modified by trade508); tier 0 or 1 uses XP sale value ceil(XP/5) clamped 1..10 then trade508. Tier 1 item is forfeited on sale. Preserve this observed behavior unless explicitly rebalanced.

## Equipment (500 coins)

| Chance | Outcome |
|---|---|
|35%|rank 0 XP 25–150|
|20%|rank 0 coins 50–75|
|15%|rank 0 item|
|10%|rank 1 coins 100–200|
|10%|rank 1 item|
|4%|rank 2 coins 700|
|5%|rank 2 item|
|0.5%|rank 3 coins 1500|
|0.5%|rank 3 item|

Uniform integer in ranges; uniform item slot among seven production slots. Base slot prices: 350,250,150,800,600,450,450. Sale value floor(base*0.35), 200, 600, 1400 by rank. Currency outcomes cannot be toggled to sale. Quantities 1,5,10.

## Test-only expanded loot

knowledge550.js enables additional slots (11 total) and knowledge items (8 of 14 weighted item choices) only when testMode and knowledge550().testLoot are both true. Do not expose these as production odds by default.

## Integration constraints

Server must generate and persist outcome before returning it, use server-defined catalog, preserve stable operation IDs and account ownership, accept only valid keep/sell decisions, apply grants atomically and reject changed finalization retries. The client must not supply authoritative price, random roll, XP, coin amount, skill bonus, or inventory state. Pending results must survive restart/restore. Keep test-only loot separate. Need authoritative skill/item state, refund reconciliation and real UI integration before checkout enabled. Existing local save mutations are not a secure paid delivery implementation. No odds or prices changed by this audit.
