-- LOCAL CANDIDATE. User approved implementation 2026-12-02; deployment requires separate approval.
create table public.creative_research_jobs(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,idea_id uuid not null,
 request_key text not null,fingerprint text not null,material text not null check(length(material)<=12000),
 depth text not null check(depth in ('light','deep')),automatic boolean not null default false,
 status text not null default 'queued' check(status in ('queued','running','done','failed','cancelled')),
 stage text not null default '等待开始',plan jsonb, sources jsonb not null default '[]',analysis jsonb,
 limitations jsonb not null default '[]',error text,run_after timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,attempts int not null default 0,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(owner_id,request_key),foreign key(owner_id,idea_id) references public.records(owner_id,id) on delete cascade,
 check(octet_length(coalesce(plan,'{}')::text||sources::text||coalesce(analysis,'{}')::text||limitations::text)<=300000)
);
create index creative_due on public.creative_research_jobs(status,run_after);
create index creative_owner_idea on public.creative_research_jobs(owner_id,idea_id,created_at desc);
create table public.creative_research_steps(
 job_id uuid not null references public.creative_research_jobs(id) on delete cascade,owner_id uuid not null,
 step_key text not null check(length(step_key)<=100),kind text not null check(kind in ('ai','web','github')),
 state text not null check(state in ('started','done')),result jsonb,created_at timestamptz not null default now(),
 primary key(job_id,step_key),check(octet_length(coalesce(result,'{}')::text)<=200000)
);
create index creative_step_budget on public.creative_research_steps(owner_id,kind,created_at);
create table public.creative_research_favorites(
 owner_id uuid not null,idea_id uuid not null,url text not null check(length(url)<=2000),source jsonb not null,
 updated_at timestamptz not null default now(),primary key(owner_id,idea_id,url),
 foreign key(owner_id,idea_id) references public.records(owner_id,id) on delete cascade,check(octet_length(source::text)<=20000)
);
alter table public.creative_research_jobs enable row level security;
alter table public.creative_research_steps enable row level security;
alter table public.creative_research_favorites enable row level security;
create policy creative_jobs_owner on public.creative_research_jobs for select to authenticated using(owner_id=(select auth.uid()));
create policy creative_steps_owner on public.creative_research_steps for select to authenticated using(owner_id=(select auth.uid()));
create policy creative_favorites_owner on public.creative_research_favorites for select to authenticated using(owner_id=(select auth.uid()));
revoke all on public.creative_research_jobs,public.creative_research_steps,public.creative_research_favorites from public,anon,authenticated;
grant select on public.creative_research_jobs,public.creative_research_steps,public.creative_research_favorites to authenticated;
grant all on public.creative_research_jobs,public.creative_research_steps,public.creative_research_favorites to service_role;

create function public.creative_material(p jsonb) returns text language sql immutable set search_path='' as $$
 select left(regexp_replace(lower(concat_ws(' ',p->>'title',p->>'body',(
 select string_agg(concat_ws(' ',page->>'title',(select string_agg(coalesce(b->>'text',b->>'caption',''),' ' order by ord) from jsonb_array_elements(coalesce(page->'blocks','[]')) with ordinality as blocks(b,ord))),' ' order by page_ord)
 from jsonb_array_elements(coalesce(p->'notes','[]')) with ordinality as pages(page,page_ord) where page->>'id'<>'a582a341-17ab-49b3-9f70-000000000001'))),'\s+',' ','g'),12000)
$$;
create function public.creative_significant(a text,b text) returns boolean language plpgsql immutable set search_path='' as $$
declare prefix int:=0;suffix int:=0;shortest int:=least(length(a),length(b));begin
 if a=b then return false;end if;if a is null then return true;end if;
 while prefix<shortest and substr(a,prefix+1,1)=substr(b,prefix+1,1) loop prefix:=prefix+1;end loop;
 while suffix<shortest-prefix and substr(a,length(a)-suffix,1)=substr(b,length(b)-suffix,1) loop suffix:=suffix+1;end loop;
 return greatest(length(a),length(b))-prefix-suffix>=greatest(8,least(60,floor(length(a)*0.08)::int));
end $$;

