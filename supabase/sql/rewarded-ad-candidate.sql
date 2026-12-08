-- DEV candidate. Apply only to isolated test database until approved.
begin;
create table public.wild_ad_attempts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 placement text not null,
 item text not null default '',
 reward_day date not null,
 issued_at timestamptz not null,
 expires_at timestamptz not null,
 completed_at timestamptz,
 effect jsonb,
 check((placement in ('coins','golden') and item='') or (placement='temporary' and item in ('shoes','textbook','calculator','notebook','headphones','watch'))),
 check(expires_at>issued_at),
 check((completed_at is null and effect is null) or (completed_at is not null and jsonb_typeof(effect)='object'))
);
create index wild_ad_attempts_owner_day on public.wild_ad_attempts(user_id,reward_day,placement,item);
-- Keep Google transaction tombstones even after account deletion.
create table public.wild_ad_transactions (
 transaction_id text primary key check(transaction_id ~ '^[0-9a-fA-F]{16,128}$'),
 attempt_id uuid not null unique,
 recorded_at timestamptz not null default now()
);
alter table public.wild_ad_attempts enable row level security;
alter table public.wild_ad_transactions enable row level security;
revoke all on public.wild_ad_attempts,public.wild_ad_transactions from public,anon,authenticated;
grant select,insert,update on public.wild_ad_attempts to service_role;
grant select,insert on public.wild_ad_transactions to service_role;
create function public.wild_ad_issue(p_user_id uuid,p_placement text,p_item text default '')
returns jsonb language plpgsql security invoker set search_path='' as $issue$
declare v public.wild_ad_attempts%rowtype; t timestamptz:=clock_timestamp(); d date; n integer; cap integer;
begin
 if p_user_id is null or p_placement is null or p_item is null then raise exception 'Invalid placement'; end if;
 cap:=case when p_placement='coins' and p_item='' then 5 when p_placement='golden' and p_item='' then 3 when p_placement='temporary' and p_item in ('shoes','textbook','calculator','notebook','headphones','watch') then 5 end;
 if cap is null then raise exception 'Invalid placement'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,551));
 t:=clock_timestamp(); d:=(t at time zone 'UTC')::date;
 select * into v from public.wild_ad_attempts where user_id=p_user_id and completed_at is null and expires_at>t order by issued_at desc limit 1;
 if found then return jsonb_build_object('status','pending','placement',v.placement,'item',v.item,'expires_at',v.expires_at); end if;
 select count(*) into n from public.wild_ad_attempts where user_id=p_user_id and reward_day=d and placement=p_placement and item=p_item and completed_at is not null;
 if n>=cap then return jsonb_build_object('status','limit'); end if;
 insert into public.wild_ad_attempts(user_id,placement,item,reward_day,issued_at,expires_at)
 values(p_user_id,p_placement,p_item,d,t,t+interval '5 minutes') returning * into v;
 return jsonb_build_object('status','issued','attempt_id',v.id,'placement',v.placement,'item',v.item,'expires_at',v.expires_at);
end $issue$;
create function public.wild_ad_complete(p_attempt_id uuid,p_transaction_id text,p_event_at timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $complete$
declare v public.wild_ad_attempts%rowtype; old uuid; n integer; cap integer; e jsonb;
begin
 if p_attempt_id is null or p_transaction_id is null or p_transaction_id !~ '^[0-9a-fA-F]{16,128}$' or p_event_at is null then raise exception 'Invalid callback'; end if;
 select * into v from public.wild_ad_attempts where id=p_attempt_id;
 if not found then raise exception 'Unknown attempt'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v.user_id::text,551));
 select * into strict v from public.wild_ad_attempts where id=p_attempt_id for update;
 select attempt_id into old from public.wild_ad_transactions where transaction_id=lower(p_transaction_id);
 if found then
  if old<>p_attempt_id then raise exception 'Transaction conflict'; end if;
  return jsonb_build_object('status','already_recorded','effect',v.effect);
 end if;
 if v.completed_at is not null then raise exception 'Attempt already completed'; end if;
 if p_event_at<v.issued_at-interval '5 seconds' or p_event_at>v.expires_at or p_event_at>clock_timestamp()+interval '1 minute' or p_event_at<clock_timestamp()-interval '48 hours' then raise exception 'Invalid callback time'; end if;
 cap:=case v.placement when 'golden' then 3 else 5 end;
 select count(*) into n from public.wild_ad_attempts where user_id=v.user_id and reward_day=v.reward_day and placement=v.placement and item=v.item and completed_at is not null;
 if n>=cap then return jsonb_build_object('status','limit'); end if;
 e:=case v.placement when 'coins' then jsonb_build_object('kind','free_coins','coins',10)
 when 'golden' then case when n=2 then jsonb_build_object('kind','golden_case','quantity',1) else jsonb_build_object('kind','golden_progress','completed',n+1,'required',3) end
 else jsonb_build_object('kind','temporary_item','item',v.item,'tier',1,'quantity',1) end;
 insert into public.wild_ad_transactions(transaction_id,attempt_id) values(lower(p_transaction_id),p_attempt_id);
 update public.wild_ad_attempts set completed_at=p_event_at,effect=e where id=p_attempt_id;
 return jsonb_build_object('status','recorded','effect',e);
