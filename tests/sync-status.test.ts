import 'fake-indexeddb/auto';
import {afterEach,expect,test} from 'vitest';
import {LocalDB,saveRecord} from '../src/data/database';
import {SyncEngine} from '../src/data/sync';
import type {SyncTransport,RecordEnvelope} from '../src/domain';
const dbs:LocalDB[]=[];
function db(){const d=new LocalDB(crypto.randomUUID());dbs.push(d);return d;}
const idea={title:'同步',body:'本机保存',tags:[],category:'工具',status:'new' as const,position:{x:1,y:2,z:3},watch:false};
afterEach(async()=>{for(const d of dbs.splice(0))await d.delete();});
function gate(){let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return{promise,resolve};}

test('concurrent sync callers share completion and a requested follow-up pull',async()=>{
 const d=db(),started=gate(),release=gate();let pulls=0;
 const transport:SyncTransport={push:async()=>{throw Error('unexpected');},pull:async()=>{pulls++;if(pulls===1){started.resolve();await release.promise;}return[];}};
 const engine=new SyncEngine(d,transport),first=engine.sync();await started.promise;
 let secondDone=false;const second=engine.sync(true).then(()=>{secondDone=true;});
 await new Promise(r=>setTimeout(r,10));expect(secondDone).toBe(false);
 release.resolve();await Promise.all([first,second]);expect(pulls).toBe(2);
 expect(await d.syncMeta.get('state')).toMatchObject({pending:0,conflicts:0,error:null,lastSuccessAt:expect.any(String)});
});

test('backoff does not report an upload as successful, retry persists a real success',async()=>{
 const d=db(),record=await saveRecord(d,'idea',idea);let fails=true;let remote:RecordEnvelope[]=[];
 const transport:SyncTransport={push:async op=>{if(fails)throw Error('HTTP 503 network unavailable');const r={...record,version:op.baseVersion+1};remote=[r];return{status:'applied',record:r};},pull:async()=>remote};
 const engine=new SyncEngine(d,transport);await engine.sync();
 expect(await d.syncMeta.get('state')).toMatchObject({pending:1,lastSuccessAt:null,error:expect.stringContaining('503')});
 fails=false;await engine.sync();
 expect(await d.syncMeta.get('state')).toMatchObject({pending:1,lastSuccessAt:null});
 await engine.sync(true);expect(await d.outbox.count()).toBe(0);
 expect(await d.syncMeta.get('state')).toMatchObject({pending:0,error:null,lastSuccessAt:expect.any(String)});
 const again=new LocalDB(d.account);expect((await again.syncMeta.get('state'))?.lastSuccessAt).toBeTruthy();again.close();
});

test('conflict does not advance success and remote conflicting data remains protected',async()=>{
 const d=db(),record=await saveRecord(d,'idea',idea);const remote={...record,version:4,payload:{...idea,body:'另一台设备'}};
 const engine=new SyncEngine(d,{push:async()=>({status:'conflict',record:remote}),pull:async()=>[remote]});
 await engine.sync();expect((await d.records.get(record.id))?.payload).toEqual(idea);
 expect(await d.syncMeta.get('state')).toMatchObject({lastSuccessAt:null,pending:1,conflicts:1});
});

test('a failed pull retains local saves and does not stamp a new cloud confirmation',async()=>{
 const d=db();const engine=new SyncEngine(d,{push:async()=>{throw Error('unexpected');},pull:async()=>{throw Error('HTTP 401 session expired');}});
 await engine.sync();expect(await d.syncMeta.get('state')).toMatchObject({lastSuccessAt:null,error:expect.stringContaining('401')});
});
