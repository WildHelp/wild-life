-- WILD LIFE 5.5.0: private, versioned backup of LOCAL game state only.
-- This untrusted client snapshot is never a source of paid coins, purchases,
-- server rewards or authorization. No automatic merge or restore is performed.
create table if not exists wild_internal.game_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 262144),
  updated_at timestamptz not null default now()
);
alter table wild_internal.game_saves enable row level security;
revoke all on wild_internal.game_saves from public, anon, authenticated;

create or replace function wild_internal.get_game_save()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_save wild_internal.game_saves%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_save from wild_internal.game_saves where user_id = v_user;
  if not found then
    return jsonb_build_object('revision', 0, 'payload', null, 'updated_at', null);
  end if;
  return jsonb_build_object('revision', v_save.revision, 'payload', v_save.payload, 'updated_at', v_save.updated_at);
end;
$$;

create or replace function wild_internal.put_game_save(p_expected_revision bigint, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_revision bigint;
  v_updated timestamptz;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_expected_revision < 0
    or p_payload is null or jsonb_typeof(p_payload) <> 'object'
    or octet_length(p_payload::text) > 262144 then
    raise exception 'Invalid save' using errcode = '22023';
  end if;
  if p_expected_revision = 0 then
    insert into wild_internal.game_saves(user_id,revision,payload)
      values(v_user,1,p_payload) on conflict(user_id) do nothing
      returning revision,updated_at into v_revision,v_updated;
  else
    update wild_internal.game_saves
      set revision = revision + 1, payload = p_payload, updated_at = now()
      where user_id = v_user and revision = p_expected_revision
      returning revision,updated_at into v_revision,v_updated;
  end if;
  if v_revision is null then
    select revision into v_revision from wild_internal.game_saves where user_id = v_user;
    return jsonb_build_object('saved',false,'conflict',true,'revision',coalesce(v_revision,0));
  end if;
  return jsonb_build_object('saved',true,'conflict',false,'revision',v_revision,'updated_at',v_updated);
end;
$$;

revoke all on function wild_internal.get_game_save() from public, anon, authenticated;
revoke all on function wild_internal.put_game_save(bigint,jsonb) from public, anon, authenticated;
grant execute on function wild_internal.get_game_save() to authenticated;
grant execute on function wild_internal.put_game_save(bigint,jsonb) to authenticated;

create or replace function public.wild_get_game_save()
returns jsonb language sql security invoker set search_path = ''
as $$ select wild_internal.get_game_save(); $$;
create or replace function public.wild_put_game_save(p_expected_revision bigint,p_payload jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select wild_internal.put_game_save(p_expected_revision,p_payload); $$;
revoke all on function public.wild_get_game_save() from public, anon, authenticated;
revoke all on function public.wild_put_game_save(bigint,jsonb) from public, anon, authenticated;
grant execute on function public.wild_get_game_save() to authenticated;
grant execute on function public.wild_put_game_save(bigint,jsonb) to authenticated;
