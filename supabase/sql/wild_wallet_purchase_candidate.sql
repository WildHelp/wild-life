-- DEV candidate only. Not a deployed migration.
-- No catalog products are enabled until durable entitlement reconciliation is tested.
create table if not exists wild_internal.wallet_products (
  product_id text primary key,
  price bigint not null check (price > 0),
  enabled boolean not null default false
);
create table if not exists wild_internal.wallet_purchases (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  product_id text not null references wild_internal.wallet_products(product_id),
  price bigint not null check (price > 0),
  purchased_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);
-- Explicit opt-in for permanent, non-consumable, non-transferable items.
-- Existing catalog rows remain receipt-only until classified by the game.
alter table wild_internal.wallet_products add column if not exists permanent_item boolean not null default false;
create table if not exists wild_internal.wallet_entitlements (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null references wild_internal.wallet_products(product_id),
  operation_id uuid not null,
  primary key (user_id, product_id),
  foreign key (user_id, operation_id) references wild_internal.wallet_purchases(user_id, operation_id)
);
alter table wild_internal.wallet_entitlements enable row level security;
revoke all on wild_internal.wallet_entitlements from public, anon, authenticated;
alter table wild_internal.wallet_products enable row level security;
alter table wild_internal.wallet_purchases enable row level security;
revoke all on wild_internal.wallet_products, wild_internal.wallet_purchases from public, anon, authenticated;
-- Receipt is authoritative; never merge its value into restorable local coins.
create or replace function wild_internal.purchase_wallet_product(p_operation uuid, p_product text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_balance bigint;
  v_price bigint;
  v_permanent boolean;
  v_receipt wild_internal.wallet_purchases%rowtype;
begin
  if v_user is null or p_operation is null or p_product is null then
    raise exception 'Invalid purchase' using errcode = '22023';
  end if;
  -- Serialize purchases by locking the user's wallet, including retries.
  select balance into strict v_balance from public.wild_wallets where user_id = v_user for update;
  -- Equipment candidate is optional in the isolated wallet fixture.
  -- Both ledgers serialize on the same wallet row.
  if pg_catalog.to_regclass('wild_internal.equipment_operations') is not null then
    if exists (select 1 from wild_internal.equipment_operations where user_id = v_user and operation_id = p_operation) then
      raise exception 'Operation conflict' using errcode = '22023';
    end if;
  end if;
  select * into v_receipt from wild_internal.wallet_purchases
    where user_id = v_user and operation_id = p_operation;
  if found then
    if v_receipt.product_id <> p_product then
      raise exception 'Operation conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('operation_id',p_operation,'product_id',p_product,'price',v_receipt.price,'balance',v_balance,'replayed',true);
  end if;
  select price, permanent_item into v_price, v_permanent from wild_internal.wallet_products where product_id = p_product and enabled for share;
  if not found then raise exception 'Unavailable product' using errcode = '22023'; end if;
  if v_permanent and exists (
    select 1 from wild_internal.wallet_entitlements where user_id = v_user and product_id = p_product
  ) then raise exception 'Item already owned' using errcode = '22023'; end if;
  if v_balance < v_price then raise exception 'Insufficient balance' using errcode = '22023'; end if;
  update public.wild_wallets set balance = balance - v_price, updated_at = now()
    where user_id = v_user returning balance into v_balance;
  insert into wild_internal.wallet_purchases(user_id,operation_id,product_id,price)
    values(v_user,p_operation,p_product,v_price);
  if v_permanent then
    insert into wild_internal.wallet_entitlements(user_id,product_id,operation_id)
      values(v_user,p_product,p_operation);
  end if;
  return jsonb_build_object('operation_id',p_operation,'product_id',p_product,'price',v_price,'balance',v_balance,'replayed',false);
end;
$$;
revoke all on function wild_internal.purchase_wallet_product(uuid,text) from public, anon, authenticated;
-- Intentionally no authenticated grant or public RPC until integration is ready.

-- Read-only, account-scoped recovery snapshot. A single SQL statement reads a
-- consistent wallet and receipt view. No client grant until reconciliation exists.
create or replace function wild_internal.wallet_recovery_snapshot()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_snapshot jsonb;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'schema_version', 1,
    'user_id', v_user,
    'balance', w.balance,
    'permanent_items', coalesce((
      select jsonb_agg(e.product_id order by e.product_id)
      from wild_internal.wallet_entitlements e where e.user_id = v_user
    ), '[]'::jsonb),
    'receipts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'operation_id', p.operation_id,
        'product_id', p.product_id,
        'price', p.price,
        'purchased_at', p.purchased_at
      ) order by p.purchased_at, p.operation_id)
      from wild_internal.wallet_purchases p where p.user_id = v_user
    ), '[]'::jsonb)
  ) into strict v_snapshot
  from public.wild_wallets w where w.user_id = v_user;
  return v_snapshot;
end;
$$;
revoke all on function wild_internal.wallet_recovery_snapshot() from public, anon, authenticated;
-- Receipts describe purchases, NOT current inventory. Consumed/sold items and
-- mutable upgrades require authoritative state before client restoration.
