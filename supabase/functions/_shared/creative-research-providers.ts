import {z} from 'zod';
import type {Env,Fetcher} from './providers.ts';
import {searchPublicWeb} from './public-search.ts';
import {platforms,type Platform,type ResearchEvidence} from './creative-research-contract.ts';

const repoSchema=z.object({private:z.boolean().optional(),visibility:z.string().optional(),full_name:z.string().regex(/^[\w.-]+\/[\w.-]+$/),html_url:z.string(),description:z.string().nullable(),stargazers_count:z.number().int().nonnegative(),updated_at:z.string(),pushed_at:z.string().nullable().optional(),language:z.string().nullable().optional(),archived:z.boolean().optional(),topics:z.array(z.string()).optional()});
async function limitedText(response:Response,limit=65536){const reader=response.body?.getReader();if(!reader)return '';const decoder=new TextDecoder();let text='',size=0;try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>limit)throw new Error('来源响应超出大小限制');text+=decoder.decode(next.value,{stream:true});}return text+decoder.decode();}finally{await reader.cancel().catch(()=>{});}}
export async function searchGithub(query:string,env:Env,request:Fetcher=fetch,maxRepos=3){
 const sources:ResearchEvidence[]=[],limitations:string[]=[];const checkedAt=new Date().toISOString();
 const headers:Record<string,string>={Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'IdeaC-research'};if(env.GITHUB_TOKEN)headers.Authorization=`Bearer ${env.GITHUB_TOKEN}`;
 const get=async(path:string,raw=false)=>{
  for(let attempt=0;;attempt++)try{
   const response=await request(`https://api.github.com${path}`,{headers:{...headers,...(raw?{Accept:'application/vnd.github.raw+json'}:{})},redirect:'error',signal:AbortSignal.timeout(8000)});
   // At most one retry for an explicit transient GitHub error. Never bypass access/rate restrictions.
   if(attempt===0&&[500,502,503,504].includes(response.status)){await response.body?.cancel();await new Promise(r=>setTimeout(r,300));continue;}return response;
  }catch(e){if(attempt>0)throw e;await new Promise(r=>setTimeout(r,300));}
 };
 try{
  const response=await get(`/search/repositories?q=${encodeURIComponent(query.slice(0,180)+' in:name,description,readme is:public')}&per_page=${Math.min(5,maxRepos)}`);
  if(!response.ok)throw new Error(`HTTP ${response.status}${response.status===403||response.status===429?' · API 限流或权限限制':''}`);
  const result=z.object({items:z.array(repoSchema).max(10),incomplete_results:z.boolean().optional()}).parse(JSON.parse(await limitedText(response,180000)));
  if(result.incomplete_results)limitations.push('GitHub 提示检索结果不完整。');
  for(let offset=0;offset<Math.min(maxRepos,result.items.length);offset+=2){
   await Promise.all(result.items.slice(offset,Math.min(offset+2,maxRepos)).map(async item=>{
   if(item.private||(item.visibility&&item.visibility!=='public')){limitations.push('已跳过非公开仓库。');return;}
   const url=`https://github.com/${item.full_name}`;if(item.html_url!==url){limitations.push('跳过仓库地址不一致的结果。');return;}
   let readme='',license='未能核实许可证',licenseUrl:string|null=null;
   for(const part of ['readme','license'])try{
    const response=await get(`/repos/${item.full_name}/${part}`,part==='readme');
    if(response.status===404){if(part==='license')license='未发现许可证';limitations.push(`${item.full_name}：官方接口未提供 ${part==='readme'?'README':'许可证'}（HTTP 404），未推断其他页面内容。`);continue;}
    if(!response.ok)throw new Error(`HTTP ${response.status}`);
    const body=await limitedText(response);
    if(part==='readme')readme=body.slice(0,5000);
    else{const data=z.object({license:z.object({spdx_id:z.string(),name:z.string()}),html_url:z.string().nullable()}).parse(JSON.parse(body));license=data.license.spdx_id==='NOASSERTION'?`许可未识别：${data.license.name}`:data.license.spdx_id;if(data.html_url?.startsWith(url+'/blob/'))licenseUrl=data.html_url;}
   }catch(e){limitations.push(`${item.full_name}：${part} 未能核实（${e instanceof Error&&/^HTTP/.test(e.message)?e.message:'网络或响应异常'}）。`);}
   sources.push({id:`gh:${item.full_name}`,title:item.full_name,url,platform:'GitHub',kind:'repository',excerpt:(item.description??'').slice(0,3000),checkedAt,verification:'official-api',repository:{stars:item.stargazers_count,updatedAt:item.updated_at,pushedAt:item.pushed_at??item.updated_at,language:item.language??'未提供',topics:(item.topics??[]).slice(0,30),license,licenseUrl,reuse:license.startsWith('未')||license.startsWith('许可未识别')?'不能据此认定可复用或商用，需先确认许可。':`仓库声明 ${license}；复用前阅读许可及依赖条款，不能仅凭公开仓库认定可商用。`,archived:item.archived??false,readme}});
   }));
  }
  sources.sort((a,b)=>result.items.findIndex(i=>i.full_name===a.title)-result.items.findIndex(i=>i.full_name===b.title));
 }catch(e){limitations.push(`GitHub 专项搜索失败：${e instanceof Error&&/^HTTP/.test(e.message)?e.message:'网络或响应格式异常'}。未绕过平台限制。`);}
 return {sources,limitations};
}
export async function searchWebEvidence(query:string,env:Env,request:Fetcher=fetch):Promise<ResearchEvidence[]>{
 const rows=await searchPublicWeb(query,env,request);
 return rows.map(s=>{const host=new URL(s.url).hostname;const platform=(Object.entries(platforms) as [Platform,readonly string[]][]).find(([,p])=>p[1]&&(host===p[1]||host.endsWith('.'+p[1])));
  const key=platform?.[0]??'web';return {id:'web:'+s.url,title:s.title,url:s.url,excerpt:s.snippet.slice(0,5000),platform:platform?.[1][0]??host,kind:['arxiv','scholar','semantic'].includes(key)?'research':['reddit','hn','v2ex','zhihu','xiaohongshu','juejin'].includes(key)?'discussion':'product',checkedAt:s.queriedAt,verification:'search-index'};
 });
}
export function uniqueEvidence(rows:ResearchEvidence[],limit=Infinity){const seen=new Set<string>();return rows.filter(r=>{const url=new URL(r.url);url.hash='';for(const k of [...url.searchParams.keys()])if(k.startsWith('utm_'))url.searchParams.delete(k);const key=url.href.replace(/\/$/,'');if(seen.has(key))return false;seen.add(key);return true;}).slice(0,limit).map((s,i)=>({...s,id:`s${i+1}`}));}
