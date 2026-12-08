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

-- Candidate paid ledger: disposable fixture, not a hosted migration.
begin;
create schema paid_fixture;
create table paid_fixture.wallet(account uuid primary key, available bigint not null default 0 check(available>=0), debt bigint not null default 0 check(debt>=0));
create table paid_fixture.receipt(token text primary key, account uuid not null references paid_fixture.wallet, amount bigint not null check(amount>0), refunded boolean not null default false);
create table paid_fixture.spend(account uuid references paid_fixture.wallet, operation uuid, amount bigint not null check(amount>0), effect jsonb not null, primary key(account,operation));
create function paid_fixture.credit(a uuid,t text,n bigint) returns void language plpgsql set search_path='' as $f$
declare old paid_fixture.receipt%rowtype;
begin
 if a is null or t is null or t='' or n is null or n not in (100,250,500,1650) then raise exception 'invalid credit'; end if;
 insert into paid_fixture.wallet(account) values(a) on conflict do nothing;
 perform 1 from paid_fixture.wallet where account=a for update;
 insert into paid_fixture.receipt(token,account,amount) values(t,a,n) on conflict do nothing;
 if found then
  update paid_fixture.wallet set available=available+greatest(n-debt,0),debt=greatest(debt-n,0) where account=a;
 else
  select * into strict old from paid_fixture.receipt where token=t;
  if old.account<>a or old.amount<>n then raise exception 'receipt conflict'; end if;
 end if;
end $f$;
create function paid_fixture.debit(a uuid,o uuid,n bigint,e jsonb) returns jsonb language plpgsql set search_path='' as $f$
declare w paid_fixture.wallet%rowtype; old paid_fixture.spend%rowtype;
begin
 if a is null or o is null or n is null or n<=0 or e is null then raise exception 'invalid spend'; end if;
 select * into strict w from paid_fixture.wallet where account=a for update;
 select * into old from paid_fixture.spend where account=a and operation=o;
 if found then
  if old.amount<>n or old.effect<>e then raise exception 'operation conflict'; end if;
  return old.effect;
 end if;
 if w.debt>0 or w.available<n then raise exception 'insufficient paid balance'; end if;
 insert into paid_fixture.spend values(a,o,n,e);
 update paid_fixture.wallet set available=available-n where account=a;
 return e;
end $f$;
create function paid_fixture.refund(t text) returns void language plpgsql set search_path='' as $f$
declare r paid_fixture.receipt%rowtype;
begin
 select * into strict r from paid_fixture.receipt where token=t;
 perform 1 from paid_fixture.wallet where account=r.account for update;
 update paid_fixture.receipt set refunded=true where token=t and not refunded;
 if found then
  update paid_fixture.wallet set debt=debt+greatest(r.amount-available,0),available=greatest(available-r.amount,0) where account=r.account;
 end if;
end $f$;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; o uuid:='10000000-0000-0000-0000-000000000001'; o2 uuid:='10000000-0000-0000-0000-000000000002'; e jsonb:='{"fixture":"case-result"}';
begin
 perform paid_fixture.credit(a,'p1',100);
 perform paid_fixture.credit(a,'p1',100);
 perform paid_fixture.credit(b,'p2',250);
 begin perform paid_fixture.credit(b,'p1',100); raise exception 'expected receipt conflict'; exception when raise_exception then if sqlerrm<>'receipt conflict' then raise; end if; end;
 if paid_fixture.debit(a,o,80,e)<>e or paid_fixture.debit(a,o,80,e)<>e then raise exception 'unstable result'; end if;
 begin perform paid_fixture.debit(a,o,81,e); raise exception 'expected operation conflict'; exception when raise_exception then if sqlerrm<>'operation conflict' then raise; end if; end;
 begin perform paid_fixture.debit(a,o2,21,e); raise exception 'expected insufficient'; exception when raise_exception then if sqlerrm<>'insufficient paid balance' then raise; end if; end;
 perform paid_fixture.refund('p1'); perform paid_fixture.refund('p1'); perform paid_fixture.credit(a,'p1',100);
 if not exists(select 1 from paid_fixture.wallet where account=a and available=0 and debt=80) then raise exception 'refund debt mismatch'; end if;
 perform paid_fixture.credit(a,'p3',100);
 if not exists(select 1 from paid_fixture.wallet where account=a and available=20 and debt=0) then raise exception 'debt reconciliation mismatch'; end if;
 perform paid_fixture.refund('p2');
 if not exists(select 1 from paid_fixture.wallet where account=b and available=0 and debt=0) or (select count(*) from paid_fixture.spend)<>1 then raise exception 'isolation or replay failure'; end if;
