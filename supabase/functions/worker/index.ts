import {aiEnvironment} from '../_shared/providers.ts';
import { createClient } from '@supabase/supabase-js';
import {accountProvider,readMeter,sharedPause} from '../_shared/account-ai.ts';
import { ResearchService } from '../_shared/service.ts';
import { SupabaseStore } from '../_shared/store.ts';
import { ofKind,SETTINGS_ID,payloadSchemas } from '../_shared/domain.ts';
import { dayInShanghai,type Job } from '../_shared/jobs.ts';
import { publicError } from '../_shared/http.ts';
const env=Deno.env.toObject();
Deno.serve(async(req)=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405});
 if(!env.CRON_SECRET||req.headers.get('x-cron-secret')!==env.CRON_SECRET)return new Response('Unauthorized',{status:401});
 const admin=createClient(env.SUPABASE_URL!,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
 try{
  await admin.from('worker_health').upsert({id:1,last_seen:new Date().toISOString()});
  const now=new Date(),day=dayInShanghai(now),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hour12:false}).format(now));
  // Page accounts so future multi-user deployments do not silently omit users beyond a row cap.
  let after='';for(;;){let query=admin.from('records').select('owner_id,payload').eq('kind','settings').eq('id',SETTINGS_ID).eq('deleted',false).order('owner_id').limit(100);if(after)query=query.gt('owner_id',after);const {data:profiles,error}=await query;if(error)throw new Error('读取后台设置失败');
   for(const profile of profiles){
    const parsed=payloadSchemas.settings.safeParse(profile.payload);if(!parsed.success)continue;const settings=parsed.data;
    const enqueue=async(kind:string,idea:string|null,key:string)=>{const {error}=await admin.rpc('enqueue_job',{p_kind:kind,p_idea:idea,p_key:key,p_owner:profile.owner_id});if(error)console.warn(JSON.stringify({event:'enqueue_failed',code:error.code}));};
    if(settings.dailyBrief&&hour>=8)await enqueue('brief',null,`daily:${day}`);
    if(settings.active){const records=await new SupabaseStore(admin,profile.owner_id).list();const slot=Math.floor(now.getTime()/(settings.frequencyHours*3600000));
     await enqueue('relations',null,`relations:${slot}`);
     for(const idea of ofKind(records,'idea').filter(r=>!r.deleted&&r.payload.status!=='abandoned'&&(r.payload.watch||['research','paused'].includes(r.payload.status))))await enqueue('monitor',idea.id,`monitor:${idea.id}:${slot}`);
    }
   }
   if(profiles.length<100)break;after=profiles[profiles.length-1].owner_id;
  }
  const {data,error}=await admin.rpc('claim_job');if(error)throw new Error('任务领取失败');const job=data as Job|null;if(!job)return Response.json({ok:true,idle:true});
  let failure:string|null=null;
  try{const scoped=aiEnvironment(env,job.owner_id);if(scoped.AI_SCOPE==='community'&&(await readMeter(admin,job.owner_id)).poolEmpty)throw new Error(sharedPause);
   const service=new ResearchService(new SupabaseStore(admin,job.owner_id,scoped.AI_SCOPE),accountProvider(admin,scoped),scoped);
   if(job.kind==='research')await service.research(job.idea_id!,job.id);
   else if(job.kind==='relations')await service.relations(job.id,job.idea_id,job.dedupe_key.startsWith('relations:'));
   else if(job.kind==='monitor')await service.monitor(job.idea_id!,job.id);
   else await service.brief(job.dedupe_key.replace('daily:',''));
  }catch(error){failure=publicError(error);console.error(JSON.stringify({event:'job_failed',jobId:job.id,errorType:error instanceof Error?error.name:'Error'}));}
  const {data:finished,error:finishError}=await admin.rpc('finish_job',{p_id:job.id,p_lease:job.lease_token,p_error:failure});if(finishError||!finished)throw new Error('任务租约已过期或完成状态保存失败，系统将重试');
  return Response.json({ok:!failure,jobId:job.id},{status:failure?207:200});
 }catch(error){console.error(JSON.stringify({event:'worker_failed',errorType:error instanceof Error?error.name:'Error'}));return Response.json({error:publicError(error)},{status:500});}
});
