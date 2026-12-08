-- Run ONLY against an empty disposable PostgreSQL database as administrator:
-- psql -v ON_ERROR_STOP=1 -f tests/wallet_purchase_isolated.sql
-- Never run against the hosted game database.
begin;
create role anon;
create role authenticated;
create schema auth;
create schema wild_internal;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
create table public.wild_wallets(user_id uuid primary key references auth.users(id), balance bigint not null check(balance >= 0), updated_at timestamptz default now());
\ir ../supabase/sql/wild_wallet_purchase_candidate.sql
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into public.wild_wallets(user_id,balance) select id,100 from auth.users;
insert into wild_internal.wallet_products(product_id,price,enabled) values ('test-a',60,true),('test-b',30,true),('disabled',1,false);
do $$
declare
 u uuid := '00000000-0000-0000-0000-000000000001';
 v uuid := '00000000-0000-0000-0000-000000000002';
 op uuid := '00000000-0000-0000-0000-000000000010';
 op2 uuid := '00000000-0000-0000-0000-000000000011';
 r jsonb;
begin
 if has_function_privilege('anon','wild_internal.purchase_wallet_product(uuid,text)','EXECUTE') or has_function_privilege('authenticated','wild_internal.purchase_wallet_product(uuid,text)','EXECUTE') then raise exception 'Unexpected execute grant'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform wild_internal.purchase_wallet_product(op,'test-a');
  raise exception 'Unauthenticated purchase accepted';
 exception when sqlstate '22023' then null;
 end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 r := wild_internal.purchase_wallet_product(op,'test-a');
 if (r->>'balance')::bigint is distinct from 40 or (r->>'replayed')::boolean is distinct from false then raise exception 'First debit incorrect: %',r; end if;
 r := wild_internal.purchase_wallet_product(op,'test-a');
 if (r->>'balance')::bigint is distinct from 40 or (r->>'replayed')::boolean is distinct from true then raise exception 'Replay incorrect: %',r; end if;
 begin
  perform wild_internal.purchase_wallet_product(op,'test-b');
  raise exception 'Operation conflict accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform wild_internal.purchase_wallet_product(op2,'test-a');
  raise exception 'Overspend accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform wild_internal.purchase_wallet_product(op2,'disabled');
  raise exception 'Disabled product accepted';
 exception when sqlstate '22023' then null;
 end;
 begin
  perform wild_internal.purchase_wallet_product(op2,'missing');
  raise exception 'Unknown product accepted';
 exception when sqlstate '22023' then null;
 end;
 if (select balance from public.wild_wallets where user_id=u) is distinct from 40::bigint or (select count(*) from wild_internal.wallet_purchases where user_id=u) <> 1 then raise exception 'Rejected operations changed state'; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 r := wild_internal.purchase_wallet_product(op,'test-b');
 if (r->>'balance')::bigint is distinct from 70 or (r->>'replayed')::boolean is distinct from false then raise exception 'Cross-account isolation failed'; end if;
 if (select balance from public.wild_wallets where user_id=u) is distinct from 40::bigint then raise exception 'Other wallet changed'; end if;
end $$;
do $recovery$
declare
 u uuid := '00000000-0000-0000-0000-000000000001';
 v uuid := '00000000-0000-0000-0000-000000000002';
 w uuid := '00000000-0000-0000-0000-000000000003';
 op uuid := '00000000-0000-0000-0000-000000000010';
 snapshot jsonb;
 restored jsonb;
begin
 if has_function_privilege('anon','wild_internal.wallet_recovery_snapshot()','EXECUTE') or has_function_privilege('authenticated','wild_internal.wallet_recovery_snapshot()','EXECUTE') then raise exception 'Recovery exposed prematurely'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform wild_internal.wallet_recovery_snapshot();
  raise exception 'Unauthenticated recovery accepted';
 exception when sqlstate '42501' then null;
 end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 snapshot := wild_internal.wallet_recovery_snapshot();
 if snapshot->>'user_id' is distinct from u::text or (snapshot->>'schema_version')::int is distinct from 1 or (snapshot->>'balance')::bigint is distinct from 40 or jsonb_array_length(snapshot->'receipts') is distinct from 1 then raise exception 'Invalid recovery snapshot: %',snapshot; end if;
 if snapshot#>>'{receipts,0,operation_id}' is distinct from op::text or snapshot#>>'{receipts,0,product_id}' is distinct from 'test-a' or (snapshot#>>'{receipts,0,price}')::bigint is distinct from 60 or snapshot#>>'{receipts,0,purchased_at}' is null then raise exception 'Invalid receipt'; end if;
 perform wild_internal.purchase_wallet_product(op,'test-a');
 restored := wild_internal.wallet_recovery_snapshot();
 if restored is distinct from snapshot then raise exception 'Retry mutated recovery state'; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 restored := wild_internal.wallet_recovery_snapshot();
 if restored->>'user_id' is distinct from v::text or (restored->>'balance')::bigint is distinct from 70 or jsonb_array_length(restored->'receipts') is distinct from 1 or restored#>>'{receipts,0,product_id}' is distinct from 'test-b' then raise exception 'Cross-account recovery failed'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if wild_internal.wallet_recovery_snapshot() is distinct from snapshot then raise exception 'Account switch changed recovery'; end if;
 insert into auth.users values(w);
 perform set_config('request.jwt.claim.sub',w::text,true);
 begin
  perform wild_internal.wallet_recovery_snapshot();
  raise exception 'Missing wallet accepted';
 exception when no_data_found then null;
 end;
 insert into public.wild_wallets(user_id,balance) values(w,100);
 restored := wild_internal.wallet_recovery_snapshot();
 if (restored->>'balance')::bigint is distinct from 100 or restored->'receipts' is distinct from '[]'::jsonb then raise exception 'Invalid empty recovery'; end if;
