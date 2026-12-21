create table public.jobs (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,
 kind text not null check(kind in ('research','relations','monitor','brief')),idea_id uuid,
 dedupe_key text not null,status text not null default 'queued' check(status in ('queued','running','done','failed')),
 attempts integer not null default 0,run_after timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,error text,created_at timestamptz not null default now(),finished_at timestamptz,
 unique(owner_id,dedupe_key)
);
create index jobs_due on public.jobs(status,run_after);
create table public.call_usage(owner_id uuid not null,day date not null,calls integer not null default 0,primary key(owner_id,day));
create table public.worker_health(id integer primary key check(id=1),last_seen timestamptz not null default now());
alter table public.jobs enable row level security;
alter table public.call_usage enable row level security;
alter table public.worker_health enable row level security;
create policy own_jobs on public.jobs for select to authenticated using(owner_id=(select auth.uid()));
create policy own_usage on public.call_usage for select to authenticated using(owner_id=(select auth.uid()));
revoke all on public.jobs,public.call_usage,public.worker_health from public,anon,authenticated;
grant select on public.jobs,public.call_usage to authenticated;
grant all on public.jobs,public.call_usage,public.worker_health to service_role;

create function public.enqueue_job(p_kind text,p_idea uuid default null,p_key text default null,p_owner uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();v_id uuid;v_key text:=coalesce(p_key,gen_random_uuid()::text);
begin
 if auth.role()='service_role' and p_owner is not null then v_owner:=p_owner;
 elsif p_owner is not null and p_owner is distinct from v_owner then raise exception 'Forbidden';end if;
 if v_owner is null then raise exception 'Authentication required';end if;
 if p_kind not in ('research','relations','monitor','brief') or length(v_key)>200 then raise exception 'Invalid job';end if;
 if auth.role()<>'service_role' and p_kind in ('monitor','brief') then raise exception 'Scheduled jobs are worker-only';end if;
 if p_idea is not null and not exists(select 1 from public.records where owner_id=v_owner and id=p_idea and kind='idea' and not deleted) then raise exception 'Idea not found';end if;
 if p_kind in ('research','monitor') and p_idea is null then raise exception 'Idea required';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text,1));
 select id into v_id from public.jobs where owner_id=v_owner and dedupe_key=v_key;if found then return v_id;end if;
 if (select count(*) from public.jobs where owner_id=v_owner and status in ('queued','running'))>=30 then raise exception 'Queue full; wait for running jobs';end if;
 insert into public.jobs(owner_id,kind,idea_id,dedupe_key) values(v_owner,p_kind,p_idea,v_key) returning id into v_id;return v_id;
end $$;
create function public.claim_job() returns jsonb language plpgsql security definer set search_path='' as $$
declare v_job public.jobs;
begin
 update public.jobs set status='failed',error='Worker lease expired after maximum retries',finished_at=now() where status='running' and lease_until<now() and attempts>=3;
 select * into v_job from public.jobs where attempts<3 and ((status='queued' and run_after<=now()) or (status='running' and lease_until<now())) order by created_at limit 1 for update skip locked;
 if not found then return null;end if;
 update public.jobs set status='running',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',error=null where id=v_job.id returning * into v_job;
 return to_jsonb(v_job);
end $$;
create function public.finish_job(p_id uuid,p_lease uuid,p_error text default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.jobs set status=case when p_error is null then 'done' when attempts>=3 then 'failed' else 'queued' end,
 error=left(p_error,1500),run_after=now()+interval '1 minute'*power(2,attempts),finished_at=case when p_error is null or attempts>=3 then now() else null end,lease_until=null
 where id=p_id and lease_token=p_lease and status='running' and lease_until>now();return found;
end $$;
create function public.reserve_call(p_owner uuid,p_limit integer) returns boolean language plpgsql security definer set search_path='' as $$
declare v_count integer;v_day date:=(now() at time zone 'Asia/Shanghai')::date;
begin
 if p_limit<=0 then return false;end if;
 insert into public.call_usage(owner_id,day,calls) values(p_owner,v_day,1)
 on conflict(owner_id,day) do update set calls=public.call_usage.calls+1 where public.call_usage.calls<least(p_limit,100)
 returning calls into v_count;return v_count is not null;
end $$;
create function public.retry_job(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 update public.jobs set status='queued',attempts=0,error=null,run_after=now(),lease_token=null,lease_until=null where id=p_id and owner_id=auth.uid() and status='failed';return found;
end $$;
revoke all on function public.enqueue_job(text,uuid,text,uuid),public.claim_job(),public.finish_job(uuid,uuid,text),public.reserve_call(uuid,integer),public.retry_job(uuid) from public,anon,authenticated;
grant execute on function public.enqueue_job(text,uuid,text,uuid) to authenticated,service_role;
grant execute on function public.retry_job(uuid) to authenticated;
grant execute on function public.claim_job(),public.finish_job(uuid,uuid,text),public.reserve_call(uuid,integer) to service_role;
