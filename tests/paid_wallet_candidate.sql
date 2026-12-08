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
create schema wild_internal;
create table wild_internal.game_saves (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null check(revision>0),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=262144),
 updated_at timestamptz not null default now()
);
alter table wild_internal.game_saves enable row level security;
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
do $$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; o uuid:='10000000-0000-0000-0000-000000000001'; e jsonb:='{"kind":"test-effect"}';
begin
 if public.wild_debit_paid_operation(a,o,500,e) is distinct from e then raise exception 'Debit failed'; end if;
 if public.wild_debit_paid_operation(a,o,500,e) is distinct from e then raise exception 'Replay failed'; end if;
 if (select available from public.wild_paid_wallets where user_id=a)<>2000 then raise exception 'Duplicate debit'; end if;
 begin perform public.wild_debit_paid_operation(a,o,501,e); raise exception 'Expected conflict'; exception when raise_exception then if sqlerrm<>'Operation conflict' then raise; end if; end;
 begin perform public.wild_debit_paid_operation(a,o,500,'{"kind":"different"}'); raise exception 'Expected conflict'; exception when raise_exception then if sqlerrm<>'Operation conflict' then raise; end if; end;
 begin perform public.wild_debit_paid_operation(b,o,500,e); raise exception 'Expected insufficient'; exception when raise_exception then if sqlerrm<>'Insufficient paid balance' then raise; end if; end;
 begin perform public.wild_debit_paid_operation(a,'10000000-0000-0000-0000-000000000002',2001,e); raise exception 'Expected insufficient'; exception when raise_exception then if sqlerrm<>'Insufficient paid balance' then raise; end if; end;
 if (select count(*) from public.wild_paid_operations)<>1 then raise exception 'Unexpected operation count'; end if;
end $$;
reset role;
do $$ begin
 if has_function_privilege('authenticated','public.wild_debit_paid_operation(uuid,uuid,bigint,jsonb)','execute') or has_function_privilege('anon','public.wild_debit_paid_operation(uuid,uuid,bigint,jsonb)','execute') or has_table_privilege('authenticated','public.wild_paid_operations','insert') then raise exception 'Unsafe debit permissions'; end if;
end $$;
set role service_role;
do $case_test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; batch uuid:='20000000-0000-0000-0000-000000000001'; op uuid:='20000000-0000-0000-0000-000000000002'; op2 uuid:='20000000-0000-0000-0000-000000000003'; first_result jsonb:='{"kind":"equipment","reward":{"type":"coins","amount":50}}'; second_result jsonb:='{"kind":"equipment","reward":{"type":"xp","amount":25}}';
begin
 perform public.wild_buy_paid_case_batch(a,batch,'equipment',1);
 perform public.wild_buy_paid_case_batch(a,batch,'equipment',1);
 if (select available from public.wild_paid_wallets where user_id=a)<>1500 then raise exception 'Case duplicate debit'; end if;
 begin perform public.wild_buy_paid_case_batch(a,batch,'premium',1); raise exception 'Expected conflict'; exception when raise_exception then if sqlerrm<>'Operation conflict' then raise; end if; end;
 begin perform public.wild_buy_paid_case_batch(a,op2,'premium',2); raise exception 'Expected invalid quantity'; exception when raise_exception then if sqlerrm<>'Invalid case selection' then raise; end if; end;
 begin perform public.wild_open_paid_case(a,op,batch,'{"kind":"premium","reward":{}}'); raise exception 'Expected invalid outcome'; exception when raise_exception then if sqlerrm<>'Invalid trusted outcome' then raise; end if; end;
 if public.wild_open_paid_case(a,op,batch,first_result) is distinct from first_result then raise exception 'Opening failed'; end if;
 if public.wild_open_paid_case(a,op,batch,second_result) is distinct from first_result then raise exception 'Opening rerolled'; end if;
 begin perform public.wild_open_paid_case(b,op2,batch,second_result); raise exception 'Expected isolation'; exception when raise_exception then if sqlerrm<>'Case unavailable' then raise; end if; end;
 begin perform public.wild_open_paid_case(a,op2,batch,second_result); raise exception 'Expected exhaustion'; exception when raise_exception then if sqlerrm<>'Case unavailable' then raise; end if; end;
 if (public.wild_buy_paid_case_batch(a,batch,'equipment',1)->>'remaining')::integer<>0 then raise exception 'Consumed case restored'; end if;
