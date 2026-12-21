-- REVIEW DRAFT ONLY. Disable the feature without deleting receipt or idea data.
-- Stop receipt-enabled clients first. Requires separate cloud-write approval.
begin;
revoke all on function public.acknowledge_records(uuid,jsonb) from public, anon, authenticated;
revoke all on public.device_sync_receipts from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_publication_tables where pubname='supabase_realtime'
    and schemaname='public' and tablename='device_sync_receipts') then
    alter publication supabase_realtime drop table public.device_sync_receipts;
  end if;
end $$;
-- Keep table, function and policies for inspection; never DROP data to roll back.
commit;