end $recovery$;
insert into wild_internal.wallet_products(product_id,price,enabled,permanent_item) values ('test-permanent',10,true,true);
do $ownership$
declare
 u uuid := '00000000-0000-0000-0000-000000000001';
 v uuid := '00000000-0000-0000-0000-000000000002';
 op uuid := '00000000-0000-0000-0000-000000000031';
 op2 uuid := '00000000-0000-0000-0000-000000000032';
 snapshot jsonb;
 result jsonb;
begin
 if has_table_privilege('authenticated','wild_internal.wallet_entitlements','SELECT') or has_table_privilege('anon','wild_internal.wallet_entitlements','INSERT') then raise exception 'Entitlements exposed'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if wild_internal.wallet_recovery_snapshot()->'permanent_items' is distinct from '[]'::jsonb then raise exception 'Receipt-only product granted ownership'; end if;
 result := wild_internal.purchase_wallet_product(op,'test-permanent');
 if (result->>'balance')::bigint is distinct from 30 then raise exception 'Wrong permanent debit'; end if;
 snapshot := wild_internal.wallet_recovery_snapshot();
 if snapshot->'permanent_items' is distinct from '["test-permanent"]'::jsonb then raise exception 'Ownership missing'; end if;
 result := wild_internal.purchase_wallet_product(op,'test-permanent');
 if (result->>'replayed')::boolean is distinct from true or wild_internal.wallet_recovery_snapshot() is distinct from snapshot then raise exception 'Permanent retry mutated state'; end if;
 begin
  perform wild_internal.purchase_wallet_product(op2,'test-permanent');
  raise exception 'Duplicate ownership purchase accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Item already owned' then raise; end if;
 end;
 if wild_internal.wallet_recovery_snapshot() is distinct from snapshot then raise exception 'Duplicate changed state'; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 if wild_internal.wallet_recovery_snapshot()->'permanent_items' is distinct from '[]'::jsonb then raise exception 'Cross-account ownership leak'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if wild_internal.wallet_recovery_snapshot() is distinct from snapshot then raise exception 'Ownership lost after account switch'; end if;
 -- Leave the concurrency fixture compatible: remove test ownership before its receipt.
 delete from wild_internal.wallet_entitlements where user_id=u and product_id='test-permanent';
 delete from wild_internal.wallet_purchases where user_id=u and operation_id=op;
 update public.wild_wallets set balance=40 where user_id=u;
end $ownership$;

\ir ../supabase/sql/wild_equipment_state_candidate.sql
insert into wild_internal.wallet_products(product_id,price,enabled,equipment_slot) values ('test-equipment',350,false,0);
do $equipment$
declare
 u uuid := '00000000-0000-0000-0000-000000000001';
 v uuid := '00000000-0000-0000-0000-000000000002';
 item uuid := '00000000-0000-0000-0000-000000000041';
 upgrade_op uuid := '00000000-0000-0000-0000-000000000042';
 sale_op uuid := '00000000-0000-0000-0000-000000000043';
 purchase_op uuid := '00000000-0000-0000-0000-000000000010';
 r jsonb;