end $case_test$;
reset role;
set role service_role;
do $claim_test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; op uuid:='20000000-0000-0000-0000-000000000002'; v_effect jsonb;
begin
 v_effect:=public.wild_claim_paid_case(a,op);
 if (v_effect->>'coins_credited')::integer<>50 then raise exception 'Incorrect coin credit'; end if;
 if public.wild_claim_paid_case(a,op) is distinct from v_effect then raise exception 'Unstable claim'; end if;
 if (select available from public.wild_paid_wallets where user_id=a)<>1550 then raise exception 'Duplicate or missing reward credit'; end if;
 begin perform public.wild_claim_paid_case(b,op); raise exception 'Expected isolation'; exception when raise_exception then if sqlerrm<>'Opening unavailable' then raise; end if; end;
 if (select count(*) from public.wild_paid_case_claims)<>1 then raise exception 'Claim count incorrect'; end if;
end $claim_test$;
reset role;
do $claim_grants$ begin
 if has_function_privilege('authenticated','public.wild_claim_paid_case(uuid,uuid)','execute') or has_function_privilege('anon','public.wild_claim_paid_case(uuid,uuid)','execute') then raise exception 'Unsafe claim permission'; end if;
end $claim_grants$;
set role service_role;
do $entitlement_test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; batch uuid:='40000000-0000-0000-0000-000000000001'; op uuid:='40000000-0000-0000-0000-000000000002'; v jsonb;
begin
 perform public.wild_buy_paid_case_batch(a,batch,'premium',1);
 perform public.wild_open_paid_case(a,op,batch,'{"kind":"premium","reward":{"xp":20,"tier":2,"item":"shoes"}}');
 v:=public.wild_claim_paid_case(a,op);
 if (v->>'xp_credited')::integer<>20 or v->'item' is distinct from '{"kind":"premium","tier":2,"item":"shoes"}'::jsonb then raise exception 'Entitlement mismatch'; end if;
 if public.wild_claim_paid_case(a,op) is distinct from v then raise exception 'Entitlement replay mismatch'; end if;
 if (select count(*) from public.wild_paid_case_claims where user_id=a)<>2 or (select available from public.wild_paid_wallets where user_id=a)<>1450 then raise exception 'Entitlement duplicate or balance mismatch'; end if;
end $entitlement_test$;
reset role;
do $snapshot_grants$ begin
 if has_function_privilege('authenticated','public.wild_paid_case_state(uuid)','execute') or has_function_privilege('anon','public.wild_paid_case_state(uuid)','execute') then raise exception 'Unsafe state permission'; end if;
end $snapshot_grants$;
set role service_role;
do $snapshot_test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; v jsonb;
begin
 v:=public.wild_paid_case_state(a);
 if (v->'wallet'->>'available')::integer is distinct from 1450 or jsonb_array_length(v->'batches') is distinct from 2 or jsonb_array_length(v->'openings') is distinct from 2 or jsonb_array_length(v->'claims') is distinct from 2 then raise exception 'Snapshot mismatch'; end if;
 v:=public.wild_paid_case_state(b);
 if v is distinct from '{"wallet":{"available":0,"debt":0},"batches":[],"openings":[],"claims":[],"limit":1000}'::jsonb then raise exception 'Snapshot account isolation failed'; end if;
end $snapshot_test$;
reset role;
do $sale_grants$ begin
 if has_function_privilege('authenticated','public.wild_set_paid_equipped(uuid,uuid,boolean)','execute') or has_function_privilege('anon','public.wild_set_paid_equipped(uuid,uuid,boolean)','execute') then raise exception 'Unsafe equip permission'; end if;
 if has_function_privilege('authenticated','public.wild_sell_paid_equipment(uuid,uuid)','execute') or has_function_privilege('anon','public.wild_sell_paid_equipment(uuid,uuid)','execute') then raise exception 'Unsafe resale permission'; end if;
