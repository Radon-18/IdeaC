import {z} from 'zod';
import {ofKind,type RecordEnvelope,type Source} from './domain.ts';
import type {ResearchSnapshot} from './creative-research-contract.ts';
import type {Observation} from './market-contract.ts';
import {ideaMarker,markers,readProject} from './project-read.ts';
import {retrieveIdeas,ideaText} from './research.ts';
import {isPublicSource} from './public-products-contract.ts';
import {searchGithub,searchWebEvidence} from './creative-research-providers.ts';
import {publicSearchProvider} from './public-search.ts';
import {discussionIndex,newsIndex} from './open-index.ts';
import type {Env,Fetcher} from './providers.ts';

export type ResearchHistory={job?:ResearchSnapshot;market?:{at:string;observed:Observation};incomplete?:boolean};
export type ReadHistory=(id:string)=>Promise<ResearchHistory>;
const local=z.strictObject({tool:z.enum(['projects','relations','briefs','research']),ideaId:z.uuid().nullish()});
const lookup=z.strictObject({tool:z.enum(['find_ideas','github','web','discussions','news']),query:z.string().trim().min(2).max(90)});
export const batchSchema=z.strictObject({calls:z.array(z.union([local,lookup,z.strictObject({tool:z.literal('previous_sources')})])).min(1).max(4)});
export type Call=z.infer<typeof batchSchema>['calls'][number];
export const external=(call:Call)=>call.tool==='github'||call.tool==='web'||call.tool==='discussions'||call.tool==='news';
type IdeaRow=RecordEnvelope<'idea'>;
type ToolData={records:RecordEnvelope[];ideas:IdeaRow[];focusId:string|null;primaryIds:string[];threadId?:string;history?:ReadHistory};
export type Evidence=Pick<Source,'title'|'url'|'queriedAt'|'snippet'|'provider'|'confidence'>;
type ToolReply={data:unknown;ideas?:IdeaRow[];sources?:Evidence[];notice?:string};
const latest=(a:RecordEnvelope,b:RecordEnvelope)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt);
export async function readTool(call:Call,ctx:ToolData):Promise<ToolReply>{
 const {ideas,records}=ctx;
 if(call.tool==='previous_sources'){
  if(!ctx.threadId)return {data:[]};
  const last=ofKind(records,'message').filter(m=>!m.deleted&&m.payload.role==='assistant'
   &&m.payload.threadId===ctx.threadId&&m.payload.sources?.length).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))[0];
  return {data:last?{at:last.createdAt,answer:last.payload.content.slice(0,600)}:[],sources:last?.payload.sources};
 }
 if(call.tool==='find_ideas'){
  const found=retrieveIdeas(ideas,call.query,6);
  return {data:found.map(r=>{
   const body=ideaText(r),pos=Math.max(0,body.toLowerCase().indexOf(call.query.toLowerCase())-200);
   return {id:r.id,title:r.payload.title,tags:r.payload.tags.slice(0,6),excerpt:body.slice(pos,pos+700),updatedAt:r.updatedAt};
  }),ideas:found};
 }
 const requested=('ideaId' in call?call.ideaId:undefined)??ctx.focusId;
 const one=ideas.find(r=>r.id===requested);
 if(requested&&!one)return {data:{missing:true}};
 if(call.tool==='projects'){
  const projects=one?[one]:ideas.filter(r=>ideaMarker(r.payload)!=='ordinary').sort(latest).slice(0,10);
  return {ideas:projects,data:projects.map(r=>{
   const project=readProject(r.payload.notes);
   return {id:r.id,title:r.payload.title,state:markers[ideaMarker(r.payload)].label,goal:project.goal.slice(0,280),
    next:project.next.slice(0,280),progress:project.progress.slice(-400),improvements:project.improvements.slice(-250),
    total:project.tasks.length,completed:project.tasks.filter(t=>t.done).length,
    pending:project.tasks.filter(t=>!t.done).slice(0,5).map(t=>t.text.slice(0,120))};
  })};
 }
 const primary=one??ideas.find(r=>r.id===ctx.primaryIds[0]);
 if(call.tool==='briefs'){
  const briefs=ofKind(records,'brief').filter(r=>!r.deleted&&(!('ideaId' in call&&call.ideaId)||r.payload.ideaIds.includes(call.ideaId))).sort((a,b)=>b.payload.day.localeCompare(a.payload.day)).slice(0,3);
  const related=ideas.filter(r=>briefs.some(b=>b.payload.ideaIds.includes(r.id))).slice(0,12);
  return {data:briefs.map(({payload:p})=>({day:p.day,content:p.content.slice(0,1100),ideas:related.filter(r=>p.ideaIds.includes(r.id)).map(r=>({id:r.id,title:r.payload.title}))})),ideas:related,sources:briefs.flatMap(b=>b.payload.sources).slice(0,3)};
 }
 if(!primary)return {data:[]};
 const id=primary.id;
 if(call.tool==='relations'){
  const refs=new Map(ideas.map(r=>[r.id,r]));
  const related=ofKind(records,'relation').filter(r=>!r.deleted&&r.payload.state!=='rejected').sort(latest).flatMap(({payload:p})=>{
   const other=refs.get(p.source===id?p.target:p.target===id?p.source:'');
   return other?[{other,type:p.type,state:p.state,reason:p.reason.slice(0,320)}]:[];
  }).slice(0,10);
  return {ideas:[primary,...related.map(r=>r.other)],data:related.map(({other,...rel})=>({...rel,from:id,id:other.id,title:other.payload.title}))};
 }
 if(call.tool!=='research')throw new Error('不支持的工具');
 const report=ofKind(records,'report').filter(r=>!r.deleted&&r.payload.ideaId===id).sort(latest)[0]?.payload;
 const monitor=ofKind(records,'monitor').filter(r=>!r.deleted&&r.payload.ideaId===id).sort(latest)[0]?.payload;
 const {job,market,incomplete}:ResearchHistory=await ctx.history?.(id).catch(()=>({incomplete:true}))??{};
 const observed=market?.observed;
 const sources:Evidence[]=[
  ...(job?.sources??[]).slice(0,4).map(s=>({title:s.title,url:s.url,snippet:s.excerpt,queriedAt:s.checkedAt,provider:s.platform==='GitHub'?'github' as const:'web' as const,confidence:s.verification==='official-api'?'source' as const:'unverified' as const})),
  ...(observed?.points??[]).slice(0,2).map(p=>({title:p.name,url:p.source,snippet:String(p.value)+p.unit,queriedAt:p.observedAt,provider:'web' as const,confidence:'unverified' as const})),
  ...(report?.sources??[]).slice(0,2),...(monitor?.sources??[]).slice(0,2),
 ];
 return {ideas:[primary],sources,data:{id,title:primary.payload.title,incomplete,
  previousResearch:job&&{at:job.updatedAt,summary:job.analysis?.summary.slice(0,1400),suggestions:job.analysis?.suggestions.slice(0,3).map(s=>s.text.slice(0,350))},
  report:report&&{at:report.generatedAt,sections:report.sections.slice(0,4).map(s=>s.content.slice(0,400))},
  monitor:monitor&&{at:monitor.checkedAt,result:monitor.conclusion.slice(0,700)},
  market:market&&{at:market.at,potential:market.observed.potential.state,reason:market.observed.potential.reason,events:market.observed.events.slice(0,3).map(e=>e.reason.slice(0,300))}}};
}

