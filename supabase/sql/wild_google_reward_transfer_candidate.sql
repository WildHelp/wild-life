-- DEV-only candidate, not deployed. Requires existing reward and cloud-save SQL.
-- Atomic transfer into the account's cloud save, not a trusted local economy.
-- A locally restored or edited save can still replay gameplay value; do not expose
-- this function until that limitation is accepted or authoritative spending exists.
create table if not exists wild_internal.google_reward_transfers (
 user_id uuid primary key references auth.users(id) on delete cascade,
 save_revision bigint not null check(save_revision > 0),
 transferred_at timestamptz not null default now()
);
alter table wild_internal.google_reward_transfers enable row level security;
revoke all on wild_internal.google_reward_transfers from public,anon,authenticated;

create or replace function wild_internal.transfer_google_reward_candidate(p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $transfer$
declare
 v_user uuid := auth.uid();
 v_balance bigint;
 v_save wild_internal.game_saves%rowtype;
 v_receipt bigint;
 v_coins numeric;
 v_paid_total bigint;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_expected_revision is null or p_expected_revision < 1 then
   raise exception 'Invalid revision' using errcode='22023';
 end if;
 if not exists(select 1 from wild_internal.google_login_rewards where user_id=v_user) then
   raise exception 'No Google reward' using errcode='22023';
 end if;
 select balance into strict v_balance from public.wild_wallets where user_id=v_user for update;
 select save_revision into v_receipt from wild_internal.google_reward_transfers where user_id=v_user;
 if found then
   return jsonb_build_object('transferred',false,'replayed',true,'transfer_revision',v_receipt);
 end if;
 select * into strict v_save from wild_internal.game_saves where user_id=v_user for update;
 if v_save.revision <> p_expected_revision then raise exception 'Save conflict' using errcode='22023'; end if;
 if jsonb_typeof(v_save.payload->'coins') is distinct from 'number' then
   raise exception 'Invalid coins' using errcode='22023';
 end if;
 v_coins := (v_save.payload->>'coins')::numeric;
 if v_coins < 0 or v_coins <> trunc(v_coins) or v_coins > 9007199254740891 then
   raise exception 'Invalid coins' using errcode='22023';
 end if;
 if v_balance < 100 then raise exception 'Insufficient wallet balance' using errcode='22023'; end if;
 -- Conservative reserve for every recorded paid credit. Never move paid funds
 -- into the restorable local economy. Revisit if server spending is activated.
 select coalesce(sum(coins),0) into v_paid_total from public.wild_purchases where user_id=v_user;
 if v_paid_total < 0 or v_balance - 100 < v_paid_total then
   raise exception 'Paid wallet reserve protected' using errcode='22023';
 end if;
 update public.wild_wallets set balance=balance-100,updated_at=now() where user_id=v_user;
 update wild_internal.game_saves set payload=jsonb_set(payload,'{coins}',to_jsonb(v_coins+100)),
   revision=revision+1,updated_at=now() where user_id=v_user returning revision into v_receipt;
 insert into wild_internal.google_reward_transfers(user_id,save_revision) values(v_user,v_receipt);
 return jsonb_build_object('transferred',true,'replayed',false,'transfer_revision',v_receipt);
end;
$transfer$;
revoke all on function wild_internal.transfer_google_reward_candidate(bigint) from public,anon,authenticated;
