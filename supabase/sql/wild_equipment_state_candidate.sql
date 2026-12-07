-- DEV-only candidate; depends on wallet purchase candidate. Not deployed.
-- Instance identity survives save restoration. Sold instances remain tombstones.
create table if not exists wild_internal.equipment_instances (
  user_id uuid not null references auth.users(id) on delete cascade,
  instance_id uuid not null,
  product_id text not null references wild_internal.wallet_products(product_id),
  rarity integer not null check (rarity > 0),
  item_level integer not null check (item_level > 0),
  equipped boolean not null default false,
  revision bigint not null default 0 check (revision >= 0),
  sold_at timestamptz,
  primary key (user_id, instance_id),
  check (sold_at is null or not equipped)
);
alter table wild_internal.equipment_instances enable row level security;
revoke all on wild_internal.equipment_instances from public, anon, authenticated;
-- No mutation RPC yet. Future purchase/sale/upgrade must lock the wallet first,
-- validate catalog and instance revision, and atomically update balance/state.
-- Recovery must use current active instances, never purchase history.
