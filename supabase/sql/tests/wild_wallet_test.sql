-- WILD LIFE 5.5.0: rollback-only wallet regression suite.
-- Execute as database administrator; no permanent test accounts or purchases.
do $test$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  tok text := 'wild-regression-' || gen_random_uuid()::text;
  prod text;
  prod2 text;
  amount integer;
  result jsonb;
  b bigint;
  r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if has_function_privilege(r,'public.wild_credit_purchase(uuid,text,text)','EXECUTE')
       or has_table_privilege(r,'public.wild_wallets','INSERT,UPDATE,DELETE,TRUNCATE')
       or has_table_privilege(r,'public.wild_purchases','INSERT,UPDATE,DELETE,TRUNCATE')
       or has_table_privilege(r,'wild_internal.google_login_rewards','INSERT,UPDATE,DELETE,TRUNCATE')
    then raise exception 'Untrusted wallet write access: %',r; end if;
  end loop;
  if has_function_privilege('anon','public.wild_claim_google_login_reward()','EXECUTE')
    or not has_function_privilege('authenticated','public.wild_claim_google_login_reward()','EXECUTE')
    or not has_function_privilege('service_role','public.wild_credit_purchase(uuid,text,text)','EXECUTE')
  then raise exception 'Wallet RPC privileges regression'; end if;
  begin
    select product_id, coins into strict prod, amount from public.wild_products order by coins limit 1;
    select product_id into strict prod2 from public.wild_products where product_id <> prod order by coins limit 1;
    insert into auth.users(id,aud,role,email) values
      (u1,'authenticated','authenticated',u1::text || '@wild-regression.invalid'),
      (u2,'authenticated','authenticated',u2::text || '@wild-regression.invalid');
    insert into auth.identities(provider_id,user_id,identity_data,provider)
      values (u1::text,u1,jsonb_build_object('sub',u1::text),'google');
    set local role service_role;
    b := public.wild_credit_purchase(u1,prod,tok);
    if b is distinct from amount::bigint then raise exception 'Purchase credit failed'; end if;
    b := public.wild_credit_purchase(u1,prod,tok);
    if b is distinct from amount::bigint then raise exception 'Duplicate purchase credited'; end if;
    begin
      perform public.wild_credit_purchase(u2,prod,tok);
      raise exception 'Cross-account purchase accepted';
    exception when raise_exception then
      if sqlerrm <> 'Purchase ownership mismatch' then raise; end if;
    end;
    begin
      perform public.wild_credit_purchase(u1,prod2,tok);
      raise exception 'Same token accepted for another product';
    exception when raise_exception then
      if sqlerrm <> 'Purchase ownership mismatch' then raise; end if;
    end;
    reset role;
    perform set_config('request.jwt.claim.sub',u1::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',u1,'role','authenticated')::text,true);
    set local role authenticated;
    result := public.wild_claim_google_login_reward();
    if result is distinct from jsonb_build_object('granted',true,'coins_added',100,'balance',amount+100)
      then raise exception 'First reward failed: %',result; end if;
    result := public.wild_claim_google_login_reward();
    if result is distinct from jsonb_build_object('granted',false,'coins_added',0,'balance',amount+100)
      then raise exception 'Duplicate reward failed: %',result; end if;
    perform set_config('request.jwt.claim.sub',u2::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',u2,'role','authenticated')::text,true);
    begin
      perform public.wild_claim_google_login_reward();
      raise exception 'Non-Google reward accepted';
    exception when insufficient_privilege then null; end;
    reset role;
    if (select w.balance from public.wild_wallets w where w.user_id=u1) is distinct from (amount+100)::bigint
       or exists(select 1 from public.wild_wallets w where w.user_id=u2)
       or (select count(*) from public.wild_purchases p where p.purchase_token=tok) <> 1
    then raise exception 'Wallet final state mismatch'; end if;
    raise sqlstate 'ZX001' using message='rollback successful test fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
  if exists(select 1 from auth.users where id in (u1,u2))
    or exists(select 1 from public.wild_purchases p where p.purchase_token=tok)
  then raise exception 'Fixture rollback failed'; end if;
end;
$test$;
select 'PASS: wallet privileges, reward, replay, ownership, product binding, balance preservation and rollback' as result;
