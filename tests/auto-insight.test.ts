import 'fake-indexeddb/auto';
import {test,expect,afterEach} from 'vitest';
import {LocalDB,saveRecord} from '../src/data/database';
import {queueInsight,claimInsight,finishInsight} from '../src/data/auto-insight';
import type {Idea} from '../src/domain';
const dbs:LocalDB[]=[];afterEach(async()=>{for(const db of dbs.splice(0))await db.delete();});
const payload:Idea={title:'音乐节拍',body:'一起互动',tags:[],category:'生活',status:'new',position:{x:0,y:0},watch:false};
function db(){const value=new LocalDB(crypto.randomUUID());dbs.push(value);return value;}

test('an explicit save can be analysed immediately without waiting for a debounce timer',async()=>{
 const d=db(),first=await saveRecord(d,'idea',payload);await queueInsight(d,undefined,first);
 const job=await claimInsight(d);expect(job?.ideaId).toBe(first.id);
});
test('local saves persist pending analysis but visual edits and identical content do not requeue',async()=>{
 const d=db(),first=await saveRecord(d,'idea',payload);await queueInsight(d,undefined,first,0);
 const job=await claimInsight(d,10);expect(job?.ideaId).toBe(first.id);await finishInsight(d,job!,'done');
 const visual=await saveRecord(d,'idea',{...payload,position:{x:200,y:0}},first.id);await queueInsight(d,first,visual,0);
 expect(await claimInsight(d,10)).toBeUndefined();expect((await d.insights.get(first.id))?.state).toBe('done');
 const edited=await saveRecord(d,'idea',{...visual.payload,body:'会主动跟着节奏跳动'},first.id);await queueInsight(d,visual,edited,0);expect((await claimInsight(d,10))?.fingerprint).not.toBe(job?.fingerprint);
});
test('only one tab claims a task and an old response cannot complete a newer edit',async()=>{
 const d=db(),first=await saveRecord(d,'idea',payload);await queueInsight(d,undefined,first,0);
 const results=await Promise.all([claimInsight(d,10),claimInsight(d,10)]),job=results.find(Boolean)!;expect(results.filter(Boolean)).toHaveLength(1);
 const edited=await saveRecord(d,'idea',{...payload,body:'换了一个用途'},first.id);await queueInsight(d,first,edited,0);await finishInsight(d,job,'done');expect((await d.insights.get(first.id))?.state).toBe('pending');
});
test('deletion cancels queued work and an explicit failure never retries in a loop',async()=>{
 const d=db(),first=await saveRecord(d,'idea',payload);await queueInsight(d,undefined,first,0);const job=(await claimInsight(d,10))!;
 await finishInsight(d,job,'failed','稍后再试');expect(await claimInsight(d,20)).toBeUndefined();
 const removed=await saveRecord(d,'idea',payload,first.id,true);await queueInsight(d,first,removed,0);expect(await d.insights.get(first.id)).toBeUndefined();
});
