-- Review draft only. No deployment, no existing row changes, no schedule enabled here.
begin;
create table public.research_throttle(owner_id uuid primary key,started_at timestamptz not null,used int not null);
alter table public.research_throttle enable row level security;
revoke all on public.research_throttle from public,anon,authenticated;
create function public.research_slot(p_owner uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 insert into public.research_throttle as t values(p_owner,now(),1)
 on conflict(owner_id) do update set
  used=case when t.started_at<=now()-interval '1 minute' then 1 else t.used+1 end,
  started_at=case when t.started_at<=now()-interval '1 minute' then now() else t.started_at end
 where t.used<8 or t.started_at<=now()-interval '1 minute';
 return found;
end $$;
alter table public.creative_research_jobs add column throttles integer not null default 0;
create function public.defer_creative(p_job uuid,p_lease uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 update public.creative_research_jobs set
 status=case when throttles<3 then 'queued' else 'failed' end,stage=case when throttles<3 then '等待服务商恢复' else '请稍后手动重试' end,
 error='服务商限流，免费额度可能暂不可用',throttles=throttles+1,
 run_after=now()+make_interval(mins=>case throttles when 0 then 2 when 1 then 10 else 30 end),
 lease_token=null,lease_until=null,updated_at=now()
 where id=p_job and lease_token=p_lease and lease_until>now() and status='running';
 if not found then raise exception 'Invalid lease';end if;
end $$;
revoke execute on function public.research_slot(uuid),public.defer_creative(uuid,uuid) from public,anon,authenticated;
grant execute on function public.research_slot(uuid),public.defer_creative(uuid,uuid) to service_role;
create or replace function public.enqueue_creative_research(p_idea uuid,p_depth text default 'light',p_key text default null,p_owner uuid default null,p_auto boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();v_idea public.records;v_text text;v_hash text;v_existing public.creative_research_jobs;v_id uuid;begin
 if p_auto and auth.role() is distinct from 'service_role' and pg_trigger_depth()=0 then raise exception 'Forbidden automatic enqueue';end if;
 if p_owner is not null then
  if auth.role()='service_role' or pg_trigger_depth()>0 then v_owner:=p_owner;
  elsif p_owner is distinct from v_owner then raise exception 'Forbidden';end if;
 end if;
 if v_owner is null then raise exception 'Authentication required';end if;
 if p_depth not in ('light','deep') or length(coalesce(p_key,''))>150 then raise exception 'Invalid research request';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text,0));
 select * into v_idea from public.records where owner_id=v_owner and id=p_idea and kind='idea' and not deleted;
 if not found then raise exception 'Idea missing';end if;
 if p_auto and not exists(select 1 from public.records where owner_id=v_owner and kind='settings' and id='00000000-0000-4000-8000-000000000010' and not deleted and payload->>'creativeAutoResearch'='true') then raise exception 'Research consent required';end if;
 v_text:=public.creative_material(v_idea.payload);v_hash:=md5(v_text);
 select * into v_existing from public.creative_research_jobs where owner_id=v_owner and idea_id=p_idea and (request_key=p_key or (fingerprint=v_hash and depth=p_depth and (status in ('queued','running') or (p_auto and status='done')))) order by created_at desc limit 1;
 if found then return v_existing.id;end if;
 select * into v_existing from public.creative_research_jobs where owner_id=v_owner and idea_id=p_idea order by created_at desc limit 1;
 if p_auto and v_existing.id is not null and not public.creative_significant(v_existing.material,v_text) then return v_existing.id;end if;
 if not p_auto and (select count(*) from public.creative_research_jobs where owner_id=v_owner and created_at>now()-interval '1 minute')>=6 then raise exception 'Research queue full';end if;
 if p_auto and v_existing.automatic and v_existing.status='queued' and not exists(select 1 from public.creative_research_steps where job_id=v_existing.id) then
  update public.creative_research_jobs set material=v_text,fingerprint=v_hash,request_key='auto:'||p_idea||':'||v_hash,run_after=now()+interval '20 seconds',updated_at=now() where id=v_existing.id;
  return v_existing.id;
 end if;
 if (select count(*) from public.creative_research_jobs where owner_id=v_owner and status in ('queued','running'))>=10 then raise exception 'Research queue full';end if;
 update public.creative_research_jobs set status='cancelled',stage='已被新版想法替代',lease_token=null,lease_until=null,updated_at=now() where owner_id=v_owner and idea_id=p_idea and status in ('queued','running');
 insert into public.creative_research_jobs(owner_id,idea_id,request_key,fingerprint,material,depth,automatic,run_after)
 values(v_owner,p_idea,coalesce(p_key,'auto:'||p_idea||':'||v_hash),v_hash,v_text,p_depth,p_auto,now()+case when p_auto then interval '20 seconds' else interval '0 seconds' end) returning id into v_id;return v_id;
end $$;
create or replace function public.begin_creative_step(p_job uuid,p_lease uuid,p_step text,p_kind text,p_hard_limit int default 100,p_stage text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.creative_research_jobs;s public.creative_research_steps;begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 select * into j from public.creative_research_jobs where id=p_job for update;
 if j.status is distinct from 'running' or j.lease_token is distinct from p_lease or j.lease_until<now() then raise exception 'Research lease expired or cancelled';end if;
 perform pg_advisory_xact_lock(hashtextextended(j.owner_id::text,0));
 if j.automatic and not exists(select 1 from public.records where owner_id=j.owner_id and kind='settings' and id='00000000-0000-4000-8000-000000000010' and not deleted and payload->>'creativeAutoResearch'='true') then raise exception 'Research consent withdrawn';end if;
 select * into s from public.creative_research_steps where job_id=p_job and step_key=p_step;
 if found and s.state='started' and j.error='服务商限流，免费额度可能暂不可用' then
  update public.creative_research_jobs set error=null,stage=coalesce(left(p_stage,200),stage),updated_at=now() where id=p_job;
  return jsonb_build_object('run',true);
 end if;
 if found then return jsonb_build_object('run',false,'uncertain',s.state='started','result',s.result);end if;
 if p_kind not in ('ai','web','github') then raise exception 'Invalid step kind';end if;
 if (select count(*) from public.creative_research_steps where job_id=p_job and kind=p_kind)>=(case p_kind when 'ai' then 2 when 'github' then 1 else case j.depth when 'deep' then 6 else 2 end end) then raise exception 'Single task budget exceeded';end if;
 update public.creative_research_jobs set stage=coalesce(left(p_stage,200),stage),updated_at=now() where id=p_job;
 insert into public.creative_research_steps(job_id,owner_id,step_key,kind,state) values(p_job,j.owner_id,p_step,p_kind,'started');return jsonb_build_object('run',true);
end $$;
create or replace function public.creative_after_save() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='settings' and new.id='00000000-0000-4000-8000-000000000010' and (new.deleted or new.payload->>'creativeAutoResearch' is distinct from 'true') then
  update public.creative_research_jobs set status='cancelled',stage='已关闭自动研究',lease_token=null,lease_until=null,updated_at=now() where owner_id=new.owner_id and automatic and status in ('queued','running');return new;
 end if;
 if new.kind<>'idea' then return new;end if;
 if new.deleted then update public.creative_research_jobs set status='cancelled',stage='想法已删除',lease_token=null,lease_until=null,updated_at=now() where owner_id=new.owner_id and idea_id=new.id and status in ('queued','running');return new;end if;
 if tg_op='UPDATE' and public.creative_material(old.payload)=public.creative_material(new.payload) then return new;end if;
 if not exists(select 1 from public.records where owner_id=new.owner_id and kind='settings' and id='00000000-0000-4000-8000-000000000010' and not deleted and payload->>'creativeAutoResearch'='true') then return new;end if;
 begin perform public.enqueue_creative_research(new.id,'light',null,new.owner_id,true);
 exception when others then
  -- Retain a visible terminal queue record when a budget prevents automatic scheduling.
  insert into public.creative_research_jobs(owner_id,idea_id,request_key,fingerprint,material,depth,automatic,status,stage,error)
  values(new.owner_id,new.id,'deferred:'||new.id||':'||md5(public.creative_material(new.payload)),md5(public.creative_material(new.payload)),public.creative_material(new.payload),'light',true,'failed','研究未开始','自动研究未入队：请检查队列并重试。原始想法已保存，可稍后重试。') on conflict do nothing;
 end;
 return new;
end $$;

create table public.idea_watches (
 owner_id uuid not null, idea_id uuid not null, primary key(owner_id,idea_id),
 foreign key(owner_id,idea_id) references public.records(owner_id,id) on delete cascade,
 mode text not null check(mode in ('active','paused','off')),
 sensitivity text not null check(sensitivity in ('low','normal','high')),
 edits jsonb not null default '{}' check(jsonb_typeof(edits)='object' and octet_length(edits::text)<=32000),
 revision integer not null default 1, due_at timestamptz, last_checked timestamptz,
 lease_token uuid, lease_until timestamptz, failures integer not null default 0,
 requested boolean not null default false, error text, updated_at timestamptz not null default now()
);
create index market_due on public.idea_watches(due_at) where mode='active';
create table public.market_history (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null, idea_id uuid not null,
 foreign key(owner_id,idea_id) references public.idea_watches(owner_id,idea_id) on delete cascade,
 observed jsonb not null check(octet_length(observed::text)<=150000), unread boolean not null,
 created_at timestamptz not null default clock_timestamp()
);
create index market_recent on public.market_history(owner_id,idea_id,created_at desc);
create index market_inbox on public.market_history(owner_id,created_at desc) where unread;
alter table public.idea_watches enable row level security;
alter table public.market_history enable row level security;
create policy own_watches on public.idea_watches for select to authenticated using(owner_id=(select auth.uid()));
create policy own_observations on public.market_history for select to authenticated using(owner_id=(select auth.uid()));
revoke all on public.idea_watches,public.market_history from public,anon,authenticated;
grant select on public.market_history to authenticated;
grant select(owner_id,idea_id,mode,sensitivity,edits,revision,due_at,last_checked,error,updated_at,requested) on public.idea_watches to authenticated;
grant all on public.idea_watches,public.market_history to service_role;

create function public.configure_market(p_idea uuid,p_mode text,p_sensitivity text,p_revision int,p_edits jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); w public.idea_watches;
begin
 if u is null or not exists(select 1 from public.records where owner_id=u and id=p_idea and kind='idea' and not deleted) then raise exception 'Missing idea'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,5));
 select * into w from public.idea_watches where owner_id=u and idea_id=p_idea for update;
 if coalesce(w.revision,0) is distinct from p_revision then raise exception 'Version conflict';end if;
 insert into public.idea_watches(owner_id,idea_id,mode,sensitivity,edits,due_at)
 values(u,p_idea,p_mode,p_sensitivity,p_edits,case when p_mode='active' then now() end)
 on conflict(owner_id,idea_id) do update set edits=p_edits,revision=w.revision+1,mode=p_mode,sensitivity=p_sensitivity,
 due_at=case when p_mode<>'active' then null when w.mode='active' then w.due_at else greatest(now(),w.last_checked+interval '1 minute') end,
 failures=case when p_mode='active' and w.mode='active' then w.failures else 0 end,
 error=case when p_mode='active' and w.mode='active' then w.error end,
 requested=case when p_mode='active' then w.requested else false end,
 lease_token=case when p_mode='active' then w.lease_token end,lease_until=case when p_mode='active' then w.lease_until end,updated_at=now();
