import type {SupabaseClient} from '@supabase/supabase-js';
import {AIProvider,aiEnvironment,aiConfiguration,type Env} from './providers.ts';
import {cadence,collectMarket,detectEvent,estimatePotential,explainChange,marketPlan,observationSchema,type MarketEvent} from './market.ts';
import {creativeSnapshot} from './creative-research-store.ts';
import {sendBriefPush} from './brief-push.ts';
import {SETTINGS_ID} from './domain.ts';

// Run from a separate Cron call. One lease, bounded work and at most one inference per invocation.
export async function runMarket(admin:SupabaseClient,server:Env){
 const {data,error}=await admin.rpc('claim_market');
 if(error)throw new Error('Queue unavailable');
 const w=data?.[0];if(!w)return {processed:0};
 const owner=w.owner_id,idea=w.idea_id,env=aiEnvironment(server,owner);
 const finish=async(result:unknown,hours:number,message:string|null)=>{
  const r=await admin.rpc('finish_market',{p_owner:owner,p_idea:idea,p_lease:w.lease_token,p_result:result,p_hours:hours,p_error:message});
  if(r.error)throw new Error('Lease expired');
 };
 let alert=false;
 try{
  const [research,past,settings]=await Promise.all([
   admin.from('creative_research_jobs').select('*').eq('owner_id',owner).eq('idea_id',idea).eq('status','done').order('created_at',{ascending:false}).limit(1).maybeSingle(),
   admin.from('market_history').select('observed').eq('owner_id',owner).eq('idea_id',idea).order('created_at',{ascending:false}).limit(60),
   admin.from('records').select('payload').eq('owner_id',owner).eq('kind','settings').eq('id',SETTINGS_ID).eq('deleted',false).maybeSingle()
  ]);
  if(research.error||past.error||settings.error)throw new Error('Storage unavailable');
  const job=research.data?creativeSnapshot(research.data):null;
  if(!job?.plan){await finish(null,1,'尚无完成的研究，请先研究此想法。');return {processed:1};}
  const plan=job.plan;
  const repos=job.sources.some(s=>s.kind==='repository');
  const indicators=marketPlan.parse(plan.indicators?.length?plan.indicators:[
   ...(repos?[{name:'关注度',kind:'stars',keyword:plan.en.slice(0,60),region:'全球',hours:24},{name:'新版本',kind:'release',keyword:plan.en.slice(0,60),region:'全球',hours:24}]:[]),
   {name:'行业动向',kind:'news',keyword:plan.zh.slice(0,60),region:'未限定',hours:24}]);
  const previous=past.data.map(r=>observationSchema.parse(r.observed)),history=previous.flatMap(r=>r.points);
  const {points,missing}=await collectMarket(indicators,job.sources,env,fetch,history,w.requested);
  if(!points.length&&missing.length){await finish(null,1,missing.join(' · '));return {processed:1,unavailable:true};}
  const hours=cadence(indicators);
  const events=points.flatMap(p=>{
   const i=indicators.find(i=>i.kind===p.kind&&p.key.endsWith(':'+i.region));
   const event=detectEvent(p,history,w.sensitivity,i?.hours??hours);
   return event&&!previous.some(r=>r.events.some(x=>x.key===p.key&&x.source===event.source&&x.observedAt===p.observedAt))?[event]:[];
  }) as MarketEvent[];
  const potential=estimatePotential(points,events,previous[0]?.potential??null);
  const canExplain=aiConfiguration(env).configured&&(env.AI_SCOPE==='community'||server.MARKET_PRIVATE_AI_ENABLED==='true');
  const interpretation=canExplain?await explainChange(new AIProvider(env),events,{
   need:plan.need,audience:plan.audience,features:plan.features,requirements:plan.technology,limits:missing,
   observations:points.map(({name,region,value,unit,observedAt})=>({name,region,value,unit,observedAt})),
   comparisons:job.analysis?.comparisons.map(c=>({similarity:c.similarity,difference:c.difference})).slice(0,4)
  },settings.data?.payload?.profile??''):undefined;
  const result=observationSchema.parse({points,events,missing,potential,interpretation});
  await finish(result,hours,null);alert=events.length>0;
 }catch{await finish(null,1,'本次采集或格式校验未完成，已保留历史。');return {processed:1,failed:true};}
 // Notification failure must not re-run the paid inference or re-create the event.
 if(alert&&server.MARKET_WEB_PUSH==='true'){
  const {data:devices}=await admin.from('brief_devices').select('id,subscription').eq('owner_id',owner).eq('kind','web').eq('enabled',true).gt('expires_at',new Date().toISOString()).limit(12);
  await Promise.allSettled((devices??[]).map(d=>sendBriefPush(d.subscription,{title:'IdeaC',body:'市场变化',day:'market',kind:'market',deviceId:d.id},server)));
 }
 return {processed:1,alert};
}
