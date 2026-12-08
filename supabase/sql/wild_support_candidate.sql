-- Candidate only. Apply to disposable PostgreSQL first; do not auto-deploy.
begin;
create schema if not exists wild_support;
revoke all on schema wild_support from public, anon, authenticated;
grant usage on schema wild_support to service_role;
create table wild_support.preferences (
 chat_id bigint primary key check(chat_id > 0),
 lang text not null check(lang in ('uk','en')),
 updated_at timestamptz not null default now()
);
create table wild_support.tickets (
 id bigint generated always as identity primary key,
 chat_id bigint not null check(chat_id > 0),
 category text not null check(category in ('delete','support')),
 lang text not null check(lang in ('uk','en')),
 status text not null default 'new' check(status in ('new','processing','closed')),
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 notified_at timestamptz,
 notify_lease_until timestamptz,
 notify_attempt uuid,
 check ((status='closed') = (closed_at is not null))
);
create unique index wild_support_one_open_ticket on wild_support.tickets(chat_id,category) where status <> 'closed';
create table wild_support.received_updates (
 update_id bigint primary key check(update_id >= 0),
 received_at timestamptz not null default now()
);
alter table wild_support.preferences enable row level security;
alter table wild_support.tickets enable row level security;
alter table wild_support.received_updates enable row level security;
revoke all on all tables in schema wild_support from public, anon, authenticated;
revoke all on all sequences in schema wild_support from public, anon, authenticated;
grant select,insert,update,delete on wild_support.preferences,wild_support.tickets,wild_support.received_updates to service_role;
grant usage,select on all sequences in schema wild_support to service_role;
-- Only a trusted server can execute these invoker functions. No game data accessed.
create function public.wild_support_language(p_chat_id bigint,p_lang text default null)
returns text language plpgsql security invoker set search_path='' as $$
declare result text;
begin
 if p_chat_id is null or p_chat_id<=0 or (p_lang is not null and p_lang not in ('uk','en')) then
  raise exception 'Invalid preference' using errcode='22023';
 end if;
 if p_lang is not null then
  insert into wild_support.preferences(chat_id,lang) values(p_chat_id,p_lang)
  on conflict(chat_id) do update set lang=excluded.lang,updated_at=now();
 end if;
 select lang into result from wild_support.preferences where chat_id=p_chat_id;
 return result;
end $$;
create function public.wild_support_open_ticket(p_chat_id bigint,p_category text,p_lang text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ticket_id bigint; created boolean;
begin
 if p_chat_id is null or p_chat_id<=0 or p_category is null or p_category not in ('delete','support') or p_lang is null or p_lang not in ('uk','en') then
  raise exception 'Invalid ticket' using errcode='22023';
 end if;
 -- Serialize open/close operations for the same chat in future lifecycle functions.
 perform pg_catalog.pg_advisory_xact_lock(p_chat_id);
 insert into wild_support.tickets(chat_id,category,lang) values(p_chat_id,p_category,p_lang)
 on conflict(chat_id,category) where status <> 'closed' do nothing returning id into ticket_id;
 created:=found;
 if not created then
  select id into ticket_id from wild_support.tickets where chat_id=p_chat_id and category=p_category and status<>'closed';
 end if;
 return jsonb_build_object('id',ticket_id,'created',created);
end $$;
revoke all on function public.wild_support_language(bigint,text),public.wild_support_open_ticket(bigint,text,text) from public,anon,authenticated;
grant execute on function public.wild_support_language(bigint,text),public.wild_support_open_ticket(bigint,text,text) to service_role;
-- received_updates is reserved for delivery tracking; do not claim exactly-once
-- delivery until retry/outbox semantics and Telegram failures are tested.
-- Claim a short delivery lease, preventing concurrent notifications. A failed
-- or crashed attempt can be retried after expiry; Telegram has no exactly-once key.
create function public.wild_support_claim_notice(p_ticket_id bigint,p_attempt uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_attempt is null then raise exception 'Missing attempt' using errcode='22023'; end if;
 update wild_support.tickets set notify_attempt=p_attempt,notify_lease_until=now()+interval '60 seconds'
 where id=p_ticket_id and status<>'closed' and notified_at is null
 and (notify_lease_until is null or notify_lease_until<=now());
 return found;
end $$;
create function public.wild_support_finish_notice(p_ticket_id bigint,p_attempt uuid,p_sent boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_attempt is null or p_sent is null then raise exception 'Invalid receipt' using errcode='22023'; end if;
 update wild_support.tickets set notified_at=case when p_sent then now() else notified_at end,
 notify_attempt=null,notify_lease_until=null
 where id=p_ticket_id and notify_attempt=p_attempt and notified_at is null;
 return found;
end $$;
create function public.wild_support_close_ticket(p_ticket_id bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare target bigint; result jsonb;
begin
 select chat_id into target from wild_support.tickets where id=p_ticket_id;
 if not found then return null; end if;
 perform pg_catalog.pg_advisory_xact_lock(target);
 update wild_support.tickets set status='closed',closed_at=now()
 where id=p_ticket_id and status<>'closed'
 returning jsonb_build_object('id',id,'chat_id',chat_id,'lang',lang) into result;
 return result;
end $$;
revoke all on function public.wild_support_claim_notice(bigint,uuid),public.wild_support_finish_notice(bigint,uuid,boolean),public.wild_support_close_ticket(bigint) from public,anon,authenticated;
grant execute on function public.wild_support_claim_notice(bigint,uuid),public.wild_support_finish_notice(bigint,uuid,boolean),public.wild_support_close_ticket(bigint) to service_role;

-- Resolve a ticket only for its owner, or for the trusted administrator
-- path in the webhook (administrator identity is checked before calling RPC).
create function public.wild_support_active_ticket(p_ticket_id bigint,p_chat_id bigint)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',id,'chat_id',chat_id,'category',category,'lang',lang,'status',status)
 from wild_support.tickets where id=p_ticket_id and status<>'closed'
 and (p_chat_id is null or chat_id=p_chat_id)
$$;
create function public.wild_support_list_tickets(p_chat_id bigint)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'category',category,'lang',lang,'status',status) order by id),'[]'::jsonb)
 from wild_support.tickets where chat_id=p_chat_id and status<>'closed'
$$;
revoke all on function public.wild_support_active_ticket(bigint,bigint),public.wild_support_list_tickets(bigint) from public,anon,authenticated;
grant execute on function public.wild_support_active_ticket(bigint,bigint),public.wild_support_list_tickets(bigint) to service_role;
commit;
