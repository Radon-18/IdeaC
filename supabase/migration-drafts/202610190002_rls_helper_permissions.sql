-- REVIEW DRAFT ONLY. Permission change requires separate approval.
-- 2026-10-19 audit: public.rls_auto_enable(), SECURITY DEFINER, owner postgres,
-- return type event_trigger, ACL null (default PUBLIC EXECUTE), ensure_rls enabled.
-- Preserve the function body, ownership, search_path and existing event trigger.
begin;
do $$ begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    join pg_event_trigger e on e.evtfoid=p.oid
    where n.nspname='public' and p.proname='rls_auto_enable' and p.pronargs=0
      and p.prorettype='event_trigger'::regtype and p.prosecdef
      and e.evtname='ensure_rls' and e.evtevent='ddl_command_end' and e.evtenabled='O'
  ) then
    raise exception 'RLS helper differs from audit; stop and review before permission change';
  end if;
end $$;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
commit;
