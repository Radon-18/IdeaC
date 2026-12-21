import {discussionIndex,newsIndex} from './open-index.ts';
import {planningPrompt,analysisPrompt,preparePlan,privateInput,groundAnalysis,budgets,platforms,type ResearchPlan,type ResearchEvidence,type CreativeAnalysis} from './creative-research-contract.ts';
import {searchGithub,searchWebEvidence,uniqueEvidence} from './creative-research-providers.ts';
import {publicSearchProvider} from './public-search.ts';
import type {AIProvider,Env,Fetcher} from './providers.ts';
export type CreativeJob={id:string;owner_id:string;idea_id:string;lease_token:string;material:string;depth:'light'|'deep';plan:ResearchPlan|null;sources:ResearchEvidence[];analysis:CreativeAnalysis|null;limitations:string[];steps:string[]};
export type CreativePatch={plan?:ResearchPlan;sources?:ResearchEvidence[];analysis?:CreativeAnalysis;limitations?:string[];stage:string;done?:boolean};
export interface CreativeLedger{defer?():Promise<void>;cached?(kind:string,query:string):Promise<{sources:ResearchEvidence[];limitations:string[]}|null>;begin(step:string,kind:'ai'|'web'|'github'):Promise<{run:boolean;uncertain?:boolean;result?:unknown}>;commit(step:string,result:unknown,patch:CreativePatch):Promise<void>;fail(error:string):Promise<void>;diagnose?:(error:unknown)=>void}
export function researchQueries(plan:ResearchPlan,depth:'light'|'deep'){
 const sites=plan.platforms.filter(p=>!['github','web'].includes(p));
 const queries=[plan.en,`${plan.zh}${sites[0]?' site:'+platforms[sites[0]][1]:''}`];
 if(depth==='deep'){queries.push(plan.zh);for(const site of sites.slice(1,4))queries.push(`${plan.en} site:${platforms[site][1]}`);if(queries.length<6)queries.push(`${plan.en} alternatives limitations`);}
 return [...new Set(queries)].map(q=>[...q].slice(0,128).join('')).slice(0,budgets[depth].web);
}
export function creativeError(error:unknown){const message=error instanceof Error?error.message:'';
 if(/共享免费额度已用完/.test(message))return 'Cloudflare 今日共享免费额度已用完，北京时间 08:00 恢复。';
 if(/Daily AI budget exceeded|今日公共 AI 次数/.test(message))return '今日 AI 次数已用完，北京时间 00:00 恢复。';
 if(/公共 AI 暂时繁忙/.test(message))return '公共 AI 暂时繁忙，请稍后重试。';
 if(/未配置/.test(message))return '本账号的研究服务尚未就绪，未调用其他账号的服务。';
 if(/402|余额不足/.test(message))return 'AI 或搜索余额不足，请补充余额后重试。';
 if(/Daily|budget|上限|额度/.test(message))return '本次任务已停止以避免重复请求，可重新研究。';
 if(/429|限流/.test(message))return '服务商限流或免费额度暂不可用，请稍后重试。';
 if(/uncertain|重复/.test(message))return '上次请求的扣费结果无法确认，为避免重复调用已停止。可保留当前结果或手动重新搜索。';
 if(/证据|引用|链接|建议|关键词|JSON|格式/.test(message))return '研究结果未通过来源或格式校验，未展示不可靠结论；可重新搜索。';
 if(/consent/.test(message))return '研究授权已关闭，任务停止。';
 if(/lease|cancelled/.test(message))return '任务已取消或被新版本替代。';
 return '研究服务暂时无法完成请求，已保留取得的来源；请检查连接后重试。';
}
// Exactly one checkpoint per invocation, suitable for bounded Edge Function execution.
export async function advanceResearch(job:CreativeJob,ledger:CreativeLedger,ai:Pick<AIProvider,'complete'>,env:Env,request:Fetcher=fetch,model?:string){
 const work=async(step:string,kind:'ai'|'web'|'github',fn:()=>Promise<{result:unknown;patch:CreativePatch}>)=>{
  const permission=await ledger.begin(step,kind);if(permission.uncertain)throw new Error('uncertain outcome; 避免重复收费');if(!permission.run)return;
  const {result,patch}=await fn();await ledger.commit(step,result,patch);
 };
 try{
  if(!job.plan){await work('plan','ai',async()=>{const plan=preparePlan(await ai.complete(planningPrompt,JSON.stringify({idea:privateInput(job.material)}),model,2800),job.material);return {result:plan,patch:{plan,stage:plan.platforms.includes('github')?'准备搜索 GitHub':'准备搜索公开网页'}};});return;}
  const plan=job.plan;
  if(plan.platforms.includes('github')&&!job.steps.includes('github')){
   await work('github','github',async()=>{const result=await ledger.cached?.('github',plan.en)??await searchGithub(plan.en,env,request,budgets[job.depth].repos);return {result:{...result,sources:uniqueEvidence(result.sources),query:plan.en},patch:{sources:uniqueEvidence([...job.sources,...result.sources]),limitations:[...job.limitations,...result.limitations],stage:'GitHub 检索已返回，准备搜索公开网页'}};});return;
  }
  const indexed=!publicSearchProvider(env)&&env.AI_SCOPE==='community';
  const queries=indexed?[plan.en,plan.zh,...(job.depth==='deep'?[plan.en+' alternatives']:[])]:researchQueries(plan,job.depth),index=queries.findIndex((_,i)=>!job.steps.includes(`web:${i}`));
  if(index>=0){await work(`web:${index}`,'web',async()=>{
   if(!publicSearchProvider(env)&&!indexed)throw new Error('搜索接口尚未配置');
   let sources:ResearchEvidence[]=[];
   const coverage:string[]=[];
   const cached=await ledger.cached?.(indexed?'index':'web',queries[index]);
   if(cached){sources=cached.sources;coverage.push(...cached.limitations);}
   else if(indexed){
    const hn=index!==1&&['software','research','hardware'].includes(plan.category);
    const label=hn?'Hacker News':'GDELT 新闻索引';
    try{
     if(hn)sources=(await discussionIndex(queries[index],request)).map(r=>r.item);
     else sources=(await newsIndex(queries[index],request)).map(r=>({id:'news',title:r.title.slice(0,300),url:r.url,kind:'discussion',excerpt:r.title,platform:'GDELT 新闻索引',checkedAt:new Date().toISOString(),verification:'search-index'}));
     coverage.push('仅检索 '+label+'，综合网页搜索未配置。');
    }catch{coverage.push(label+' 暂时无法访问。');}
   }else sources=await searchWebEvidence(queries[index],env,request);
   const limitations=[...job.limitations,...coverage,...(!sources.length?[`本次查询未返回可用来源：${queries[index]}`]:[])];
   return {result:{query:queries[index],sources:uniqueEvidence(sources),limitations:coverage,provider:indexed?'index':'web'},patch:{sources:uniqueEvidence([...job.sources,...sources]).map(s=>s.repository?s:{...s,excerpt:s.excerpt.slice(0,900)}),limitations,stage:index+1<queries.length?`网页检索 ${index+1}/${queries.length} · 继续寻找来源`:'来源已取得，准备比较与建议'}};
  });return;}
  if(!job.steps.includes('analysis'))await work('analysis','ai',async()=>{
   // Avoid unnecessary model use when no evidence was obtained; task still consumes its reserved allowance.
   const grounded=job.sources.length?groundAnalysis(await ai.complete(analysisPrompt+' quote 必须逐字复制原语言原文，不能翻译或引用未提供的内容；按相关性从高到低排列 comparisons。',JSON.stringify({idea:privateInput(job.material).slice(0,3500),plan,sources:job.sources.map(s=>({...s,excerpt:s.excerpt.slice(0,Math.min(1100,Math.ceil(22000/job.sources.length))),repository:s.repository?{...s.repository,readme:s.repository.readme.slice(0,2000)}:undefined})),limitations:job.limitations}),model,4000),job.sources):{analysis:{summary:'在本次搜索范围内未发现可比较的来源，不能据此判断是否原创。',comparisons:[],suggestions:[{id:'verify-demand',kind:'question' as const,text:'先与目标用户确认这个问题是否经常发生，再换一组需求关键词检索。',sourceIds:[]}]},rejected:0};
   const analysis:CreativeAnalysis=grounded.analysis;
   const covered=new Set(job.sources.map(s=>s.platform));
   const limitations=[...job.limitations,...(grounded.rejected?[`${grounded.rejected} 条比较未通过原文证据校验，已移除相关比较及依赖它们的建议。`]:[]),'网页来源来自搜索索引，未逐站验证登录后的内容；未绕过验证码或访问限制。','GitHub API 核实仓库元数据；README 内容仍是作者陈述，维护状态需结合更新时间判断。',...plan.platforms.filter(p=>p!=='web'&&p!=='github'&&!covered.has(platforms[p][0])).map(p=>`${platforms[p][0]}：本次未取得可用索引来源，不代表已完整搜索该平台。`)];
   return {result:analysis,patch:{analysis,limitations,stage:'研究完成',done:true}};
  });
 }catch(error){ledger.diagnose?.(error);if(ledger.defer&&error instanceof Error&&/HTTP 429\b/.test(error.message)){await ledger.defer();return;}await ledger.fail(creativeError(error));}
}