end $sale_grants$;
set role service_role;
do $sale_test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; batch uuid:='50000000-0000-0000-0000-000000000001'; op uuid:='50000000-0000-0000-0000-000000000002'; v jsonb;
begin
 perform public.wild_buy_paid_case_batch(a,batch,'equipment',1);
 perform public.wild_open_paid_case(a,op,batch,'{"kind":"equipment","reward":{"type":"item","rarity":0,"slot":0}}');
 perform public.wild_claim_paid_case(a,op);
 perform public.wild_set_paid_equipped(a,op,true);
 if not exists(select 1 from jsonb_array_elements(public.wild_paid_case_state(a)->'claims') c where c->>'opening_id'=op::text and (c->>'equipped')::boolean) then raise exception 'Equipped state missing'; end if;
 begin perform public.wild_sell_paid_equipment(a,op); raise exception 'Expected equipped rejection'; exception when raise_exception then if sqlerrm<>'Item equipped' then raise; end if; end;
 begin perform public.wild_set_paid_equipped(b,op,true); raise exception 'Expected isolation'; exception when raise_exception then if sqlerrm<>'Item unavailable' then raise; end if; end;
 perform public.wild_apply_paid_equip(a,'60000000-0000-0000-0000-000000000001',op,true);
 perform public.wild_apply_paid_equip(a,'60000000-0000-0000-0000-000000000002',op,false);
 perform public.wild_apply_paid_equip(a,'60000000-0000-0000-0000-000000000001',op,true);
 if exists(select 1 from public.wild_paid_equipped where user_id=a and opening_id=op) then raise exception 'Delayed retry changed equipment'; end if;
 begin perform public.wild_apply_paid_equip(a,'60000000-0000-0000-0000-000000000001',op,false); raise exception 'Expected operation conflict'; exception when raise_exception then if sqlerrm<>'Operation conflict' then raise; end if; end;
 v:=public.wild_sell_paid_equipment(a,op);
 begin perform public.wild_set_paid_equipped(a,op,true); raise exception 'Expected sold rejection'; exception when raise_exception then if sqlerrm<>'Item unavailable' then raise; end if; end;
 if (v->>'coins')::integer is distinct from 122 then raise exception 'Resale price mismatch'; end if;
 if public.wild_sell_paid_equipment(a,op) is distinct from v then raise exception 'Resale replay mismatch'; end if;
 if (select available from public.wild_paid_wallets where user_id=a) is distinct from 1072::bigint then raise exception 'Resale balance mismatch'; end if;
 if not exists(select 1 from jsonb_array_elements(public.wild_paid_case_state(a)->'claims') c where c->>'opening_id'=op::text and (c->>'sold_for')::integer=122) then raise exception 'Sold state missing'; end if;
 begin perform public.wild_sell_paid_equipment(b,op); raise exception 'Expected isolation'; exception when raise_exception then if sqlerrm<>'Item unavailable' then raise; end if; end;
 begin perform public.wild_sell_paid_equipment(a,'40000000-0000-0000-0000-000000000002'); raise exception 'Expected premium rejection'; exception when raise_exception then if sqlerrm<>'Item unavailable' then raise; end if; end;
end $sale_test$;
reset role;
do $xp_grants$ begin
 if has_function_privilege('authenticated','public.wild_redeem_paid_xp(uuid,uuid)','execute') or has_function_privilege('anon','public.wild_redeem_paid_xp(uuid,uuid)','execute') or has_table_privilege('authenticated','public.wild_paid_xp_redemptions','insert') then raise exception 'Unsafe XP permissions'; end if;
end $xp_grants$;
set role service_role;
do $xp_test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; op uuid:='40000000-0000-0000-0000-000000000002'; v jsonb;
begin
 v:=public.wild_redeem_paid_xp(a,op);
 if (v->>'xp')::integer is distinct from 20 or v->>'opening_id' is distinct from op::text then raise exception 'XP mismatch'; end if;
 if public.wild_redeem_paid_xp(a,op) is distinct from v then raise exception 'XP replay mismatch'; end if;
 if (select count(*) from public.wild_paid_xp_redemptions where user_id=a)<>1 then raise exception 'Duplicate XP redemption'; end if;
 begin perform public.wild_redeem_paid_xp(b,op); raise exception 'Expected isolation'; exception when raise_exception then if sqlerrm<>'XP unavailable' then raise; end if; end;
 begin perform public.wild_redeem_paid_xp(a,'20000000-0000-0000-0000-000000000002'); raise exception 'Expected non-XP rejection'; exception when raise_exception then if sqlerrm<>'XP unavailable' then raise; end if; end;
end $xp_test$;
reset role;
do $delivery_grants$ begin
 if has_function_privilege('authenticated','public.wild_deliver_paid_xp(uuid,uuid,bigint,jsonb)','execute') or has_function_privilege('anon','public.wild_deliver_paid_xp(uuid,uuid,bigint,jsonb)','execute') or has_table_privilege('authenticated','public.wild_paid_xp_deliveries','insert') then raise exception 'Unsafe delivery permissions'; end if;
