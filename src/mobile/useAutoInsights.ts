import {useEffect,useRef} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import type {LocalDB} from '../data/database';
import {claimInsight,finishInsight} from '../data/auto-insight';
import {errorMessage} from '../domain';
type Options={db:LocalDB;enabled:boolean;connected:boolean;online:boolean;api:(action:string,data?:Record<string,unknown>)=>Promise<Record<string,unknown>>};
export function useAutoInsights(options:Options){
 const latest=useRef(options);latest.current=options;const busy=useRef(false),wakeLatest=useRef<()=>void>(()=>{});
 const pending=useLiveQuery(()=>options.db.insights.where('state').anyOf('pending','running').count(),[options.db],0);
 useEffect(()=>{
  const {db}=options;let alive=true;
  const tick=async()=>{
   const current=latest.current;
   if(!alive||!pending||busy.current||!current.enabled||!current.connected||!current.online||document.hidden)return;
   busy.current=true;let processed=false;
   try{
    // Interrupted requests require one explicit retry, never a repeated paid loop.
    await db.insights.where('state').equals('running').filter(j=>(j.startedAt??0)<Date.now()-180000).modify({state:'failed',error:'上次建议未完成，请重试。'});
    if(!await db.insights.where('state').equals('pending').count())return;
    const capability=await current.api('status');if(!alive||!latest.current.enabled)return;
    if(!capability.saveInsights||!capability.ai){await db.insights.where('state').equals('pending').modify({state:'failed',error:'自动建议暂不可用，请稍后重试。'});return;}
    const job=await claimInsight(db);if(!job)return;processed=true;
    try{if(!alive||!latest.current.enabled){await finishInsight(db,job,'failed','自动建议已暂停');return;}
     const result=await current.api('insight',{ideaId:job.ideaId,fingerprint:job.fingerprint});
     await finishInsight(db,job,result.status==='disabled'?'failed':'done',result.status==='disabled'?'自动建议已暂停':undefined,typeof result.messageId==='string'?result.messageId:undefined);
    }catch(error){await finishInsight(db,job,'failed',errorMessage(error));}
   }catch{/* Saving the idea never depends on a successful suggestion. */}finally{busy.current=false;if(processed||!alive)queueMicrotask(()=>wakeLatest.current());}
  };
  const wake=()=>{void tick();};wakeLatest.current=wake;const timer=setInterval(wake,5000);wake();window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);
  return()=>{alive=false;wakeLatest.current=()=>{};clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake);};
 },[options.db,options.enabled,options.connected,options.online,pending]);
}
