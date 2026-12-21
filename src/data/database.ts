import Dexie, { type EntityTable } from 'dexie';
import { payloadSchemas, type Conflict, type Kind, type Operation, type Payloads, type RecordEnvelope } from '../domain';
import type {ResearchSnapshot,ResearchEvidence} from '../../supabase/functions/_shared/creative-research-contract';
export type ResearchCache={ideaId:string;jobs:ResearchSnapshot[];favorites:{url:string;source:ResearchEvidence}[];checkedAt:string};

export type SyncSnapshot={key:'state';lastSuccessAt:string|null;lastPullAt:string|null;lastAttemptAt:string;error:string|null;pending:number;conflicts:number;uploaded:number;received:number};
export type InsightJob={ideaId:string;fingerprint:string;state:'pending'|'running'|'done'|'failed';notBefore:number;startedAt?:number;token?:string;messageId?:string;error?:string};
export class LocalDB extends Dexie {
 research!:EntityTable<ResearchCache,'ideaId'>;
 insights!:EntityTable<InsightJob,'ideaId'>;
 records!:EntityTable<RecordEnvelope,'id'>;
 outbox!:EntityTable<Operation,'opId'>;
 conflicts!:EntityTable<Conflict,'id'>;
 history!:EntityTable<{key:string;record:RecordEnvelope;at:string},'key'>;
 requests!:EntityTable<{id:string;action:string;data:Record<string,unknown>;state:'running'|'done'|'failed';createdAt:string;error?:string},'id'>;
 syncMeta!:EntityTable<SyncSnapshot,'key'>;
 constructor(readonly account:string){super(`idealab-v1-${account}`);this.version(1).stores({records:'id,kind,updatedAt',outbox:'opId,id,createdAt,nextAttemptAt',conflicts:'id',history:'key,record.id,at'});this.version(2).stores({requests:'id,state,createdAt'});this.version(3).stores({syncMeta:'key'});this.version(4).stores({insights:'ideaId,state,notBefore'});this.version(5).stores({research:'ideaId,checkedAt'});}
}

export async function saveRecord<K extends Kind>(db:LocalDB,kind:K,payload:Payloads[K],id:string=crypto.randomUUID(),deleted=false,expectedVersion?:number):Promise<RecordEnvelope<K>>{
 const clean=payloadSchemas[kind].parse(payload) as Payloads[K];
 return db.transaction('rw',db.records,db.outbox,db.history,db.conflicts,async()=>{
  if(await db.conflicts.get(id))throw new Error('请先处理此记录的同步冲突，双方内容均已保留。');
  const old=await db.records.get(id);if(old && old.kind!==kind)throw new Error('记录类型不能改变');
  if(expectedVersion!==undefined&&(old?.version??0)!==expectedVersion)throw new Error('此记录已有新版本，请比较最新内容后再确认保存。编辑框中的草稿仍然保留。');
  const now=new Date().toISOString();
  const record:RecordEnvelope<K>={id,kind,payload:clean,version:(old?.version??0)+1,deleted,createdAt:old?.createdAt??now,updatedAt:now};
  const op:Operation={opId:crypto.randomUUID(),id,kind,payload:clean,baseVersion:old?.version??0,deleted,createdAt:now,attempts:0,nextAttemptAt:0};
  await db.records.put(record);await db.outbox.add(op);await db.history.add({key:op.opId,record,at:now});return record;
 });
}

export async function resolveConflict(db:LocalDB,id:string,choice:'local'|'remote'){
 await db.transaction('rw',db.records,db.outbox,db.conflicts,db.history,async()=>{
  const conflict=await db.conflicts.get(id),local=await db.records.get(id);if(!conflict||!local)throw new Error('冲突记录不存在');
  // Preserve the discarded branch in local history; no draft is silently destroyed.
  await db.history.add({key:crypto.randomUUID(),record:local,at:new Date().toISOString()});
  await db.outbox.where('id').equals(id).delete();await db.conflicts.delete(id);await db.records.put(conflict.remote);
  if(choice==='local')await saveRecord(db,local.kind,local.payload,id,local.deleted);
 });
}
