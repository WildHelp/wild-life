-- DEV candidate: automatic free Google reward delivery.
-- Depends on existing reward/cloud-save/transfer candidates. Not deployed.
-- One transfer per account; retry is scoped to the original operation and save.
-- Local offline saves remain untrusted; paid funds never enter this path.
alter table wild_internal.google_reward_transfers add column if not exists delivery_id uuid;
alter table wild_internal.google_reward_transfers add column if not exists request_revision bigint;
alter table wild_internal.google_reward_transfers add column if not exists delivered_payload jsonb;
create or replace function wild_internal.auto_google_reward_candidate(p_delivery uuid,p_expected_revision bigint,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $auto$
declare
 v_user uuid := auth.uid();
 v_receipt wild_internal.google_reward_transfers%rowtype;
 v_save wild_internal.game_saves%rowtype;
 v_result jsonb;
 v_coins numeric;
 v_revision bigint;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_delivery is null or p_expected_revision is null or p_expected_revision < 0
   or p_payload is null or jsonb_typeof(p_payload) <> 'object'
   or octet_length(p_payload::text)>262000
   or jsonb_typeof(p_payload->'coins') is distinct from 'number'
   or jsonb_typeof(p_payload->'hero') is distinct from 'number'
   or jsonb_typeof(p_payload->'level') is distinct from 'number' then
   raise exception 'Invalid reward save' using errcode='22023';
 end if;
 v_coins := (p_payload->>'coins')::numeric;
 if v_coins<0 or v_coins<>trunc(v_coins) or v_coins>9007199254740891
   or (p_payload->>'hero')::numeric not between 0 and 5
   or (p_payload->>'hero')::numeric<>trunc((p_payload->>'hero')::numeric)
   or (p_payload->>'level')::numeric<1
   or (p_payload->>'level')::numeric<>trunc((p_payload->>'level')::numeric) then
   raise exception 'Invalid reward save' using errcode='22023';
 end if;
 if not exists(select 1 from wild_internal.google_login_rewards where user_id=v_user) then
   raise exception 'No Google reward' using errcode='22023';
 end if;
 -- Same wallet lock order as the existing transfer.
 perform 1 from public.wild_wallets where user_id=v_user for update;
 if not found then raise exception 'Missing wallet' using errcode='22023'; end if;
 select * into v_receipt from wild_internal.google_reward_transfers where user_id=v_user;
 if found then
   if v_receipt.delivery_id is distinct from p_delivery then
     return jsonb_build_object('status','already_received');
   end if;
   -- Replay the immutable original receipt, never the latest cloud save.
   if v_receipt.request_revision is distinct from p_expected_revision
      or v_receipt.delivered_payload is distinct from jsonb_set(p_payload,'{coins}',to_jsonb(v_coins+100)) then
     return jsonb_build_object('status','recovery_required');
   end if;
   return jsonb_build_object('status','delivered','replayed',true,'revision',v_receipt.save_revision,'payload',v_receipt.delivered_payload);
 end if;
 -- Preserve the existing cloud payload; transfer modifies only its coin balance.
 -- The immutable delivery receipt is derived from the requesting local save.
 select * into v_save from wild_internal.game_saves where user_id=v_user for update;
 if found then
   if v_save.revision<>p_expected_revision then
     return jsonb_build_object('status','save_conflict');
   end if;
   v_revision:=v_save.revision;
 else
   if p_expected_revision<>0 then return jsonb_build_object('status','save_conflict'); end if;
   insert into wild_internal.game_saves(user_id,revision,payload)
     values(v_user,1,p_payload) on conflict(user_id) do nothing returning revision into v_revision;
   if v_revision is null then return jsonb_build_object('status','save_conflict'); end if;
 end if;
 v_result:=wild_internal.transfer_google_reward_candidate(v_revision);
 if (v_result->>'transferred')::boolean is distinct from true then
   raise exception 'Transfer conflict' using errcode='22023';
 end if;
 select * into strict v_save from wild_internal.game_saves where user_id=v_user;
 update wild_internal.google_reward_transfers set delivery_id=p_delivery,request_revision=p_expected_revision,delivered_payload=jsonb_set(p_payload,'{coins}',to_jsonb(v_coins+100)) where user_id=v_user;
 return jsonb_build_object('status','delivered','replayed',false,'revision',v_save.revision,'payload',jsonb_set(p_payload,'{coins}',to_jsonb(v_coins+100)));
end;
$auto$;
revoke all on function wild_internal.auto_google_reward_candidate(uuid,bigint,jsonb) from public,anon,authenticated;
-- RPC remains disabled by default.

-- Controlled rollout: default deny, administrator may enable all accounts after acceptance.
create table if not exists wild_internal.google_reward_auto_rollout (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
alter table wild_internal.google_reward_auto_rollout enable row level security;
revoke all on wild_internal.google_reward_auto_rollout from public,anon,authenticated;
insert into wild_internal.google_reward_auto_rollout(singleton,enabled) values(true,false) on conflict(singleton) do nothing;
-- Optional account-scoped DEV acceptance; empty by default.
create table if not exists wild_internal.google_reward_auto_test_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table wild_internal.google_reward_auto_test_accounts enable row level security;
revoke all on wild_internal.google_reward_auto_test_accounts from public,anon,authenticated;
create or replace function wild_internal.auto_google_reward_rollout(p_delivery uuid,p_expected_revision bigint,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $rollout$
begin
 if auth.uid() is null or not (
   exists(select 1 from wild_internal.google_reward_auto_rollout where singleton and enabled)
   or exists(select 1 from wild_internal.google_reward_auto_test_accounts where user_id=auth.uid())
 ) then
   raise exception 'Automatic reward unavailable' using errcode='42501';
 end if;
 return wild_internal.auto_google_reward_candidate(p_delivery,p_expected_revision,p_payload);
end;
$rollout$;
revoke all on function wild_internal.auto_google_reward_rollout(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function wild_internal.auto_google_reward_rollout(uuid,bigint,jsonb) to authenticated;
create or replace function public.wild_auto_google_reward(p_delivery uuid,p_expected_revision bigint,p_payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $rollout$
 select wild_internal.auto_google_reward_rollout(p_delivery,p_expected_revision,p_payload);
$rollout$;
revoke all on function public.wild_auto_google_reward(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.wild_auto_google_reward(uuid,bigint,jsonb) to authenticated;