begin
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into wild_internal.equipment_instances(user_id,instance_id,product_id,rarity,item_level) values(u,item,'test-equipment',0,1);
 if has_function_privilege('authenticated','wild_internal.mutate_equipment(uuid,uuid,text,bigint)','EXECUTE') then raise exception 'Mutation exposed'; end if;
 begin
  perform wild_internal.mutate_equipment(purchase_op,item,'upgrade',0);
  raise exception 'Purchase ID accepted by equipment';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Operation conflict' then raise; end if;
 end;
 r := wild_internal.mutate_equipment(upgrade_op,item,'upgrade',0);
 if (r->>'balance')::bigint is distinct from 15 or (r->>'level')::int is distinct from 2 or (r->>'revision')::int is distinct from 1 then raise exception 'Wrong upgrade: %',r; end if;
 r := wild_internal.mutate_equipment(upgrade_op,item,'upgrade',0);
 if (r->>'replayed')::boolean is distinct from true or (r->>'balance')::bigint is distinct from 15 then raise exception 'Upgrade replay failed'; end if;
 begin
  perform wild_internal.purchase_wallet_product(upgrade_op,'test-b');
  raise exception 'Equipment ID accepted by purchase';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Operation conflict' then raise; end if;
 end;
 begin
  perform wild_internal.mutate_equipment(sale_op,item,'sell',0);
  raise exception 'Stale revision accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Stale or sold item' then raise; end if;
 end;
 update wild_internal.equipment_instances set equipped=true where user_id=u and instance_id=item;
 begin
  perform wild_internal.mutate_equipment(sale_op,item,'sell',1);
  raise exception 'Equipped sale accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Equipped item' then raise; end if;
 end;
 update wild_internal.equipment_instances set equipped=false where user_id=u and instance_id=item;
 r := wild_internal.mutate_equipment(sale_op,item,'sell',1);
 if (r->>'balance')::bigint is distinct from 137 or (r->>'revision')::int is distinct from 2 then raise exception 'Wrong sale: %',r; end if;
 r := wild_internal.mutate_equipment(sale_op,item,'sell',1);
 if (r->>'replayed')::boolean is distinct from true or (r->>'balance')::bigint is distinct from 137 then raise exception 'Sale replay failed'; end if;
 if (select sold_at from wild_internal.equipment_instances where user_id=u and instance_id=item) is null then raise exception 'Missing sale tombstone'; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 begin
  perform wild_internal.mutate_equipment(sale_op,item,'sell',2);
  raise exception 'Cross-account mutation accepted';
 exception when no_data_found then null;
 end;
 if (select balance from public.wild_wallets where user_id=u) is distinct from 137::bigint then raise exception 'Unexpected wallet mutation'; end if;
end $equipment$;


do $equipment_limits$
declare
 u uuid := '00000000-0000-0000-0000-000000000001';
 sold uuid := '00000000-0000-0000-0000-000000000041';
 costly uuid := '00000000-0000-0000-0000-000000000051';
 maxed uuid := '00000000-0000-0000-0000-000000000052';
 op uuid := '00000000-0000-0000-0000-000000000053';
 before_items jsonb;
 before_ops bigint;
begin
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into wild_internal.equipment_instances(user_id,instance_id,product_id,rarity,item_level)
 values(u,costly,'test-equipment',3,1),(u,maxed,'test-equipment',0,5);
 select jsonb_agg(to_jsonb(e) order by instance_id) into before_items from wild_internal.equipment_instances e where user_id=u;
 select count(*) into before_ops from wild_internal.equipment_operations where user_id=u;
 begin
  perform wild_internal.mutate_equipment(op,costly,'upgrade',0);
  raise exception 'Unaffordable upgrade accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Unavailable operation or insufficient balance' then raise; end if;
 end;
 begin
  perform wild_internal.mutate_equipment(op,maxed,'upgrade',0);
  raise exception 'Max level upgrade accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Unavailable operation or insufficient balance' then raise; end if;
 end;
 begin
  perform wild_internal.mutate_equipment(op,sold,'sell',2);
  raise exception 'Sold item resale accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Stale or sold item' then raise; end if;
 end;
 begin
  perform wild_internal.mutate_equipment(op,sold,'upgrade',2);
  raise exception 'Sold item upgrade accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Stale or sold item' then raise; end if;
 end;
 if (select balance from public.wild_wallets where user_id=u) is distinct from 137::bigint
 or (select count(*) from wild_internal.equipment_operations where user_id=u) is distinct from before_ops
 or (select jsonb_agg(to_jsonb(e) order by instance_id) from wild_internal.equipment_instances e where user_id=u) is distinct from before_items
 then raise exception 'Rejected operation mutated state'; end if;
end $equipment_limits$;


do $equipment_recovery$
declare
 u uuid := '00000000-0000-0000-0000-000000000001';
 v uuid := '00000000-0000-0000-0000-000000000002';
 item uuid := '00000000-0000-0000-0000-000000000051';
 snap jsonb;