end $test$;
rollback;
\echo Paid ledger sequential fixture passed

-- Real independent PostgreSQL sessions, isolated CI only.
create extension if not exists dblink;
-- Reuse the fixture definitions in a committed disposable schema for remote sessions.
create schema paid_fixture;
create table paid_fixture.wallet(account uuid primary key, available bigint not null default 0 check(available>=0), debt bigint not null default 0 check(debt>=0));
create table paid_fixture.receipt(token text primary key, account uuid not null references paid_fixture.wallet, amount bigint not null check(amount>0), refunded boolean not null default false);
create table paid_fixture.spend(account uuid references paid_fixture.wallet, operation uuid, amount bigint not null check(amount>0), effect jsonb not null, primary key(account,operation));
create function paid_fixture.credit(a uuid,t text,n bigint) returns void language plpgsql set search_path='' as $f$
declare old paid_fixture.receipt%rowtype;
begin
 if a is null or t is null or t='' or n is null or n not in (100,250,500,1650) then raise exception 'invalid credit'; end if;
 insert into paid_fixture.wallet(account) values(a) on conflict do nothing;
 perform 1 from paid_fixture.wallet where account=a for update;
 insert into paid_fixture.receipt(token,account,amount) values(t,a,n) on conflict do nothing;
 if found then
  update paid_fixture.wallet set available=available+greatest(n-debt,0),debt=greatest(debt-n,0) where account=a;
 else
  select * into strict old from paid_fixture.receipt where token=t;
  if old.account<>a or old.amount<>n then raise exception 'receipt conflict'; end if;
 end if;
end $f$;
create function paid_fixture.debit(a uuid,o uuid,n bigint,e jsonb) returns jsonb language plpgsql set search_path='' as $f$
declare w paid_fixture.wallet%rowtype; old paid_fixture.spend%rowtype;
begin
 if a is null or o is null or n is null or n<=0 or e is null then raise exception 'invalid spend'; end if;
 select * into strict w from paid_fixture.wallet where account=a for update;
 select * into old from paid_fixture.spend where account=a and operation=o;
 if found then
  if old.amount<>n or old.effect<>e then raise exception 'operation conflict'; end if;
  return old.effect;
 end if;
 if w.debt>0 or w.available<n then raise exception 'insufficient paid balance'; end if;
 insert into paid_fixture.spend values(a,o,n,e);
 update paid_fixture.wallet set available=available-n where account=a;
 return e;
end $f$;
create function paid_fixture.refund(t text) returns void language plpgsql set search_path='' as $f$
declare r paid_fixture.receipt%rowtype;
begin
 select * into strict r from paid_fixture.receipt where token=t;
 perform 1 from paid_fixture.wallet where account=r.account for update;
 update paid_fixture.receipt set refunded=true where token=t and not refunded;
 if found then
  update paid_fixture.wallet set debt=debt+greatest(r.amount-available,0),available=greatest(available-r.amount,0) where account=r.account;
 end if;
end $f$;

