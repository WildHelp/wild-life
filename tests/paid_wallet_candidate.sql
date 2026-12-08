\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create table public.wild_products(product_id text primary key,coins integer not null);
create table public.wild_purchases(purchase_token text primary key,user_id uuid references auth.users on delete set null,product_id text references public.wild_products,coins integer not null);
create function public.wild_credit_purchase(uuid,text,text) returns bigint language sql as $$ select 0::bigint $$;
grant execute on function public.wild_credit_purchase(uuid,text,text) to service_role;
grant select on public.wild_products,public.wild_purchases to service_role;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into public.wild_products values ('wild_coins_100',100),('wild_coins_250',250),('wild_coins_500',500),('wild_coins_1650',1650);
\ir ../supabase/sql/paid-wallet-candidate.sql
do $$ begin
 if has_function_privilege('authenticated','public.wild_credit_paid_purchase(uuid,text,text)','execute') or has_function_privilege('anon','public.wild_credit_paid_purchase(uuid,text,text)','execute') or has_function_privilege('service_role','public.wild_credit_purchase(uuid,text,text)','execute') then raise exception 'Unexpected RPC permission'; end if;
 if has_table_privilege('authenticated','public.wild_paid_wallets','update') or has_table_privilege('anon','public.wild_paid_receipts','select') then raise exception 'Unexpected table permission'; end if;
 if (select count(*) from pg_class where oid in ('public.wild_paid_wallets'::regclass,'public.wild_paid_receipts'::regclass) and relrowsecurity)<>2 then raise exception 'RLS missing'; end if;
end $$;
set role service_role;
do $$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; p record; total bigint:=0;
begin
 for p in select * from public.wild_products order by coins loop
  total:=total+p.coins;
  if public.wild_credit_paid_purchase(a,p.product_id,'test-'||p.product_id) is distinct from total then raise exception 'Credit incorrect'; end if;
  if public.wild_credit_paid_purchase(a,p.product_id,'test-'||p.product_id) is distinct from total then raise exception 'Duplicate credit'; end if;
 end loop;
 begin perform public.wild_credit_paid_purchase(b,'wild_coins_100','test-wild_coins_100'); raise exception 'Expected conflict'; exception when raise_exception then if sqlerrm<>'Receipt conflict' then raise; end if; end;
 begin perform public.wild_credit_paid_purchase(a,'wild_coins_500','test-wild_coins_100'); raise exception 'Expected conflict'; exception when raise_exception then if sqlerrm<>'Receipt conflict' then raise; end if; end;
 begin perform public.wild_credit_paid_purchase(a,'fake','new'); raise exception 'Expected invalid product'; exception when raise_exception then if sqlerrm<>'Invalid product' then raise; end if; end;
 if total<>2500 or (select count(*) from public.wild_paid_receipts)<>4 or exists(select 1 from public.wild_paid_wallets where user_id=b) then raise exception 'Ledger mismatch'; end if;
end $$;
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000001';
set role service_role;
do $$ begin
 begin perform public.wild_credit_paid_purchase('00000000-0000-0000-0000-000000000002','wild_coins_100','test-wild_coins_100'); raise exception 'Deleted receipt replay'; exception when raise_exception then if sqlerrm<>'Receipt conflict' then raise; end if; end;
end $$;
reset role;
\echo Actual paid wallet candidate passed
