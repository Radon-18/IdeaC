import {CaptureTags} from '../mobile/CaptureTags';
import {MarkerBadge} from './IdeaMarker';
import {ideaMarker} from '../data/idea-marker';
import {useEffect,useState} from 'react';
import {Plus,Search,ArrowUpRight,ListChecks,SlidersHorizontal} from 'lucide-react';
import {useStore} from '../state';
import {ofKind,type RecordEnvelope} from '../domain';
import {PROJECT_PAGE_ID,readProject,setProjectTask} from '../data/project-progress';
import {captureText,mergeTags} from '../mobile/capture-text';
import {readTextDraft,storeTextDraft} from '../mobile/session-draft';
import {nextPosition} from '../space/model';
import {AutoTextarea} from '../mobile/AutoTextarea';
import './minimal-home.css';
export function MinimalHome({progress=false,onOpen,onProject,onCreated,onManage}:{progress?:boolean;onOpen:(id:string)=>void;onProject:(id:string)=>void;onCreated:(idea:RecordEnvelope<'idea'>)=>void;onManage:()=>void}){
 const {db,records,save,run}=useStore(),key=`ideac:capture:${db.name}`;
 const [text,setText]=useState(()=>readTextDraft(key,60000)),[query,setQuery]=useState(''),[saving,setSaving]=useState(false),[busy,setBusy]=useState<string|null>(null),[saved,setSaved]=useState<string|null>(null);
 const [tags,setTags]=useState(()=>mergeTags([],readTextDraft(`${key}:tags`,3000))),[tagText,setTagText]=useState('');
 useEffect(()=>{storeTextDraft(`${key}:tags`,[...tags,tagText].filter(Boolean).join(',')||null);},[key,tags,tagText]);
 const [pendingTask,setPendingTask]=useState<{recordId:string;taskId:string;done:boolean}|null>(null);
 useEffect(()=>{if(pendingTask){const record=ofKind(records,'idea').find(r=>r.id===pendingTask.recordId);if(readProject(record?.payload.notes).tasks.some(t=>t.id===pendingTask.taskId&&t.done===pendingTask.done))setPendingTask(null);}},[records,pendingTask]);
 useEffect(()=>{storeTextDraft(key,text||null);},[key,text]);
 const ideas=ofKind(records,'idea').filter(r=>!r.deleted&&r.payload.status!=='abandoned').sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 const projects=ideas.filter(r=>ideaMarker(r.payload)!=='ordinary'&&(ideaMarker(r.payload)==='tracking'||r.payload.notes?.some(p=>p.id===PROJECT_PAGE_ID)));
 const list=(progress?projects:ideas).filter(r=>`${r.payload.title} ${r.payload.body} ${r.payload.tags.join(' ')} ${(r.payload.notes??[]).flatMap(p=>p.blocks.flatMap(b=>b.type==='text'?[b.text]:[b.caption])).join(' ')}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 async function capture(){
  if(!text.trim()||saving)return;setSaving(true);
  await run(async()=>{const record=await save('idea',{...captureText(text),tags:mergeTags(tags,tagText),category:'未分类',status:'new',position:nextPosition(ideas.length),watch:false});setText(current=>current===text?'':current);setTags([]);setTagText('');storeTextDraft(key,null);storeTextDraft(`${key}:tags`,null);onCreated(record);});setSaving(false);
 }
 async function toggleTask(record:RecordEnvelope<'idea'>,task:{id:string;text:string},done:boolean){
  if(busy)return;setBusy(record.id);setSaved(null);setPendingTask({recordId:record.id,taskId:task.id,done});let succeeded=false;
  await run(async()=>{await save('idea',{...record.payload,notes:setProjectTask(record.payload.notes??[],task.id,task.text,done)},record.id,false,record.version,{insightDelayMs:6000});succeeded=true;setSaved(record.id);});if(!succeeded)setPendingTask(null);setBusy(null);
 }
 return <section className="minimal-workspace" aria-label={progress?'项目工作区':'想法工作区'}>
  <div className="minimal-heading"><div><h1>{progress?'项目进度':'我的想法'}</h1>{(progress?projects:ideas).length>0&&<span className="list-count">{list.length}</span>}</div><button className="text-button" aria-label="筛选与整理想法" onClick={onManage}><SlidersHorizontal size={18}/></button></div>
  {!progress&&<form className="minimal-capture" onSubmit={e=>{e.preventDefault();void capture();}}><div className="minimal-capture-fields"><AutoTextarea aria-label="快速记录" placeholder="记下一个想法…" maxLength={60000} value={text} onChange={e=>{setText(e.target.value);storeTextDraft(key,e.target.value||null);}}/><CaptureTags tags={tags} text={tagText} onText={setTagText} onChange={setTags} suggestions={ideas.flatMap(r=>r.payload.tags)}/></div><button aria-label="收下这个想法" disabled={saving||!text.trim()} type="submit"><Plus size={20}/></button></form>}
  {!!(progress?projects:ideas).length&&<label className="minimal-search"><Search size={17}/><input aria-label="搜索想法" placeholder={progress?'搜索项目…':'搜索想法…'} value={query} onChange={e=>setQuery(e.target.value)}/></label>}
  {!list.length&&(query||progress)&&<p className="minimal-empty">{query?'没有匹配的结果':progress?'将想法标为「跟进中」后在这里查看。' :null}</p>}
  <div className={progress?'minimal-projects':'minimal-ideas'}>{list.map(record=>{
   const project=readProject(record.payload.notes);if(pendingTask?.recordId===record.id)project.tasks=project.tasks.map(t=>t.id===pendingTask.taskId?{...t,done:pendingTask.done}:t);const done=project.tasks.filter(t=>t.done).length;
   if(!progress)return <article className="minimal-idea-row" key={record.id}><button aria-label={record.payload.title} onClick={()=>onOpen(record.id)}><span className="idea-row-content"><b>{record.payload.title}</b>
    {!!(project.tasks.length||record.payload.tags.length)&&<small>{[project.tasks.length?`${done} / ${project.tasks.length} 项已完成`:'',...record.payload.tags.slice(0,2)].filter(Boolean).join(' · ')}</small>}
   </span><MarkerBadge idea={record.payload}/></button></article>;
   return <article className="minimal-project" key={record.id}><header><button aria-label={`跟进：${record.payload.title}`} onClick={()=>onProject(record.id)}><ListChecks size={17}/><b>{record.payload.title}</b><ArrowUpRight size={16}/></button><small><MarkerBadge idea={record.payload}/>{project.tasks.length?` · ${done} / ${project.tasks.length} 项已完成`:''}</small></header>
    {project.goal&&<p className="minimal-goal">{project.goal}</p>}{project.next&&<p className="minimal-next"><span>下一步</span>{project.next}</p>}
    {!!project.tasks.length&&<progress aria-label={`${record.payload.title}完成进度`} max={project.tasks.length} value={done}/>}
    {project.tasks.slice(0,3).map(task=><label className={`minimal-task ${task.done?'is-done':''}`} key={task.id}><input type="checkbox" checked={task.done} disabled={!!busy} aria-label={task.text||'未命名待办'} onChange={e=>void toggleTask(record,task,e.target.checked)}/><span>{task.text||'未命名待办'}</span></label>)}
    {project.progress&&<details className="minimal-log"><summary>最近进展</summary><p>{project.progress}</p></details>}
    <footer>{saved===record.id?<span role="status">进度已保存</span>:<span>{busy===record.id?'正在保存…':project.tasks.length>3?`另有 ${project.tasks.length-3} 项待办`:''}</span>}<button className="text-button" onClick={()=>onProject(record.id)}>继续跟进<ArrowUpRight size={14}/></button></footer>
   </article>;
  })}</div>
 </section>;
}