select paid_fixture.credit('00000000-0000-0000-0000-000000000001','concurrent-credit',100);
select dblink_connect('paid_a','host=127.0.0.1 port=5432 dbname=postgres user=postgres password=test');
select dblink_connect('paid_b','host=127.0.0.1 port=5432 dbname=postgres user=postgres password=test');
select dblink_exec('paid_a','begin');
select * from dblink('paid_a',$q$select paid_fixture.debit('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',80,'{"result":"one"}')$q$) as t(effect jsonb);
select dblink_send_query('paid_b',$q$select paid_fixture.debit('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002',80,'{"result":"two"}')$q$);
select pg_sleep(0.2);
do $$ begin if dblink_is_busy('paid_b')<>1 then raise exception 'second debit did not wait'; end if; end $$;
select dblink_exec('paid_a','commit');
select * from dblink_get_result('paid_b',false) as t(effect jsonb);
do $$ begin
 if dblink_error_message('paid_b') not like '%insufficient paid balance%' then raise exception 'second debit not rejected'; end if;
 if (select available from paid_fixture.wallet)<>20 or (select count(*) from paid_fixture.spend)<>1 then raise exception 'concurrent double spend'; end if;
end $$;

-- Fresh connections after the expected remote error.
select dblink_disconnect('paid_a');
select dblink_disconnect('paid_b');
select dblink_connect('paid_a','host=127.0.0.1 port=5432 dbname=postgres user=postgres password=test');
select dblink_connect('paid_b','host=127.0.0.1 port=5432 dbname=postgres user=postgres password=test');
-- Concurrent receipt retry must credit once.
select dblink_exec('paid_a','begin');
select * from dblink('paid_a',$q$select paid_fixture.credit('00000000-0000-0000-0000-000000000001','race-credit',250)::text$q$) as t(result text);
select dblink_send_query('paid_b',$q$select paid_fixture.credit('00000000-0000-0000-0000-000000000001','race-credit',250)::text$q$);
select dblink_exec('paid_a','commit');
select * from dblink_get_result('paid_b') as t(result text);
select * from dblink_get_result('paid_b') as t(result text);
do $$ begin if (select available from paid_fixture.wallet)<>270 then raise exception 'duplicate credit race'; end if; end $$;
-- Concurrent identical operation must return the same stored outcome.
select dblink_exec('paid_a','begin');
select * from dblink('paid_a',$q$select paid_fixture.debit('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003',100,'{"result":"retry"}')$q$) as t(effect jsonb);
select dblink_send_query('paid_b',$q$select paid_fixture.debit('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003',100,'{"result":"retry"}')$q$);
select dblink_exec('paid_a','commit');
do $$ declare e jsonb; begin
 select effect into strict e from dblink_get_result('paid_b') as t(effect jsonb);
 if e is distinct from '{"result":"retry"}'::jsonb then raise exception 'unstable concurrent outcome'; end if;
 if (select available from paid_fixture.wallet)<>170 or (select count(*) from paid_fixture.spend)<>2 then raise exception 'duplicate debit race'; end if;
end $$;
select * from dblink_get_result('paid_b') as t(effect jsonb);
-- Refund replay with overlapping transactions must record the deficit once.
select dblink_exec('paid_a','begin');
select * from dblink('paid_a',$q$select paid_fixture.refund('race-credit')::text$q$) as t(result text);
select dblink_send_query('paid_b',$q$select paid_fixture.refund('race-credit')::text$q$);
select dblink_exec('paid_a','commit');
select * from dblink_get_result('paid_b') as t(result text);
select * from dblink_get_result('paid_b') as t(result text);
do $$ begin if not exists(select 1 from paid_fixture.wallet where available=0 and debt=80) then raise exception 'refund race'; end if; end $$;
\echo Paid ledger concurrent retries and refund fixture passed
select dblink_disconnect('paid_a');
select dblink_disconnect('paid_b');

-- Prototype one durable entitlement lifecycle, independent of replaceable game saves.
create table paid_fixture.item(account uuid not null, purchase_operation uuid not null, sold boolean not null default false, primary key(account,purchase_operation), foreign key(account,purchase_operation) references paid_fixture.spend(account,operation));
create function paid_fixture.buy_fixture_item(a uuid,o uuid) returns void language plpgsql set search_path='' as $f$
begin
 perform paid_fixture.debit(a,o,50,'{"kind":"fixture-item"}');
 insert into paid_fixture.item(account,purchase_operation) values(a,o) on conflict do nothing;
