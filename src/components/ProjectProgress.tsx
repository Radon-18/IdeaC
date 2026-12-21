import {useEffect,useRef,useState} from 'react';
import {ListChecks,ChevronDown,Plus,Trash2,Undo2} from 'lucide-react';
import {readProject,setProjectField,setProjectTask,type ProjectField} from '../data/project-progress';
import {errorMessage,type Idea} from '../domain';
import {AutoTextarea} from '../mobile/AutoTextarea';
import './project-progress.css';
type Pages=NonNullable<Idea['notes']>;
export function ProjectProgress({notes,onChange,open,onToggle}:{notes:Pages;onChange:(notes:Pages)=>void;open:boolean;onToggle:(value:boolean)=>void}){
 const ref=useRef<HTMLDetailsElement>(null),[error,setError]=useState(''),[removed,setRemoved]=useState<{id:string;text:string;done:boolean}|null>(null);
 const project=readProject(notes),done=project.tasks.filter(t=>t.done).length;
 useEffect(()=>{if(open)ref.current?.scrollIntoView({block:'start',behavior:'smooth'});},[open]);
 function change(work:()=>Pages){try{onChange(work());setError('');}catch(e){setError(errorMessage(e));}}
 function field(key:ProjectField,text:string){change(()=>setProjectField(notes,key,text));}
 return <details className="idea-option-group project-progress" ref={ref} open={open} onToggle={e=>onToggle(e.currentTarget.open)}>
  <summary aria-label="展开项目跟进"><ListChecks size={19}/><span><b>详细跟进</b>{project.tasks.length>0&&<small>{done} / {project.tasks.length} 项已完成</small>}</span><ChevronDown size={18}/></summary>
  <div className="idea-option-content project-content" aria-label="项目跟进内容">
   <label>这次想做到什么<AutoTextarea aria-label="项目目标" maxLength={5000} value={project.goal} placeholder="一个具体、能检验的目标" onChange={e=>field('goal',e.target.value)}/></label>
   <label>接下来做什么<AutoTextarea aria-label="下一步行动" maxLength={5000} value={project.next} placeholder="先做一件小事…" onChange={e=>field('next',e.target.value)}/></label>
   <div className="project-tasks-heading"><b>待办</b><button type="button" className="text-button" disabled={project.tasks.length>=50} onClick={()=>change(()=>setProjectTask(notes,crypto.randomUUID(),'',false))}><Plus size={16}/>添加待办</button></div>
   {!!project.tasks.length&&<progress aria-label="项目完成进度" value={done} max={project.tasks.length}/>}
   <div className="project-tasks">{project.tasks.map(task=><div className={`project-task ${task.done?'is-done':''}`} key={task.id}>
    <input type="checkbox" aria-label={task.text||'未命名待办'} checked={task.done} onChange={e=>change(()=>setProjectTask(notes,task.id,task.text,e.target.checked))}/>
    <input aria-label="待办内容" placeholder="写下一件待办" maxLength={1000} value={task.text} onChange={e=>change(()=>setProjectTask(notes,task.id,e.target.value,task.done))}/>
    <button type="button" className="text-button" aria-label={`删除待办：${task.text||'未命名'}`} onClick={()=>{change(()=>setProjectTask(notes,task.id,null,task.done));setRemoved(task);}}><Trash2 size={15}/></button>
   </div>)}</div>
   {removed&&<button type="button" className="text-button" onClick={()=>{change(()=>setProjectTask(notes,removed.id,removed.text,removed.done));setRemoved(null);}}><Undo2 size={15}/>撤销删除待办</button>}
   <label>可以怎样改进<AutoTextarea aria-label="改进点" maxLength={10000} value={project.improvements} placeholder="发现的问题，想试的改法…" onChange={e=>field('improvements',e.target.value)}/></label>
   <label>进展记录<AutoTextarea aria-label="进展记录" maxLength={59000} value={project.progress} placeholder="做了什么、试出了什么、下次继续什么…" onChange={e=>field('progress',e.target.value)}/></label>
   {error&&<p role="alert" className="error-text">{error}</p>}
  </div>
 </details>;
}
