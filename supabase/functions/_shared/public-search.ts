import {z} from 'zod';
import {aiConfiguration,dedupeSources,type Env,type Fetcher} from './providers.ts';
import {isPublicSource} from './public-products-contract.ts';
import type {Source} from './domain.ts';
export function publicSearchProvider(env:Env):'tavily'|'deepseek'|null{
 if(env.AI_SCOPE==='personal')return null;
 if(env.TAVILY_API_KEY?.trim())return 'tavily';
 const config=aiConfiguration(env);if(config.provider!=='deepseek'||!config.key)return null;
 try{const url=new URL(config.baseUrl);return url.origin==='https://api.deepseek.com'&&!url.username&&!url.password?'deepseek':null;}catch{return null;}
}
export function validateSearchQuery(query:string,env:Env){
 if(!publicSearchProvider(env))throw new Error('公开网页搜索尚未配置，请先连接搜索服务。');
 if(publicSearchProvider(env)==='deepseek'&&Array.from(query.trim()).length>128)throw new Error('搜索关键词请缩短到 128 字以内。');
}
const responseSchema=z.object({results:z.array(z.object({title:z.string(),url:z.string(),content:z.string().optional(),summary:z.string().optional(),snippet:z.string().optional()})).max(50)});
/** One explicit engine request; only the user-reviewed keywords leave as the query. */
export async function searchPublicWeb(query:string,env:Env,request:Fetcher=fetch):Promise<Source[]>{
 validateSearchQuery(query,env);const provider=publicSearchProvider(env),deepseek=provider==='deepseek';
 const key=deepseek?aiConfiguration(env).key:env.TAVILY_API_KEY;
 let response:Response;
 try{response=await request(deepseek?'https://api.deepseek.com/v1/tools/search':'https://api.tavily.com/search',{
  method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},
  body:JSON.stringify(deepseek?{query:query.trim(),count:8,need_content:true}:{query:query.trim(),max_results:8,search_depth:'basic',topic:'general',include_answer:false,include_raw_content:false}),
  redirect:'error',signal:AbortSignal.timeout(20000)
 });}catch{throw new Error('公开网页搜索连接失败，请稍后重试。');}
 if(response.status===402&&deepseek)throw new Error('AI 服务余额不足，暂时无法搜索，请查看余额。');
 if(!response.ok)throw new Error(`公开网页搜索失败（HTTP ${response.status}），请稍后重试。`);
 const found=responseSchema.safeParse(await response.json().catch(()=>null));if(!found.success)throw new Error('公开网页搜索响应异常，请稍后重试。');
 const queriedAt=new Date().toISOString();
 return dedupeSources(found.data.results.flatMap(s=>{
  const snippet=(s.content?.trim()||s.summary?.trim()||s.snippet?.trim()||'').slice(0,2500);
  return isPublicSource(s.url)&&s.url.length<=2000&&s.title.trim()&&snippet?[{id:'',title:s.title.trim().slice(0,300),url:s.url,snippet,provider:'web',queriedAt,confidence:'unverified'} as Source]:[];
 })).slice(0,8);
}
