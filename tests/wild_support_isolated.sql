\set ON_ERROR_STOP on
-- Empty disposable PostgreSQL only.
create role anon;
create role authenticated;
create role service_role bypassrls;
\ir ../supabase/sql/wild_support_candidate.sql
begin;
do $$
begin
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'wild_support_%' and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))) then raise exception 'Public RPC access'; end if;
 if has_schema_privilege('anon','wild_support','USAGE') or has_schema_privilege('authenticated','wild_support','USAGE') then raise exception 'Private schema exposed'; end if;
end $$;
set local role service_role;
do $$
declare
 a bigint:=101; b bigint:=102; t bigint; other bigint; reopened bigint;
 r jsonb;
 lease uuid:='00000000-0000-0000-0000-000000000001';
 retry uuid:='00000000-0000-0000-0000-000000000002';
begin
 if public.wild_support_language(a,null) is not null then raise exception 'Unexpected language'; end if;
 if public.wild_support_language(a,'en') is distinct from 'en' or public.wild_support_language(a,null) is distinct from 'en' then raise exception 'Language not saved'; end if;
 if public.wild_support_language(b,null) is not null then raise exception 'Language leak'; end if;
 r:=public.wild_support_open_ticket(a,'delete','en'); t:=(r->>'id')::bigint;
 if t is null or (r->>'created')::boolean is distinct from true then raise exception 'Ticket creation failed'; end if;
 r:=public.wild_support_open_ticket(a,'delete','en');
 if (r->>'id')::bigint is distinct from t or (r->>'created')::boolean is distinct from false then raise exception 'Duplicate ticket'; end if;
 other:=(public.wild_support_open_ticket(b,'delete','uk')->>'id')::bigint;
 if other is null or other=t then raise exception 'Account isolation'; end if;
 if public.wild_support_active_ticket(t,b) is not null or public.wild_support_active_ticket(t,a) is null then raise exception 'Ownership lookup'; end if;
 if jsonb_array_length(public.wild_support_list_tickets(a))<>1 then raise exception 'Ticket list isolation'; end if;
 if not public.wild_support_claim_notice(t,lease) then raise exception 'Initial claim'; end if;
 if public.wild_support_claim_notice(t,retry) then raise exception 'Duplicate delivery lease'; end if;
 if public.wild_support_finish_notice(t,retry,true) then raise exception 'Wrong lease accepted'; end if;
 if not public.wild_support_finish_notice(t,lease,false) then raise exception 'Failure receipt'; end if;
 if not public.wild_support_claim_notice(t,retry) then raise exception 'Retry denied'; end if;
 if not public.wild_support_finish_notice(t,retry,true) then raise exception 'Success receipt'; end if;
 if public.wild_support_claim_notice(t,lease) then raise exception 'Delivered notice repeated'; end if;
 r:=public.wild_support_close_ticket(t);
 if (r->>'chat_id')::bigint is distinct from a or public.wild_support_close_ticket(t) is not null then raise exception 'Closure failed'; end if;
 if public.wild_support_active_ticket(t,a) is not null or public.wild_support_active_ticket(other,b) is null then raise exception 'Closed or unrelated ticket access'; end if;
 reopened:=(public.wild_support_open_ticket(a,'delete','en')->>'id')::bigint;
 if reopened is null or reopened=t then raise exception 'Reopen failed'; end if;
end $$;
rollback;
\echo WILD SUPPORT SQL regression passed