function githubNotice(limitations:string[]){
 const missing=[];
 if(limitations.some(s=>/readme 未能核实|未提供 README/i.test(s)))missing.push('README');
 if(limitations.some(s=>/license 未能核实|未提供 许可证/i.test(s)))missing.push('许可证');
 if(!missing.length)return undefined;
 return '部分仓库的 '+missing.join(' 和 ')+' 未能核实。'+(missing.includes('许可证')?'复用代码前请确认授权。':'');
}

// Only short topic phrases reach fixed public APIs. No message, user ID, note payload or model-supplied URL.
export function publicKeywords(input:string,privateText:string[]){
 const q=input.normalize('NFKC').trim().replace(/\s+/g,' ');
 if(q.length>64||!/^([\p{L}\p{N} +#-])+$/u.test(q)||!/[\p{L}]/u.test(q)||q.split(' ').length>9||
  /(?:\d[ -]*){7,}|(?:sk-|bearer|api[ -]?key|password|token|密钥|手机号码|联系方式|身份证|微信号|机密|内部代号|私密|密码|邮箱)/i.test(q))return null;
 const compact=q.replace(/\s/g,'').toLowerCase();
 if(privateText.some(text=>{
  const value=text.normalize('NFKC').replace(/\s/g,'').toLowerCase();
  return value===compact||compact.length>=16&&value.includes(compact);
 }))return null;
 // Block fragments explicitly marked private even when the label itself is omitted.
 for(const text of privateText){
  for(const match of text.normalize('NFKC').matchAll(/(?:内部代号|保密项目|机密项目|代号|真实姓名|姓名|住址|联系方式|微信号|密码|密钥|codename|secret|password)\s*[=:为是]?\s*([\p{L}\p{N}_-]{2,})/giu)){
   if(compact.includes(match[1].toLowerCase()))return null;
  }
 }
 return q;
}
export function trustedSource(s:Evidence){
 return isPublicSource(s.url)&&s.url.length<=2000&&!!s.title.trim()&&z.iso.datetime({offset:true}).safeParse(s.queriedAt).success;
}
export async function publicTool(tool:Call['tool'],query:string,env:Env,request:Fetcher):Promise<ToolReply>{
 const label=tool==='github'?'GitHub':tool==='discussions'?'Hacker News':tool==='news'?'GDELT 新闻索引':'公开网页';
 if(tool==='web'&&!publicSearchProvider(env))return {data:[],notice:'本账号尚未配置网页搜索。'};
 // Apply a common deadline to the GitHub search, README and licence lookups including retries.
 const signal=AbortSignal.timeout(13000);
 const bounded:Fetcher=(url,init)=>request(url,{...init,signal:init?.signal?AbortSignal.any([init.signal,signal]):signal});
 try{
  if(tool==='news'){
   const queriedAt=new Date().toISOString();
   const sources=(await newsIndex(query,bounded)).slice(0,4).map((item):Evidence=>({
    title:item.title,url:item.url,queriedAt,provider:'web',confidence:'unverified',
    snippet:'新闻索引收录时间 '+item.seen+'，只有标题，正文未经核实'
   })).filter(trustedSource);
   return {data:{count:sources.length},sources,notice:sources.length?undefined:label+'未找到可用来源。'};
  }
  const github=tool==='github'?await searchGithub(query,env,bounded,2):null;
  const rows=github?.sources??(tool==='discussions'?(await discussionIndex(query,bounded)).slice(0,3).map(r=>r.item):await searchWebEvidence(query,env,bounded));
  const sources=rows.slice(0,4).map((r):Evidence=>{
   const repo=r.repository;
   const snippet=repo?[r.excerpt.slice(0,240),repo.language,repo.stars+' Stars','最近推送 '+repo.pushedAt,repo.license,repo.reuse,repo.archived?'已归档':'',repo.readme?.slice(0,280)].filter(Boolean).join(' · '):r.excerpt;
   return {title:r.title,url:r.url,provider:github?'github':'web',confidence:github?'source':'unverified',queriedAt:r.checkedAt,snippet};
  }).filter(trustedSource);
  const notice=sources.length?githubNotice(github?.limitations??[]):github?.limitations.length?'未能取得 GitHub 搜索结果。':label+'未找到可用来源。';
  return {sources,data:{count:sources.length,limitations:github?.limitations.slice(0,4)},notice};
 }catch(error){
  return {data:[],notice:error instanceof Error&&error.message.includes('余额不足')?'搜索余额不足，未能查询公开网页。':'未能查询'+label+'，请稍后重试。'};
 }
}