end $delivery_grants$;
insert into wild_internal.game_saves(user_id,revision,payload) values('00000000-0000-0000-0000-000000000002',1,'{"hero":0,"level":3,"coins":25,"caseXP":7,"catXP":[1,2,3,4,5]}');
set role service_role;
do $delivery_test$
declare a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; batch uuid:='70000000-0000-0000-0000-000000000001'; op uuid:='70000000-0000-0000-0000-000000000002'; p jsonb:='{"hero":0,"level":3,"coins":25,"caseXP":7,"catXP":[1,2,3,4,5]}'; v jsonb;
begin
 perform public.wild_credit_paid_purchase(b,'wild_coins_100','delivery-test');
 perform public.wild_buy_paid_case_batch(b,batch,'premium',1);
 perform public.wild_open_paid_case(b,op,batch,'{"kind":"premium","reward":{"xp":20,"tier":0,"item":null}}');
 perform public.wild_claim_paid_case(b,op);
 if public.wild_deliver_paid_xp(b,op,2,p)->>'status' is distinct from 'save_conflict' then raise exception 'Revision conflict missing'; end if;
 if public.wild_deliver_paid_xp(b,op,1,jsonb_set(p,'{coins}','99'))->>'status' is distinct from 'save_conflict' then raise exception 'Payload conflict missing'; end if;
 if exists(select 1 from public.wild_paid_xp_redemptions where user_id=b) then raise exception 'Conflicting save consumed XP'; end if;
 v:=public.wild_deliver_paid_xp(b,op,1,p);
 if v->>'status' is distinct from 'delivered' or (v->>'revision')::bigint is distinct from 2 or v->'payload' is distinct from (jsonb_set(p,'{caseXP}','27') || jsonb_build_object('paidXpRevision550',1,'paidXpOwner550',b::text,'paidXpLast550',op::text)) then raise exception 'XP save delivery mismatch'; end if;
 if public.wild_deliver_paid_xp(b,op,1,p) is distinct from v then raise exception 'Lost response replay mismatch'; end if;
 if (select payload from wild_internal.game_saves where user_id=b) is distinct from v->'payload' then raise exception 'Saved XP mismatch'; end if;
 update wild_internal.game_saves set revision=3,payload=jsonb_set(payload,'{coins}','30') where user_id=b;
 if public.wild_deliver_paid_xp(b,op,1,p) is distinct from v then raise exception 'Updated ordinary backup should recover exact paid delivery'; end if;
 begin
  update wild_internal.game_saves set revision=4,payload=p where user_id=b;
  raise exception 'Expected stale save rejection';
 exception when check_violation then null;
 end;
 if (select revision from wild_internal.game_saves where user_id=b) is distinct from 3::bigint then raise exception 'Stale save changed revision'; end if;
 if (select payload->>'caseXP' from wild_internal.game_saves where user_id=b) is distinct from '27' then raise exception 'XP applied twice'; end if;
 if (select count(*) from public.wild_paid_xp_deliveries where user_id=b)<>1 then raise exception 'Duplicate delivery'; end if;
 if not exists(select 1 from jsonb_array_elements(public.wild_paid_case_state(b)->'claims') c where c->>'opening_id'=op::text and (c->>'xp_delivered')::boolean) then raise exception 'XP delivery snapshot missing'; end if;
end $delivery_test$;
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000001';
set role service_role;
do $$ begin
 begin perform public.wild_credit_paid_purchase('00000000-0000-0000-0000-000000000002','wild_coins_100','test-wild_coins_100'); raise exception 'Deleted receipt replay'; exception when raise_exception then if sqlerrm<>'Receipt conflict' then raise; end if; end;
end $$;
reset role;
-- Isolated account: full refund, spent refund, duplicate, before-credit,
-- deleted owner, cross-account replay, and compensation by new paid credit.
insert into auth.users values ('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000004');
do $$ begin
 if has_function_privilege('anon','public.wild_void_paid_purchase(text,timestamptz)','execute') or has_function_privilege('authenticated','public.wild_void_paid_purchase(text,timestamptz)','execute') or has_table_privilege('authenticated','public.wild_paid_voids','insert') then raise exception 'Void privilege leak'; end if;
