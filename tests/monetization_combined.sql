\set ON_ERROR_STOP on
do $roles$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon;end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated;end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls;end if;
end $roles$;
create schema auth;
create table auth.users(id uuid primary key);
create table public.wild_products(product_id text primary key,coins integer not null);
create table public.wild_purchases(purchase_token text primary key,user_id uuid references auth.users on delete set null,product_id text references public.wild_products,coins integer not null);
create function public.wild_credit_purchase(uuid,text,text) returns bigint language sql as $$ select 0::bigint $$;
grant execute on function public.wild_credit_purchase(uuid,text,text) to service_role;
grant select on public.wild_products,public.wild_purchases to service_role;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into public.wild_products values ('wild_coins_100',100),('wild_coins_250',250),('wild_coins_500',500),('wild_coins_1650',1650);
create schema wild_internal;
create table wild_internal.game_saves (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null check(revision>0),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=262144),
 updated_at timestamptz not null default now()
);
alter table wild_internal.game_saves enable row level security;
\ir ../supabase/sql/paid-wallet-candidate.sql
\ir ../supabase/sql/rewarded-ad-candidate.sql
insert into wild_internal.game_saves(user_id,revision,payload) values('00000000-0000-0000-0000-000000000001',1,'{"hero":0,"level":1,"coins":20,"cases":2,"caseXP":5,"temp510":[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0]]}');
set role service_role;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; batch uuid:='70000000-0000-0000-0000-000000000001'; op uuid:='70000000-0000-0000-0000-000000000002'; ad uuid; initial jsonb; paid jsonb; free jsonb; v jsonb;
begin
 select payload into initial from wild_internal.game_saves where user_id=a;
 perform public.wild_credit_paid_purchase(a,'wild_coins_250','combined-receipt');
 perform public.wild_buy_paid_case_batch(a,batch,'premium',1);
 perform public.wild_open_paid_case(a,op,batch,'{"kind":"premium","reward":{"xp":20,"tier":0,"item":null}}');
 perform public.wild_claim_paid_case(a,op);
 ad:=(public.wild_ad_issue(a,'coins','')->>'attempt_id')::uuid;
 perform public.wild_ad_complete(ad,'1234567890abcdef1234567890abcdef',clock_timestamp());
 v:=public.wild_deliver_paid_xp(a,op,1,initial);
 if v->>'status' is distinct from 'delivered' then raise exception 'Paid delivery failed';end if;
 paid:=v->'payload';
 if public.wild_ad_deliver(a,ad,1,initial)->>'status' is distinct from 'save_conflict' then raise exception 'Ad overwrote newer paid XP';end if;
 v:=public.wild_ad_deliver(a,ad,2,paid);
 if v->>'status' is distinct from 'delivered' then raise exception 'Ad delivery failed';end if;
 free:=v->'payload';
 if free->>'coins' is distinct from '30' or free->>'caseXP' is distinct from '25' or free->>'paidXpRevision550' is distinct from '1' or free->>'adRewardRevision550' is distinct from '1' then raise exception 'Combined reward mismatch';end if;
 if (select revision from wild_internal.game_saves where user_id=a)<>3 then raise exception 'Revision mismatch';end if;
 begin update wild_internal.game_saves set payload=paid where user_id=a;raise exception 'Expected ad lineage rollback rejection';exception when check_violation then null;end;
 begin update wild_internal.game_saves set payload=free-'paidXpRevision550' where user_id=a;raise exception 'Expected paid lineage rollback rejection';exception when check_violation then null;end;
 perform public.wild_void_paid_purchase('combined-receipt',clock_timestamp());
 if (select available from public.wild_paid_wallets where user_id=a)<>0 or (select debt from public.wild_paid_wallets where user_id=a)<>100 then raise exception 'Refund mismatch';end if;
 if (select payload from wild_internal.game_saves where user_id=a) is distinct from free then raise exception 'Refund affected free game rewards';end if;
 if public.wild_ad_deliver(a,ad,2,paid) is distinct from v then raise exception 'Ad replay mismatch';end if;
end $test$;
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000001';
do $$ begin
 if exists(select 1 from wild_internal.game_saves) or exists(select 1 from public.wild_paid_wallets) then raise exception 'Deleted account retained mutable data';end if;
 if not exists(select 1 from public.wild_ad_transactions) or not exists(select 1 from public.wild_paid_voids) then raise exception 'Replay tombstone removed';end if;
end $$;
\echo Combined monetization candidate passed
