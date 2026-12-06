-- Run as database administrator. All synthetic data is rolled back.
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  r jsonb;
begin
  if has_function_privilege('anon','public.wild_get_game_save()','EXECUTE')
    or has_function_privilege('anon','public.wild_put_game_save(bigint,jsonb)','EXECUTE')
    or not has_function_privilege('authenticated','public.wild_get_game_save()','EXECUTE')
    or not has_function_privilege('authenticated','public.wild_put_game_save(bigint,jsonb)','EXECUTE')
    or has_table_privilege('authenticated','wild_internal.game_saves','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    or has_table_privilege('anon','wild_internal.game_saves','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
  then raise exception 'Cloud save privilege regression'; end if;
  begin
    insert into auth.users(id,aud,role,email) values
      (a,'authenticated','authenticated',a::text || '@wild-regression.invalid'),
      (b,'authenticated','authenticated',b::text || '@wild-regression.invalid');
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    set local role authenticated;
    r := public.wild_get_game_save();
    if r->>'revision' is distinct from '0' or r->'payload' is distinct from 'null'::jsonb then raise exception 'Empty save failed'; end if;
    r := public.wild_put_game_save(0,'{"level":3,"coins":999999999}'::jsonb);
    if r->>'saved' is distinct from 'true' or r->>'revision' is distinct from '1' then raise exception 'Create failed: %',r; end if;
    r := public.wild_put_game_save(0,'{"level":1}'::jsonb);
    if r->>'conflict' is distinct from 'true' then raise exception 'Duplicate create overwrote backup'; end if;
    r := public.wild_put_game_save(1,'{"level":4}'::jsonb);
    if r->>'revision' is distinct from '2' or r->>'saved' is distinct from 'true' then raise exception 'Update failed'; end if;
    r := public.wild_put_game_save(1,'{"level":2}'::jsonb);
    if r->>'conflict' is distinct from 'true' or r->>'revision' is distinct from '2' then raise exception 'Stale write accepted'; end if;
    r := public.wild_get_game_save();
    if r->'payload' is distinct from '{"level":4}'::jsonb then raise exception 'Restore failed'; end if;
    begin
      perform public.wild_put_game_save(2,'[]'::jsonb);
      raise exception 'Invalid payload accepted';
    exception when invalid_parameter_value then null; end;
    begin
      perform public.wild_put_game_save(2,jsonb_build_object('large',repeat('a',262145)));
      raise exception 'Oversized payload accepted';
    exception when invalid_parameter_value then null; end;
    perform set_config('request.jwt.claim.sub',b::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
    r := public.wild_get_game_save();
    if r->>'revision' is distinct from '0' then raise exception 'Cross-account read'; end if;
    r := public.wild_put_game_save(0,'{"level":99}'::jsonb);
    if r->>'revision' is distinct from '1' then raise exception 'Independent save failed'; end if;
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    r := public.wild_get_game_save();
    if r->'payload' is distinct from '{"level":4}'::jsonb then raise exception 'Cross-account overwrite'; end if;
    reset role;
    if exists(select 1 from public.wild_wallets where user_id in(a,b)) then raise exception 'Cloud backup affected server wallet'; end if;
    raise sqlstate 'ZX001' using message='rollback successful test fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
end;
$test$;
select 'PASS: private cloud backup, revisions, input validation, account isolation, wallet separation; fixtures rolled back' as result;