create function public.enqueue_creative_research(p_idea uuid,p_depth text default 'light',p_key text default null,p_owner uuid default null,p_auto boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();v_idea public.records;v_text text;v_hash text;v_existing public.creative_research_jobs;v_id uuid;v_day timestamptz:=date_trunc('day',now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai';begin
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
 if not p_auto and v_existing.created_at>now()-interval '1 minute' then raise exception 'Please wait one minute before another search';end if;
 if p_auto and v_existing.automatic and v_existing.status='queued' and not exists(select 1 from public.creative_research_steps where job_id=v_existing.id) then
  update public.creative_research_jobs set material=v_text,fingerprint=v_hash,request_key='auto:'||p_idea||':'||v_hash,run_after=now()+interval '20 seconds',updated_at=now() where id=v_existing.id;
  return v_existing.id;
 end if;
 if (select count(*) from public.creative_research_jobs where owner_id=v_owner and created_at>=v_day and (not p_auto or automatic))>=(case when p_auto then 5 else 20 end) then raise exception 'Daily research task limit reached';end if;
 if (select count(*) from public.creative_research_jobs where owner_id=v_owner and status in ('queued','running'))>=10 then raise exception 'Research queue full';end if;
 update public.creative_research_jobs set status='cancelled',stage='已被新版想法替代',lease_token=null,lease_until=null,updated_at=now() where owner_id=v_owner and idea_id=p_idea and status in ('queued','running');
 insert into public.creative_research_jobs(owner_id,idea_id,request_key,fingerprint,material,depth,automatic,run_after)
 values(v_owner,p_idea,coalesce(p_key,'auto:'||p_idea||':'||v_hash),v_hash,v_text,p_depth,p_auto,now()+case when p_auto then interval '20 seconds' else interval '0 seconds' end) returning id into v_id;return v_id;
end $$;

-- Queue-only trigger: no HTTP/model calls, and failures cannot roll back a user's saved idea.
create function public.creative_after_save() returns trigger language plpgsql security definer set search_path='' as $$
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
  values(new.owner_id,new.id,'deferred:'||new.id||':'||md5(public.creative_material(new.payload)),md5(public.creative_material(new.payload)),public.creative_material(new.payload),'light',true,'failed','研究未开始','自动研究未入队：可能达到每日限额或队列已满。原始想法已保存，可稍后重试。') on conflict do nothing;
 end;
 return new;
end $$;
create trigger creative_save after insert or update on public.records for each row execute function public.creative_after_save();

create function public.claim_creative_research() returns setof public.creative_research_jobs language plpgsql security definer set search_path='' as $$
declare v public.creative_research_jobs;begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 update public.creative_research_jobs set status='failed',error='研究执行中断，请手动重试；不会自动重复收费步骤。',lease_token=null,lease_until=null,updated_at=now() where status='running' and lease_until<now() and attempts>=3;
 select * into v from public.creative_research_jobs where ((status='queued' and run_after<=now()) or (status='running' and lease_until<now())) and attempts<30 order by run_after for update skip locked limit 1;
 if not found then return;end if;
 return query update public.creative_research_jobs set status='running',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '4 minutes',updated_at=now() where id=v.id returning *;
end $$;

create function public.begin_creative_step(p_job uuid,p_lease uuid,p_step text,p_kind text,p_hard_limit int default 100,p_stage text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.creative_research_jobs;s public.creative_research_steps;v_limit int;v_day timestamptz:=date_trunc('day',now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai';begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 select * into j from public.creative_research_jobs where id=p_job for update;
 if j.status is distinct from 'running' or j.lease_token is distinct from p_lease or j.lease_until<now() then raise exception 'Research lease expired or cancelled';end if;
 perform pg_advisory_xact_lock(hashtextextended(j.owner_id::text,0));
 if j.automatic and not exists(select 1 from public.records where owner_id=j.owner_id and kind='settings' and id='00000000-0000-4000-8000-000000000010' and not deleted and payload->>'creativeAutoResearch'='true') then raise exception 'Research consent withdrawn';end if;
 select * into s from public.creative_research_steps where job_id=p_job and step_key=p_step;
 if found then return jsonb_build_object('run',false,'uncertain',s.state='started','result',s.result);end if;
 if p_kind not in ('ai','web','github') then raise exception 'Invalid step kind';end if;
 if (select count(*) from public.creative_research_steps where job_id=p_job and kind=p_kind)>=(case p_kind when 'ai' then 2 when 'github' then 1 else case j.depth when 'deep' then 6 else 2 end end) then raise exception 'Single task budget exceeded';end if;
 if p_kind='web' and (select count(*) from public.creative_research_steps where owner_id=j.owner_id and kind='web' and created_at>=v_day)>=20 then raise exception 'Daily web search budget exceeded';end if;
 if p_kind='ai' then
  select least(100,greatest(0,p_hard_limit),greatest(0,coalesce((payload->>'dailyCalls')::int,10))) into v_limit from public.records where owner_id=j.owner_id and kind='settings' and id='00000000-0000-4000-8000-000000000010' and not deleted limit 1;
  if not public.reserve_call(j.owner_id,coalesce(v_limit,10)) then raise exception 'Daily AI budget exceeded';end if;
 end if;
 update public.creative_research_jobs set stage=coalesce(left(p_stage,200),stage),updated_at=now() where id=p_job;
 insert into public.creative_research_steps(job_id,owner_id,step_key,kind,state) values(p_job,j.owner_id,p_step,p_kind,'started');return jsonb_build_object('run',true);
end $$;

create function public.commit_creative_step(p_job uuid,p_lease uuid,p_step text,p_result jsonb,p_patch jsonb) returns void language plpgsql security definer set search_path='' as $$
declare j public.creative_research_jobs;begin
 if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 select * into j from public.creative_research_jobs where id=p_job for update;
 if j.status is distinct from 'running' or j.lease_token is distinct from p_lease or j.lease_until<now() then raise exception 'Research lease expired or cancelled';end if;
 update public.creative_research_steps set state='done',result=p_result where job_id=p_job and step_key=p_step and state='started';
 if not found then raise exception 'Step missing or already committed';end if;
 update public.creative_research_jobs set plan=coalesce(p_patch->'plan',plan),sources=coalesce(p_patch->'sources',sources),analysis=coalesce(p_patch->'analysis',analysis),limitations=coalesce(p_patch->'limitations',limitations),stage=coalesce(p_patch->>'stage',stage),status=case when p_patch->>'done'='true' then 'done' else 'queued' end,run_after=now(),lease_token=null,lease_until=null,updated_at=now() where id=p_job;
end $$;
create function public.fail_creative_research(p_job uuid,p_lease uuid,p_error text) returns void language plpgsql security definer set search_path='' as $$
begin if auth.role() is distinct from 'service_role' then raise exception 'Forbidden';end if;
 update public.creative_research_jobs set status='failed',stage='研究暂未完成',error=left(p_error,1000),lease_token=null,lease_until=null,updated_at=now() where id=p_job and status='running' and lease_token=p_lease and lease_until>now();end $$;
create function public.cancel_creative_research(p_job uuid) returns void language plpgsql security definer set search_path='' as $$
begin if not exists(select 1 from public.creative_research_jobs where id=p_job and owner_id=auth.uid()) then raise exception 'Forbidden';end if;
 update public.creative_research_jobs set status='cancelled',stage='已取消',lease_token=null,lease_until=null,updated_at=now() where id=p_job and owner_id=auth.uid() and status in ('queued','running');end $$;
create function public.favorite_creative_source(p_job uuid,p_source text,p_save boolean) returns void language plpgsql security definer set search_path='' as $$
declare j public.creative_research_jobs;s jsonb;begin
 select * into j from public.creative_research_jobs where id=p_job and owner_id=auth.uid();if not found then raise exception 'Forbidden';end if;
 select value into s from jsonb_array_elements(j.sources) where value->>'id'=p_source;if s is null then raise exception 'Unknown source';end if;
 if p_save then insert into public.creative_research_favorites(owner_id,idea_id,url,source) values(j.owner_id,j.idea_id,s->>'url',s) on conflict(owner_id,idea_id,url) do update set source=excluded.source,updated_at=now();
 else delete from public.creative_research_favorites where owner_id=j.owner_id and idea_id=j.idea_id and url=s->>'url';end if;end $$;

revoke all on function public.creative_material(jsonb),public.creative_significant(text,text),public.creative_after_save(),public.enqueue_creative_research(uuid,text,text,uuid,boolean),public.claim_creative_research(),public.begin_creative_step(uuid,uuid,text,text,int,text),public.commit_creative_step(uuid,uuid,text,jsonb,jsonb),public.fail_creative_research(uuid,uuid,text),public.cancel_creative_research(uuid),public.favorite_creative_source(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.enqueue_creative_research(uuid,text,text,uuid,boolean),public.cancel_creative_research(uuid),public.favorite_creative_source(uuid,text,boolean) to authenticated,service_role;
grant execute on function public.creative_material(jsonb),public.creative_significant(text,text),public.claim_creative_research(),public.begin_creative_step(uuid,uuid,text,text,int,text),public.commit_creative_step(uuid,uuid,text,jsonb,jsonb),public.fail_creative_research(uuid,uuid,text) to service_role;
