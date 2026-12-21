import { z } from 'zod';
import { envelopeSchema, type RecordEnvelope } from '../domain';
import { type LocalDB, saveRecord } from './database';
const schema=z.object({format:z.literal('idealab'),version:z.literal(1),exportedAt:z.iso.datetime(),records:z.array(envelopeSchema).max(100000),history:z.array(z.object({key:z.string(),record:envelopeSchema,at:z.iso.datetime()})).optional()});
export async function exportBackup(db:LocalDB){return db.transaction('r',db.records,db.history,db.conflicts,db.outbox,async()=>{
 const exportedAt=new Date().toISOString(),history=await db.history.toArray();
 // A backup must preserve both branches even before the owner resolves a conflict.
 for(const conflict of await db.conflicts.toArray())history.push({key:`conflict-remote-${conflict.id}`,record:conflict.remote,at:exportedAt});
 return {format:'idealab' as const,version:1 as const,exportedAt,records:await db.records.toArray(),history,outbox:await db.outbox.toArray(),conflicts:await db.conflicts.toArray()};
});}
export function parseBackup(text:string){
 if(text.length>50_000_000)throw new Error('备份超过 50 MB，请拆分导入');
 const backup=schema.parse(JSON.parse(text));const ids=new Set<string>();for(const r of backup.records){if(ids.has(r.id))throw new Error('备份包含重复 ID');ids.add(r.id);}
 return backup;
}
function canonical(value:unknown):string{
 if(Array.isArray(value))return `[${value.map(canonical).join(',')}]`;
 if(value!==null&&typeof value==='object')return `{${Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
 return JSON.stringify(value);
}
export async function previewBackup(db:LocalDB,text:string){
 const backup=parseBackup(text),summary={total:backup.records.length,newRecords:0,identical:0,different:0,deleted:backup.records.filter(r=>r.deleted).length,history:backup.history?.length??0};
 await db.transaction('r',db.records,async()=>{for(const r of backup.records){const old=await db.records.get(r.id);if(!old)summary.newRecords++;else if(old.kind===r.kind&&old.deleted===r.deleted&&canonical(old.payload)===canonical(r.payload))summary.identical++;else summary.different++;}});
 return summary;
}
export async function restoreBackup(db:LocalDB,text:string){
 const backup=parseBackup(text);
 await db.transaction('rw',db.records,db.outbox,db.history,db.conflicts,async()=>{
  for(const item of backup.records){
   const record=item as RecordEnvelope;const existing=await db.records.get(record.id);
   if(existing)throw new Error('备份包含已存在的记录。请导入到空白资料库，避免覆盖当前版本。');
   await saveRecord(db,record.kind,record.payload,record.id,record.deleted);
  }
  for(const h of backup.history??[])await db.history.put({key:`restored-${crypto.randomUUID()}`,record:h.record as RecordEnvelope,at:h.at});
 });return backup.records.length;
}