end $complete$;
-- Apply after paid-wallet-candidate.sql and existing cloud save schema.
-- Preserve independent server-owned ad delivery lineage through ordinary backups.
alter table wild_internal.game_saves
 add column ad_reward_sequence bigint not null default 0 check(ad_reward_sequence>=0),
 add column ad_reward_last uuid,
 add constraint wild_game_save_ad_lineage check((
   not (payload ? 'adRewardPending550') and (
     (ad_reward_sequence=0 and ad_reward_last is null and not (payload ? 'adRewardRevision550') and not (payload ? 'adRewardOwner550') and not (payload ? 'adRewardLast550'))
     or (ad_reward_sequence>0 and ad_reward_last is not null and payload->'adRewardRevision550'=to_jsonb(ad_reward_sequence)
      and payload->>'adRewardOwner550'=user_id::text and payload->>'adRewardLast550'=ad_reward_last::text)
   )
 ) is true);
create table public.wild_ad_deliveries(
 attempt_id uuid primary key references public.wild_ad_attempts(id) on delete cascade,
 revision bigint not null check(revision>0),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=262144)
);
alter table public.wild_ad_deliveries enable row level security;
revoke all on public.wild_ad_deliveries from public,anon,authenticated;
grant select,insert on public.wild_ad_deliveries to service_role;
grant usage on schema wild_internal to service_role;
grant select,update on wild_internal.game_saves to service_role;
create function public.wild_ad_deliver(p_user_id uuid,p_attempt_id uuid,p_revision bigint,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $deliver$
declare v public.wild_ad_attempts%rowtype; saved wild_internal.game_saves%rowtype; prior public.wild_ad_deliveries%rowtype; next_payload jsonb; k text; slot integer; val bigint; path text[];
begin
 if p_user_id is null or p_attempt_id is null or p_revision is null or p_revision<1 or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>262144 then raise exception 'Invalid delivery'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,551));
 select * into v from public.wild_ad_attempts where id=p_attempt_id and user_id=p_user_id and completed_at is not null;
 if not found or v.effect->>'kind'='golden_progress' then raise exception 'Reward unavailable'; end if;
 select * into saved from wild_internal.game_saves where user_id=p_user_id for update;
 select * into prior from public.wild_ad_deliveries where attempt_id=p_attempt_id;
 if found then
   if saved.ad_reward_sequence is not distinct from (prior.payload->>'adRewardRevision550')::bigint and saved.ad_reward_last is not distinct from p_attempt_id and p_revision+1=prior.revision then
     return jsonb_build_object('status','delivered','attempt_id',p_attempt_id,'revision',prior.revision,'payload',prior.payload);
   end if;
   return jsonb_build_object('status','recovery_required','attempt_id',p_attempt_id,'revision',saved.revision);
 end if;
 if saved.revision is distinct from p_revision or saved.payload is distinct from p_payload then return jsonb_build_object('status','save_conflict','attempt_id',p_attempt_id); end if;
 if saved.payload->>'hero' is null or saved.payload->>'hero' not in ('0','1','2','3','4','5') then raise exception 'Invalid save'; end if;
 k:=v.effect->>'kind';
 if k='free_coins' then path:=array['coins'];
 elsif k='golden_case' then path:=array['cases'];
 elsif k='temporary_item' then
  slot:=case v.item when 'shoes' then 0 when 'textbook' then 1 when 'calculator' then 2 when 'notebook' then 3 when 'headphones' then 4 when 'watch' then 5 end;
  if slot is null or jsonb_typeof(saved.payload->'temp510') is distinct from 'array' or jsonb_array_length(saved.payload->'temp510')<>6 then raise exception 'Invalid inventory'; end if;
  path:=array['temp510',slot::text,'1'];
 else raise exception 'Invalid reward'; end if;
 if jsonb_typeof(saved.payload#>path) is distinct from 'number' or (saved.payload#>>path) !~ '^[0-9]{1,12}
returns jsonb language sql stable security invoker set search_path='' as $state$
 select jsonb_build_object('day',(now() at time zone 'UTC')::date,'counts',
  coalesce((select jsonb_object_agg(case when placement='temporary' then item else placement end,n)
  from (select placement,item,count(*) n from public.wild_ad_attempts where user_id=p_user_id and reward_day=(now() at time zone 'UTC')::date and completed_at is not null group by placement,item) c),'{}'::jsonb),
  'rewards',coalesce((select jsonb_agg(jsonb_build_object('id',id,'effect',effect) order by completed_at,id) from (select a.id,a.effect,a.completed_at from public.wild_ad_attempts a left join public.wild_ad_deliveries d on d.attempt_id=a.id where a.user_id=p_user_id and a.completed_at is not null and a.effect->>'kind'<>'golden_progress' and d.attempt_id is null order by a.completed_at,a.id limit 100) r),'[]'::jsonb),
  'pending', (select jsonb_build_object('placement',placement,'item',item,'expires_at',expires_at) from public.wild_ad_attempts where user_id=p_user_id and completed_at is null and expires_at>now() order by issued_at desc limit 1));
$state$;
revoke all on function public.wild_ad_issue(uuid,text,text),public.wild_ad_complete(uuid,text,timestamptz),public.wild_ad_state(uuid) from public,anon,authenticated;
grant execute on function public.wild_ad_issue(uuid,text,text),public.wild_ad_complete(uuid,text,timestamptz),public.wild_ad_state(uuid) to service_role;
commit;
 then raise exception 'Invalid save value'; end if;
 val:=(saved.payload#>>path)::bigint+case when k='free_coins' then 10 else 1 end;
 next_payload:=jsonb_set(saved.payload,path,to_jsonb(val),false)||jsonb_build_object('adRewardRevision550',saved.ad_reward_sequence+1,'adRewardOwner550',p_user_id::text,'adRewardLast550',p_attempt_id::text);
 if octet_length(next_payload::text)>262144 then raise exception 'Invalid save'; end if;
 update wild_internal.game_saves set revision=revision+1,payload=next_payload,ad_reward_sequence=ad_reward_sequence+1,ad_reward_last=p_attempt_id,updated_at=now() where user_id=p_user_id returning revision into saved.revision;
 insert into public.wild_ad_deliveries(attempt_id,revision,payload) values(p_attempt_id,saved.revision,next_payload);
 return jsonb_build_object('status','delivered','attempt_id',p_attempt_id,'revision',saved.revision,'payload',next_payload);
end $deliver$;
revoke all on function public.wild_ad_deliver(uuid,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.wild_ad_deliver(uuid,uuid,bigint,jsonb) to service_role;
create function public.wild_ad_state(p_user_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $state$
 select jsonb_build_object('day',(now() at time zone 'UTC')::date,'counts',
  coalesce((select jsonb_object_agg(case when placement='temporary' then item else placement end,n)
  from (select placement,item,count(*) n from public.wild_ad_attempts where user_id=p_user_id and reward_day=(now() at time zone 'UTC')::date and completed_at is not null group by placement,item) c),'{}'::jsonb),
  'pending', (select jsonb_build_object('placement',placement,'item',item,'expires_at',expires_at) from public.wild_ad_attempts where user_id=p_user_id and completed_at is null and expires_at>now() order by issued_at desc limit 1));
$state$;
revoke all on function public.wild_ad_issue(uuid,text,text),public.wild_ad_complete(uuid,text,timestamptz),public.wild_ad_state(uuid) from public,anon,authenticated;
grant execute on function public.wild_ad_issue(uuid,text,text),public.wild_ad_complete(uuid,text,timestamptz),public.wild_ad_state(uuid) to service_role;
commit;
