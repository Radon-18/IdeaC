import {useEffect,useRef,useState} from 'react';
import {z} from 'zod';
import {Activity,ArrowUpRight,RefreshCw} from 'lucide-react';
import {useStore} from '../state';
import {ofKind,type RecordEnvelope,errorMessage} from '../domain';
import type {ResearchPlan} from '../../supabase/functions/_shared/creative-research-contract';
import {fields,editsSchema,profileFrom,comparableSource,compareSeries,observationSchema,type Field,type Point} from '../../supabase/functions/_shared/market-contract';
const marketSchema=z.object({
 watch:z.object({mode:z.enum(['active','paused','off']),sensitivity:z.enum(['high','normal','low']),revision:z.number(),edits:editsSchema,due_at:z.string().nullable(),last_checked:z.string().nullable(),error:z.string().nullable(),requested:z.boolean()}).nullable(),
 history:z.array(z.object({id:z.uuid(),created_at:z.string(),unread:z.boolean(),observed:observationSchema}))
});
type Market=z.infer<typeof marketSchema>;
const date=(d?:string|null)=>d?new Date(d).toLocaleString('zh-CN',{dateStyle:'short',timeStyle:'short'}):'尚无记录';
function Metric({points}:{points:Point[]}){
 const p=points[0],pairs=points.filter((q,i)=>!i||q.observedAt!==points[i-1].observedAt);
 const pct=pairs.length>1?compareSeries(p,pairs[1]):null;
 const values=pairs.filter(q=>comparableSource(p,q)&&typeof q.value==='number').map(q=>Number(q.value)).reverse();
 const low=Math.min(...values),span=Math.max(...values)-low;
 return <article className="watch-metric">
  <small>{p.name} · {p.region}</small><div><strong>{p.value}</strong> {p.unit} {pct!==null&&<b>{pct>0?'+':''}{pct.toFixed(1)}%</b>}</div>
  {values.length>1&&<svg viewBox="0 0 240 40" role="img" aria-label={p.name+'历史趋势'}><polyline fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" points={values.map((v,i)=>[3+234*i/(values.length-1),span?36-(v-low)*32/span:20].join(',')).join(' ')}/></svg>}
  <a href={p.source} target="_blank" rel="noopener noreferrer">{new URL(p.source).hostname} <ArrowUpRight size={12}/></a>
  <small>{p.publishedAt?(p.name.includes('出厂')||p.name.includes('收购')?'统计周截止 ':'采集 ')+p.observedAt.slice(0,10)+' · 发布 '+p.publishedAt:p.kind==='worldbank'?p.observedAt.slice(0,4)+' 年度':(p.unit==='索引收录'?'收录 ':['stars','issues'].includes(p.kind)?'观测 ':'发布 ')+date(p.observedAt)} · 获取 {date(p.fetchedAt)}</small>
 </article>;
}
export function MarketPanel({idea,plan,enabled}:{idea:RecordEnvelope<'idea'>;plan?:ResearchPlan|null;enabled:boolean}){
 const {records,api,online,user,notify,marketInbox}=useStore();
 const [data,setData]=useState<Market>(),[draft,setDraft]=useState<z.infer<typeof editsSchema>|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[more,setMore]=useState(false);
 const apiRef=useRef(api);apiRef.current=api;
 const current=useRef(0),revision=useRef(0);
 const watch=data?.watch,mode=watch?.mode??'off',sensitivity=watch?.sensitivity??'normal';
 const history=data?.history??[],latest=history[0]?.observed;
 const active=mode==='active',disabled=busy||!online||!data||!enabled;
 const all=history.flatMap(row=>row.observed.points);
 const series=new Map<string,Point[]>();
 for(const p of all){const group=series.get(p.key)??[];group.push(p);series.set(p.key,group);}
 const relationIds=ofKind(records,'relation').flatMap(r=>r.deleted||r.payload.state==='rejected'?[]:r.payload.source===idea.id?[r.payload.target]:r.payload.target===idea.id?[r.payload.source]:[]);
 const related=ofKind(records,'idea').filter(i=>!i.deleted&&relationIds.includes(i.id)).map(i=>i.payload.title);
 const msg=ofKind(records,'message').filter(m=>!m.deleted&&m.payload.ideaId===idea.id&&m.payload.role==='assistant'&&m.payload.profile).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
 const original=idea.payload.title+' '+idea.payload.body;
 const profile=plan?profileFrom(plan,original):msg?.payload.profile;
 const edits=watch?.edits??{};
 const value=(k:Field)=>edits[k]??profile?.[k]??'';
 const alert=marketInbox.find(a=>a.ideaId===idea.id);
 async function load(before?:string){
  if(!enabled||!online||!user||document.hidden)return;
  const token=++current.current;
  try{
   const result=marketSchema.parse(await apiRef.current('creative-market',{ideaId:idea.id,before}));
   if(token!==current.current)return;
   setMore(result.history.length===30);
   setData(old=>before&&old?{...result,history:[...old.history,...result.history]}:result);
   setError('');
  }catch{if(token===current.current)setError('追踪资料暂时无法读取，请联网重试。');}
 }
 useEffect(()=>{
  if(!enabled||!user||!online)return;
  void load();
  const refresh=()=>{if(!draft&&!document.hidden&&history.length<=30)void load();};
  const timer=setInterval(refresh,active?45000:180000);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{current.current++;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[idea.id,user?.id,enabled,online,active,alert?.id,!!draft,history.length>30]);
 async function run(action:string,args:Record<string,unknown>){
  if(disabled)return;
  setBusy(true);
  try{await api(action,args);setDraft(null);await load();window.dispatchEvent(new Event('ideac:market'));notify(action==='creative-refresh'?'已请求云端刷新，重复请求会合并':'已更新');}
  catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 }
 function configure(next=mode,level=sensitivity,updates=edits){
  return run('creative-watch',{ideaId:idea.id,mode:next,sensitivity:level,revision:draft?revision.current:watch?.revision??0,edits:updates});
 }
 if(!user)return null;
 return <div className="watch-panel">
  {(profile||Object.keys(edits).length>0)&&<div className="watch-profile">
   <header><strong>创意档案</strong>{!draft&&<button type="button" disabled={disabled} onClick={()=>{revision.current=watch?.revision??0;setDraft({...edits});}}>编辑档案</button>}</header>
   {draft?<><div className="watch-fields">{(Object.keys(fields) as Field[]).map(key=><label key={key}>{fields[key]}<textarea aria-label={fields[key]} rows={2} maxLength={900} value={draft[key]??profile?.[key]??''} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}</div>
   <div className="creative-inline-actions"><button type="button" onClick={()=>setDraft(null)}>取消</button><button type="button" disabled={disabled} onClick={()=>void configure(mode,sensitivity,draft)}>保存档案</button></div></>:<>
   {value('title')&&<h4>{value('title')}</h4>}{value('summary')&&value('summary')!==value('title')&&<p>{value('summary')}</p>}
   <details><summary>需求、条件与下一步</summary>
    {(Object.keys(fields) as Field[]).filter(k=>value(k)).map(k=><p key={k}><small>{fields[k]} · {edits[k]!==undefined?'你已修改':profile?.explicit?.includes(k)&&original.includes(value(k))?'原文摘录':'AI 推测'}</small><br/>{value(k)}</p>)}
    {related.length>0&&<p>相关想法 · {related.join('、')}</p>}
   </details></>}
  </div>}
  {!enabled?(profile&&<small>档案编辑与市场追踪等待云端启用。</small>):<>
   {alert&&<article className="market-alert"><strong>最新变化 · {alert.potential.state}</strong>{alert.events.map(e=><p key={e.key}>{e.reason} <a target="_blank" rel="noopener noreferrer" href={e.source}>依据 ↗</a></p>)}<button type="button" disabled={disabled} onClick={()=>void run('creative-read',{id:alert.id})}>标记已读</button></article>}
   <header><strong><Activity size={16}/> 市场追踪</strong><small>{active?'已开启':mode==='paused'?'已暂停':'未开启'}</small></header>
   {plan?.indicators?.length?<details><summary>建议追踪 {plan.indicators.length} 项</summary>{plan.indicators.map((i,n)=><p key={n}>{i.name} · {i.region} · {i.keyword}<br/><small>建议每 {i.hours} 小时检查</small></p>)}</details>:null}
   {active&&<small>上次检查 {date(watch?.last_checked)}<br/>下次预计 {watch?.requested?'等待后台处理':watch?.due_at&&Date.parse(watch.due_at)<=Date.now()?'已到期，等待云端执行':date(watch?.due_at)}</small>}
   {error&&<p role="status">{error} <button type="button" onClick={()=>void load()}>重新读取</button></p>}
   {active&&watch?.error&&<p className="creative-error">{watch.error} {watch.due_at?'稍后自动重试。':'请手动刷新。'}</p>}
   {series.size>0&&<div className="watch-grid">{[...series].map(([key,points])=><Metric key={key} points={points}/>)}</div>}
   {latest?.missing.map((v,i)=><small key={i}>{v}</small>)}
   {latest&&<><p><strong>{latest.potential.state}</strong> · {latest.potential.reason}</p>
    {latest.potential.sources.map(url=><a key={url} href={url} target="_blank" rel="noopener noreferrer">判断依据 · {new URL(url).hostname} ↗</a>)}
    {latest.interpretation&&<p className="watch-analysis">AI 推测 · {latest.interpretation}</p>}</>}
   {!active&&plan&&<small>云端会定期用关键词查询公开资料。</small>}
   <div className="creative-inline-actions">
    {!active?<button type="button" disabled={disabled||!plan||!!draft} onClick={()=>void configure('active')}>{mode==='paused'?'恢复追踪':'开启追踪'}</button>:<>
    <button type="button" disabled={disabled||watch?.requested} onClick={()=>void run('creative-refresh',{ideaId:idea.id})}><RefreshCw size={13}/>立即刷新</button>
    <button type="button" disabled={disabled||!!draft} onClick={()=>void configure('paused')}>暂停</button></>}
    {mode!=='off'&&<button type="button" disabled={disabled||!!draft} onClick={()=>void configure('off')}>关闭追踪</button>}
    {active&&<select aria-label="提醒灵敏度" disabled={disabled||!!draft} value={sensitivity} onChange={e=>void configure(mode,e.target.value as typeof sensitivity)}><option value="normal">标准提醒</option><option value="high">更灵敏</option><option value="low">少打扰</option></select>}
   </div>
   {!plan&&<small>完成研究后可开启追踪。</small>}
   {history.length>0&&<details><summary>追踪历史 · {history.length}</summary>{history.map(r=><details key={r.id}><summary>{date(r.created_at)} · {r.observed.potential.state}</summary><p>{r.observed.potential.reason}</p>{r.observed.points.map(p=><p key={p.key}><a href={p.source} target="_blank" rel="noopener noreferrer">{p.name} · {p.value} {p.unit} ↗</a></p>)}{r.observed.interpretation&&<p>{r.observed.interpretation}</p>}</details>)}{more&&<button type="button" onClick={()=>void load(history.at(-1)?.created_at)}>更早记录</button>}</details>}
  </>}
 </div>;
}
