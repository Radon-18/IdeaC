import {useEffect,useReducer,useRef,useState} from 'react';
import {IdeaDraft} from '../data/idea-draft';
import type {Idea,RecordEnvelope} from '../domain';
import {readEditDraft,storeEditDraft} from './session-draft';
export function useIdeaDraft(record:RecordEnvelope<'idea'>|undefined,key:string,save:(p:Idea,v:number)=>Promise<RecordEnvelope<'idea'>>,blocked:boolean){
 const [,render]=useReducer(v=>v+1,0),alive=useRef(true),saveRef=useRef(save);saveRef.current=save;
 const [composing,setComposing]=useState(false),stored=useRef(true),session=useRef<IdeaDraft|undefined>(undefined);
 if(record&&!session.current)session.current=new IdeaDraft(record,readEditDraft(key,record)??undefined,(p,v)=>saveRef.current(p,v),()=>{
  const s=session.current;if(s)stored.current=storeEditDraft(key,s.dirty?JSON.stringify({payload:s.payload,version:s.baseVersion}):null);
  if(alive.current)render();
 });
 const s=session.current;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(record)s?.receive(record);},[s,record]);
 useEffect(()=>{if(!s?.dirty||composing||blocked||record?.deleted)return;const timer=setTimeout(()=>void s.flush(),1200);return()=>clearTimeout(timer);},[s,s?.revision,composing,blocked,record?.deleted]);
 useEffect(()=>{
  if(!s||record?.deleted)return;
  const flush=(e:Event)=>{if((e.type==='visibilitychange'&&document.hidden)||(e.type==='ideac:activity'&&(e as CustomEvent).detail===false)||e.type==='pagehide')void s.flush();};
  document.addEventListener('visibilitychange',flush);window.addEventListener('ideac:activity',flush);window.addEventListener('pagehide',flush);
  return()=>{document.removeEventListener('visibilitychange',flush);window.removeEventListener('ideac:activity',flush);window.removeEventListener('pagehide',flush);};
 },[s,record?.deleted]);
 return {session:s,stored:stored.current,setComposing};
}
