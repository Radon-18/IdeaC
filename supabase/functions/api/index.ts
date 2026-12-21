import {aiEnvironment} from '../_shared/providers.ts';
import {publicSearchProvider} from '../_shared/public-search.ts';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {publicProductsInput} from '../_shared/public-products-contract.ts';
import {findPublicProducts} from '../_shared/public-products.ts';
import {imageInput} from '../_shared/vision.ts';
import {accountProvider,quotaStatus,readMeter,sharedPause,chatEnv,changeKey,keyInput} from '../_shared/account-ai.ts';
import { aiConfiguration,supportsVision,canReadBalance,readDeepSeekBalance } from '../_shared/providers.ts';
import { ResearchService } from '../_shared/service.ts';
import { SupabaseStore } from '../_shared/store.ts';
import { headers,publicError } from '../_shared/http.ts';
import { defaultSettings,ofKind,SETTINGS_ID } from '../_shared/domain.ts';

const server=Deno.env.toObject();
const schema=z.discriminatedUnion('action',[
 publicProductsInput,
 imageInput,
 keyInput,
 z.object({action:z.literal('ai-key-remove')}).strict(),
 z.object({action:z.literal('status')}),
 z.object({action:z.literal('balance')}),
 z.object({action:z.literal('insight'),ideaId:z.uuid(),fingerprint:z.uuid()}),
 z.object({action:z.literal('relations'),ideaId:z.uuid().optional(),requestId:z.uuid().optional()}),
 z.object({action:z.literal('chat'),question:z.string().trim().min(1).max(6000),ideaId:z.uuid().nullable(),threadId:z.uuid(),requestId:z.uuid().optional()}),
 z.object({action:z.literal('enqueue'),kind:z.enum(['research','relations']),ideaId:z.uuid().optional(),requestId:z.uuid().optional()}),
 z.object({action:z.literal('retry'),jobId:z.uuid()})
]);
Deno.serve(async(req)=>{
 let cors:Record<string,string>;try{cors=headers(req,server);}catch{return new Response('Forbidden',{status:403});}
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='POST')return new Response('Method not allowed',{status:405,headers:cors});
 const requestId=crypto.randomUUID();
 try{
  const authorization=req.headers.get('Authorization')??'';if(!authorization.startsWith('Bearer '))return Response.json({error:'请先登录'},{status:401,headers:cors});
  const userClient=createClient(server.SUPABASE_URL!,server.SUPABASE_ANON_KEY!,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const {data:{user},error:authError}=await userClient.auth.getUser(authorization.slice(7));if(authError||!user)return Response.json({error:'登录已过期，请重新登录'},{status:401,headers:cors});
  const initial=aiEnvironment(server,user.id);
  const bodyText=await req.text();if(bodyText.length>300000)return Response.json({error:'请求过大'},{status:413,headers:cors});const parsed=schema.safeParse(JSON.parse(bodyText));
  if(!parsed.success)return Response.json({error:'请核对输入格式和授权选项。'},{status:400,headers:cors});
  const input=parsed.data;
  const admin=createClient(server.SUPABASE_URL!,server.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  if(input.action==='ai-key'||input.action==='ai-key-remove'){
   if(initial.AI_SCOPE!=='community')return Response.json({error:'此账号沿用独立的私人 AI 配置。'},{status:403,headers:cors});
   await changeKey(admin,user.id,input.action==='ai-key'?input:null);
   return Response.json({ok:true},{headers:cors});
  }
  const env=input.action==='chat'?await chatEnv(admin,user.id,initial):initial;
  if(input.action==='balance'){if(!canReadBalance(env,user.id))return Response.json({error:'当前账号未获准查看服务商余额。'},{status:403,headers:cors});return Response.json(await readDeepSeekBalance(env),{headers:cors});}
  const store=new SupabaseStore(admin,user.id,env.AI_SCOPE,env.CHAT_REVISION);
  if(input.action==='status'){
   const quota=env.AI_SCOPE==='community'?await quotaStatus(admin,user.id,(await store.settingsForSearch())?.dailyCalls??defaultSettings.dailyCalls).catch(()=>null):undefined;
   const {data}=await admin.from('worker_health').select('last_seen').eq('id',1).maybeSingle();return Response.json({quota,community:env.AI_SCOPE==='community',marketEnabled:server.MARKET_ENABLED==='true'&&server.CREATIVE_RESEARCH_ENABLED==='true',ai:aiConfiguration(env).configured,provider:aiConfiguration(env).provider,model:aiConfiguration(env).model,vision:supportsVision(env),saveInsights:true,publicProducts:true,publicProductsSearch:!!publicSearchProvider(env),searchProvider:publicSearchProvider(env),search:!!env.TAVILY_API_KEY,github:true,directRelations:true,balance:canReadBalance(env,user.id)&&aiConfiguration(env).provider==='deepseek'&&aiConfiguration(env).configured,workerLastSeen:data?.last_seen??null},{headers:cors});}
  if(!aiConfiguration(env).configured&&input.action!=='retry')return Response.json({error:'当前账号的 AI 服务尚未配置。想法仍可保存与同步。'},{status:503,headers:cors});
  if(env.AI_SCOPE==='community'&&input.action==='vision')return Response.json({error:'公共 AI 暂不支持图片识别。'},{status:400,headers:cors});
  if(env.AI_SCOPE==='community'&&input.action!=='retry'&&(await readMeter(admin,user.id)).poolEmpty)
   return Response.json({error:sharedPause},{status:429,headers:cors});
  if(input.action==='public-products')return Response.json({products:await findPublicProducts(store,accountProvider(admin,env),env,input)},{headers:cors});
  if(input.action==='vision')return Response.json(await new ResearchService(store,accountProvider(admin,env),env).image(input.src,input.context),{headers:cors});
  if(input.action==='insight')return Response.json(await new ResearchService(store,accountProvider(admin,env),env).insight(input.ideaId,input.fingerprint),{headers:cors});
  if(input.action==='retry'){const {data,error}=await userClient.rpc('retry_job',{p_id:input.jobId});if(error)throw new Error('任务重试失败');return Response.json({retried:data},{headers:cors});}
  if(input.action==='relations'){
   if(!aiConfiguration(env).configured)throw new Error('AI 服务未配置');
   const before=ofKind(await store.list(),'relation').filter(r=>!r.deleted).length;
   await new ResearchService(store,accountProvider(admin,env),env).relations(input.requestId??requestId,input.ideaId);
   const added=ofKind(await store.list(),'relation').filter(r=>!r.deleted).length-before;
   return Response.json({ok:true,message:added>0?`AI 新增 ${added} 条关联建议，点击连线可修改或拒绝。`:'AI 未发现值得新增的联系，已有记录保持不变。'},{headers:cors});
  }
  if(input.action==='enqueue'){
   if(!aiConfiguration(env).configured)throw new Error('AI 服务未配置');const records=await store.list();const settings=ofKind(records,'settings').find(r=>r.id===SETTINGS_ID&&!r.deleted)?.payload??defaultSettings;
   if(input.kind==='research'&&!settings.researchConsent)throw new Error('请先在设置中授权真实搜索');
   const {data,error}=await userClient.rpc('enqueue_job',{p_kind:input.kind,p_idea:input.ideaId??null,p_key:`manual:${input.requestId??requestId}`});if(error)throw new Error(error.message);
   return Response.json({jobId:data,message:'任务已加入云端队列。部署的定时 worker 会执行，进度可在研究室查看。'},{headers:cors});
  }
  await new ResearchService(store,accountProvider(admin,env),env).chat(input.question,input.ideaId,input.threadId,input.requestId??requestId);
  return Response.json({ok:true},{headers:cors});
 }catch(error){console.error(JSON.stringify({event:'api_failed',requestId,errorType:error instanceof Error?error.name:'Error'}));return Response.json({error:publicError(error),requestId},{status:error instanceof z.ZodError?400:502,headers:cors});}
});
