-- WILD LIFE 5.5.0: one-time Google account reward.
-- The privileged implementation lives outside the exposed public schema.
create schema if not exists wild_internal;
revoke all on schema wild_internal from public, anon, authenticated;
grant usage on schema wild_internal to authenticated;

create table if not exists wild_internal.google_login_rewards (
  user_id uuid primary key references auth.users(id) on delete cascade,
  claimed_at timestamptz not null default now()
);
alter table wild_internal.google_login_rewards enable row level security;
revoke all on wild_internal.google_login_rewards from public, anon, authenticated;

create or replace function wild_internal.claim_google_login_reward()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_added integer;
  v_balance bigint;
begin
  if v_user is null or not exists (
    select 1 from auth.identities i
    where i.user_id = v_user and i.provider = 'google'
  ) then
    raise exception 'Google account required' using errcode = '42501';
  end if;

  insert into wild_internal.google_login_rewards(user_id)
  values (v_user) on conflict (user_id) do nothing;
  get diagnostics v_added = row_count;

  if v_added = 1 then
    insert into public.wild_wallets as w (user_id, balance)
    values (v_user, 100)
    on conflict (user_id) do update
      set balance = w.balance + excluded.balance, updated_at = now()
    returning balance into v_balance;
  else
    select balance into strict v_balance from public.wild_wallets
      where user_id = v_user;
  end if;

  return jsonb_build_object('granted', v_added = 1,
    'coins_added', v_added * 100, 'balance', v_balance);
end;
$$;
revoke all on function wild_internal.claim_google_login_reward() from public, anon, authenticated;
grant execute on function wild_internal.claim_google_login_reward() to authenticated;

create or replace function public.wild_claim_google_login_reward()
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select wild_internal.claim_google_login_reward();
$$;
revoke all on function public.wild_claim_google_login_reward() from public, anon, authenticated;
grant execute on function public.wild_claim_google_login_reward() to authenticated;