end $f$;
create function paid_fixture.sell_fixture_item(a uuid,o uuid) returns boolean language plpgsql set search_path='' as $f$
begin
 perform 1 from paid_fixture.wallet where account=a for update;
 update paid_fixture.item set sold=true where account=a and purchase_operation=o and not sold;
 if not found then return false; end if;
 update paid_fixture.wallet set available=available+greatest(35-debt,0),debt=greatest(debt-35,0) where account=a;
 return true;
end $f$;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000003'; b uuid:='00000000-0000-0000-0000-000000000004'; o uuid:='10000000-0000-0000-0000-000000000004'; saved jsonb;
begin
 perform paid_fixture.credit(a,'restore-fixture',100);
 perform paid_fixture.credit(b,'other-fixture',100);
 perform paid_fixture.buy_fixture_item(a,o);
 perform paid_fixture.buy_fixture_item(a,o);
 select jsonb_build_object('item',purchase_operation,'sold',sold) into saved from paid_fixture.item where account=a and purchase_operation=o;
 if (select available from paid_fixture.wallet where account=a)<>50 then raise exception 'duplicate purchase effect'; end if;
 if paid_fixture.sell_fixture_item(b,o) then raise exception 'cross-account sale'; end if;
 if not paid_fixture.sell_fixture_item(a,o) then raise exception 'first sale failed'; end if;
 -- Restored client snapshot still claims ownership; authoritative sold state wins.
 if saved->>'sold'<>'false' then raise exception 'bad fixture snapshot'; end if;
 perform paid_fixture.buy_fixture_item(a,o);
 if paid_fixture.sell_fixture_item(a,(saved->>'item')::uuid) then raise exception 'restore resurrected sold item'; end if;
 if (select available from paid_fixture.wallet where account=a)<>85 or (select available from paid_fixture.wallet where account=b)<>100 or not exists(select 1 from paid_fixture.item where account=a and purchase_operation=o and sold) then raise exception 'restore ledger mismatch'; end if;
end $test$;
\echo Paid entitlement restore prototype passed

do $test$
declare a uuid:='00000000-0000-0000-0000-000000000005'; o uuid:='10000000-0000-0000-0000-000000000005';
begin
 perform paid_fixture.credit(a,'refund-sale-fixture',100);
 perform paid_fixture.buy_fixture_item(a,o);
 perform paid_fixture.refund('refund-sale-fixture');
 if not exists(select 1 from paid_fixture.wallet where account=a and available=0 and debt=50) then raise exception 'refund deficit incorrect'; end if;
 if not paid_fixture.sell_fixture_item(a,o) then raise exception 'sale failed'; end if;
 if paid_fixture.sell_fixture_item(a,o) then raise exception 'sale replay'; end if;
 if not exists(select 1 from paid_fixture.wallet where account=a and available=0 and debt=15) then raise exception 'sale did not offset refund deficit'; end if;
 perform paid_fixture.credit(a,'refund-sale-recovery',100);
 if not exists(select 1 from paid_fixture.wallet where account=a and available=85 and debt=0) then raise exception 'credit did not settle residual deficit'; end if;
end $test$;
\echo Paid entitlement refund and resale fixture passed

-- Server-defined case purchase catalog; no client-supplied price or reward.
create table paid_fixture.case_batch(account uuid not null, operation uuid not null, kind text not null check(kind in ('premium','equipment')), quantity integer not null check(quantity in (1,5,10)), remaining integer not null check(remaining>=0 and remaining<=quantity), primary key(account,operation), foreign key(account,operation) references paid_fixture.spend(account,operation));
create function paid_fixture.buy_case_batch(a uuid,o uuid,k text,q integer) returns jsonb language plpgsql set search_path='' as $f$
declare price integer; effect jsonb;
begin
 if k is null or k not in ('premium','equipment') or q is null or q not in (1,5,10) then raise exception 'invalid case selection'; end if;
 price:=case k when 'premium' then 100 else 500 end;
 effect:=jsonb_build_object('kind',k,'quantity',q);
 perform paid_fixture.debit(a,o,price*q,effect);
 insert into paid_fixture.case_batch(account,operation,kind,quantity,remaining) values(a,o,k,q,q) on conflict do nothing;
 return effect;
