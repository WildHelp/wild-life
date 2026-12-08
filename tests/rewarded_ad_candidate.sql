\set ON_ERROR_STOP on
do $roles$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $roles$;
create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
create schema wild_internal;
create table wild_internal.game_saves(user_id uuid primary key references auth.users(id) on delete cascade,revision bigint not null,payload jsonb not null,updated_at timestamptz not null default now());
alter table wild_internal.game_saves enable row level security;
insert into wild_internal.game_saves(user_id,revision,payload) values('00000000-0000-0000-0000-000000000001',1,'{"hero":0,"level":1,"coins":20,"cases":2,"temp510":[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0]]}');
\ir ../supabase/sql/rewarded-ad-candidate.sql
do $$ begin
 if has_function_privilege('authenticated','public.wild_ad_complete(uuid,text,timestamptz)','execute') or has_function_privilege('anon','public.wild_ad_issue(uuid,text,text)','execute') or has_table_privilege('authenticated','public.wild_ad_attempts','insert') then raise exception 'Unsafe grants'; end if;
end $$;
set role service_role;
do $test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; v jsonb; x uuid; e jsonb; n integer:=0; p text; item text; cap integer; i integer; token text;
begin
 for p,item,cap in select * from (values ('coins','',5),('golden','',3),('temporary','shoes',5),('temporary','textbook',5),('temporary','calculator',5),('temporary','notebook',5),('temporary','headphones',5),('temporary','watch',5)) q loop
  for i in 1..cap loop
   v:=public.wild_ad_issue(a,p,item); x:=(v->>'attempt_id')::uuid;
   if v->>'status'<>'issued' or x is null then raise exception 'Issue failed'; end if;
   if public.wild_ad_issue(a,'coins','')->>'status' is distinct from 'pending' then raise exception 'Concurrent attempt allowed'; end if;
   n:=n+1;token:=lpad(to_hex(n),32,'0');
   v:=public.wild_ad_complete(x,token,clock_timestamp());e:=v->'effect';
   if v->>'status' is distinct from 'recorded' then raise exception 'Completion failed'; end if;
   if p='coins' and e is distinct from '{"kind":"free_coins","coins":10}'::jsonb then raise exception 'Coin mismatch'; end if;
   if p='golden' and (e->>'kind') is distinct from (case when i=3 then 'golden_case' else 'golden_progress' end) then raise exception 'Case mismatch'; end if;
   if p='temporary' and e is distinct from jsonb_build_object('kind','temporary_item','item',item,'tier',1,'quantity',1) then raise exception 'Item mismatch'; end if;
   if public.wild_ad_complete(x,token,clock_timestamp())->>'status' is distinct from 'already_recorded' then raise exception 'Replay failed'; end if;
  end loop;
  if public.wild_ad_issue(a,p,item)->>'status' is distinct from 'limit' then raise exception 'Cap failed'; end if;
 end loop;
 if n<>38 or (select count(*) from public.wild_ad_transactions)<>38 then raise exception 'Unexpected grant count'; end if;
 if public.wild_ad_state(a)->'counts' is distinct from '{"coins":5,"golden":3,"shoes":5,"textbook":5,"calculator":5,"notebook":5,"headphones":5,"watch":5}'::jsonb then raise exception 'Counters mismatch'; end if;
 if public.wild_ad_state(b)->'counts' is distinct from '{}'::jsonb then raise exception 'Owner isolation'; end if;
 v:=public.wild_ad_issue(b,'coins','');x:=(v->>'attempt_id')::uuid;
 begin perform public.wild_ad_complete(x,token,clock_timestamp());raise exception 'Expected transaction conflict'; exception when raise_exception then if sqlerrm<>'Transaction conflict' then raise;end if;end;
 begin perform public.wild_ad_complete(x,lpad('99',32,'0'),clock_timestamp()-interval '1 hour');raise exception 'Expected time rejection'; exception when raise_exception then if sqlerrm<>'Invalid callback time' then raise;end if;end;
 if public.wild_ad_state(b)->'counts' is distinct from '{}'::jsonb then raise exception 'Invalid callback granted reward'; end if;
 perform public.wild_ad_complete(x,lpad('99',32,'0'),clock_timestamp());
 begin perform public.wild_ad_complete(x,lpad('98',32,'0'),clock_timestamp());raise exception 'Expected attempt conflict'; exception when raise_exception then if sqlerrm<>'Attempt already completed' then raise;end if;end;
end $test$;
do $delivery$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; saved wild_internal.game_saves%rowtype; x uuid; v jsonb; first_payload jsonb; q record; n integer:=0;
begin
 select * into saved from wild_internal.game_saves where user_id=a;
 first_payload:=saved.payload;
 select id into x from public.wild_ad_attempts where user_id=a and effect->>'kind'='free_coins' limit 1;
 if public.wild_ad_deliver(a,x,saved.revision+1,saved.payload)->>'status' is distinct from 'save_conflict' then raise exception 'Expected save conflict';end if;
 begin perform public.wild_ad_deliver(b,x,saved.revision,saved.payload);raise exception 'Expected owner isolation';exception when raise_exception then if sqlerrm<>'Reward unavailable' then raise;end if;end;
 for q in select id,effect from public.wild_ad_attempts where user_id=a and effect->>'kind'<>'golden_progress' order by completed_at,id loop
   select * into saved from wild_internal.game_saves where user_id=a;
   v:=public.wild_ad_deliver(a,q.id,saved.revision,saved.payload);
   if v->>'status' is distinct from 'delivered' then raise exception 'Delivery failed';end if;
   if public.wild_ad_deliver(a,q.id,saved.revision,saved.payload) is distinct from v then raise exception 'Replay failed';end if;
   n:=n+1;
 end loop;
 select * into saved from wild_internal.game_saves where user_id=a;
 if n<>36 or saved.revision<>37 or saved.payload->>'coins'<>'70' or saved.payload->>'cases'<>'3' or saved.payload->'temp510' is distinct from '[[0,5,0,0,0],[0,5,0,0,0],[0,5,0,0,0],[0,5,0,0,0],[0,5,0,0,0],[0,5,0,0,0]]'::jsonb then raise exception 'Game reward delivery mismatch';end if;
 if public.wild_ad_state(a)->'rewards' is distinct from '[]'::jsonb then raise exception 'Delivered rewards remained pending';end if;
 begin update wild_internal.game_saves set payload=first_payload where user_id=a;raise exception 'Expected stale rollback rejection';exception when check_violation then null;end;
end $delivery$;
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000001';
do $$ begin if (select count(*) from public.wild_ad_transactions)<>39 then raise exception 'Deleted account lost replay tombstones';end if;end $$;
\echo Rewarded ad candidate passed
