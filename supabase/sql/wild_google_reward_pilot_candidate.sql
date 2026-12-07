-- DEV isolated rollout candidate. Do not deploy to shared hosted database.
-- Default deny; only a database administrator can enroll a test account.
-- Requires wild_google_reward_transfer_candidate.sql.
create table if not exists wild_internal.google_reward_test_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table wild_internal.google_reward_test_accounts enable row level security;
revoke all on wild_internal.google_reward_test_accounts from public,anon,authenticated;
create or replace function wild_internal.transfer_google_reward_test(p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $pilot$
begin
 if auth.uid() is null or not exists (
   select 1 from wild_internal.google_reward_test_accounts where user_id=auth.uid()
 ) then raise exception 'Reward pilot unavailable' using errcode='42501'; end if;
 return wild_internal.transfer_google_reward_candidate(p_expected_revision);
end;
$pilot$;
revoke all on function wild_internal.transfer_google_reward_test(bigint) from public,anon,authenticated;
grant execute on function wild_internal.transfer_google_reward_test(bigint) to authenticated;
create or replace function public.wild_transfer_google_reward(p_expected_revision bigint)
returns jsonb language sql security invoker set search_path = '' as $pilot$
 select wild_internal.transfer_google_reward_test(p_expected_revision);
$pilot$;
revoke all on function public.wild_transfer_google_reward(bigint) from public,anon,authenticated;
grant execute on function public.wild_transfer_google_reward(bigint) to authenticated;
-- No accounts enrolled by this script. Native gate remains disabled.
