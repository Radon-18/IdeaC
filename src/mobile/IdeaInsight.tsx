import {AgentSources} from '../components/AgentSources';
import {useEffect,useMemo,useState,useRef,type ReactNode} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {Sparkles,ArrowUpRight} from 'lucide-react';
import {useStore} from '../state';
import {ofKind,type RecordEnvelope} from '../domain';
import {ideaFingerprint,ideaMeaning,insightIds} from '../../supabase/functions/_shared/insight';
import {presentAIText} from '../../supabase/functions/_shared/ai-presentation';
import {queueInsight} from '../data/auto-insight';
export function useSavedInsight(idea?:RecordEnvelope<'idea'>){
 const {records}=useStore(),[lookup,setLookup]=useState({key:'',messageId:''});
 const meaning=useMemo(()=>idea?ideaMeaning(idea.payload):'',[idea?.payload]);
 const key=`${idea?.id}:${meaning}`;
 useEffect(()=>{let alive=true;if(idea)void ideaFingerprint(idea.payload).then(fp=>insightIds(idea.id,fp)).then(ids=>{if(alive)setLookup({key,messageId:ids.messageId});});return()=>{alive=false;};},[key]);
 return lookup.key===key?ofKind(records,'message').find(r=>!r.deleted&&r.id===lookup.messageId):undefined;
}
export function IdeaInsight({idea,onRelations,editing=false}:{idea:RecordEnvelope<'idea'>;onRelations:()=>void;editing?:boolean}){
 const {records,db,settings,online,run}=useStore(),answer=useSavedInsight(idea);
 const job=useLiveQuery(()=>db.insights.get(idea.id),[db,idea.id]);
 const refs=ofKind(records,'idea').map(r=>({id:r.id,title:r.payload.title}));
 const stable=useRef<ReactNode>(null);
 const content=!answer&&(!job||job.state==='done'||settings.saveAnalysis===false)?null:<section className="idea-insight" aria-label="想法建议"><h3><Sparkles size={18}/>给你一个建议</h3>{answer?<><p className="preserve-text">{presentAIText(answer.payload.content,refs)}</p>{answer.payload.citations.length>0&&<button className="text-button" onClick={onRelations}>{answer.payload.citations.map(id=>refs.find(r=>r.id===id)?.title??'相关想法').join(' · ')}<ArrowUpRight size={15}/></button>}<AgentSources sources={answer.payload.sources}/></>:job?.state==='failed'?<><p>建议暂未完成，想法已保存。</p><button className="text-button" onClick={()=>void run(()=>queueInsight(db,undefined,idea,0))}>重试建议</button></>:<p className="muted">{online?'正在整理建议…':'联网后给你建议。'}</p>}</section>;
 if(!editing)stable.current=content;
 return stable.current;
}