begin
 if has_function_privilege('authenticated','wild_internal.equipment_recovery_snapshot()','EXECUTE') or has_function_privilege('anon','wild_internal.equipment_recovery_snapshot()','EXECUTE') then raise exception 'Recovery exposed'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform wild_internal.equipment_recovery_snapshot();
  raise exception 'Unauthenticated recovery accepted';
 exception when sqlstate '42501' then null;
 end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 update wild_internal.equipment_instances set equipped=true where user_id=u and instance_id=item;
 snap := wild_internal.equipment_recovery_snapshot();
 if snap->>'user_id' is distinct from u::text or (snap->>'balance')::bigint is distinct from 137 or jsonb_array_length(snap->'equipment') is distinct from 2 or (snap->>'schema_version')::int is distinct from 1 then raise exception 'Invalid equipment snapshot: %',snap; end if;
 if snap#>>'{equipment,0,instance_id}' is distinct from item::text or (snap#>>'{equipment,0,rarity}')::int is distinct from 3 or (snap#>>'{equipment,0,level}')::int is distinct from 1 or (snap#>>'{equipment,0,equipped}')::boolean is distinct from true or (snap#>>'{equipment,0,revision}')::bigint is distinct from 0 or snap#>>'{equipment,0,product_id}' is distinct from 'test-equipment' or (snap#>>'{equipment,1,level}')::int is distinct from 5 then raise exception 'Equipment fields lost: %',snap; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 if wild_internal.equipment_recovery_snapshot()->'equipment' is distinct from '[]'::jsonb then raise exception 'Cross-account recovery leak'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if wild_internal.equipment_recovery_snapshot() is distinct from snap then raise exception 'Recovery changed after account switch'; end if;
end $equipment_recovery$;


-- Use actual reward and save definitions with disposable auth identity fixture.
create table auth.identities(user_id uuid references auth.users(id),provider text not null);
create table public.wild_purchases(purchase_token text primary key,user_id uuid not null references auth.users(id),coins integer not null check(coins>0));
\ir ../supabase/sql/wild_google_login_reward.sql
\ir ../supabase/sql/wild_cloud_save.sql
\ir ../supabase/sql/wild_google_reward_transfer_candidate.sql
do $reward_transfer$
declare
 u uuid := '00000000-0000-0000-0000-000000000001';
 v uuid := '00000000-0000-0000-0000-000000000002';
 r jsonb;
begin
 if has_function_privilege('authenticated','wild_internal.transfer_google_reward_candidate(bigint)','EXECUTE') or has_function_privilege('anon','wild_internal.transfer_google_reward_candidate(bigint)','EXECUTE') then raise exception 'Transfer exposed prematurely'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform wild_internal.transfer_google_reward_candidate(1);
  raise exception 'Unauthenticated transfer accepted';
 exception when sqlstate '42501' then null;
 end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform wild_internal.put_game_save(0,'{"coins":250,"level":3}'::jsonb);
 begin
  perform wild_internal.transfer_google_reward_candidate(1);
  raise exception 'Unclaimed reward accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'No Google reward' then raise; end if;
 end;
 insert into auth.identities values(u,'google');
 r:=wild_internal.claim_google_login_reward();
 if (r->>'balance')::bigint is distinct from 237 then raise exception 'Reward fixture incorrect'; end if;
 begin
  perform wild_internal.transfer_google_reward_candidate(2);
  raise exception 'Stale revision accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Save conflict' then raise; end if;
 end;
 if (select balance from public.wild_wallets where user_id=u) is distinct from 237::bigint then raise exception 'Conflict debited wallet'; end if;
 -- A paid balance must remain intact; reject if the reserve cannot be covered.
 insert into public.wild_purchases values('fixture-paid',u,138);
 begin
  perform wild_internal.transfer_google_reward_candidate(1);
  raise exception 'Paid reserve transfer accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Paid wallet reserve protected' then raise; end if;
 end;
 if (select balance from public.wild_wallets where user_id=u) is distinct from 237::bigint or (select revision from wild_internal.game_saves where user_id=u) is distinct from 1::bigint then raise exception 'Reserve rejection changed state'; end if;
 update public.wild_purchases set coins=137 where purchase_token='fixture-paid';
 r:=wild_internal.transfer_google_reward_candidate(1);
 if (r->>'transferred')::boolean is distinct from true or (r->>'transfer_revision')::bigint is distinct from 2 then raise exception 'Transfer failed: %',r; end if;
 if (select balance from public.wild_wallets where user_id=u) is distinct from 137::bigint or (select payload from wild_internal.game_saves where user_id=u) is distinct from '{"coins":350,"level":3}'::jsonb then raise exception 'Atomic transfer incorrect'; end if;
 r:=wild_internal.transfer_google_reward_candidate(1);
 if (r->>'replayed')::boolean is distinct from true or (r->>'transferred')::boolean is distinct from false then raise exception 'Retry failed'; end if;
 perform wild_internal.claim_google_login_reward();
 if (select balance from public.wild_wallets where user_id=u) is distinct from 137::bigint or (select revision from wild_internal.game_saves where user_id=u) is distinct from 2::bigint then raise exception 'Replay changed state'; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 begin
  perform wild_internal.transfer_google_reward_candidate(1);
  raise exception 'Other account transfer accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'No Google reward' then raise; end if;
 end;
 if (select count(*) from wild_internal.google_reward_transfers) <> 1 then raise exception 'Unexpected transfer receipts'; end if;