end $$;
set role service_role;
do $refund$
declare a uuid:='00000000-0000-0000-0000-000000000003'; b uuid:='00000000-0000-0000-0000-000000000004'; t timestamptz:='2026-12-08T00:00:00Z'; v jsonb;
begin
 perform public.wild_credit_paid_purchase(a,'wild_coins_250','refund-spent');
 perform public.wild_buy_paid_case_batch(a,'80000000-0000-0000-0000-000000000001','premium',1);
 v:=public.wild_void_paid_purchase('refund-spent',t);
 if v is distinct from '{"status":"recorded","coins_reversed":250}'::jsonb then raise exception 'Refund result incorrect'; end if;
 if not exists(select 1 from public.wild_paid_wallets where user_id=a and available=0 and debt=100) then raise exception 'Spent refund balance incorrect'; end if;
 if public.wild_void_paid_purchase('refund-spent',t)->>'status' is distinct from 'already_recorded' then raise exception 'Refund replay'; end if;
 if not exists(select 1 from public.wild_paid_wallets where user_id=a and available=0 and debt=100) then raise exception 'Refund twice'; end if;
 begin perform public.wild_credit_paid_purchase(a,'wild_coins_250','refund-spent'); raise exception 'Expected void rejection'; exception when raise_exception then if sqlerrm<>'Receipt voided' then raise; end if; end;
 begin perform public.wild_credit_paid_purchase(b,'wild_coins_250','refund-spent'); raise exception 'Expected cross-account rejection'; exception when raise_exception then if sqlerrm<>'Receipt voided' then raise; end if; end;
 begin perform public.wild_buy_paid_case_batch(a,'80000000-0000-0000-0000-000000000002','premium',1); raise exception 'Expected debt rejection'; exception when raise_exception then if sqlerrm<>'Insufficient paid balance' then raise; end if; end;
 perform public.wild_credit_paid_purchase(a,'wild_coins_100','refund-offset');
 if not exists(select 1 from public.wild_paid_wallets where user_id=a and available=0 and debt=0) then raise exception 'Debt compensation incorrect'; end if;
 perform public.wild_credit_paid_purchase(a,'wild_coins_500','refund-unspent');
 perform public.wild_void_paid_purchase('refund-unspent',t);
 if not exists(select 1 from public.wild_paid_wallets where user_id=a and available=0 and debt=0) then raise exception 'Unspent refund incorrect'; end if;
 if public.wild_void_paid_purchase('before-credit',t)->>'coins_reversed' is distinct from '0' then raise exception 'Unknown void incorrect'; end if;
 begin perform public.wild_credit_paid_purchase(b,'wild_coins_100','before-credit'); raise exception 'Expected before-credit rejection'; exception when raise_exception then if sqlerrm<>'Receipt voided' then raise; end if; end;
 perform public.wild_credit_paid_purchase(b,'wild_coins_100','deleted-refund');
end $refund$;
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000000004';
set role service_role;
do $$ begin
 if public.wild_void_paid_purchase('deleted-refund',now())->>'status' is distinct from 'recorded' then raise exception 'Deleted owner void incorrect'; end if;
 begin perform public.wild_credit_paid_purchase('00000000-0000-0000-0000-000000000003','wild_coins_100','deleted-refund'); raise exception 'Expected tombstone'; exception when raise_exception then if sqlerrm<>'Receipt voided' then raise; end if; end;
end $$;
reset role;
do $heartbeat$ begin
 if has_function_privilege('anon','public.wild_paid_checkout_ready()','execute') or has_function_privilege('authenticated','public.wild_mark_void_scan_complete(timestamptz)','execute') then raise exception 'Heartbeat permission leak'; end if;
end $heartbeat$;
set role service_role;
do $fresh$
begin
 if public.wild_paid_checkout_ready() then raise exception 'Checkout must start closed'; end if;
 perform public.wild_mark_void_scan_complete(now()-interval '5 minutes');
 if not public.wild_paid_checkout_ready() then raise exception 'Fresh scan not recognized'; end if;
 perform public.wild_mark_void_scan_complete(now()-interval '10 minutes');
 if (select completed_at from public.wild_paid_reconciliation where singleton) is distinct from now()-interval '5 minutes' then raise exception 'Stale scan overwrote fresh scan'; end if;
 begin perform public.wild_mark_void_scan_complete(now()+interval '1 hour'); raise exception 'Expected invalid scan'; exception when raise_exception then if sqlerrm<>'Invalid scan timestamp' then raise; end if; end;
 update public.wild_paid_reconciliation set completed_at=now()-interval '7 hours';
 if public.wild_paid_checkout_ready() then raise exception 'Stale reconciliation left checkout open'; end if;
 perform public.wild_mark_void_scan_complete(now()-interval '1 minute');
 if not public.wild_paid_checkout_ready() then raise exception 'Covered outage did not recover'; end if;
 update public.wild_paid_reconciliation set completed_at=now()-interval '31 days';
 begin
  perform public.wild_mark_void_scan_complete(now()-interval '1 minute');
  raise exception 'Expected history gap rejection';
 exception when raise_exception then
  if sqlerrm<>'Void scan history gap requires reconciliation' then raise; end if;
 end;
 if public.wild_paid_checkout_ready() then raise exception 'History gap reopened checkout'; end if;
 if (select completed_at from public.wild_paid_reconciliation where singleton) is distinct from now()-interval '31 days' then raise exception 'History gap changed checkpoint'; end if;
end $fresh$;
reset role;
\echo Actual paid wallet candidate passed
