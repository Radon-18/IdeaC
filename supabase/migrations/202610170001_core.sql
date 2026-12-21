-- All user writes pass through an atomic, version-checked RPC. No client direct DML.
create table public.records (
 owner_id uuid not null, id uuid not null,
 kind text not null check(kind in ('idea','relation','settings','message','report','brief','monitor','notice')),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=2000000),
 version integer not null check(version>0), deleted boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(owner_id,id)
);
create index records_owner_kind on public.records(owner_id,kind);
create table public.record_history (
 owner_id uuid not null,id uuid not null,version integer not null, snapshot jsonb not null,
 primary key(owner_id,id,version)
);
create table public.operation_receipts (
 owner_id uuid not null,op_id uuid not null,operation jsonb not null,result jsonb not null,
 created_at timestamptz not null default now(),primary key(owner_id,op_id)
);
alter table public.records enable row level security;
alter table public.record_history enable row level security;
alter table public.operation_receipts enable row level security;
create policy own_records on public.records for select to authenticated using(owner_id=(select auth.uid()));
create policy own_history on public.record_history for select to authenticated using(owner_id=(select auth.uid()));
revoke all on public.records,public.record_history,public.operation_receipts from public,anon,authenticated;
grant select on public.records,public.record_history to authenticated;
grant all on public.records,public.record_history,public.operation_receipts to service_role;

create function public.record_json(r public.records) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',r.id,'kind',r.kind,'payload',r.payload,'version',r.version,'deleted',r.deleted,'createdAt',r.created_at,'updatedAt',r.updated_at)
$$;

create function public.mutate_record(p_operation jsonb,p_owner uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 v_owner uuid; v_id uuid:=(p_operation->>'id')::uuid; v_op uuid:=(p_operation->>'opId')::uuid;
 v_base int:=(p_operation->>'baseVersion')::int; v_row public.records; v_receipt public.operation_receipts;
 v_result jsonb; v_canonical jsonb;
begin
 v_owner:=auth.uid();
 if auth.role()='service_role' and p_owner is not null then v_owner:=p_owner;
 elsif p_owner is not null and p_owner is distinct from v_owner then raise exception 'Forbidden'; end if;
 if v_owner is null then raise exception 'Authentication required'; end if;
 if v_id is null or v_op is null or v_base is null or v_base<0 or jsonb_typeof(p_operation->'payload') is distinct from 'object' or jsonb_typeof(p_operation->'deleted') is distinct from 'boolean' then raise exception 'Invalid operation'; end if;
 v_canonical:=jsonb_build_object('id',v_id,'opId',v_op,'kind',p_operation->>'kind','baseVersion',v_base,'payload',p_operation->'payload','deleted',p_operation->'deleted');
 -- Serialize per owner: also prevents same op ID being concurrently used for two records.
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text,0));
 select * into v_receipt from public.operation_receipts where owner_id=v_owner and op_id=v_op;
 if found then
   if v_receipt.operation is distinct from v_canonical then raise exception 'Operation ID reused'; end if;
   return v_receipt.result;
 end if;
 select * into v_row from public.records where owner_id=v_owner and id=v_id for update;
 if coalesce(v_row.version,0)<>v_base then
   if v_row.id is null then raise exception 'Record missing; restore explicitly'; end if;
   return jsonb_build_object('status','conflict','record',public.record_json(v_row));
 end if;
 if v_row.id is not null and v_row.kind<>p_operation->>'kind' then raise exception 'Record kind cannot change'; end if;
 insert into public.records(owner_id,id,kind,payload,version,deleted)
 values(v_owner,v_id,p_operation->>'kind',p_operation->'payload',1,(p_operation->>'deleted')::boolean)
 on conflict(owner_id,id) do update set payload=excluded.payload,version=public.records.version+1,deleted=excluded.deleted,updated_at=clock_timestamp()
 returning * into v_row;
 insert into public.record_history values(v_owner,v_id,v_row.version,public.record_json(v_row));
 v_result:=jsonb_build_object('status','applied','record',public.record_json(v_row));
 insert into public.operation_receipts(owner_id,op_id,operation,result) values(v_owner,v_op,v_canonical,v_result);
 return v_result;
end $$;
revoke all on function public.mutate_record(jsonb,uuid) from public,anon;
grant execute on function public.mutate_record(jsonb,uuid) to authenticated,service_role;
revoke all on function public.record_json(public.records) from public,anon;
grant execute on function public.record_json(public.records) to authenticated,service_role;

-- Supabase publication exists on the hosted platform; portable SQL tests need no logical replication.
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
   alter publication supabase_realtime add table public.records;
 end if;
end $$;