end $reward_transfer$;


-- Exercise pilot permissions using actual roles and an independent fixture account.
\ir ../supabase/sql/wild_google_reward_pilot_candidate.sql
do $pilot_setup$
begin
 if has_table_privilege('authenticated','wild_internal.google_reward_test_accounts','INSERT') or has_table_privilege('authenticated','wild_internal.google_reward_test_accounts','SELECT') then raise exception 'Allowlist exposed'; end if;
 if has_function_privilege('anon','public.wild_transfer_google_reward(bigint)','EXECUTE') or has_function_privilege('anon','wild_internal.transfer_google_reward_test(bigint)','EXECUTE') then raise exception 'Anon pilot exposed'; end if;
 if not has_function_privilege('authenticated','public.wild_transfer_google_reward(bigint)','EXECUTE') then raise exception 'Authenticated pilot wrapper unavailable'; end if;
end $pilot_setup$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
insert into auth.identities values('00000000-0000-0000-0000-000000000002','google');
select wild_internal.claim_google_login_reward();
select wild_internal.put_game_save(0,'{"coins":40,"level":1}'::jsonb);
set local role authenticated;
do $pilot_denied$
begin
 begin
  perform public.wild_transfer_google_reward(1);
  raise exception 'Unenrolled account accepted';
 exception when sqlstate '42501' then
  if sqlerrm <> 'Reward pilot unavailable' then raise; end if;
 end;
end $pilot_denied$;
reset role;
insert into wild_internal.google_reward_test_accounts values('00000000-0000-0000-0000-000000000002');
set local role authenticated;
do $pilot_enabled$
declare r jsonb;
begin
 r:=public.wild_transfer_google_reward(1);
 if (r->>'transferred')::boolean is distinct from true or (r->>'transfer_revision')::bigint is distinct from 2 then raise exception 'Enrolled transfer failed: %',r; end if;
 r:=public.wild_transfer_google_reward(1);
 if (r->>'replayed')::boolean is distinct from true then raise exception 'Pilot retry failed'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 begin
  perform public.wild_transfer_google_reward(1);
  raise exception 'Other account accepted';
 exception when sqlstate '42501' then
  if sqlerrm <> 'Reward pilot unavailable' then raise; end if;
 end;
end $pilot_enabled$;
reset role;
do $pilot_verify$
begin
 if (select payload->>'coins' from wild_internal.game_saves where user_id='00000000-0000-0000-0000-000000000002') is distinct from '140' then raise exception 'Pilot reward incorrect'; end if;
 if (select balance from public.wild_wallets where user_id='00000000-0000-0000-0000-000000000002') is distinct from 70::bigint then raise exception 'Pilot wallet incorrect'; end if;
end $pilot_verify$;


\ir ../supabase/sql/wild_google_reward_auto_candidate.sql
do $auto_reward$
declare
 u uuid := '00000000-0000-0000-0000-000000000061';
 v uuid := '00000000-0000-0000-0000-000000000062';
 op uuid := '00000000-0000-0000-0000-000000000063';
 other_op uuid := '00000000-0000-0000-0000-000000000064';
 original jsonb := '{"hero":0,"level":3,"coins":250,"xp":17}'::jsonb;
 changed jsonb := '{"hero":0,"level":3,"coins":251,"xp":17}'::jsonb;
 expected jsonb := '{"hero":0,"level":3,"coins":350,"xp":17}'::jsonb;
 r jsonb;
