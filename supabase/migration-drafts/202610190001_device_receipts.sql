-- REVIEW DRAFT ONLY. Not in migrations/, never applied to the hosted project.
-- Prerequisite: 202610170001_core.sql. No changes to existing user records/history.
-- A receipt means an authenticated client reported committing that version locally;
-- it is not proof of a particular physical device or that a human read the idea.
begin;

create table public.device_sync_receipts (
  owner_id uuid not null,
  record_id uuid not null,
  device_id uuid not null,
  received_version integer not null check (received_version > 0),
  received_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, record_id, device_id),
  foreign key (owner_id, record_id) references public.records(owner_id, id)
);
alter table public.device_sync_receipts enable row level security;
create policy own_device_receipts on public.device_sync_receipts
  for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.device_sync_receipts from public, anon, authenticated;
grant select on public.device_sync_receipts to authenticated;
grant all on public.device_sync_receipts to service_role;

create function public.acknowledge_records(p_device uuid, p_versions jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_item jsonb;
  v_id uuid;
  v_version integer;
  v_cloud_version integer;
  v_seen uuid[] := array[]::uuid[];
  v_changed integer := 0;
  v_count integer;
begin
  if v_owner is null then raise exception 'Authentication required'; end if;
  if p_device is null then raise exception 'Invalid device'; end if;
  if jsonb_typeof(p_versions) is distinct from 'array' then
    raise exception 'Expected an array of versions';
  end if;
  if jsonb_array_length(p_versions) < 1 or jsonb_array_length(p_versions) > 200 then
    raise exception 'Expected 1 to 200 versions';
  end if;

  for v_item in select value from jsonb_array_elements(p_versions)
  loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or jsonb_typeof(v_item->'id') is distinct from 'string'
      or jsonb_typeof(v_item->'version') is distinct from 'number'
      or (v_item->>'version') !~ '^[1-9][0-9]{0,9}$' then
      raise exception 'Invalid record version';
    end if;
    v_id := (v_item->>'id')::uuid;
    v_version := (v_item->>'version')::integer;
    if v_id = any(v_seen) then raise exception 'Duplicate record ID'; end if;
    v_seen := array_append(v_seen, v_id);

    select version into v_cloud_version from public.records
      where owner_id = v_owner and id = v_id;
    if not found or v_version > v_cloud_version then
      -- Same error for foreign, absent and unissued versions; no cross-account lookup.
      raise exception 'Record version unavailable';
    end if;
    insert into public.device_sync_receipts(owner_id,record_id,device_id,received_version)
      values (v_owner,v_id,p_device,v_version)
    on conflict (owner_id,record_id,device_id) do update
      set received_version = excluded.received_version, received_at = clock_timestamp()
      where public.device_sync_receipts.received_version < excluded.received_version;
    get diagnostics v_count = row_count;
    v_changed := v_changed + v_count;
  end loop;
  return v_changed;
end $$;
revoke all on function public.acknowledge_records(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.acknowledge_records(uuid,jsonb) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.device_sync_receipts;
  end if;
end $$;
commit;
