# DEV wallet integration — shop audit, 2026-12-07

Source: wild-life.html, eqSlots510, eqNames510, eqBuy510, eqSell510, eqSale510, eqUpgrade510, eqCase510 and purchase4.

Proposed stable product IDs (not enabled, not yet client contracts):

| Product ID | Slot | Basic item | Price | Base resale |
| --- | ---: | --- | ---: | ---: |
| equipment.basic.head | 0 | Кепка | 350 | 122 |
| equipment.basic.clothes | 1 | Футболка | 250 | 87 |
| equipment.basic.phone | 2 | Смартфон Basic | 150 | 52 |
| equipment.basic.watch | 3 | Годинник Basic | 800 | 280 |
| equipment.basic.shoes | 4 | Кеди | 600 | 210 |
| equipment.basic.backpack | 5 | Рюкзак Basic | 450 | 157 |
| equipment.basic.wallet | 6 | Гаманець Basic | 450 | 157 |

Prices are from eqSlots510. Base resale is floor(price * 0.35) from eqSale510, before any later wrappers or bonuses; final effective sale price must be audited separately.

These are not immutable entitlements: eqSell510 allows sale while not equipped, eqUpgrade510 changes level, eqCase510 can generate equipment. Current basic shop prevents purchase when the same slot and rarity 0 are already present, but permits repurchase after sale. Do not map these products to the permanent_item=true candidate, which would prohibit repurchase permanently.

Legacy items (items array) also have sale paths. Temporary items are consumed. Life assets use sequential upgrades, hero-specific price discounts and minimum levels; do not expose them through a fixed-price catalog without server-side prerequisites. Skills and cases need separate semantics.

Next candidate: authoritative equipment instances with stable instance IDs, active/sold status and level; atomic purchase/sale, idempotent receipts and server-authoritative recovery. Keep current game balance, case rewards, sale and upgrade rules unchanged until the full contract is tested. No products enabled, no deployment.