begin
 if has_function_privilege('authenticated','wild_internal.auto_google_reward_candidate(uuid,bigint,jsonb)','EXECUTE') or has_function_privilege('anon','wild_internal.auto_google_reward_candidate(uuid,bigint,jsonb)','EXECUTE') then raise exception 'Automatic reward exposed prematurely'; end if;
 insert into auth.users values(u),(v);
 insert into auth.identities values(u,'google'),(v,'google');
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform wild_internal.auto_google_reward_candidate(op,0,original);
  raise exception 'Unauthenticated automatic reward accepted';
 exception when sqlstate '42501' then null;
 end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform wild_internal.claim_google_login_reward();
 begin
  perform wild_internal.auto_google_reward_candidate(op,0,'{"hero":null,"level":1,"coins":0}'::jsonb);
  raise exception 'Missing hero accepted';
 exception when sqlstate '22023' then
  if sqlerrm <> 'Invalid reward save' then raise; end if;
 end;
 r:=wild_internal.auto_google_reward_candidate(op,1,original);
 if r->>'status' is distinct from 'save_conflict' then raise exception 'Missing save revision accepted'; end if;
 if exists(select 1 from wild_internal.game_saves where user_id=u) or (select balance from public.wild_wallets where user_id=u) is distinct from 100::bigint then raise exception 'Rejected request mutated state'; end if;
 r:=wild_internal.auto_google_reward_candidate(op,0,original);
 if r->>'status' is distinct from 'delivered' or (r->>'replayed')::boolean is distinct from false or (r->>'revision')::bigint is distinct from 2 or r->'payload' is distinct from expected then raise exception 'Fresh delivery failed: %',r; end if;
 r:=wild_internal.auto_google_reward_candidate(op,0,original);
 if r->>'status' is distinct from 'delivered' or (r->>'replayed')::boolean is distinct from true or r->'payload' is distinct from expected then raise exception 'Lost response retry failed: %',r; end if;
 r:=wild_internal.auto_google_reward_candidate(other_op,0,original);
 if r->>'status' is distinct from 'already_received' or r ? 'payload' then raise exception 'Duplicate delivery leaked payload'; end if;
 r:=wild_internal.auto_google_reward_candidate(op,0,changed);
 if r->>'status' is distinct from 'recovery_required' then raise exception 'Modified retry accepted'; end if;
 perform wild_internal.claim_google_login_reward();
 if (select balance from public.wild_wallets where user_id=u) is distinct from 0::bigint or (select revision from wild_internal.game_saves where user_id=u) is distinct from 2::bigint then raise exception 'Retry mutated reward state'; end if;
 perform wild_internal.put_game_save(2,changed);
 r:=wild_internal.auto_google_reward_candidate(op,0,original);
 if r->>'status' is distinct from 'delivered' or (r->>'replayed')::boolean is distinct from true or (r->>'revision')::bigint is distinct from 2 or r->'payload' is distinct from expected then raise exception 'Immutable receipt replay failed: %',r; end if;
 if (select revision from wild_internal.game_saves where user_id=u) is distinct from 3::bigint or (select payload from wild_internal.game_saves where user_id=u) is distinct from changed or (select balance from public.wild_wallets where user_id=u) is distinct from 0::bigint then raise exception 'Receipt replay mutated current cloud or wallet'; end if;
 r:=wild_internal.auto_google_reward_candidate(op,1,original);
 if r->>'status' is distinct from 'recovery_required' then raise exception 'Wrong original revision accepted'; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 perform wild_internal.claim_google_login_reward();
 perform wild_internal.put_game_save(0,original);
 r:=wild_internal.auto_google_reward_candidate(op,0,original);
 if r->>'status' is distinct from 'save_conflict' then raise exception 'Stale existing revision accepted'; end if;
 r:=wild_internal.auto_google_reward_candidate(op,1,changed);
 if r->>'status' is distinct from 'delivered' or r->'payload' is distinct from jsonb_set(changed,'{coins}','351'::jsonb) or (r->>'replayed')::boolean is distinct from false then raise exception 'Divergent local save delivery failed: %',r; end if;
 if (select payload from wild_internal.game_saves where user_id=v) is distinct from expected or (select balance from public.wild_wallets where user_id=v) is distinct from 0::bigint then raise exception 'Cloud progress or wallet corrupted'; end if;
 r:=wild_internal.auto_google_reward_candidate(op,1,changed);
 if r->>'status' is distinct from 'delivered' or (r->>'replayed')::boolean is distinct from true or r->'payload' is distinct from jsonb_set(changed,'{coins}','351'::jsonb) then raise exception 'Divergent save replay failed'; end if;
 r:=wild_internal.auto_google_reward_candidate(other_op,1,changed);
 if r->>'status' is distinct from 'already_received' then raise exception 'Divergent save duplicate accepted'; end if;
 if (select payload from wild_internal.game_saves where user_id=u) is distinct from changed then raise exception 'Cross-account mutation'; end if;
end $auto_reward$;