end $f$;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000006'; o uuid:='10000000-0000-0000-0000-000000000006'; o2 uuid:='10000000-0000-0000-0000-000000000007';
begin
 perform paid_fixture.credit(a,'case-catalog',1650);
 perform paid_fixture.buy_case_batch(a,o,'premium',5);
 perform paid_fixture.buy_case_batch(a,o,'premium',5);
 perform paid_fixture.buy_case_batch(a,o2,'equipment',1);
 begin perform paid_fixture.buy_case_batch(a,o,'premium',10); raise exception 'expected conflict'; exception when raise_exception then if sqlerrm<>'operation conflict' then raise; end if; end;
 begin perform paid_fixture.buy_case_batch(a,o,'equipment',1); raise exception 'expected conflict'; exception when raise_exception then if sqlerrm<>'operation conflict' then raise; end if; end;
 begin perform paid_fixture.buy_case_batch(a,o,'premium',2); raise exception 'expected invalid selection'; exception when raise_exception then if sqlerrm<>'invalid case selection' then raise; end if; end;
 if (select available from paid_fixture.wallet where account=a)<>650 or (select sum(remaining) from paid_fixture.case_batch where account=a)<>6 or (select count(*) from paid_fixture.case_batch where account=a)<>2 then raise exception 'catalog debit mismatch'; end if;
end $test$;
\echo Paid case catalog prototype passed
-- Synthetic opening outcomes only; actual game odds and rewards are not implemented here.
create table paid_fixture.case_open(account uuid not null, operation uuid not null, batch uuid not null, outcome jsonb not null, primary key(account,operation), foreign key(account,batch) references paid_fixture.case_batch(account,operation));
create function paid_fixture.open_case_fixture(a uuid,o uuid,b uuid) returns jsonb language plpgsql set search_path='' as $f$
declare prior paid_fixture.case_open%rowtype; result jsonb;
begin
 if a is null or o is null or b is null then raise exception 'invalid opening'; end if;
 perform 1 from paid_fixture.wallet where account=a for update;
 select * into prior from paid_fixture.case_open where account=a and operation=o;
 if found then
  if prior.batch<>b then raise exception 'opening conflict'; end if;
  return prior.outcome;
 end if;
 update paid_fixture.case_batch set remaining=remaining-1 where account=a and operation=b and remaining>0;
 if not found then raise exception 'no available case'; end if;
 result:=jsonb_build_object('fixture',true,'reward_id',o);
 insert into paid_fixture.case_open values(a,o,b,result);
 return result;
end $f$;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000006'; b uuid:='00000000-0000-0000-0000-000000000004'; batch uuid:='10000000-0000-0000-0000-000000000007'; other uuid:='10000000-0000-0000-0000-000000000006'; o uuid:='20000000-0000-0000-0000-000000000001'; o2 uuid:='20000000-0000-0000-0000-000000000002'; first_result jsonb;
begin
 first_result:=paid_fixture.open_case_fixture(a,o,batch);
 if first_result is distinct from paid_fixture.open_case_fixture(a,o,batch) then raise exception 'opening replay changed outcome'; end if;
 begin perform paid_fixture.open_case_fixture(a,o,other); raise exception 'expected conflict'; exception when raise_exception then if sqlerrm<>'opening conflict' then raise; end if; end;
 begin perform paid_fixture.open_case_fixture(b,o2,batch); raise exception 'expected ownership rejection'; exception when raise_exception then if sqlerrm<>'no available case' then raise; end if; end;
 begin perform paid_fixture.open_case_fixture(a,o2,batch); raise exception 'expected exhaustion'; exception when raise_exception then if sqlerrm<>'no available case' then raise; end if; end;
 perform paid_fixture.buy_case_batch(a,batch,'equipment',1);
 if (select remaining from paid_fixture.case_batch where account=a and operation=batch)<>0 or (select count(*) from paid_fixture.case_open where account=a)<>1 then raise exception 'case restored or reward duplicated'; end if;
