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

-- Trusted catalog slot mapping; NULL means not yet classified as equipment.
alter table wild_internal.wallet_products add column if not exists equipment_slot integer check (equipment_slot between 0 and 6);
create table if not exists wild_internal.equipment_operations (
 user_id uuid not null references auth.users(id) on delete cascade,
 operation_id uuid not null,
 instance_id uuid not null,
 action text not null check (action in ('sell','upgrade')),
 expected_revision bigint not null check (expected_revision >= 0),
 coin_delta bigint not null,
 result_revision bigint not null,
 result_level integer not null,
 primary key(user_id,operation_id),
 foreign key(user_id,instance_id) references wild_internal.equipment_instances(user_id,instance_id)
);
alter table wild_internal.equipment_operations enable row level security;
revoke all on wild_internal.equipment_operations from public, anon, authenticated;
create or replace function wild_internal.mutate_equipment(p_operation uuid,p_instance uuid,p_action text,p_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $mutate$
declare
 v_user uuid := auth.uid();
 v_balance bigint;
 v_item wild_internal.equipment_instances%rowtype;
 v_op wild_internal.equipment_operations%rowtype;
 v_slot integer;
 v_delta bigint;
begin
 if v_user is null or p_operation is null or p_instance is null or p_action is null
    or p_action not in ('sell','upgrade') or p_revision is null or p_revision < 0 then
   raise exception 'Invalid equipment operation' using errcode='22023';
 end if;
 select balance into strict v_balance from public.wild_wallets where user_id=v_user for update;
 select * into v_op from wild_internal.equipment_operations where user_id=v_user and operation_id=p_operation;
 if found then
   if v_op.instance_id <> p_instance or v_op.action <> p_action or v_op.expected_revision <> p_revision then
     raise exception 'Operation conflict' using errcode='22023';
   end if;
   return jsonb_build_object('operation_id',p_operation,'instance_id',p_instance,'coin_delta',v_op.coin_delta,
     'revision',v_op.result_revision,'level',v_op.result_level,'balance',v_balance,'replayed',true);
 end if;
 -- Prevent reuse across purchase and equipment operation namespaces in this direction.
 if exists(select 1 from wild_internal.wallet_purchases where user_id=v_user and operation_id=p_operation) then
   raise exception 'Operation conflict' using errcode='22023';
 end if;
 select * into strict v_item from wild_internal.equipment_instances
   where user_id=v_user and instance_id=p_instance for update;
 if v_item.sold_at is not null or v_item.revision <> p_revision then
   raise exception 'Stale or sold item' using errcode='22023';
 end if;
 select equipment_slot into v_slot from wild_internal.wallet_products where product_id=v_item.product_id for share;
 if v_slot is null then raise exception 'Unclassified equipment' using errcode='22023'; end if;
 if p_action='sell' then
   if v_item.equipped then raise exception 'Equipped item' using errcode='22023'; end if;
   v_delta:=wild_internal.equipment_sale_price(v_slot,v_item.rarity);
 else
   v_delta:=-wild_internal.equipment_upgrade_price(v_item.rarity,v_item.item_level);
 end if;
 if v_delta is null or v_balance + v_delta < 0 then
   raise exception 'Unavailable operation or insufficient balance' using errcode='22023';
 end if;
 update public.wild_wallets set balance=balance+v_delta, updated_at=now()
   where user_id=v_user returning balance into v_balance;
 update wild_internal.equipment_instances set revision=revision+1,
   item_level=item_level+case when p_action='upgrade' then 1 else 0 end,
   sold_at=case when p_action='sell' then now() else sold_at end
   where user_id=v_user and instance_id=p_instance returning * into v_item;
 insert into wild_internal.equipment_operations(user_id,operation_id,instance_id,action,expected_revision,coin_delta,result_revision,result_level)
   values(v_user,p_operation,p_instance,p_action,p_revision,v_delta,v_item.revision,v_item.item_level);
 return jsonb_build_object('operation_id',p_operation,'instance_id',p_instance,'coin_delta',v_delta,
   'revision',v_item.revision,'level',v_item.item_level,'balance',v_balance,'replayed',false);
end;
$mutate$;
revoke all on function wild_internal.mutate_equipment(uuid,uuid,text,bigint) from public,anon,authenticated;


-- Private account-scoped recovery snapshot; sold items are never restored.
-- Wallet and active equipment are read using the same statement snapshot.
create or replace function wild_internal.equipment_recovery_snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $recover_equipment$
declare
 v_user uuid := auth.uid();
 v_snapshot jsonb;
begin
 if v_user is null then
   raise exception 'Authentication required' using errcode='42501';
 end if;
 select jsonb_build_object(
   'schema_version',1,
   'user_id',v_user,
   'balance',w.balance,
   'equipment',coalesce((
     select jsonb_agg(jsonb_build_object(
       'instance_id',e.instance_id,'product_id',e.product_id,
       'rarity',e.rarity,'level',e.item_level,'equipped',e.equipped,
       'revision',e.revision
     ) order by e.instance_id)
     from wild_internal.equipment_instances e
     where e.user_id=v_user and e.sold_at is null
   ),'[]'::jsonb)
 ) into strict v_snapshot
 from public.wild_wallets w where w.user_id=v_user;
 return v_snapshot;
end;
$recover_equipment$;
revoke all on function wild_internal.equipment_recovery_snapshot() from public,anon,authenticated;
-- Full replacement of server-managed equipment only; never overwrite unrelated
-- local inventory or merge wallet balance into local coins. Client not wired.
