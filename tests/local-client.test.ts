import 'fake-indexeddb/auto';
import { afterEach,expect,test,vi } from 'vitest';
import { LocalDB } from '../src/data/database';
import { localRequest,recoverLocalRequests } from '../src/local-api';
import { createLocalHandler } from '../server/local-api';
import { FileJournal } from '../server/journal';
import { mkdir,mkdtemp,rm } from 'node:fs/promises';
import { resolve } from 'node:path';
const stores:LocalDB[]=[],directories:string[]=[];
afterEach(async()=>{vi.unstubAllGlobals();for(const db of stores.splice(0))await db.delete();for(const dir of directories.splice(0))await rm(dir,{recursive:true,force:true});});
test('lost local response is recovered from persistent journal without another paid generation',async()=>{
 await mkdir('.cache/tests',{recursive:true});const dir=await mkdtemp(resolve('.cache/tests/journal-'));directories.push(dir);
 const db=new LocalDB(crypto.randomUUID());stores.push(db);let calls=0;
 const env={AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'test-only',ALLOWED_ORIGIN:'http://127.0.0.1:5173'};
 const external:typeof fetch=async()=>{calls++;return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"answer":"恢复后仍保留回答","citations":[]}'}}]}));};
 let handler=createLocalHandler(env,new FileJournal(dir),external),lost=false;
 vi.stubGlobal('fetch',async(_url:unknown,init:RequestInit)=>{const response=await handler(new Request('http://127.0.0.1:8787/api/local',{...init,headers:{...init.headers,Origin:'http://127.0.0.1:5173'}}));if(!lost){lost=true;throw new Error('response lost');}return response;});
 await expect(localRequest(db,'chat',{question:'我的下一步？',ideaId:null,threadId:crypto.randomUUID()})).rejects.toThrow('连接中断');
 expect(await db.requests.where('state').equals('running').count()).toBe(1);
 handler=createLocalHandler(env,new FileJournal(dir),external); // Restarted process, same durable files.
 await recoverLocalRequests(db);await recoverLocalRequests(db);
 expect(calls).toBe(1);expect(await db.requests.where('state').equals('done').count()).toBe(1);
 expect((await db.records.toArray()).map(r=>(r.payload as {content:string}).content)).toEqual(expect.arrayContaining(['我的下一步？','恢复后仍保留回答']));
 expect(await db.records.count()).toBe(2);expect(await db.outbox.count()).toBe(2);
});
test('recovery allows a new request time to reach the server before marking it missing',async()=>{
 const db=new LocalDB(crypto.randomUUID());stores.push(db);const id=crypto.randomUUID();
 await db.requests.put({id,action:'chat',data:{question:'pending'},state:'running',createdAt:new Date().toISOString()});
 vi.stubGlobal('fetch',async()=>new Response('{}',{status:404}));await recoverLocalRequests(db);expect((await db.requests.get(id))?.state).toBe('running');
 await db.requests.update(id,{createdAt:new Date(Date.now()-120000).toISOString()});await recoverLocalRequests(db);expect((await db.requests.get(id))?.state).toBe('failed');
});
