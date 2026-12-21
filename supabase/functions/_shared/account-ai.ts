import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {AIProvider,type Env,type Fetcher} from './providers.ts';
import {dayInShanghai} from './jobs.ts';

const providers=z.enum(['deepseek','openai']);
const key=z.string().trim().regex(/^sk-[a-zA-Z0-9_-]{16,500}$/);
export const keyInput=z.object({action:z.literal('ai-key'),provider:providers,key,consent:z.literal(true)}).strict();
const secret=z.object({provider:providers,key,revision:z.uuid()});
const models={
 deepseek:{endpoint:'https://api.deepseek.com',model:'deepseek-flash'},
 openai:{endpoint:'https://api.openai.com/v1',model:'gpt-4.1-mini'}
};
export const publicCap=10;
export const sharedPause='Cloudflare 今日共享免费额度已用完，北京时间 08:00 恢复。';
export function personalEnv(choice:z.infer<typeof secret>):Env{
 const target=models[choice.provider];
 return {AI_SCOPE:'personal',AI_PROVIDER:choice.provider,AI_BASE_URL:target.endpoint,
  AI_MODEL:target.model,AI_API_KEY:choice.key,CHAT_REVISION:choice.revision};
}
export async function verifyPersonalKey(provider:z.infer<typeof providers>,token:string,request:Fetcher=fetch){
 const target=models[provider];
 let response:Response;
 try{
  response=await request(target.endpoint+'/models',{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)});
 }catch{throw new Error('暂时无法验证服务商，原配置未改变。');}
 if(!response.ok)throw new Error('密钥验证失败，请检查密钥和读取模型列表的权限。');
 const result=z.object({data:z.array(z.object({id:z.string()}))}).safeParse(await response.json().catch(()=>null));
 if(!result.success||!result.data.data.some(m=>m.id===target.model))throw new Error('此密钥未列出可用的 '+target.model+' 模型。');
}
export async function changeKey(db:SupabaseClient,owner:string,choice:z.infer<typeof keyInput>|null){
 if(choice)await verifyPersonalKey(choice.provider,choice.key);
 const {error}=await db.rpc('save_chat_key',{p_owner:owner,p_provider:choice?.provider??null,p_key:choice?.key??null});
 if(error)throw new Error('个人密钥更新未完成，请刷新后重试。');
}
export async function chatEnv(db:SupabaseClient,owner:string,env:Env){
 if(env.AI_SCOPE!=='community')return env;
 const {data,error}=await db.rpc('read_chat_key',{p_owner:owner});
 if(error)throw new Error('无法确认对话所用的密钥，请稍后重试。');
 if(data===null)return env;
 const parsed=secret.safeParse(data);
 if(!parsed.success)throw new Error('个人密钥暂不可用，请重新配置。');
 return personalEnv(parsed.data);
}
const meter=z.object({personalProvider:providers.nullable(),personalUsed:z.number().int().nonnegative(),poolEmpty:z.boolean()});
export async function readMeter(db:SupabaseClient,owner:string){
 const {data,error}=await db.rpc('ai_meter',{p_owner:owner});
 const parsed=meter.safeParse(data);
 if(error||!parsed.success)throw new Error('暂时无法读取今日 AI 额度，请稍后刷新。');
 return parsed.data;
}
export function resetTimes(now:Date){
 const day=86400000,offset=8*3600000;
 return {resetAt:new Date((Math.floor((now.getTime()+offset)/day)+1)*day-offset).toISOString(),
  poolResetAt:new Date((Math.floor(now.getTime()/day)+1)*day).toISOString()};
}
export async function quotaStatus(db:SupabaseClient,owner:string,budget:number){
 const now=new Date();
 const [state,usage]=await Promise.all([readMeter(db,owner),
  db.from('call_usage').select('calls').eq('owner_id',owner).eq('day',dayInShanghai(now)).maybeSingle()]);
 if(usage.error)throw new Error('暂时无法读取今日 AI 次数，请稍后刷新。');
 const limit=Math.min(publicCap,budget),used=usage.data?.calls??0;
 return {...state,...resetTimes(now),limit,used,remaining:Math.max(0,limit-used),personalLimit:10};
}
export function accountProvider(db:SupabaseClient,env:Env){
 return new AIProvider(env,fetch,async()=>{
  const {error}=await db.rpc('mark_ai_pool_empty');
  if(error)console.error('pool_status_unavailable');
 });
}