end $test$;
\echo Paid case opening replay prototype passed
-- Synthetic claim ledger: immutable decision and effect, not actual game reward delivery.
create table paid_fixture.case_claim(account uuid not null, opening uuid not null, decision text not null check(decision in ('keep','sell')), effect jsonb not null, primary key(account,opening), foreign key(account,opening) references paid_fixture.case_open(account,operation));
create function paid_fixture.claim_case_fixture(a uuid,o uuid,d text) returns jsonb language plpgsql set search_path='' as $f$
declare prior paid_fixture.case_claim%rowtype; reward paid_fixture.case_open%rowtype; result jsonb;
begin
 if a is null or o is null or d is null or d not in ('keep','sell') then raise exception 'invalid claim'; end if;
 perform 1 from paid_fixture.wallet where account=a for update;
 select * into prior from paid_fixture.case_claim where account=a and opening=o;
 if found then
  if prior.decision<>d then raise exception 'claim conflict'; end if;
  return prior.effect;
 end if;
 select * into reward from paid_fixture.case_open where account=a and operation=o;
 if not found then raise exception 'opening not found'; end if;
 result:=jsonb_build_object('fixture',true,'reward_id',reward.outcome->'reward_id','decision',d);
 insert into paid_fixture.case_claim values(a,o,d,result);
 -- Fixed synthetic resale value; real reward catalog is intentionally not used.
 if d='sell' then
  update paid_fixture.wallet set available=available+greatest(35-debt,0),debt=greatest(debt-35,0) where account=a;
 end if;
 return result;
end $f$;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000006'; b uuid:='00000000-0000-0000-0000-000000000004'; o uuid:='20000000-0000-0000-0000-000000000001'; e jsonb; before_balance bigint;
begin
 select available into before_balance from paid_fixture.wallet where account=a;
 e:=paid_fixture.claim_case_fixture(a,o,'sell');
 if e is distinct from paid_fixture.claim_case_fixture(a,o,'sell') then raise exception 'claim replay changed effect'; end if;
 begin perform paid_fixture.claim_case_fixture(a,o,'keep'); raise exception 'expected conflict'; exception when raise_exception then if sqlerrm<>'claim conflict' then raise; end if; end;
 begin perform paid_fixture.claim_case_fixture(b,o,'sell'); raise exception 'expected ownership rejection'; exception when raise_exception then if sqlerrm<>'opening not found' then raise; end if; end;
 if (select available from paid_fixture.wallet where account=a)<>before_balance+35 or (select count(*) from paid_fixture.case_claim where account=a)<>1 then raise exception 'claim duplicate credit'; end if;
end $test$;
\echo Paid case claim replay prototype passed
-- Durable synthetic reward grant: the opening ID is the unique entitlement.
create table paid_fixture.case_reward(account uuid not null, opening uuid not null, outcome jsonb not null, primary key(account,opening), foreign key(account,opening) references paid_fixture.case_open(account,operation));
create function paid_fixture.claim_case_fixture(a uuid,o uuid) returns jsonb language plpgsql set search_path='' as $f$
declare reward jsonb;
begin
 if a is null or o is null then raise exception 'invalid claim'; end if;
 perform 1 from paid_fixture.wallet where account=a for update;
 select outcome into reward from paid_fixture.case_open where account=a and operation=o;
 if not found then raise exception 'opening unavailable'; end if;
 insert into paid_fixture.case_reward(account,opening,outcome) values(a,o,reward) on conflict do nothing;
 return reward;
