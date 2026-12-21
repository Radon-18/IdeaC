import {publicSearchProvider} from '../supabase/functions/_shared/public-search.ts';
import { z } from 'zod';
import {publicProductsInput,type PublicProductsResult} from '../supabase/functions/_shared/public-products-contract.ts';
import {findPublicProducts} from '../supabase/functions/_shared/public-products.ts';
import {imageInput} from '../supabase/functions/_shared/vision.ts';
import { AIProvider,aiConfiguration,supportsVision,readDeepSeekBalance,type Env,type Fetcher } from '../supabase/functions/_shared/providers.ts';
import { ResearchService,type ResearchStore } from '../supabase/functions/_shared/service.ts';
import { defaultSettings,ofKind,parseRecord,payloadSchemas,SETTINGS_ID,type Kind,type Payloads,type RecordEnvelope } from '../supabase/functions/_shared/domain.ts';
import { headers,publicError } from '../supabase/functions/_shared/http.ts';
export type LocalResult={state:'running'|'done'|'failed';records:RecordEnvelope[];error?:string;message?:string;products?:PublicProductsResult};
export interface LocalJournal {get(id:string):Promise<LocalResult|undefined>;put(id:string,result:LocalResult):Promise<void>;reserve(limit:number):Promise<boolean>;available(limit:number):Promise<boolean>}
const inputSchema=z.discriminatedUnion('action',[
 publicProductsInput.extend({requestId:z.uuid(),records:z.array(z.unknown()).max(10000)}),
 imageInput.extend({dailyCalls:z.number().int().min(0).max(100),chat:z.boolean()}),
 z.object({action:z.literal('status')}),
 z.object({action:z.literal('balance')}),
 z.object({action:z.literal('insight'),requestId:z.uuid(),ideaId:z.uuid(),fingerprint:z.uuid(),records:z.array(z.unknown()).max(10000)}),
 z.object({action:z.literal('result'),requestId:z.uuid()}),
 z.object({action:z.literal('chat'),requestId:z.uuid(),question:z.string().trim().min(1).max(6000),ideaId:z.uuid().nullable(),threadId:z.uuid(),records:z.array(z.unknown()).max(10000)}),
 z.object({action:z.literal('enqueue'),requestId:z.uuid(),kind:z.enum(['research','relations']),ideaId:z.uuid().optional(),records:z.array(z.unknown()).max(10000)})
]);
export function createLocalHandler(env:Env,journal:LocalJournal,request:Fetcher=fetch){
 let active:string|null=null;
 return async(req:Request):Promise<Response>=>{
  let cors:Record<string,string>;
  try{if(!req.headers.get('origin'))throw new Error('Origin required');cors=headers(req,env);}catch{return Response.json({error:'Forbidden origin'},{status:403});}
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='POST')return Response.json({error:'Method not allowed'},{status:405,headers:cors});
  const send=(result:LocalResult)=>Response.json(result,{status:result.state==='failed'?502:result.state==='running'?202:200,headers:cors});
  try{
   const body=await req.text();if(body.length>5_000_000)return Response.json({error:'本次请求超过 5 MB，请减少研究范围'},{status:413,headers:cors});const input=inputSchema.parse(JSON.parse(body));
   const config=aiConfiguration(env);
   if(input.action==='status')return Response.json({ai:config.configured,provider:config.provider,model:config.model,vision:supportsVision(env),saveInsights:true,publicProducts:true,publicProductsSearch:!!publicSearchProvider(env),searchProvider:publicSearchProvider(env),search:!!env.TAVILY_API_KEY,github:true,local:true,balance:config.provider==='deepseek'&&config.configured,workerLastSeen:null},{headers:cors});
   if(input.action==='balance')return Response.json(await readDeepSeekBalance(env,request),{headers:cors});
   if(input.action==='vision'){
    if(active)return Response.json({error:'本机 AI 正在处理另一项任务，请稍后重试'},{status:409,headers:cors});
    if(!input.chat)throw new Error('对话模式已关闭');
    if(!supportsVision(env))throw new Error('当前 AI 配置暂不支持图片识别');
    active='vision';try{
     if(!await journal.reserve(Math.min(input.dailyCalls,Number(env.HARD_DAILY_CALLS)||10)))throw new Error('已达到今日 AI 调用上限');
     return Response.json(await new AIProvider(env,request).describeImage(input.src,input.context),{headers:cors});
    }finally{active=null;}
   }
   const previous=await journal.get(input.requestId);
   if(previous){
    if(previous.state==='running'&&active!==input.requestId){const interrupted:LocalResult={...previous,state:'failed',error:'上次本机服务请求已中断。原始想法不受影响，可重新发起。'};await journal.put(input.requestId,interrupted);return send(interrupted);}
    return send(previous);
   }
   if(input.action==='result')return Response.json({error:'尚未找到此请求的服务端结果'},{status:404,headers:cors});
   if(active)return Response.json({error:'本机 AI 正在处理另一项任务，请稍后重试'},{status:409,headers:cors});
   if(!config.configured)return Response.json({error:'AI 服务未配置，请在 .env.server.local 中填写服务端 Key 并重启本机服务'},{status:503,headers:cors});
   const records=input.records.map(parseRecord),generated:RecordEnvelope[]=[];
   // Only generated artifacts are returned. Original ideas and settings are never rewritten by AI.
   const store:ResearchStore={
    async list(){return [...records,...generated];},
    async put<K extends Kind>(kind:K,payload:Payloads[K],id:string){const existing=[...records,...generated].find(r=>r.id===id);if(existing)return existing;const now=new Date().toISOString();const record:RecordEnvelope={id,kind,payload:payloadSchemas[kind].parse(payload),version:1,createdAt:now,updatedAt:now,deleted:false};generated.push(record);return record;},
    async reserve(limit:number){return journal.reserve(Math.min(limit,Number(env.HARD_DAILY_CALLS)||10));},
    async available(limit:number){return journal.available(Math.min(limit,Number(env.HARD_DAILY_CALLS)||10));}
   };
   const settings=ofKind(records,'settings').find(r=>r.id===SETTINGS_ID&&!r.deleted)?.payload??defaultSettings;
   if(input.action==='enqueue'&&input.kind==='research'&&!settings.researchConsent)throw new Error('请先在设置中授权真实搜索');
   active=input.requestId;
   try{
    await journal.put(input.requestId,{state:'running',records:[]});
    const service=new ResearchService(store,new AIProvider(env,request),env,request);
    if(input.action==='public-products'){
     const result:LocalResult={state:'done',records:[],products:await findPublicProducts(store,new AIProvider(env,request),env,input,request)};await journal.put(input.requestId,result);return send(result);
    }
    if(input.action==='insight')await service.insight(input.ideaId,input.fingerprint);
    else if(input.action==='chat')await service.chat(input.question,input.ideaId,input.threadId,input.requestId);
    else if(input.kind==='relations')await service.relations(input.requestId,input.ideaId);
    else{if(!input.ideaId)throw new Error('请选择要研究的想法');await service.research(input.ideaId,input.requestId);}
    const result:LocalResult={state:'done',records:generated,message:'本机 AI 处理完成，结果已保存在本机资料库。'};await journal.put(input.requestId,result);return send(result);
   }catch(error){const result:LocalResult={state:'failed',records:generated,error:publicError(error)};await journal.put(input.requestId,result);return send(result);}
   finally{active=null;}
  }catch(error){return Response.json({error:error instanceof z.ZodError?'请求数据格式不正确':publicError(error)},{status:400,headers:cors});}
 };
}
