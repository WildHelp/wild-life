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
rollback;
\echo Wallet sequential regression passed
