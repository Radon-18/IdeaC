import {useFloatingPosition} from './useFloatingPosition';
import {useSavedInsight} from './IdeaInsight';
import {presentAIText} from '../../supabase/functions/_shared/ai-presentation';
import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,MessageCircle,Sparkles,X} from 'lucide-react';
import {useStore} from '../state';
import {ofKind,type RecordEnvelope} from '../domain';
import {retrieveIdeas} from '../../supabase/functions/_shared/research';
import type {AssistantTab} from './IdeaAssistant';

/** Automatic results are shared with the editor; the orb never makes a second paid request. */
export function AssistantOrb({entryKey,created,hidden,onAssistant,onOpen,onSettings}:{entryKey:string;created:RecordEnvelope<'idea'>|null;hidden:boolean;onAssistant:(id:string|null,tab:AssistantTab)=>void;onOpen:(id:string)=>void;onSettings:()=>void}){
 const store=useStore(),floating=useFloatingPosition('assistant');
 const [expanded,setExpanded]=useState(false);
 const handled=useRef<string|null>(null);
 const ideas=ofKind(store.records,'idea').filter(r=>!r.deleted&&r.payload.status!=='abandoned').sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 const idea=ideas.find(r=>r.id===created?.id)??ideas[0];
 useEffect(()=>{
  if(!idea||!['home','library'].includes(entryKey))return;
  const hintKey=`${entryKey}:${idea.id}:${created?.id??'entry'}`;
  if(handled.current===hintKey)return;
  handled.current=hintKey;setExpanded(true);
 },[entryKey,idea?.id,created?.id]);
 const matches=idea?retrieveIdeas(ofKind(store.records,'idea').filter(r=>r.id!==idea.id),`${idea.payload.title} ${idea.payload.tags.join(' ')}`,2):[];
 const shared=idea?ideas.filter(r=>r.id!==idea.id&&r.payload.tags.some(t=>idea.payload.tags.some(x=>x.trim().toLocaleLowerCase()===t.trim().toLocaleLowerCase()))).slice(0,2):[];
 const clues=shared.length?shared:matches;
 const answer=useSavedInsight(idea);const answerText=answer?presentAIText(answer.payload.content,ideas.map(r=>({id:r.id,title:r.payload.title}))):'';
 const showing=expanded&&!!idea&&(!!answerText||clues.length>0);
 useEffect(()=>{
  if(hidden||!showing)return;
  const dismiss=(e:Event)=>{e.preventDefault();setExpanded(false);};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setExpanded(false);};
  const outside=(e:PointerEvent)=>{if(!(e.target as Element).closest('.assistant-companion,.space-capture'))setExpanded(false);};
  window.addEventListener('ideac:dismiss',dismiss);
  window.addEventListener('keydown',key);
  document.addEventListener('pointerdown',outside,true);
  return()=>{
   window.removeEventListener('ideac:dismiss',dismiss);
   window.removeEventListener('keydown',key);
   document.removeEventListener('pointerdown',outside,true);
  };
 },[showing,hidden]);
 useEffect(()=>{if(hidden||!showing)return;const timer=setTimeout(()=>{if(!document.querySelector('.orb-hint:focus-within,.orb-hint:hover'))setExpanded(false);},8000);return()=>clearTimeout(timer);},[hidden,showing,answer?.id,idea?.id]);
 return <aside ref={floating.ref} style={floating.style} className={`assistant-companion movable-control ${showing?'is-expanded':''}`} aria-label="灵感助手" hidden={hidden}>
  <button {...floating.handle} title="拖动调整位置" className="assistant-orb" aria-label="AI 灵感助手" aria-expanded={showing} aria-controls={showing?'orb-hint':undefined} onClick={()=>{setExpanded(false);onAssistant(idea?.id??null,'discuss');}}><span className="orb-core" aria-hidden="true"/><Sparkles size={19}/></button>
  {showing&&<section id="orb-hint" className="orb-hint is-brief" role="region" aria-label="灵感提示">
   <div className="orb-hint-heading"><span>{answerText?'给你一个建议':shared.length?'相同标签':'相关想法'}</span><button aria-label="收起灵感提示" onClick={()=>setExpanded(false)}><X size={15}/></button></div>
   <h2>{idea.payload.title}</h2>
   <div className="orb-hint-content" aria-live="polite">
    {answer&&answerText?<><p>{answerText.slice(0,100)+(answerText.length>100?'…':'')}</p>{answer.payload.citations.map(id=><button className="orb-clue" key={id} onClick={()=>onOpen(id)}>{ofKind(store.records,'idea').find(r=>r.id===id)?.payload.title??'历史想法'}<ArrowUpRight size={13}/></button>)}</>:<>{clues.map(r=><button className="orb-clue" key={r.id} onClick={()=>onOpen(r.id)}>{r.payload.title}<ArrowUpRight size={13}/></button>)}</>}

   </div>
   <div className="orb-actions"><button onClick={()=>{setExpanded(false);onAssistant(idea.id,'discuss');}}><MessageCircle size={15}/>继续讨论</button></div>
   {store.settings.saveAnalysis===false&&<button className="orb-preference" onClick={onSettings}>开启自动建议</button>}
  </section>}
 </aside>;
}