end $$;
create function public.refresh_market(p_idea uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.idea_watches w set due_at=greatest(now(),last_checked+interval '1 minute'),requested=true,failures=0,error=null,updated_at=now()
 where w.owner_id=auth.uid() and idea_id=p_idea and mode='active' and (lease_until is null or lease_until<now()) and not requested;
 if not found and not exists(select 1 from public.idea_watches where owner_id=auth.uid() and idea_id=p_idea and mode='active') then raise exception 'Inactive';end if;
end $$;
create function public.read_market(p_id uuid) returns void language sql security definer set search_path='' as $$
 update public.market_history set unread=false where owner_id=auth.uid() and id=p_id and unread;
$$;
create function public.claim_market() returns setof public.idea_watches language plpgsql security definer set search_path='' as $$
declare w public.idea_watches;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 update public.idea_watches set error='多次中断，请手动重试',due_at=null,lease_token=null,lease_until=null,requested=false
 where failures>=3 and lease_until<now();
 select * into w from public.idea_watches a where mode='active' and due_at<=now() and failures<3
 and (lease_until is null or lease_until<now())
 and exists(select 1 from public.records where owner_id=a.owner_id and id=a.idea_id and kind='idea' and not deleted)
 and not exists(select 1 from public.idea_watches b where b.owner_id=a.owner_id and b.lease_until>=now())
 order by due_at for update skip locked limit 1;
 if not found or not pg_try_advisory_xact_lock(hashtextextended(w.owner_id::text,6)) then return;end if;
 return query update public.idea_watches set lease_token=gen_random_uuid(),lease_until=now()+interval '3 minutes',failures=failures+1,updated_at=now()
 where owner_id=w.owner_id and idea_id=w.idea_id returning *;
end $$;
create function public.finish_market(p_owner uuid,p_idea uuid,p_lease uuid,p_result jsonb,p_hours int,p_error text) returns void
language plpgsql security definer set search_path='' as $$
declare w public.idea_watches; alert boolean; next_time timestamptz;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 select * into w from public.idea_watches where owner_id=p_owner and idea_id=p_idea and mode='active'
 and lease_token=p_lease and lease_until>now() for update;
 if not found or not exists(select 1 from public.records where owner_id=p_owner and id=p_idea and not deleted) then raise exception 'Invalid lease';end if;
 if p_error is null then
  alert:=jsonb_array_length(p_result->'events')>0;
  insert into public.market_history(owner_id,idea_id,observed,unread) values(p_owner,p_idea,p_result,alert);
  next_time:=now()+make_interval(hours=>greatest(1,least(p_hours,8760)));
 elsif w.failures<3 then next_time:=now()+make_interval(mins=>5*w.failures*w.failures);end if;
 update public.idea_watches set due_at=next_time,last_checked=now(),requested=false,updated_at=now(),
  error=left(p_error,240),failures=case when p_error is null then 0 else failures end,lease_token=null,lease_until=null
 where owner_id=p_owner and idea_id=p_idea;
end $$;
revoke execute on function public.configure_market(uuid,text,text,int,jsonb),public.refresh_market(uuid),public.read_market(uuid),public.claim_market(),public.finish_market(uuid,uuid,uuid,jsonb,int,text) from public,anon,authenticated;
grant execute on function public.configure_market(uuid,text,text,int,jsonb),public.refresh_market(uuid),public.read_market(uuid) to authenticated;
grant execute on function public.claim_market(),public.finish_market(uuid,uuid,uuid,jsonb,int,text) to service_role;
commit;
