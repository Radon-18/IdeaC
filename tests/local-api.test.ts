import { expect,test } from 'vitest';
import { createLocalHandler,type LocalJournal,type LocalResult } from '../server/local-api';
const origin='http://127.0.0.1:5173';
class Journal implements LocalJournal {results=new Map<string,LocalResult>();calls=0;async available(limit:number){return this.calls<limit;}async get(id:string){return this.results.get(id);}async put(id:string,result:LocalResult){this.results.set(id,result);}async reserve(limit:number){if(this.calls>=limit)return false;this.calls++;return true;}}
const env={AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'private-test-only',DEEPSEEK_MODEL:'test',ALLOWED_ORIGIN:origin};
const request=(body:unknown,source=origin)=>new Request('http://127.0.0.1:8787/api/local',{method:'POST',headers:{Origin:source,'Content-Type':'application/json'},body:JSON.stringify(body)});
test('public products stay separate from saved artifacts and repeated request IDs reuse local results',async()=>{
 const journal=new Journal();let calls=0;const id=crypto.randomUUID(),now=new Date().toISOString();
 const handler=createLocalHandler({...env,TAVILY_API_KEY:'fixture-search'},journal,async(url)=>{calls++;return String(url).includes('tavily')?Response.json({results:[{title:'音乐玩具',url:'https://product.example/app',content:'音乐互动宠物'}]}):Response.json({choices:[{message:{content:JSON.stringify({items:[{sourceId:'s1',evidence:'音乐互动宠物',similarity:'都是音乐互动宠物。'}]})}}]});});
 const body={action:'public-products',requestId:crypto.randomUUID(),ideaId:id,query:'音乐节拍',consent:true,records:[{id,kind:'idea',version:1,deleted:false,createdAt:now,updatedAt:now,payload:{title:'音乐节拍',body:'随音乐互动',tags:[],category:'',status:'new',position:{x:0,y:0},watch:false}}]};
 const result=await (await handler(request(body))).json();expect(result.records).toEqual([]);expect(result.products.items).toHaveLength(1);expect(result.products.items[0].url).toBe('https://product.example/app');expect(await (await handler(request(body))).json()).toEqual(result);expect(calls).toBe(2);expect(journal.calls).toBe(1);
});
test('balance reads no ideas, reserves no model calls, and requires an allowed local origin',async()=>{
 const journal=new Journal();let reads=0;const handler=createLocalHandler(env,journal,async(url)=>{expect(String(url)).toBe('https://api.deepseek.com/user/balance');reads++;return Response.json({is_available:true,balance_infos:[{currency:'CNY',total_balance:'1.79',granted_balance:'0',topped_up_balance:'1.79'}]});});
 const denied=await handler(request({action:'balance'},'https://foreign.invalid'));expect(denied.status).toBe(403);expect(reads).toBe(0);
 const response=await handler(request({action:'balance'}));expect(response.status).toBe(200);expect(await response.json()).toMatchObject({balances:[{currency:'CNY',total:'1.79'}]});expect(reads).toBe(1);expect(journal.calls).toBe(0);expect(journal.results.size).toBe(0);
});
test('loopback API rejects foreign origins and never returns its provider key',async()=>{const handler=createLocalHandler(env,new Journal());const denied=await handler(request({action:'status'},'https://evil.invalid'));expect(denied.status).toBe(403);const status=await handler(request({action:'status'}));expect(status.status).toBe(200);const text=await status.text();expect(text).toContain('deepseek');expect(text).not.toContain('private-test-only');});
test('local server journals grounded AI output; retrying same request returns it without another call',async()=>{
 const journal=new Journal();const handler=createLocalHandler(env,journal,async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"answer":"先访谈三位邻居","citations":[]}'}}]})));
 const id=crypto.randomUUID(),body={action:'chat',requestId:id,question:'下一步做什么？',ideaId:null,threadId:crypto.randomUUID(),records:[]};
 const result=await (await handler(request(body))).json();expect(result.records).toHaveLength(2);expect(result.records[1].payload.content).toBe('先访谈三位邻居');
 const repeated=await (await handler(request(body))).json();expect(repeated.records).toEqual(result.records);expect(journal.calls).toBe(1);
 const recovered=await (await handler(request({action:'result',requestId:id}))).json();expect(recovered.records).toHaveLength(2);
});
test('provider failure keeps user question in journal; empty key makes configuration explicit',async()=>{
 const id=crypto.randomUUID(),journal=new Journal();const handler=createLocalHandler(env,journal,async()=>new Response('upstream private-test-only',{status:429}));
 const response=await handler(request({action:'chat',requestId:id,question:'保存问题',ideaId:null,threadId:crypto.randomUUID(),records:[]}));expect(response.status).toBe(502);const body=await response.json();expect(body.records[0].payload.content).toBe('保存问题');expect(JSON.stringify(body)).not.toContain('private-test-only');
 const status=await (await createLocalHandler({},new Journal())(request({action:'status'}))).json();expect(status.ai).toBe(false);
});
test('a journal write failure does not leave all following requests locked',async()=>{
 const journal=new Journal();const original=journal.put.bind(journal);let writes=0;
 journal.put=async(id,value)=>{if(++writes===1)throw new Error('disk unavailable');await original(id,value);};
 const handler=createLocalHandler(env,journal,async()=>new Response(JSON.stringify({choices:[{message:{content:'{"answer":"ok","citations":[]}'}}]})));
 const body=()=>({action:'chat',requestId:crypto.randomUUID(),question:'Q',ideaId:null,threadId:crypto.randomUUID(),records:[]});
 expect((await handler(request(body()))).ok).toBe(false);
 expect((await handler(request(body()))).status).toBe(200);
});