-- Verify the rollout through the public endpoint under actual database roles.
do $rollout_permissions$
begin
 if has_function_privilege('anon','public.wild_auto_google_reward(uuid,bigint,jsonb)','EXECUTE') or has_function_privilege('anon','wild_internal.auto_google_reward_rollout(uuid,bigint,jsonb)','EXECUTE') then raise exception 'Anonymous rollout exposed'; end if;
 if not has_function_privilege('authenticated','public.wild_auto_google_reward(uuid,bigint,jsonb)','EXECUTE') then raise exception 'Missing authenticated endpoint'; end if;
 if has_table_privilege('authenticated','wild_internal.google_reward_auto_rollout','UPDATE') or has_table_privilege('authenticated','wild_internal.google_reward_auto_rollout','INSERT') then raise exception 'User can enable rollout'; end if;
end $rollout_permissions$;
insert into auth.users values('00000000-0000-0000-0000-000000000071');
insert into auth.identities values('00000000-0000-0000-0000-000000000071','google');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000071',true);
select wild_internal.claim_google_login_reward();
set local role authenticated;
do $rollout_off$
begin
 begin
  perform public.wild_auto_google_reward('00000000-0000-0000-0000-000000000072',0,'{"hero":0,"level":1,"coins":20}'::jsonb);
  raise exception 'Disabled rollout accepted';
 exception when sqlstate '42501' then
  if sqlerrm <> 'Automatic reward unavailable' then raise; end if;
 end;
end $rollout_off$;
reset role;
update wild_internal.google_reward_auto_rollout set enabled=true where singleton;
set local role authenticated;
do $rollout_on$
declare r jsonb;
begin
 r:=public.wild_auto_google_reward('00000000-0000-0000-0000-000000000072',0,'{"hero":0,"level":1,"coins":20}'::jsonb);
 if r->>'status' is distinct from 'delivered' or r->'payload'->>'coins' is distinct from '120' then raise exception 'Enabled endpoint failed: %',r; end if;
 r:=public.wild_auto_google_reward('00000000-0000-0000-0000-000000000072',0,'{"hero":0,"level":1,"coins":20}'::jsonb);
 if (r->>'replayed')::boolean is distinct from true then raise exception 'Endpoint retry failed'; end if;
end $rollout_on$;
reset role;
update wild_internal.google_reward_auto_rollout set enabled=false where singleton;
do $rollout_verify$
begin
 if (select balance from public.wild_wallets where user_id='00000000-0000-0000-0000-000000000071') is distinct from 0::bigint or (select revision from wild_internal.game_saves where user_id='00000000-0000-0000-0000-000000000071') is distinct from 2::bigint then raise exception 'Endpoint duplicated or lost reward'; end if;
end $rollout_verify$;


-- Pilot must never require the global rollout switch.
insert into auth.users values('00000000-0000-0000-0000-000000000081'),('00000000-0000-0000-0000-000000000082');
insert into auth.identities values('00000000-0000-0000-0000-000000000081','google'),('00000000-0000-0000-0000-000000000082','google');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000081',true);
select wild_internal.claim_google_login_reward();
insert into wild_internal.google_reward_auto_test_accounts values('00000000-0000-0000-0000-000000000081');
set local role authenticated;
do $auto_pilot$
declare r jsonb;
begin
 if has_table_privilege('authenticated','wild_internal.google_reward_auto_test_accounts','INSERT') or has_table_privilege('authenticated','wild_internal.google_reward_auto_test_accounts','UPDATE') or has_table_privilege('authenticated','wild_internal.google_reward_auto_test_accounts','DELETE') or has_table_privilege('authenticated','wild_internal.google_reward_auto_test_accounts','SELECT') then raise exception 'Automatic pilot allowlist exposed'; end if;
 r:=public.wild_auto_google_reward('00000000-0000-0000-0000-000000000083',0,'{"hero":0,"level":1,"coins":40}'::jsonb);
 if r->>'status' is distinct from 'delivered' or r->'payload'->>'coins' is distinct from '140' then raise exception 'Pilot award failed: %',r; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000082',true);
 begin
  perform public.wild_auto_google_reward('00000000-0000-0000-0000-000000000084',0,'{"hero":0,"level":1,"coins":40}'::jsonb);
  raise exception 'Unenrolled automatic pilot accepted';
 exception when sqlstate '42501' then
  if sqlerrm <> 'Automatic reward unavailable' then raise; end if;
 end;
end $auto_pilot$;
reset role;
delete from wild_internal.google_reward_auto_test_accounts where user_id='00000000-0000-0000-0000-000000000081';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000081',true);
set local role authenticated;
do $auto_pilot_removed$
begin
 begin
  perform public.wild_auto_google_reward('00000000-0000-0000-0000-000000000083',0,'{"hero":0,"level":1,"coins":40}'::jsonb);
  raise exception 'Removed pilot still accepted';
 exception when sqlstate '42501' then
  if sqlerrm <> 'Automatic reward unavailable' then raise; end if;
 end;
end $auto_pilot_removed$;
reset role;


