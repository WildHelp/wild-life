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
  v_receipt wild_internal.wallet_purchases%rowtype;
begin
  if v_user is null or p_operation is null or p_product is null then
    raise exception 'Invalid purchase' using errcode = '22023';
  end if;
  -- Serialize purchases by locking the user's wallet, including retries.
  select balance into strict v_balance from public.wild_wallets where user_id = v_user for update;
  select * into v_receipt from wild_internal.wallet_purchases
    where user_id = v_user and operation_id = p_operation;
  if found then
    if v_receipt.product_id <> p_product then
      raise exception 'Operation conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('operation_id',p_operation,'product_id',p_product,'price',v_receipt.price,'balance',v_balance,'replayed',true);
  end if;
  select price into v_price from wild_internal.wallet_products where product_id = p_product and enabled for share;
  if not found then raise exception 'Unavailable product' using errcode = '22023'; end if;
  if v_balance < v_price then raise exception 'Insufficient balance' using errcode = '22023'; end if;
  update public.wild_wallets set balance = balance - v_price, updated_at = now()
    where user_id = v_user returning balance into v_balance;
  insert into wild_internal.wallet_purchases(user_id,operation_id,product_id,price)
    values(v_user,p_operation,p_product,v_price);
  return jsonb_build_object('operation_id',p_operation,'product_id',p_product,'price',v_price,'balance',v_balance,'replayed',false);
end;
$$;
revoke all on function wild_internal.purchase_wallet_product(uuid,text) from public, anon, authenticated;
-- Intentionally no authenticated grant or public RPC until integration is ready.
