-- DEV candidate only. Not a deployed migration.
begin;
-- Refuse migration if legacy purchases need reconciliation.
lock table public.wild_purchases in share row exclusive mode;
do $$ begin
 if exists(select 1 from public.wild_purchases) then
  raise exception 'Legacy purchase reconciliation required';
 end if;
end $$;
create table public.wild_paid_wallets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 available bigint not null default 0 check(available>=0),
 debt bigint not null default 0 check(debt>=0),
 updated_at timestamptz not null default now()
);
create table public.wild_paid_receipts (
 purchase_token text primary key,
 user_id uuid references auth.users(id) on delete set null,
 product_id text not null references public.wild_products(product_id),
 coins integer not null check(coins>0),
 credited_at timestamptz not null default now()
);
alter table public.wild_paid_wallets enable row level security;
alter table public.wild_paid_receipts enable row level security;
revoke all on public.wild_paid_wallets,public.wild_paid_receipts from public,anon,authenticated;
grant select,insert,update on public.wild_paid_wallets,public.wild_paid_receipts to service_role;
-- A verified voided token is permanent even when it precedes credit or the
-- original account is deleted. Only the trusted reconciliation worker writes it.
create table public.wild_paid_voids (
 purchase_token text primary key check(length(trim(purchase_token))>0 and length(purchase_token)<=4096),
 voided_at timestamptz not null,
 recorded_at timestamptz not null default now(),
 coins_reversed integer not null check(coins_reversed>=0)
);
alter table public.wild_paid_voids enable row level security;
revoke all on public.wild_paid_voids from public,anon,authenticated;
grant select,insert on public.wild_paid_voids to service_role;
create function public.wild_credit_paid_purchase(p_user_id uuid,p_product_id text,p_purchase_token text)
returns bigint language plpgsql security invoker set search_path='' as $fn$
declare n integer; old public.wild_paid_receipts%rowtype; result bigint;
begin
 if p_user_id is null or p_purchase_token is null or length(trim(p_purchase_token))=0 or length(p_purchase_token)>4096 then
  raise exception 'Invalid receipt';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_purchase_token,550));
 if exists(select 1 from public.wild_paid_voids where purchase_token=p_purchase_token) then raise exception 'Receipt voided'; end if;
 n:=case p_product_id when 'wild_coins_100' then 100 when 'wild_coins_250' then 250 when 'wild_coins_500' then 500 when 'wild_coins_1650' then 1650 else null end;
 if n is null or not exists(select 1 from public.wild_products where product_id=p_product_id and coins=n) then raise exception 'Invalid product'; end if;
 if exists(select 1 from public.wild_purchases where purchase_token=p_purchase_token) then raise exception 'Legacy receipt requires reconciliation'; end if;
 insert into public.wild_paid_wallets(user_id) values(p_user_id) on conflict do nothing;
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 insert into public.wild_paid_receipts(purchase_token,user_id,product_id,coins) values(p_purchase_token,p_user_id,p_product_id,n) on conflict do nothing;
 if found then
  update public.wild_paid_wallets set available=available+greatest(n-debt,0),debt=greatest(debt-n,0),updated_at=now() where user_id=p_user_id;
 else
  select * into strict old from public.wild_paid_receipts where purchase_token=p_purchase_token;
  if old.user_id is distinct from p_user_id or old.product_id is distinct from p_product_id or old.coins is distinct from n then raise exception 'Receipt conflict'; end if;
 end if;
 select available into strict result from public.wild_paid_wallets where user_id=p_user_id;
 return result;
