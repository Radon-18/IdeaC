import {aiEnvironment} from '../_shared/providers.ts';
import {createClient} from '@supabase/supabase-js';
import {accountProvider,readMeter,sharedPause} from '../_shared/account-ai.ts';
import {ResearchService} from '../_shared/service.ts';
import {SupabaseStore} from '../_shared/store.ts';
import {BriefStore,type BriefDevice} from '../_shared/brief-store.ts';
import {payloadSchemas,SETTINGS_ID} from '../_shared/domain.ts';
import {briefDue} from '../_shared/brief.ts';
import {runBriefOwner} from '../_shared/brief-runner.ts';
import {dayInShanghai} from '../_shared/jobs.ts';
import {sendBriefPush} from '../_shared/brief-push.ts';
const env=Deno.env.toObject();
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405});
 if(!env.BRIEF_CRON_SECRET||req.headers.get('x-brief-secret')!==env.BRIEF_CRON_SECRET)return new Response('Unauthorized',{status:401});
 const admin=createClient(env.SUPABASE_URL!,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}}),store=new BriefStore(admin),now=new Date(),day=dayInShanghai(now);let generated=0,sent=0,failed=0;
 try{
  const health=await admin.from('brief_runtime').upsert({id:1,last_seen:now.toISOString()});if(health.error)throw new Error('Brief runtime unavailable');
  let after='';for(;;){let query=admin.from('records').select('owner_id,payload').eq('kind','settings').eq('id',SETTINGS_ID).eq('deleted',false).order('owner_id').limit(100);if(after)query=query.gt('owner_id',after);const {data:profiles,error}=await query;if(error)throw new Error('Settings unavailable');
   for(const profile of profiles){
    const parsed=payloadSchemas.settings.safeParse(profile.payload);if(!parsed.success||!briefDue(parsed.data,now))continue;
    const owner=profile.owner_id,scoped=aiEnvironment(env,owner);
    const result=await runBriefOwner({
     settings:()=>store.settings(owner),latest:()=>store.latest(owner,day),
     claim:async()=>{const r=await admin.rpc('claim_brief_day',{p_owner:owner,p_day:day});if(r.error)throw new Error('Lease unavailable');return r.data;},
     generate:async()=>{
      if(scoped.AI_SCOPE==='community'&&(await readMeter(admin,owner)).poolEmpty)throw new Error(sharedPause);
      return new ResearchService(new SupabaseStore(admin,owner,scoped.AI_SCOPE),accountProvider(admin,scoped),scoped).brief(day);
     },
     finish:async(lease,error)=>{const r=await admin.rpc('finish_brief_day',{p_owner:owner,p_day:day,p_lease:lease,p_error:error});if(r.error||!r.data)throw new Error('Lease completion failed');},
     devices:async()=>{const r=await admin.from('brief_devices').select('*').eq('owner_id',owner).eq('kind','web').eq('enabled',true).gt('expires_at',now.toISOString()).lte('next_attempt_at',now.toISOString()).or(`last_day.is.null,last_day.neq.${day}`).limit(12);if(r.error)throw new Error('Devices unavailable');return r.data as BriefDevice[];},
     claimDelivery:async(id)=>{const r=await admin.rpc('claim_brief_delivery',{p_id:id,p_day:day});if(r.error)throw new Error('Delivery unavailable');return r.data as BriefDevice|null;},
     deliver:(device,body)=>sendBriefPush(device.subscription!,{title:'IdeaC · 每日简报',body,day,deviceId:device.id},env),
     delivered:device=>store.patch(device.id,owner,{last_day:day}),disable:device=>store.patch(device.id,owner,{enabled:false})
    },now,generated<1);
    generated+=result.generated;sent+=result.sent;failed+=result.failed;
   }
   if(profiles.length<100)break;after=profiles[profiles.length-1].owner_id;
  }
  return Response.json({ok:true,generated,sent,failed});
 }catch{console.error(JSON.stringify({event:'brief_worker_failed'}));return Response.json({error:'简报后台暂时不可用'},{status:500});}
});
