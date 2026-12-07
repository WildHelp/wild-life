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
insert into wild_internal.wallet_products values ('test-a',60,true),('test-b',30,true),('disabled',1,false);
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
rollback;
\echo Wallet sequential regression passed