end $fn$;
revoke all on function public.wild_credit_paid_purchase(uuid,text,text) from public,anon,authenticated;
grant execute on function public.wild_credit_paid_purchase(uuid,text,text) to service_role;
-- Prevent the retired legacy credit RPC from creating new receipts after cutover.
revoke execute on function public.wild_credit_purchase(uuid,text,text) from public,anon,authenticated,service_role;
-- Trusted server-side spending primitive. No client-supplied prices or effects
-- may reach this function; a future action resolver supplies both.
create table public.wild_paid_operations (
 user_id uuid not null references auth.users(id) on delete cascade,
 operation_id uuid not null,
 amount bigint not null check(amount>0),
 effect jsonb not null check(jsonb_typeof(effect)='object'),
 created_at timestamptz not null default now(),
 primary key(user_id,operation_id)
);
alter table public.wild_paid_operations enable row level security;
revoke all on public.wild_paid_operations from public,anon,authenticated;
grant select,insert on public.wild_paid_operations to service_role;
create function public.wild_debit_paid_operation(p_user_id uuid,p_operation_id uuid,p_amount bigint,p_effect jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare w public.wild_paid_wallets%rowtype; prior public.wild_paid_operations%rowtype;
begin
 if p_user_id is null or p_operation_id is null or p_amount is null or p_amount<=0 or p_effect is null or jsonb_typeof(p_effect)<>'object' then
  raise exception 'Invalid paid operation';
 end if;
 select * into w from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'Insufficient paid balance'; end if;
 select * into prior from public.wild_paid_operations where user_id=p_user_id and operation_id=p_operation_id;
 if found then
  if prior.amount is distinct from p_amount or prior.effect is distinct from p_effect then raise exception 'Operation conflict'; end if;
  return prior.effect;
 end if;
 if w.debt>0 or w.available<p_amount then raise exception 'Insufficient paid balance'; end if;
 insert into public.wild_paid_operations(user_id,operation_id,amount,effect) values(p_user_id,p_operation_id,p_amount,p_effect);
 update public.wild_paid_wallets set available=available-p_amount,updated_at=now() where user_id=p_user_id;
 return p_effect;
end $fn$;
revoke all on function public.wild_debit_paid_operation(uuid,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.wild_debit_paid_operation(uuid,uuid,bigint,jsonb) to service_role;
-- Durable case purchases: server supplies the price and quantity constraints.
create table public.wild_paid_case_batches (
 user_id uuid not null,
 operation_id uuid not null,
 kind text not null check(kind in ('premium','equipment')),
 quantity integer not null check(quantity in (1,5,10)),
 remaining integer not null check(remaining>=0 and remaining<=quantity),
 primary key(user_id,operation_id),
 foreign key(user_id,operation_id) references public.wild_paid_operations(user_id,operation_id) on delete cascade
);
alter table public.wild_paid_case_batches enable row level security;
revoke all on public.wild_paid_case_batches from public,anon,authenticated;
grant select,insert,update on public.wild_paid_case_batches to service_role;
create function public.wild_buy_paid_case_batch(p_user_id uuid,p_operation_id uuid,p_kind text,p_quantity integer)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare price bigint; batch public.wild_paid_case_batches%rowtype;
begin
 if p_kind is null or p_kind not in ('premium','equipment') or p_quantity is null or p_quantity not in (1,5,10) then raise exception 'Invalid case selection'; end if;
 price:=case p_kind when 'premium' then 100 else 500 end;
 perform public.wild_debit_paid_operation(p_user_id,p_operation_id,price*p_quantity,jsonb_build_object('action','case_batch','kind',p_kind,'quantity',p_quantity));
 insert into public.wild_paid_case_batches(user_id,operation_id,kind,quantity,remaining) values(p_user_id,p_operation_id,p_kind,p_quantity,p_quantity) on conflict do nothing;
 select * into strict batch from public.wild_paid_case_batches where user_id=p_user_id and operation_id=p_operation_id;
 return jsonb_build_object('operation_id',batch.operation_id,'kind',batch.kind,'quantity',batch.quantity,'remaining',batch.remaining);
end $fn$;
revoke all on function public.wild_buy_paid_case_batch(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.wild_buy_paid_case_batch(uuid,uuid,text,integer) to service_role;
-- Trusted outcome persistence; only server-generated outcomes are accepted by the
-- future edge action resolver. Never forward a client-supplied outcome here.
create table public.wild_paid_case_openings (
 user_id uuid not null,
 opening_id uuid not null,
 batch_id uuid not null,
 outcome jsonb not null check(jsonb_typeof(outcome)='object'),
 primary key(user_id,opening_id),
 foreign key(user_id,batch_id) references public.wild_paid_case_batches(user_id,operation_id) on delete cascade
);
alter table public.wild_paid_case_openings enable row level security;
revoke all on public.wild_paid_case_openings from public,anon,authenticated;
grant select,insert on public.wild_paid_case_openings to service_role;
create function public.wild_open_paid_case(p_user_id uuid,p_opening_id uuid,p_batch_id uuid,p_outcome jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare prior public.wild_paid_case_openings%rowtype; k text;
begin
 if p_user_id is null or p_opening_id is null or p_batch_id is null then raise exception 'Invalid opening'; end if;
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'Case unavailable'; end if;
 select * into prior from public.wild_paid_case_openings where user_id=p_user_id and opening_id=p_opening_id;
 if found then
  if prior.batch_id<>p_batch_id then raise exception 'Opening conflict'; end if;
  return prior.outcome;
 end if;
 select kind into k from public.wild_paid_case_batches where user_id=p_user_id and operation_id=p_batch_id and remaining>0;
 if not found then raise exception 'Case unavailable'; end if;
 if p_outcome is null or jsonb_typeof(p_outcome)<>'object' or p_outcome->>'kind' is distinct from k or jsonb_typeof(p_outcome->'reward') is distinct from 'object' then raise exception 'Invalid trusted outcome'; end if;
 update public.wild_paid_case_batches set remaining=remaining-1 where user_id=p_user_id and operation_id=p_batch_id;
 insert into public.wild_paid_case_openings values(p_user_id,p_opening_id,p_batch_id,p_outcome);
 return p_outcome;
end $fn$;
revoke all on function public.wild_open_paid_case(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wild_open_paid_case(uuid,uuid,uuid,jsonb) to service_role;
-- Immutable reward claims. XP and items remain authoritative entitlements;
-- the game projection must reconcile them before paid rollout is enabled.
create table public.wild_paid_case_claims (
 user_id uuid not null,
 opening_id uuid not null,
 effect jsonb not null check(jsonb_typeof(effect)='object'),
 primary key(user_id,opening_id),
 foreign key(user_id,opening_id) references public.wild_paid_case_openings(user_id,opening_id) on delete cascade
);
alter table public.wild_paid_case_claims enable row level security;
revoke all on public.wild_paid_case_claims from public,anon,authenticated;
grant select,insert on public.wild_paid_case_claims to service_role;
create function public.wild_claim_paid_case(p_user_id uuid,p_opening_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare outcome jsonb; reward jsonb; v_effect jsonb; coins bigint:=0; xp integer:=0; item jsonb:=null;
begin
 if p_user_id is null or p_opening_id is null then raise exception 'Invalid claim'; end if;
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'Opening unavailable'; end if;
 select c.effect into v_effect from public.wild_paid_case_claims c where user_id=p_user_id and opening_id=p_opening_id;
 if found then return v_effect; end if;
 select o.outcome into outcome from public.wild_paid_case_openings o where user_id=p_user_id and opening_id=p_opening_id;
 if not found then raise exception 'Opening unavailable'; end if;
 reward:=outcome->'reward';
 if outcome->>'kind'='equipment' and reward->>'type'='coins' then
  coins:=(reward->>'amount')::bigint;
  if coins is null or not (coins between 50 and 75 or coins between 100 and 200 or coins in (700,1500)) then raise exception 'Invalid coin reward'; end if;
 elsif outcome->>'kind'='equipment' and reward->>'type'='xp' then
  xp:=(reward->>'amount')::integer;
  if xp is null or xp not between 25 and 150 then raise exception 'Invalid XP reward'; end if;
 elsif outcome->>'kind'='equipment' and reward->>'type'='item' then
  if (reward->>'rarity')::integer is null or (reward->>'rarity')::integer not between 0 and 3 or (reward->>'slot')::integer is null or (reward->>'slot')::integer not between 0 and 6 then raise exception 'Invalid equipment reward'; end if;
  item:=jsonb_build_object('kind','equipment','rarity',(reward->>'rarity')::integer,'slot',(reward->>'slot')::integer);
 elsif outcome->>'kind'='premium' then
  xp:=(reward->>'xp')::integer;
  if xp is null or xp not between 1 and 50 or (reward->>'tier')::integer is null or (reward->>'tier')::integer not between 0 and 4 then raise exception 'Invalid premium reward'; end if;
  if (reward->>'tier')::integer>0 then
   if reward->>'item' is null or reward->>'item' not in ('shoes','textbook','calculator','notebook','headphones','watch') then raise exception 'Invalid premium item'; end if;
   item:=jsonb_build_object('kind','premium','tier',(reward->>'tier')::integer,'item',reward->>'item');
  elsif reward->>'item' is not null then raise exception 'Unexpected premium item'; end if;
 else raise exception 'Invalid reward kind';
 end if;
 v_effect:=jsonb_build_object('opening_id',p_opening_id,'outcome',outcome,'coins_credited',coins,'xp_credited',xp,'item',item);
 insert into public.wild_paid_case_claims(user_id,opening_id,effect) values(p_user_id,p_opening_id,v_effect);
 if coins>0 then
  update public.wild_paid_wallets set available=available+greatest(coins-debt,0),debt=greatest(debt-coins,0),updated_at=now() where user_id=p_user_id;
 end if;
 return v_effect;
end $fn$;
revoke all on function public.wild_claim_paid_case(uuid,uuid) from public,anon,authenticated;
grant execute on function public.wild_claim_paid_case(uuid,uuid) to service_role;
-- Equipment resale uses the existing fixed eqSale510 catalog.
-- Premium resale remains disabled until authoritative trade skill is available.
create table public.wild_paid_item_sales (
 user_id uuid not null,
 opening_id uuid not null,
 coins integer not null check(coins>0),
 primary key(user_id,opening_id),
 foreign key(user_id,opening_id) references public.wild_paid_case_claims(user_id,opening_id) on delete cascade
);
alter table public.wild_paid_item_sales enable row level security;
revoke all on public.wild_paid_item_sales from public,anon,authenticated;
grant select,insert on public.wild_paid_item_sales to service_role;
-- Server-owned equipped slots; never copy these items into the local save.
create table public.wild_paid_equipped (
 user_id uuid not null,
 slot integer not null check(slot between 0 and 6),
 opening_id uuid not null,
 primary key(user_id,slot),
 unique(user_id,opening_id),
 foreign key(user_id,opening_id) references public.wild_paid_case_claims(user_id,opening_id) on delete cascade
);
alter table public.wild_paid_equipped enable row level security;
revoke all on public.wild_paid_equipped from public,anon,authenticated;
grant select,insert,update,delete on public.wild_paid_equipped to service_role;
create function public.wild_set_paid_equipped(p_user_id uuid,p_opening_id uuid,p_equip boolean)
returns jsonb language plpgsql security invoker set search_path='' as $equip$
declare item jsonb; v_slot integer;
begin
 if p_equip is null then raise exception 'Invalid equip action'; end if;
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'Item unavailable'; end if;
 select effect->'item' into item from public.wild_paid_case_claims where user_id=p_user_id and opening_id=p_opening_id;
 if not found or item->>'kind' is distinct from 'equipment' or exists(select 1 from public.wild_paid_item_sales where user_id=p_user_id and opening_id=p_opening_id) then raise exception 'Item unavailable'; end if;
 v_slot:=(item->>'slot')::integer;
 if v_slot is null or v_slot not between 0 and 6 then raise exception 'Item unavailable'; end if;
 if p_equip then
  insert into public.wild_paid_equipped values(p_user_id,v_slot,p_opening_id)
   on conflict(user_id,slot) do update set opening_id=excluded.opening_id;
 else
  delete from public.wild_paid_equipped where user_id=p_user_id and opening_id=p_opening_id;
 end if;
 return jsonb_build_object('opening_id',p_opening_id,'slot',v_slot,'equipped',p_equip);
end $equip$;
revoke all on function public.wild_set_paid_equipped(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.wild_set_paid_equipped(uuid,uuid,boolean) to service_role;
-- Stable operation identifiers prevent a delayed equip retry from overwriting
-- a later selection in the same slot.
create table public.wild_paid_equip_operations (
 user_id uuid not null references auth.users(id) on delete cascade,
 operation_id uuid not null,
 opening_id uuid not null,
 equip boolean not null,
 result jsonb not null,
 primary key(user_id,operation_id)
);
alter table public.wild_paid_equip_operations enable row level security;
revoke all on public.wild_paid_equip_operations from public,anon,authenticated;
grant select,insert on public.wild_paid_equip_operations to service_role;
create function public.wild_apply_paid_equip(p_user_id uuid,p_operation_id uuid,p_opening_id uuid,p_equip boolean)
returns jsonb language plpgsql security invoker set search_path='' as $equipop$
declare prior public.wild_paid_equip_operations%rowtype; v jsonb;
begin
 if p_operation_id is null or p_opening_id is null or p_equip is null then raise exception 'Invalid equip action'; end if;
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'Item unavailable'; end if;
 select * into prior from public.wild_paid_equip_operations where user_id=p_user_id and operation_id=p_operation_id;
 if found then
  if prior.opening_id is distinct from p_opening_id or prior.equip is distinct from p_equip then raise exception 'Operation conflict'; end if;
  return prior.result;
 end if;
 v:=public.wild_set_paid_equipped(p_user_id,p_opening_id,p_equip);
 insert into public.wild_paid_equip_operations values(p_user_id,p_operation_id,p_opening_id,p_equip,v);
 return v;
end $equipop$;
revoke all on function public.wild_apply_paid_equip(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.wild_apply_paid_equip(uuid,uuid,uuid,boolean) to service_role;
create function public.wild_sell_paid_equipment(p_user_id uuid,p_opening_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $sale$
declare item jsonb; n integer; rarity integer; slot integer;
begin
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'Item unavailable'; end if;
 select coins into n from public.wild_paid_item_sales where user_id=p_user_id and opening_id=p_opening_id;
 if found then return jsonb_build_object('opening_id',p_opening_id,'coins',n); end if;
 if exists(select 1 from public.wild_paid_equipped where user_id=p_user_id and opening_id=p_opening_id) then raise exception 'Item equipped'; end if;
 select effect->'item' into item from public.wild_paid_case_claims where user_id=p_user_id and opening_id=p_opening_id;
 if not found or item->>'kind' is distinct from 'equipment' then raise exception 'Item unavailable'; end if;
 rarity:=(item->>'rarity')::integer;
 slot:=(item->>'slot')::integer;
 if rarity is null or rarity not between 0 and 3 or slot is null or slot not between 0 and 6 then raise exception 'Invalid equipment reward'; end if;
 n:=case rarity when 0 then least(200,((array[350,250,150,800,600,450,450])[slot+1]*35)/100) when 1 then 350 when 2 then 600 when 3 then 1400 end;
 insert into public.wild_paid_item_sales values(p_user_id,p_opening_id,n);
 update public.wild_paid_wallets set available=available+greatest(n-debt,0),debt=greatest(debt-n,0),updated_at=now() where user_id=p_user_id;
 return jsonb_build_object('opening_id',p_opening_id,'coins',n);
end $sale$;
revoke all on function public.wild_sell_paid_equipment(uuid,uuid) from public,anon,authenticated;
grant execute on function public.wild_sell_paid_equipment(uuid,uuid) to service_role;
-- One statement snapshot: all four collections share the same MVCC view.
-- Fail closed above the client snapshot limit rather than silently omit assets.

-- Server-owned XP redemption ledger. A claim can fund only one redemption.
-- This does not authorize a client to edit the canonical gameplay save.
create table public.wild_paid_xp_redemptions (
 user_id uuid not null,
 opening_id uuid not null,
 xp integer not null check(xp>0),
 redeemed_at timestamptz not null default now(),
 primary key(user_id,opening_id),
 foreign key(user_id,opening_id) references public.wild_paid_case_claims(user_id,opening_id) on delete cascade
);
alter table public.wild_paid_xp_redemptions enable row level security;
revoke all on public.wild_paid_xp_redemptions from public,anon,authenticated;
grant select,insert on public.wild_paid_xp_redemptions to service_role;
create function public.wild_redeem_paid_xp(p_user_id uuid,p_opening_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $xp$
declare n integer;
begin
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'XP unavailable'; end if;
 select xp into n from public.wild_paid_xp_redemptions where user_id=p_user_id and opening_id=p_opening_id;
 if found then return jsonb_build_object('opening_id',p_opening_id,'xp',n); end if;
 select (effect->>'xp_credited')::integer into n from public.wild_paid_case_claims where user_id=p_user_id and opening_id=p_opening_id;
 if not found or n is null or n<=0 then raise exception 'XP unavailable'; end if;
 insert into public.wild_paid_xp_redemptions(user_id,opening_id,xp) values(p_user_id,p_opening_id,n);
 return jsonb_build_object('opening_id',p_opening_id,'xp',n);
end $xp$;
revoke all on function public.wild_redeem_paid_xp(uuid,uuid) from public,anon,authenticated;
grant execute on function public.wild_redeem_paid_xp(uuid,uuid) to service_role;

-- Atomic delivery into the existing revision-checked cloud backup. The
-- client must restore the returned canonical payload, not add XP itself.
-- A changed revision after a lost response requires explicit recovery.
-- Server-controlled lineage prevents an older local backup from silently
-- replacing paid XP delivery state. The gameplay payload itself stays untrusted.
alter table wild_internal.game_saves
 add column paid_xp_sequence bigint not null default 0 check(paid_xp_sequence>=0),
 add column paid_xp_last uuid,
 add constraint wild_game_save_paid_xp_lineage check((
   not (payload ? 'paidXpPending550') and (
     (paid_xp_sequence=0 and paid_xp_last is null and not (payload ? 'paidXpRevision550') and not (payload ? 'paidXpOwner550') and not (payload ? 'paidXpLast550'))
     or
     (paid_xp_sequence>0 and paid_xp_last is not null and payload->'paidXpRevision550'=to_jsonb(paid_xp_sequence)
      and payload->>'paidXpOwner550'=user_id::text and payload->>'paidXpLast550'=paid_xp_last::text)
   )
 ) is true);
create table public.wild_paid_xp_deliveries (
 user_id uuid not null,
 opening_id uuid not null,
 revision bigint not null check(revision>0),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=262144),
 primary key(user_id,opening_id),
 foreign key(user_id,opening_id) references public.wild_paid_xp_redemptions(user_id,opening_id) on delete cascade
);
alter table public.wild_paid_xp_deliveries enable row level security;
revoke all on public.wild_paid_xp_deliveries from public,anon,authenticated;
grant select,insert on public.wild_paid_xp_deliveries to service_role;
grant usage on schema wild_internal to service_role;
grant select,update on wild_internal.game_saves to service_role;
create function public.wild_deliver_paid_xp(p_user_id uuid,p_opening_id uuid,p_revision bigint,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $delivery$
declare saved wild_internal.game_saves%rowtype; prior public.wild_paid_xp_deliveries%rowtype; n integer; reserve bigint; next_payload jsonb;
begin
 if p_user_id is null or p_opening_id is null or p_revision is null or p_revision<1 or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>262144 then raise exception 'Invalid XP delivery'; end if;
 perform 1 from public.wild_paid_wallets where user_id=p_user_id for update;
 if not found then raise exception 'XP unavailable'; end if;
 select * into saved from wild_internal.game_saves where user_id=p_user_id for update;
 select * into prior from public.wild_paid_xp_deliveries where user_id=p_user_id and opening_id=p_opening_id;
 if found then
  if saved.paid_xp_sequence is not distinct from (prior.payload->>'paidXpRevision550')::bigint and saved.paid_xp_last is not distinct from p_opening_id and p_revision+1=prior.revision then
   return jsonb_build_object('status','delivered','opening_id',p_opening_id,'revision',prior.revision,'payload',prior.payload);
  end if;
  -- Never replay an old snapshot on top of a later paid delivery. The
  -- active owner may explicitly restore the current canonical cloud save.
  return jsonb_build_object('status','recovery_required','opening_id',p_opening_id,
    'revision',saved.revision,'payload',saved.payload,
    'delivered_sequence',(prior.payload->>'paidXpRevision550')::bigint);
 end if;
 if saved.revision is distinct from p_revision or saved.payload is distinct from p_payload then
  return jsonb_build_object('status','save_conflict','opening_id',p_opening_id);
 end if;
 if jsonb_typeof(saved.payload->'hero') is distinct from 'number' or saved.payload->>'hero' not in ('0','1','2','3','4','5') or jsonb_typeof(saved.payload->'caseXP') is distinct from 'number' or (saved.payload->>'caseXP') !~ '^[0-9]{1,12}$' then raise exception 'Invalid XP save'; end if;
 if exists(select 1 from public.wild_paid_xp_redemptions where user_id=p_user_id and opening_id=p_opening_id) then raise exception 'XP requires reconciliation'; end if;
 reserve:=(saved.payload->>'caseXP')::bigint;
 n:=(public.wild_redeem_paid_xp(p_user_id,p_opening_id)->>'xp')::integer;
 next_payload:=jsonb_set(saved.payload,'{caseXP}',to_jsonb(reserve+n),false) || jsonb_build_object('paidXpRevision550',saved.paid_xp_sequence+1,'paidXpOwner550',p_user_id::text,'paidXpLast550',p_opening_id::text);
 if octet_length(next_payload::text)>262144 then raise exception 'Invalid XP save'; end if;
 update wild_internal.game_saves set revision=revision+1,payload=next_payload,paid_xp_sequence=paid_xp_sequence+1,paid_xp_last=p_opening_id,updated_at=now() where user_id=p_user_id returning revision into saved.revision;
 insert into public.wild_paid_xp_deliveries(user_id,opening_id,revision,payload) values(p_user_id,p_opening_id,saved.revision,next_payload);
 return jsonb_build_object('status','delivered','opening_id',p_opening_id,'revision',saved.revision,'payload',next_payload);
end $delivery$;
revoke all on function public.wild_deliver_paid_xp(uuid,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.wild_deliver_paid_xp(uuid,uuid,bigint,jsonb) to service_role;
create function public.wild_paid_case_state(p_user_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $state$
 select jsonb_build_object(
  'wallet',coalesce((select jsonb_build_object('available',available,'debt',debt) from public.wild_paid_wallets where user_id=p_user_id),'{"available":0,"debt":0}'::jsonb),
  'batches',coalesce((select jsonb_agg(to_jsonb(b) order by b.operation_id) from (select operation_id,kind,quantity,remaining from public.wild_paid_case_batches where user_id=p_user_id order by operation_id limit 1000) b),'[]'::jsonb),
  'openings',coalesce((select jsonb_agg(to_jsonb(o) order by o.opening_id) from (select opening_id,batch_id,outcome from public.wild_paid_case_openings where user_id=p_user_id order by opening_id limit 1000) o),'[]'::jsonb),
  'claims',coalesce((select jsonb_agg(to_jsonb(c) order by c.opening_id) from (select c.opening_id,c.effect,s.coins as sold_for, (e.opening_id is not null) as equipped, (d.opening_id is not null) as xp_delivered from public.wild_paid_case_claims c left join public.wild_paid_item_sales s on s.user_id=c.user_id and s.opening_id=c.opening_id left join public.wild_paid_equipped e on e.user_id=c.user_id and e.opening_id=c.opening_id left join public.wild_paid_xp_deliveries d on d.user_id=c.user_id and d.opening_id=c.opening_id where c.user_id=p_user_id order by c.opening_id limit 1000) c),'[]'::jsonb),
  'limit',1000
 );
$state$;
revoke all on function public.wild_paid_case_state(uuid) from public,anon,authenticated;
grant execute on function public.wild_paid_case_state(uuid) to service_role;

-- Acquire the token lock before any wallet lock, matching the credit path.
-- A duplicate event, including an unknown or deleted-account token, is a no-op.
create function public.wild_void_paid_purchase(p_purchase_token text,p_voided_at timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $void$
declare receipt public.wild_paid_receipts%rowtype; n integer:=0; prior integer;
begin
 if p_purchase_token is null or length(trim(p_purchase_token))=0 or length(p_purchase_token)>4096 or p_voided_at is null then raise exception 'Invalid void'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_purchase_token,550));
 select coins_reversed into prior from public.wild_paid_voids where purchase_token=p_purchase_token;
 if found then return jsonb_build_object('status','already_recorded','coins_reversed',prior); end if;
 select * into receipt from public.wild_paid_receipts where purchase_token=p_purchase_token;
 if found and receipt.user_id is not null then
  -- Serialize against case spending and other credits on this account.
  update public.wild_paid_wallets set available=greatest(available-receipt.coins,0),
    debt=debt+greatest(receipt.coins-available,0),updated_at=now()
    where user_id=receipt.user_id;
  if found then n:=receipt.coins; end if;
 end if;
 insert into public.wild_paid_voids(purchase_token,voided_at,coins_reversed) values(p_purchase_token,p_voided_at,n);
 return jsonb_build_object('status','recorded','coins_reversed',n);
end $void$;
revoke all on function public.wild_void_paid_purchase(text,timestamptz) from public,anon,authenticated;
grant execute on function public.wild_void_paid_purchase(text,timestamptz) to service_role;

-- A full scan is marked complete only after every returned void was persisted.
-- Keep checkout closed if the refund reconciliation heartbeat becomes stale.
create table public.wild_paid_reconciliation (
 singleton boolean primary key default true check(singleton),
 completed_at timestamptz not null
);
alter table public.wild_paid_reconciliation enable row level security;
revoke all on public.wild_paid_reconciliation from public,anon,authenticated;
grant select,insert,update on public.wild_paid_reconciliation to service_role;
create function public.wild_mark_void_scan_complete(p_started_at timestamptz)
returns void language plpgsql security invoker set search_path='' as $scan$
begin
 if p_started_at is null or p_started_at>now() or p_started_at<now()-interval '1 hour' then raise exception 'Invalid scan timestamp'; end if;
 insert into public.wild_paid_reconciliation(singleton,completed_at) values(true,p_started_at)
 on conflict(singleton) do update set completed_at=greatest(public.wild_paid_reconciliation.completed_at,excluded.completed_at)
 where public.wild_paid_reconciliation.completed_at>=excluded.completed_at-interval '29 days';
 -- The Publisher API retains only the most recent 30 days.
 if not found then raise exception 'Void scan history gap requires reconciliation'; end if;
end $scan$;
create function public.wild_paid_checkout_ready()
returns boolean language sql stable security invoker set search_path='' as $ready$
 select exists(select 1 from public.wild_paid_reconciliation where singleton and completed_at between now()-interval '6 hours' and now());
$ready$;
revoke all on function public.wild_mark_void_scan_complete(timestamptz),public.wild_paid_checkout_ready() from public,anon,authenticated;
grant execute on function public.wild_mark_void_scan_complete(timestamptz),public.wild_paid_checkout_ready() to service_role;

commit;
