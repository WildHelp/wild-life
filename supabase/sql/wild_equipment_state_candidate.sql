-- DEV-only candidate; depends on wallet purchase candidate. Not deployed.
-- Instance identity survives save restoration. Sold instances remain tombstones.
create table if not exists wild_internal.equipment_instances (
  user_id uuid not null references auth.users(id) on delete cascade,
  instance_id uuid not null,
  product_id text not null references wild_internal.wallet_products(product_id),
  rarity integer not null check (rarity between 0 and 3),
  item_level integer not null check (item_level between 1 and 5),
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

-- Pure pricing helpers mirror the final active eqSale510 and eqCosts510.
-- Slot is zero-based, as in the game; inputs must come from authoritative state.
create or replace function wild_internal.equipment_sale_price(p_slot integer,p_rarity integer)
returns bigint language sql immutable strict set search_path = '' as $price$
 select case when p_slot between 0 and 6 then
   case p_rarity when 0 then least(200, ((array[350,250,150,800,600,450,450])[p_slot+1]*35)/100)
     when 1 then 350 when 2 then 600 when 3 then 1400 end
 end::bigint;
$price$;
create or replace function wild_internal.equipment_upgrade_price(p_rarity integer,p_level integer)
returns bigint language sql immutable strict set search_path = '' as $price$
 select case when p_level between 1 and 4 then
   ((array[25,100,300,700])[p_rarity+1]::bigint * (array[1,2,4,8])[p_level])
 end;
$price$;
revoke all on function wild_internal.equipment_sale_price(integer,integer), wild_internal.equipment_upgrade_price(integer,integer) from public, anon, authenticated;