-- Account deletion regression. Use a savepoint to preserve the existing fixture.
-- Match hosted FK actions for the three simplified fixture tables.
savepoint account_deletion;
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade);
alter table public.wild_wallets drop constraint wild_wallets_user_id_fkey,
 add foreign key(user_id) references auth.users(id) on delete cascade;
alter table auth.identities drop constraint identities_user_id_fkey,
 add foreign key(user_id) references auth.users(id) on delete cascade;
alter table public.wild_purchases alter column user_id drop not null,
 drop constraint wild_purchases_user_id_fkey,
 add foreign key(user_id) references auth.users(id) on delete set null;
do $deletion$
declare
 u uuid := '00000000-0000-0000-0000-000000000091';
 v uuid := '00000000-0000-0000-0000-000000000092';
 op uuid := '00000000-0000-0000-0000-000000000093';
 payload jsonb := '{"hero":0,"level":7,"coins":40,"xp":235,"inventory":[{"id":"test-equipment","level":2}]}'::jsonb;
 other_snapshot jsonb;
begin
 insert into auth.users values(u),(v);
 insert into auth.identities values(u,'google'),(v,'google');
 insert into auth.sessions values('00000000-0000-0000-0000-000000000094',u),('00000000-0000-0000-0000-000000000095',v);
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform wild_internal.claim_google_login_reward();
 perform wild_internal.auto_google_reward_candidate(op,0,payload);
 insert into wild_internal.google_reward_auto_test_accounts values(u);
 insert into public.wild_purchases(purchase_token,user_id,coins) values('deletion-test-only',u,10);
 perform set_config('request.jwt.claim.sub',v::text,true);
 perform wild_internal.claim_google_login_reward();
 perform wild_internal.put_game_save(0,payload);
 select to_jsonb(g) into other_snapshot from wild_internal.game_saves g where user_id=v;
 if not exists(select 1 from wild_internal.game_saves where user_id=u and game_saves.payload->'inventory'=jsonb_build_array(jsonb_build_object('id','test-equipment','level',2))) then raise exception 'Inventory fixture missing'; end if;
 if not exists(select 1 from wild_internal.google_reward_transfers where user_id=u)
 or not exists(select 1 from wild_internal.game_saves where user_id=u)
 or not exists(select 1 from public.wild_wallets where user_id=u)
 or not exists(select 1 from wild_internal.google_login_rewards where user_id=u)
 then raise exception 'Deletion fixture incomplete'; end if;
 delete from auth.users where id=u;
 if exists(select 1 from auth.sessions where user_id=u)
 or exists(select 1 from auth.identities where user_id=u)
 or exists(select 1 from public.wild_wallets where user_id=u)
 or exists(select 1 from wild_internal.game_saves where user_id=u)
 or exists(select 1 from wild_internal.google_login_rewards where user_id=u)
 or exists(select 1 from wild_internal.google_reward_transfers where user_id=u)
 or exists(select 1 from wild_internal.google_reward_auto_test_accounts where user_id=u)
 then raise exception 'Account data survived deletion'; end if;
 if not exists(select 1 from public.wild_purchases where purchase_token='deletion-test-only' and user_id is null)
 then raise exception 'Purchase retention differs from hosted FK'; end if;
 if not exists(select 1 from auth.sessions where user_id=v) or not exists(select 1 from auth.identities where user_id=v)
 or (select to_jsonb(g) from wild_internal.game_saves g where user_id=v) is distinct from other_snapshot
 or (select balance from public.wild_wallets where user_id=v) is distinct from 100::bigint
 then raise exception 'Unrelated account changed'; end if;
end $deletion$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000091',true);
set local role authenticated;
do $stale$
begin
 begin
  perform public.wild_put_game_save(0,'{"hero":0,"level":1,"coins":40}'::jsonb);
  raise exception 'Deleted account save accepted';
 exception when foreign_key_violation or insufficient_privilege or no_data_found or invalid_parameter_value then null;
 end;
 begin
  perform public.wild_claim_google_login_reward();
 exception when foreign_key_violation or insufficient_privilege or no_data_found or invalid_parameter_value then null;
 end;
end $stale$;
reset role;
do $no_recreation$
begin
 if exists(select 1 from public.wild_wallets where user_id='00000000-0000-0000-0000-000000000091')
 or exists(select 1 from wild_internal.game_saves where user_id='00000000-0000-0000-0000-000000000091')
 or exists(select 1 from wild_internal.google_login_rewards where user_id='00000000-0000-0000-0000-000000000091')
 then raise exception 'Stale identity recreated account data'; end if;
end $no_recreation$;
rollback to account_deletion;
\echo Account deletion regression passed

rollback;
\echo Wallet sequential regression passed
