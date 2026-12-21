import type {RecordEnvelope} from '../domain';
import {ideaFingerprint,ideaMeaning} from '../../supabase/functions/_shared/insight';
import type {LocalDB,InsightJob} from './database';
export async function queueInsight(db:LocalDB,before:RecordEnvelope<'idea'>|undefined,after:RecordEnvelope<'idea'>,notBefore=Date.now()){
 if(before&&!after.deleted&&ideaMeaning(before.payload)===ideaMeaning(after.payload))return;
 const fingerprint=await ideaFingerprint(after.payload);
 await db.transaction('rw',db.insights,db.records,async()=>{
  const current=await db.records.get(after.id);
  if(!current||current.kind!=='idea'||current.deleted!==after.deleted||ideaMeaning(current.payload as RecordEnvelope<'idea'>['payload'])!==ideaMeaning(after.payload))return;
  if(after.deleted||after.payload.status==='abandoned'){await db.insights.delete(after.id);return;}
  const old=await db.insights.get(after.id);if(old?.fingerprint===fingerprint&&old.state!=='failed')return;
  await db.insights.put({ideaId:after.id,fingerprint,state:'pending',notBefore});
 });
}
export function claimInsight(db:LocalDB,now=Date.now()){
 return db.transaction('rw',db.insights,async()=>{
  const job=(await db.insights.where('state').equals('pending').toArray()).filter(j=>j.notBefore<=now).sort((a,b)=>a.notBefore-b.notBefore)[0];
  if(!job)return;const claimed:InsightJob={...job,state:'running',startedAt:now,token:crypto.randomUUID(),error:undefined};await db.insights.put(claimed);return claimed;
 });
}
export async function finishInsight(db:LocalDB,job:InsightJob,state:'done'|'failed',error?:string,messageId?:string){
 await db.transaction('rw',db.insights,async()=>{const current=await db.insights.get(job.ideaId);if(current?.fingerprint===job.fingerprint&&current.token===job.token)await db.insights.update(job.ideaId,{state,error,messageId});});
}
