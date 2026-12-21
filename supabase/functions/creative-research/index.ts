import {editsSchema} from '../_shared/market-contract.ts';
import {aiEnvironment} from '../_shared/providers.ts';
import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {headers} from '../_shared/http.ts';
import {aiConfiguration} from '../_shared/providers.ts';
import {publicSearchProvider} from '../_shared/public-search.ts';
import {creativeSnapshot} from '../_shared/creative-research-store.ts';
const server=Deno.env.toObject();
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('creative-status'),ideaId:z.uuid(),offset:z.number().int().nonnegative().optional()}),
 z.object({action:z.literal('creative-watch'),ideaId:z.uuid(),mode:z.enum(['active','paused','off']),sensitivity:z.enum(['high','normal','low']),revision:z.number().int().nonnegative(),edits:editsSchema}),
 z.object({action:z.literal('creative-refresh'),ideaId:z.uuid()}),
 z.object({action:z.literal('creative-read'),id:z.uuid()}),
 z.object({action:z.literal('creative-inbox')}),
 z.object({action:z.literal('creative-market'),ideaId:z.uuid(),before:z.iso.datetime({offset:true}).optional()}),
 z.object({action:z.literal('creative-start'),ideaId:z.uuid(),depth:z.enum(['light','deep']),requestId:z.uuid()}),
 z.object({action:z.literal('creative-cancel'),jobId:z.uuid()}),
 z.object({action:z.literal('creative-favorite'),jobId:z.uuid(),sourceId:z.string().max(100),save:z.boolean()})
]);
Deno.serve(async req=>{
 let cors:Record<string,string>;try{cors=headers(req,server);}catch{return new Response('Forbidden',{status:403});}
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='POST')return new Response('Method not allowed',{status:405,headers:cors});
 try{
  const authorization=req.headers.get('Authorization')??'';if(!authorization.startsWith('Bearer '))return Response.json({error:'请先登录'},{status:401,headers:cors});
  const client=createClient(server.SUPABASE_URL!,server.SUPABASE_ANON_KEY!,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const {data:{user},error}=await client.auth.getUser(authorization.slice(7));if(error||!user)return Response.json({error:'登录已过期'},{status:401,headers:cors});
  const env=aiEnvironment(server,user.id);
  const text=await req.text();if(text.length>16000)return Response.json({error:'请求过大'},{status:413,headers:cors});const input=schema.parse(JSON.parse(text));
  const enabled=server.CREATIVE_RESEARCH_ENABLED==='true',configured=aiConfiguration(env).configured&&(!!publicSearchProvider(env)||env.AI_SCOPE==='community');
  const marketEnabled=enabled&&server.MARKET_ENABLED==='true';
  if(input.action==='creative-inbox'){
   if(!marketEnabled)return Response.json({alerts:[]},{headers:cors});
   const alerts=[];
   for(let offset=0;;offset+=100){
    const result=await client.from('market_history').select('id,idea_id,created_at,observed').eq('owner_id',user.id).eq('unread',true).order('created_at',{ascending:false}).range(offset,offset+99);
    if(result.error)throw new Error('Inbox unavailable');
    alerts.push(...result.data.map(r=>({id:r.id,ideaId:r.idea_id,at:r.created_at,potential:r.observed.potential,events:r.observed.events})));
    if(result.data.length<100)break;
   }
   return Response.json({alerts},{headers:cors});
  }
  if(input.action==='creative-market'){
   if(!marketEnabled)return Response.json({available:false},{headers:cors});
   const watch=await client.from('idea_watches').select('mode,sensitivity,revision,edits,due_at,last_checked,error,requested').eq('owner_id',user.id).eq('idea_id',input.ideaId).maybeSingle();
   let query=client.from('market_history').select('id,created_at,observed,unread').eq('owner_id',user.id).eq('idea_id',input.ideaId).order('created_at',{ascending:false}).limit(30);
   if(input.before)query=query.lt('created_at',input.before);
   const history=await query;
   if(watch.error||history.error)throw new Error('Storage unavailable');
   return Response.json({available:true,watch:watch.data,history:history.data},{headers:cors});
  }
  if(input.action==='creative-watch'||input.action==='creative-refresh'||input.action==='creative-read'){
   if(!marketEnabled)return Response.json({error:'市场追踪尚未部署。'},{status:503,headers:cors});
   const r=input.action==='creative-watch'?await client.rpc('configure_market',{p_idea:input.ideaId,p_mode:input.mode,p_sensitivity:input.sensitivity,p_revision:input.revision,p_edits:input.edits}):input.action==='creative-refresh'?await client.rpc('refresh_market',{p_idea:input.ideaId}):await client.rpc('read_market',{p_id:input.id});
   if(r.error)return Response.json({error:/conflict/i.test(r.error.message)?'其他设备已更新，请重新读取后核对修改。':'操作未完成，请核对登录和追踪状态。'},{status:409,headers:cors});
   return Response.json({ok:true},{headers:cors});
  }
  if(input.action==='creative-status'){
   const idea=await client.from('records').select('id').eq('owner_id',user.id).eq('id',input.ideaId).eq('kind','idea').eq('deleted',false).maybeSingle();if(idea.error||!idea.data)return Response.json({error:'想法尚未同步或不可访问'},{status:404,headers:cors});
   const [jobs,favorites]=await Promise.all([client.from('creative_research_jobs').select('*').eq('owner_id',user.id).eq('idea_id',input.ideaId).order('created_at',{ascending:false}).range(input.offset??0,(input.offset??0)+4),client.from('creative_research_favorites').select('url,source').eq('owner_id',user.id).eq('idea_id',input.ideaId).order('updated_at',{ascending:false}).range(input.offset??0,(input.offset??0)+99)]);
   if(jobs.error||favorites.error)return Response.json({error:'研究数据表尚未就绪，已保存的想法不受影响。'},{status:503,headers:cors});
   return Response.json({marketEnabled,available:enabled&&configured,reason:!enabled?'AI 创意研究尚未启用，等待云端发布确认。':!configured?'服务端搜索或 AI 配置未完成。':'',jobs:jobs.data.map(creativeSnapshot),favorites:favorites.data}, {headers:cors});
  }
  if(input.action==='creative-start'){
   if(!enabled||!configured)return Response.json({error:'AI 创意研究尚未启用或搜索接口未配置。'},{status:503,headers:cors});
   const result=await client.rpc('enqueue_creative_research',{p_idea:input.ideaId,p_depth:input.depth,p_key:`manual:${input.requestId}`});
   if(result.error)throw new Error(result.error.message);return Response.json({jobId:result.data},{headers:cors});
  }
  const result=input.action==='creative-cancel'?await client.rpc('cancel_creative_research',{p_job:input.jobId}):await client.rpc('favorite_creative_source',{p_job:input.jobId,p_source:input.sourceId,p_save:input.save});
  if(result.error)throw new Error(result.error.message);return Response.json({ok:true},{headers:cors});
 }catch(e){const m=e instanceof Error?e.message:'';const error=e instanceof z.ZodError?'请求格式不正确':/consent/i.test(m)?'请先开启自动研究，授权必要关键词检索。':/limit|budget|full/i.test(m)?'请求集中，任务队列暂满，请稍后重试。':/one minute/i.test(m)?'请等待一分钟再重新搜索，避免重复调用。':/Forbidden/i.test(m)?'你无权访问这条研究记录。':'研究服务暂时不可用，请重试。';return Response.json({error},{status:400,headers:cors});}
});
