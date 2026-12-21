-- Additive, reviewable migration. Do not apply until the user approves this release.
create table public.brief_devices (
 id uuid primary key, owner_id uuid not null, kind text not null check(kind in ('web','android')),
 subscription jsonb, token_hash text unique, preview boolean not null default false,
 enabled boolean not null default true, last_day date, next_attempt_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '180 days', created_at timestamptz not null default now(),
 check ((kind='web' and subscription is not null and token_hash is null) or (kind='android' and token_hash is not null and token_hash ~ '^[a-f0-9]{64}$' and subscription is null))
);
create index brief_devices_owner on public.brief_devices(owner_id);
create table public.brief_runs (
 owner_id uuid not null, day date not null, status text not null check(status in ('running','done','failed')),
 attempts integer not null default 1, lease uuid not null, lease_until timestamptz not null,
 retry_at timestamptz not null default now(), error text, primary key(owner_id,day)
);
create table public.brief_runtime (id integer primary key check(id=1),last_seen timestamptz not null);
alter table public.brief_devices enable row level security;
alter table public.brief_runs enable row level security;
alter table public.brief_runtime enable row level security;
revoke all on public.brief_devices,public.brief_runs,public.brief_runtime from public,anon,authenticated;
grant all on public.brief_devices,public.brief_runs,public.brief_runtime to service_role;

create function public.claim_brief_day(p_owner uuid,p_day date) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_lease uuid:=gen_random_uuid();v_claim uuid;
begin
 insert into public.brief_runs(owner_id,day,status,lease,lease_until) values(p_owner,p_day,'running',v_lease,now()+interval '3 minutes')
 on conflict(owner_id,day) do update set status='running',attempts=public.brief_runs.attempts+1,lease=v_lease,lease_until=now()+interval '3 minutes',error=null
 where public.brief_runs.status<>'done' and public.brief_runs.attempts<3 and public.brief_runs.lease_until<now() and public.brief_runs.retry_at<=now()
 returning lease into v_claim;return v_claim;
end $$;
create function public.finish_brief_day(p_owner uuid,p_day date,p_lease uuid,p_error text default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update public.brief_runs set status=case when p_error is null then 'done' else 'failed' end,error=left(p_error,300),lease_until=now(),retry_at=now()+interval '15 minutes'
 where owner_id=p_owner and day=p_day and lease=p_lease and status='running' and lease_until>now();return found;
end $$;
revoke all on function public.claim_brief_day(uuid,date),public.finish_brief_day(uuid,date,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_brief_day(uuid,date),public.finish_brief_day(uuid,date,uuid,text) to service_role;

create function public.register_brief_device(p_device jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare d public.brief_devices;existing_owner uuid;
begin
 d:=jsonb_populate_record(null::public.brief_devices,p_device);
 perform pg_advisory_xact_lock(hashtextextended(d.owner_id::text,0));
 select owner_id into existing_owner from public.brief_devices where id=d.id;
 if existing_owner is not null and existing_owner<>d.owner_id then raise exception 'Device belongs to another account'; end if;
 if existing_owner is null and (select count(*) from public.brief_devices where owner_id=d.owner_id and enabled and expires_at>now())>=12 then raise exception 'Device limit reached'; end if;
 insert into public.brief_devices(id,owner_id,kind,subscription,token_hash,preview,enabled,last_day,next_attempt_at,expires_at)
 values(d.id,d.owner_id,d.kind,d.subscription,d.token_hash,d.preview,true,d.last_day,d.next_attempt_at,d.expires_at)
 on conflict(id) do update set kind=excluded.kind,subscription=excluded.subscription,token_hash=excluded.token_hash,preview=excluded.preview,enabled=true,next_attempt_at=excluded.next_attempt_at,expires_at=excluded.expires_at
 where public.brief_devices.owner_id=excluded.owner_id;
 if not found then raise exception 'Device registration conflict'; end if;
end $$;

create function public.claim_brief_delivery(p_id uuid,p_day date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d public.brief_devices;
begin
 update public.brief_devices set next_attempt_at=now()+interval '15 minutes'
 where id=p_id and kind='web' and enabled and expires_at>now() and last_day is distinct from p_day and next_attempt_at<=now()
 returning * into d;
 if not found then return null; end if;return to_jsonb(d);
end $$;
revoke all on function public.register_brief_device(jsonb),public.claim_brief_delivery(uuid,date) from public,anon,authenticated;
grant execute on function public.register_brief_device(jsonb),public.claim_brief_delivery(uuid,date) to service_role;
