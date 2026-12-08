-- Disposable PostgreSQL fixture only. Mirrors hosted credit contract.
begin;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key);
create table public.wild_products(product_id text primary key,coins integer not null check(coins>0));
create table public.wild_wallets(user_id uuid primary key references auth.users(id) on delete cascade,balance bigint not null check(balance>=0),updated_at timestamptz default now());
create table public.wild_purchases(purchase_token text primary key,user_id uuid references auth.users(id) on delete set null,product_id text references public.wild_products(product_id),coins integer not null check(coins>0));
create function public.wild_credit_purchase(p_user_id uuid,p_product_id text,p_purchase_token text) returns bigint language plpgsql set search_path='' as $credit$
declare v_coins integer; v_inserted integer; v_balance bigint;
begin
 if p_user_id is null or p_purchase_token is null or length(p_purchase_token)=0 then raise exception 'Invalid purchase'; end if;
 select coins into strict v_coins from public.wild_products where product_id=p_product_id;
 insert into public.wild_purchases(purchase_token,user_id,product_id,coins) values(p_purchase_token,p_user_id,p_product_id,v_coins) on conflict(purchase_token) do nothing;
 get diagnostics v_inserted=row_count;
 if v_inserted=1 then
  insert into public.wild_wallets as w(user_id,balance) values(p_user_id,v_coins) on conflict(user_id) do update set balance=w.balance+excluded.balance,updated_at=now();
 else
  if not exists(select 1 from public.wild_purchases where purchase_token=p_purchase_token and user_id=p_user_id and product_id=p_product_id) then raise exception 'Purchase ownership mismatch'; end if;
 end if;
 select balance into strict v_balance from public.wild_wallets where user_id=p_user_id;
 return v_balance;
end $credit$;
revoke all on function public.wild_credit_purchase(uuid,text,text) from public,anon,authenticated;
grant execute on function public.wild_credit_purchase(uuid,text,text) to service_role;
grant select,insert,update on public.wild_wallets,public.wild_purchases to service_role;
grant select on public.wild_products to service_role;
insert into auth.users values('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into public.wild_products values('wild_coins_100',100),('wild_coins_250',250),('wild_coins_500',500),('wild_coins_1650',1650);
do $permissions$ begin
 if has_function_privilege('anon','public.wild_credit_purchase(uuid,text,text)','execute') or has_function_privilege('authenticated','public.wild_credit_purchase(uuid,text,text)','execute') or not has_function_privilege('service_role','public.wild_credit_purchase(uuid,text,text)','execute') then raise exception 'Incorrect credit grants'; end if;
end $permissions$;
set local role service_role;
do $tests$
declare u uuid:='00000000-0000-0000-0000-000000000001'; v uuid:='00000000-0000-0000-0000-000000000002'; p record; expected bigint:=0; t text;
begin
 for p in select * from public.wild_products order by coins loop
  t:='synthetic-'||p.product_id;
  expected:=expected+p.coins;
  if public.wild_credit_purchase(u,p.product_id,t) is distinct from expected then raise exception 'Wrong credit'; end if;
  if public.wild_credit_purchase(u,p.product_id,t) is distinct from expected then raise exception 'Duplicate credit'; end if;
  begin perform public.wild_credit_purchase(v,p.product_id,t); raise exception 'Ownership check missing'; exception when raise_exception then if sqlerrm<>'Purchase ownership mismatch' then raise; end if; end;
 end loop;
 begin perform public.wild_credit_purchase(u,'wild_coins_500','synthetic-wild_coins_100'); raise exception 'Product mismatch accepted'; exception when raise_exception then if sqlerrm<>'Purchase ownership mismatch' then raise; end if; end;
 if expected<>2500 or (select balance from public.wild_wallets where user_id=u)<>2500 or (select count(*) from public.wild_purchases)<>4 or exists(select 1 from public.wild_wallets where user_id=v) then raise exception 'Unexpected ledger state'; end if;
end $tests$;
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000001';
set local role service_role;
do $deleted$ begin
 begin perform public.wild_credit_purchase('00000000-0000-0000-0000-000000000002','wild_coins_100','synthetic-wild_coins_100'); raise exception 'Deleted account token reused'; exception when raise_exception then if sqlerrm<>'Purchase ownership mismatch' then raise; end if; end;
end $deleted$;
reset role;
rollback;
\echo Play credit SQL regression passed
