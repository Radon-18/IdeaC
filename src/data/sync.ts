import { type SyncTransport, errorMessage } from '../domain';
import { type LocalDB } from './database';

export class SyncEngine {
 private running:Promise<void>|null=null;
 private rerun=false;
 private forceNext=false;
 error:string|null=null;
 constructor(readonly db:LocalDB,private transport:SyncTransport){}
 sync(force=false):Promise<void>{
  this.forceNext||=force;
  if(this.running){this.rerun=true;return this.running;}
  const run=async()=>{do{this.rerun=false;const forced=this.forceNext;this.forceNext=false;await this.pass(forced);}while(this.rerun);};
  this.running=(async()=>{if(globalThis.navigator?.locks)await navigator.locks.request(`idealab-sync-${this.db.account}`,run);else await run();})().finally(()=>{this.running=null;});
  return this.running;
 }
 private async pass(force:boolean){
   let uploaded=0,received=0,pulled=false;
   this.error=null;
   try {
    // Insertion order matters for operations queued within the same millisecond.
    const operations=(await this.db.outbox.toArray()).sort((a,b)=>a.baseVersion-b.baseVersion||a.createdAt.localeCompare(b.createdAt));
    const blocked=new Set((await this.db.conflicts.toArray()).map(c=>c.id));
    for(const op of operations){
     if(blocked.has(op.id))continue;
     if(!force&&op.nextAttemptAt>Date.now()){blocked.add(op.id);this.error??=op.error??null;continue;}
     try {
      const result=await this.transport.push(op);
      await this.db.transaction('rw',this.db.records,this.db.outbox,this.db.conflicts,async()=>{
       if(result.status==='conflict'){
        await this.db.conflicts.put({id:op.id,remote:result.record,detectedAt:new Date().toISOString()});blocked.add(op.id);
       }else{
        await this.db.outbox.delete(op.opId);
        if(!(await this.db.outbox.where('id').equals(op.id).count())){
         const local=await this.db.records.get(op.id);
         if(!local||local.version<=result.record.version)await this.db.records.put(result.record);
        }
       }
      });
      if(result.status==='applied')uploaded++;
     }catch(error){
      this.error=errorMessage(error);blocked.add(op.id);
      await this.db.outbox.update(op.opId,{attempts:op.attempts+1,error:this.error,nextAttemptAt:Date.now()+Math.min(300000,1000*2**Math.min(op.attempts,8))+Math.random()*1000});
     }
    }
    // Full paginated reconciliation from server, not a timestamp watermark (commit-order safe).
    const remote=await this.transport.pull();
    await this.db.transaction('rw',this.db.records,this.db.outbox,this.db.conflicts,async()=>{
     const pending=new Set([...(await this.db.outbox.toArray()).map(o=>o.id),...(await this.db.conflicts.toArray()).map(c=>c.id)]);
     for(const record of remote){
      if(pending.has(record.id))continue;
      const current=await this.db.records.get(record.id);
      if(!current||record.version>current.version){await this.db.records.put(record);received++;}
     }
    });
    pulled=true;
   }catch(error){this.error=errorMessage(error);}
   await this.db.transaction('rw',this.db.outbox,this.db.conflicts,this.db.syncMeta,async()=>{
    const pending=await this.db.outbox.count(),conflicts=await this.db.conflicts.count(),previous=await this.db.syncMeta.get('state'),now=new Date().toISOString();
    await this.db.syncMeta.put({key:'state',pending,conflicts,error:this.error,lastAttemptAt:now,lastPullAt:pulled?now:previous?.lastPullAt??null,lastSuccessAt:pulled&&!pending&&!conflicts&&!this.error?now:previous?.lastSuccessAt??null,uploaded,received});
   });
 }
}