end $f$;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000006'; b uuid:='00000000-0000-0000-0000-000000000004'; o uuid:='20000000-0000-0000-0000-000000000001'; absent uuid:='20000000-0000-0000-0000-000000000099'; first_result jsonb;
begin
 first_result:=paid_fixture.claim_case_fixture(a,o);
 if first_result is distinct from paid_fixture.claim_case_fixture(a,o) or first_result is distinct from (select outcome from paid_fixture.case_open where account=a and operation=o) then raise exception 'claim changed outcome'; end if;
 begin perform paid_fixture.claim_case_fixture(b,o); raise exception 'expected ownership rejection'; exception when raise_exception then if sqlerrm<>'opening unavailable' then raise; end if; end;
 begin perform paid_fixture.claim_case_fixture(a,absent); raise exception 'expected missing opening'; exception when raise_exception then if sqlerrm<>'opening unavailable' then raise; end if; end;
 if (select count(*) from paid_fixture.case_reward)<>1 then raise exception 'duplicate reward grant'; end if;
end $test$;
\echo Paid case reward claim prototype passed

-- Trusted server outcome persistence boundary; inputs here represent internal service calls only.
create function paid_fixture.persist_case_outcome(a uuid,o uuid,b uuid,result jsonb) returns jsonb language plpgsql set search_path='' as $f$
declare prior paid_fixture.case_open%rowtype; k text;
begin
 if a is null or o is null or b is null then raise exception 'invalid opening'; end if;
 perform 1 from paid_fixture.wallet where account=a for update;
 select * into prior from paid_fixture.case_open where account=a and operation=o;
 if found then
  if prior.batch<>b then raise exception 'opening conflict'; end if;
  return prior.outcome;
 end if;
 select kind into k from paid_fixture.case_batch where account=a and operation=b and remaining>0;
 if not found then raise exception 'no available case'; end if;
 if result is null or jsonb_typeof(result)<>'object' or result->>'kind' is distinct from k or jsonb_typeof(result->'reward') is distinct from 'object' then raise exception 'invalid trusted outcome'; end if;
 update paid_fixture.case_batch set remaining=remaining-1 where account=a and operation=b;
 insert into paid_fixture.case_open values(a,o,b,result);
 return result;
end $f$;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000007'; b uuid:='00000000-0000-0000-0000-000000000004'; batch uuid:='30000000-0000-0000-0000-000000000001'; o uuid:='30000000-0000-0000-0000-000000000002'; o2 uuid:='30000000-0000-0000-0000-000000000003'; first jsonb:='{"kind":"equipment","reward":{"type":"coins","rarity":3,"amount":1500}}'; second jsonb:='{"kind":"equipment","reward":{"type":"xp","rarity":0,"amount":25}}';
begin
 perform paid_fixture.credit(a,'persist-outcome',500);
 perform paid_fixture.buy_case_batch(a,batch,'equipment',1);
 begin perform paid_fixture.persist_case_outcome(a,o,batch,'{"kind":"premium","reward":{}}'); raise exception 'expected invalid outcome'; exception when raise_exception then if sqlerrm<>'invalid trusted outcome' then raise; end if; end;
 if (select remaining from paid_fixture.case_batch where account=a and operation=batch)<>1 then raise exception 'invalid outcome consumed case'; end if;
 if paid_fixture.persist_case_outcome(a,o,batch,first) is distinct from first then raise exception 'first outcome mismatch'; end if;
 if paid_fixture.persist_case_outcome(a,o,batch,second) is distinct from first then raise exception 'retry rerolled outcome'; end if;
 begin perform paid_fixture.persist_case_outcome(b,o,batch,second); raise exception 'expected ownership rejection'; exception when raise_exception then if sqlerrm<>'no available case' then raise; end if; end;
 begin perform paid_fixture.persist_case_outcome(a,o2,batch,second); raise exception 'expected exhaustion'; exception when raise_exception then if sqlerrm<>'no available case' then raise; end if; end;
 if (select count(*) from paid_fixture.case_open where account=a)<>1 or (select remaining from paid_fixture.case_batch where account=a and operation=batch)<>0 then raise exception 'duplicate persisted outcome'; end if;
end $test$;
\echo Trusted outcome persistence fixture passed

drop schema paid_fixture cascade;
\echo Paid ledger concurrent debit fixture passed
