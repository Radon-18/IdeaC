import 'fake-indexeddb/auto';
import { afterEach, expect, test } from 'vitest';
import { LocalDB, saveRecord, resolveConflict } from '../src/data/database';
import { SyncEngine } from '../src/data/sync';
import { exportBackup, restoreBackup } from '../src/data/backup';
import type { RecordEnvelope, Operation, SyncTransport } from '../src/domain';

const stores:LocalDB[]=[];
function local(){const d=new LocalDB(crypto.randomUUID());stores.push(d);return d;}
const idea={title:'草稿',body:'离线也要保存',tags:[],category:'生活',status:'new' as const,position:{x:0,y:0},watch:false};
// External transport double models CAS; SQL tests separately exercise the real server.
class Remote implements SyncTransport {
 rows=new Map<string,RecordEnvelope>(); receipts=new Map<string,RecordEnvelope>();fail=false;
 async push(o:Operation){if(this.fail)throw new Error('网络中断');if(this.receipts.has(o.opId))return {status:'applied' as const,record:this.receipts.get(o.opId)!};const old=this.rows.get(o.id);if((old?.version??0)!==o.baseVersion)return {status:'conflict' as const,record:old!};const record={id:o.id,kind:o.kind,payload:o.payload,version:o.baseVersion+1,deleted:o.deleted,createdAt:old?.createdAt??new Date().toISOString(),updatedAt:new Date().toISOString()};this.rows.set(o.id,record);this.receipts.set(o.opId,record);return {status:'applied' as const,record};}
 async pull(){return [...this.rows.values()];}
}
afterEach(async()=>{for(const d of stores.splice(0))await d.delete();});
test('offline save persists with queue; failed sync keeps it; retry reaches second device',async()=>{
 const a=local(),b=local(),remote=new Remote();const r=await saveRecord(a,'idea',idea);
 expect((await a.records.get(r.id))?.payload).toEqual(idea); expect(await a.outbox.count()).toBe(1);
 remote.fail=true;await new SyncEngine(a,remote).sync(true);expect(await a.outbox.count()).toBe(1);
 remote.fail=false;await new SyncEngine(a,remote).sync(true);await new SyncEngine(b,remote).sync(true);
 expect((await b.records.get(r.id))?.payload).toEqual(idea);expect(await a.outbox.count()).toBe(0);
});
test('two-device edit retains both versions and requires explicit conflict resolution',async()=>{
 const a=local(),b=local(),remote=new Remote();const r=await saveRecord(a,'idea',idea);const sa=new SyncEngine(a,remote),sb=new SyncEngine(b,remote);
 await sa.sync();await sb.sync();await saveRecord(a,'idea',{...idea,body:'手机'},r.id);await saveRecord(b,'idea',{...idea,body:'iPad'},r.id);
 await sa.sync();await sb.sync();expect(await b.conflicts.count()).toBe(1);expect((await b.records.get(r.id))?.payload).toMatchObject({body:'iPad'});
 await resolveConflict(b,r.id,'local');await sb.sync();await sa.sync();expect((await a.records.get(r.id))?.payload).toMatchObject({body:'iPad'});
});
test('acknowledgement of old upload never overwrites a newer local edit',async()=>{
 const a=local(),remote=new Remote();const r=await saveRecord(a,'idea',idea);const push=remote.push.bind(remote);let edited=false;
 remote.push=async o=>{const result=await push(o);if(!edited){edited=true;await saveRecord(a,'idea',{...idea,body:'上传过程中编辑'},r.id);}return result;};
 await new SyncEngine(a,remote).sync(true);expect((await a.records.get(r.id))?.payload).toMatchObject({body:'上传过程中编辑'});
 await new SyncEngine(a,remote).sync(true);expect(remote.rows.get(r.id)?.payload).toMatchObject({body:'上传过程中编辑'});
});
test('lost response retries same operation once and does not create extra server versions',async()=>{
 const a=local(),remote=new Remote();const r=await saveRecord(a,'idea',idea);const push=remote.push.bind(remote);let dropped=false;
 remote.push=async o=>{const result=await push(o);if(!dropped){dropped=true;throw new Error('response lost');}return result;};
 const sync=new SyncEngine(a,remote);await sync.sync(true);expect(await a.outbox.count()).toBe(1);await sync.sync(true);expect(await a.outbox.count()).toBe(0);expect(remote.rows.get(r.id)?.version).toBe(1);
});
test('offline stale edit cannot resurrect a deleted record',async()=>{
 const a=local(),b=local(),remote=new Remote();const r=await saveRecord(a,'idea',idea);const sa=new SyncEngine(a,remote),sb=new SyncEngine(b,remote);await sa.sync();await sb.sync();
 await saveRecord(a,'idea',idea,r.id,true);await saveRecord(b,'idea',{...idea,body:'旧设备'},r.id);await sa.sync();await sb.sync();expect(remote.rows.get(r.id)?.deleted).toBe(true);expect(await b.conflicts.count()).toBe(1);
 await resolveConflict(b,r.id,'remote');expect((await b.records.get(r.id))?.deleted).toBe(true);
});
test('backup validation is atomic; restores real records with new queue not foreign versions',async()=>{
 const a=local(),b=local();await saveRecord(a,'idea',idea);const backup=await exportBackup(a);await restoreBackup(b,JSON.stringify(backup));expect(await b.records.count()).toBe(1);expect(await b.outbox.count()).toBe(1);
 await expect(restoreBackup(b,JSON.stringify({...backup,records:[...backup.records,{id:'bad'}]}))).rejects.toThrow();expect(await b.records.count()).toBe(1);
});
test('account namespaces never expose another account local data',async()=>{const a=local(),b=local();await saveRecord(a,'idea',idea);expect(await b.records.count()).toBe(0);expect(await b.outbox.count()).toBe(0);});
test('an open stale editor cannot silently overwrite a freshly reconciled version',async()=>{const a=local();const r=await saveRecord(a,'idea',idea);await saveRecord(a,'idea',{...idea,body:'另一设备新内容'},r.id);await expect(saveRecord(a,'idea',{...idea,body:'旧编辑框草稿'},r.id,false,1)).rejects.toThrow('版本');expect((await a.records.get(r.id))?.payload).toMatchObject({body:'另一设备新内容'});});
test('backup preserves the remote side of unresolved conflicts as restorable history',async()=>{
 const a=local(),b=local(),remote=new Remote();const r=await saveRecord(a,'idea',idea);const sa=new SyncEngine(a,remote),sb=new SyncEngine(b,remote);await sa.sync();await sb.sync();
 await saveRecord(a,'idea',{...idea,body:'远端保留分支'},r.id);await saveRecord(b,'idea',{...idea,body:'本机保留分支'},r.id);await sa.sync();await sb.sync();
 const restored=local();await restoreBackup(restored,JSON.stringify(await exportBackup(b)));
 expect((await restored.records.get(r.id))?.payload).toMatchObject({body:'本机保留分支'});
 expect((await restored.history.toArray()).some(h=>(h.record.payload as typeof idea).body==='远端保留分支')).toBe(true);
});
