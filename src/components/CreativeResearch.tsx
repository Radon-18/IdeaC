import {MarketPanel} from './MarketPanel';
import {useEffect,useRef,useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {z} from 'zod';
import {Globe,Github,ArrowUpRight,Bookmark,RefreshCw,Sparkles,Plus,Link2,Square} from 'lucide-react';
import {useStore} from '../state';
import {errorMessage,type RecordEnvelope} from '../domain';
import {stableId} from '../../supabase/functions/_shared/jobs';
import {researchSnapshotSchema,evidenceSchema,platforms,type ResearchEvidence,type ResearchSnapshot,type CreativeAnalysis} from '../../supabase/functions/_shared/creative-research-contract';
import './creative-research.css';
const responseSchema=z.object({available:z.boolean(),reason:z.string(),marketEnabled:z.boolean().optional(),jobs:z.array(researchSnapshotSchema).max(5),favorites:z.array(z.object({url:z.string(),source:evidenceSchema})).max(100)});
const time=(value:string)=>new Date(value).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
function sourceName(s:ResearchEvidence){const url=new URL(s.url);return url.hostname==='github.com'?url.pathname.split('/').filter(Boolean).slice(0,2).join('/'):s.title.length>54?s.title.slice(0,54)+'…':s.title;}
export function CreativeResearch({idea,editing=false}:{idea:RecordEnvelope<'idea'>;editing?:boolean}){
 const {db,user,online,api,settings,updateSettings,save,records,notify}=useStore();
 const cache=useLiveQuery(()=>db.research.get(idea.id),[db,idea.id]);
 const [available,setAvailable]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState(''),[checking,setChecking]=useState(false);
 const apiRef=useRef(api);apiRef.current=api;const alive=useRef(true),lock=useRef(false),readLock=useRef(false),editingRef=useRef(editing);editingRef.current=editing;
 const requestId=useRef<{depth:string;id:string}|null>(null);
 const [enabled,setEnabled]=useState(false),[older,setOlder]=useState<ResearchSnapshot[]>([]),[end,setEnd]=useState(false);
 const jobs=[...(cache?.jobs??[]),...older.filter(j=>!cache?.jobs.some(c=>c.id===j.id))],job=jobs.find(j=>j.id===selected)??jobs[0],active=jobs.some(j=>['queued','running'].includes(j.status));
 const rankedSources=job?[...job.sources].sort((a,b)=>{const order=job.analysis?.comparisons.map(c=>c.sourceId)??[];const rank=(id:string)=>order.includes(id)?order.indexOf(id):order.length;return rank(a.id)-rank(b.id);}):[];
 async function refresh(){
  if(!user||!online||document.hidden||readLock.current||editingRef.current)return;readLock.current=true;setChecking(true);
  try{const data=responseSchema.parse(await apiRef.current('creative-status',{ideaId:idea.id}));if(!alive.current)return;setEnabled(!!data.marketEnabled);setAvailable(data.available);setReason(data.reason);setError('');await db.research.put({ideaId:idea.id,jobs:data.jobs,favorites:data.favorites,checkedAt:new Date().toISOString()});}
  catch(e){if(alive.current){setAvailable(false);setError(errorMessage(e));}}
  finally{readLock.current=false;if(alive.current)setChecking(false);}
 }
 useEffect(()=>{alive.current=true;void refresh();const timer=setInterval(()=>void refresh(),active?5000:30000);const resume=()=>void refresh();window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);return()=>{alive.current=false;clearInterval(timer);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};},[idea.id,db,user?.id,online,active]);
 useEffect(()=>{if(editing)return;const timer=setTimeout(()=>void refresh(),1200);return()=>clearTimeout(timer);},[idea.version,editing]);
 async function action(work:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await work();await refresh();}catch(e){setError(errorMessage(e));}finally{lock.current=false;if(alive.current)setBusy(false);}}
 async function start(depth:'light'|'deep'){
  if(!requestId.current||requestId.current.depth!==depth)requestId.current={depth,id:crypto.randomUUID()};
  await apiRef.current('creative-start',{ideaId:idea.id,depth,requestId:requestId.current.id});requestId.current=null;setSelected('');
 }
 async function adopt(suggestion:CreativeAnalysis['suggestions'][number],link:boolean){
  if(!job)return;const id=await stableId(`creative-adopt:${job.id}:${suggestion.id}`),relationId=await stableId(`creative-link:${job.id}:${suggestion.id}`);
  const sources=job.sources.filter(s=>suggestion.sourceIds.includes(s.id));
  if(!records.some(r=>r.id===id))await save('idea',{title:suggestion.text.slice(0,70),body:suggestion.text+(sources.length?'\n\n参考来源：\n'+sources.map(s=>`${s.title} ${s.url}`).join('\n'):''),tags:['研究建议'],category:idea.payload.category,status:'new',position:{x:idea.payload.position.x+80,y:idea.payload.position.y+80},watch:false},id,false,0);
  if(link&&!records.some(r=>r.id===relationId))await save('relation',{source:idea.id,target:id,type:'extend',state:'confirmed',origin:'manual',reason:'采纳创意研究建议：'+suggestion.text},relationId,false,0);
  notify(link?'已保存为新想法，并与原想法关联。':'已保存为新想法，原文保持不变。');
 }
 const disabled=busy||!online||!user;
 const sourceCard=(s:ResearchEvidence)=><ResearchSource key={s.id} source={s} job={job} saved={!!cache?.favorites.some(f=>f.url===s.url)} disabled={disabled} onFavorite={()=>void action(async()=>{await apiRef.current('creative-favorite',{jobId:job!.id,sourceId:s.id,save:!cache?.favorites.some(f=>f.url===s.url)});})}/>;
 if(!user)return <section className="creative-research creative-guest" aria-label="AI 创意研究"><Sparkles size={17}/><b>AI 创意研究</b><span>登录后可用</span></section>;
 return <section className="creative-research" aria-label="AI 创意研究">
  <MarketPanel key={idea.id} idea={idea} plan={jobs.find(j=>j.status==='done')?.plan??job?.plan} enabled={enabled}/>
  <header className="creative-heading"><span><Sparkles size={18}/><b>AI 创意研究</b></span><label className="creative-switch"><input type="checkbox" aria-label="保存后自动研究" checked={!!settings.creativeAutoResearch} disabled={disabled||!available} onChange={e=>{const enabled=e.target.checked;void action(()=>updateSettings({creativeAutoResearch:enabled}));}}/>自动研究</label></header>
  {available&&<p className="creative-hint">用关键词公开检索，消耗搜索与 AI 额度。</p>}
  {!online?<p role="status">当前离线，联网后继续同步。</p>:reason&&<p role="status">{reason}</p>}
  {error&&<p className="creative-error" role="status">{error} <button type="button" disabled={checking} onClick={()=>void refresh()}>重新检查连接</button></p>}
  {!job&&!error&&!reason&&checking&&<p role="status">正在读取研究…</p>}
  {job&&<>
   <div className="creative-progress" role="status">{['running','queued'].includes(job.status)&&<RefreshCw size={15} className={settings.reducedMotion?'':'spin'}/>}<span>{job.stage}</span><small>{time(job.updatedAt)}</small></div>
   {job.plan&&job.status==='running'&&<div className="creative-platforms">{job.plan.platforms.map(p=><span key={p}>{platforms[p][0]}</span>)}</div>}
   {job.error&&<p className="creative-error">{job.error}</p>}

   {job.analysis&&<>
    <div className="creative-summary"><h4>研究结论</h4><p>{job.analysis.summary}</p></div>
    {(['improvement','direction','question'] as const).filter(kind=>job.analysis!.suggestions.some(s=>s.kind===kind)).map(kind=><div className="creative-suggestions" key={kind}><h4>{{improvement:'AI 改进建议',direction:'差异化发展方向',question:'待验证问题'}[kind]}</h4>{job.analysis!.suggestions.filter(s=>s.kind===kind).map(s=><article key={s.id}><p>{s.text}</p><div className="creative-references">{s.sourceIds.map(id=>job.sources.find(x=>x.id===id)).filter((s):s is ResearchEvidence=>!!s).map(s=><a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer">{sourceName(s)}<ArrowUpRight size={12}/></a>)}</div><div className="creative-inline-actions"><button type="button" disabled={disabled} onClick={()=>void action(()=>adopt(s,false))}><Plus size={14}/>保存为新想法</button><button type="button" disabled={disabled} onClick={()=>void action(()=>adopt(s,true))}><Link2 size={14}/>采纳并关联</button></div></article>)}</div>)}
   </>}
   {!!rankedSources.length&&<div className="creative-sources"><h4>相似产品与开源项目</h4>{rankedSources.slice(0,3).map(sourceCard)}{rankedSources.length>3&&<details><summary>展开其他 {rankedSources.length-3} 条来源</summary>{rankedSources.slice(3).map(sourceCard)}</details>}</div>}
   {!!job.limitations.length&&<details className="creative-limits"><summary>搜索范围与限制</summary>{job.limitations.map((l,i)=><p key={i}>{l}</p>)}{job.plan&&<p>关键词：{job.plan.zh} / {job.plan.en}</p>}</details>}
  </>}
  <div className="creative-actions"><button type="button" disabled={disabled||!available||active} onClick={()=>void action(()=>start('light'))}><RefreshCw size={15}/>{job?'重新搜索':'开始研究'}</button><button type="button" disabled={disabled||!available||active} onClick={()=>void action(()=>start('deep'))}><Globe size={15}/>深入研究</button>{active&&<button type="button" disabled={disabled} onClick={()=>void action(async()=>{const current=jobs.find(j=>['running','queued'].includes(j.status));if(current)await apiRef.current('creative-cancel',{jobId:current.id});})}><Square size={13}/>取消任务</button>}</div>
  <details className="creative-limits"><summary>用量与隐私</summary><p>研究按任务排队，重复请求会合并。服务商限流或免费额度耗尽时，可稍后重试。</p><p>将必要关键词发送给搜索服务，当前账号的模型负责整理和比较。关闭自动研究会取消未完成的自动任务，已发送的请求可能产生用量。未发现相似项目不代表全球首创。</p></details>
  {jobs.length>1&&<details className="creative-history"><summary>最近 {jobs.length} 次研究</summary>{jobs.map(j=><button key={j.id} type="button" onClick={()=>setSelected(j.id)} aria-pressed={job?.id===j.id}>{time(j.createdAt)} · {j.depth==='deep'?'深入':'轻量'} · {j.stage}</button>)}{!end&&jobs.length>=5&&<button type="button" disabled={disabled} onClick={()=>void action(async()=>{const d=responseSchema.parse(await api("creative-status",{ideaId:idea.id,offset:jobs.length}));setOlder(old=>[...old,...d.jobs.filter(j=>!jobs.some(x=>x.id===j.id))]);setEnd(d.jobs.length<5);})}>加载更早的研究</button>}</details>}
  {!!cache?.favorites.length&&<details className="creative-history"><summary>收藏的参考 · {cache.favorites.length}</summary>{cache.favorites.map(f=><a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer">{f.source.title}<ArrowUpRight size={14}/></a>)}</details>}
 </section>;
}
function ResearchSource({source:s,job,saved,disabled,onFavorite}:{source:ResearchEvidence;job:ResearchSnapshot|undefined;saved:boolean;disabled:boolean;onFavorite:()=>void}){
 const comparison=job?.analysis?.comparisons.find(c=>c.sourceId===s.id),repo=s.repository;
 return <article className="creative-source"><div className="creative-source-heading">{s.platform==='GitHub'?<Github size={17}/>:<Globe size={17}/>}<a href={s.url} target="_blank" rel="noopener noreferrer">{sourceName(s)}<ArrowUpRight size={14}/></a><button type="button" aria-label={`${saved?'取消收藏':'收藏'} ${s.title}`} aria-pressed={saved} disabled={disabled} onClick={onFavorite}><Bookmark size={16} fill={saved?'currentColor':'none'}/></button></div>
  <small>{s.platform} · <time dateTime={s.checkedAt}>{time(s.checkedAt)}</time> · {s.verification==='official-api'?'官方 API 元数据':'搜索索引，未独立核实'}</small>
  <p>{comparison?.similarity??s.excerpt.slice(0,180)}</p>
  <details>
   <summary>对比详情</summary>
   {comparison?<div className="creative-comparison">
    <h5>差异与待核实项 · AI 推测</h5>
    <p>{comparison.difference}</p>
    {comparison.limitations.map((text,i)=><p key={i}>{text}</p>)}
    {comparison.borrow.length>0&&<>
     <h5>{repo?'可评估的降本方案':'可借鉴的做法'}</h5>
     {comparison.borrow.map((text,i)=><p key={i}>{text}</p>)}
    </>}
    {comparison.facts.length>0&&<>
     <h5>来源陈述</h5>
     {comparison.facts.map((fact,i)=><blockquote key={i}>{fact.text}<br/><q>{fact.quote}</q></blockquote>)}
    </>}
   </div>:<p>具体比较待分析</p>}
   {repo&&<div className="creative-repo"><p>{repo.language} · {repo.stars.toLocaleString()} stars · {repo.archived?'仓库已归档':'未归档，不代表持续维护'}</p><p>最近推送：{time(repo.pushedAt)} · 更新：{time(repo.updatedAt)}</p><p>许可证：{repo.license} {repo.licenseUrl&&<a href={repo.licenseUrl} target="_blank" rel="noopener noreferrer">查看许可</a>}</p><p>{repo.reuse}</p>{repo.topics.length>0&&<p>仓库主题：{repo.topics.join(' · ')}</p>}<details><summary>README 摘录（作者提供）</summary><pre>{repo.readme||'未取得 README 内容。'}</pre></details></div>}
   <details><summary>原始检索片段</summary><blockquote>{s.excerpt||'未提供描述'}</blockquote></details>
  </details>
 </article>;
}
