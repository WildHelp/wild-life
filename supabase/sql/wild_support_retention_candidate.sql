-- Candidate: test on disposable PostgreSQL before enabling on hosted database.
begin;
create function wild_support.purge_expired_metadata()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare removed_tickets bigint; removed_preferences bigint; removed_updates bigint;
begin
 delete from wild_support.tickets where status='closed' and closed_at < now()-interval '90 days';
 get diagnostics removed_tickets=row_count;
 delete from wild_support.preferences p where updated_at < now()-interval '365 days'
 and not exists(select 1 from wild_support.tickets t where t.chat_id=p.chat_id);
 get diagnostics removed_preferences=row_count;
 delete from wild_support.received_updates where received_at < now()-interval '7 days';
 get diagnostics removed_updates=row_count;
 return jsonb_build_object('tickets',removed_tickets,'preferences',removed_preferences,'updates',removed_updates);
end $$;
revoke all on function wild_support.purge_expired_metadata() from public,anon,authenticated;
grant execute on function wild_support.purge_expired_metadata() to service_role;
commit;
