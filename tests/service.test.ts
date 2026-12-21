import { expect,test } from 'vitest';
import { ResearchService,type ResearchStore } from '../supabase/functions/_shared/service';
import { defaultSettings,SETTINGS_ID,type RecordEnvelope,type Kind,type Payloads } from '../src/domain';
import { AIProvider } from '../supabase/functions/_shared/providers';
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002';
const record=(id:string,title:string):RecordEnvelope<'idea'>=>({id,kind:'idea',payload:{title,body:title,tags:[],category:'生活',status:'new',position:{x:0,y:0},watch:false},version:1,deleted:false,createdAt:'2026-10-17T00:00:00.000Z',updatedAt:'2026-10-17T00:00:00.000Z'});
class Store implements ResearchStore{records:RecordEnvelope[]=[record(a,'社区共享电钻'),record(b,'社区维修教学')];calls=0;async available(limit:number){return this.calls<limit;}async list(){return this.records;}async put<K extends Kind>(kind:K,payload:Payloads[K],id:string){const old=this.records.find(r=>r.id===id);if(old)return old;const r={...record(id,''),kind,payload} as RecordEnvelope;this.records.push(r);return r;}async reserve(limit:number){return ++this.calls<=limit;}}
const model=(output:unknown)=>new AIProvider({AI_API_KEY:'test',AI_MODEL:'test'},async()=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(output)}}]})));
test('chat saves question and grounded answer but never mutates original ideas',async()=>{const store=new Store();const service=new ResearchService(store,model({answer:'组合共享与教学',citations:[a,b]}),{});await service.chat('如何组合？',null,crypto.randomUUID(),crypto.randomUUID());expect(store.records.filter(r=>r.kind==='message')).toHaveLength(2);expect(store.records.find(r=>r.id===a)?.payload).toMatchObject({body:'社区共享电钻'});});

test('chat stores the final answer without internal thinking or idea identifiers',async()=>{
 const store=new Store();await new ResearchService(store,model({answer:`<think>内部分析</think>社区共享电钻（${a}）先邀请一位邻居试用。`,citations:[a]}),{}).chat('怎么开始？',a,crypto.randomUUID(),crypto.randomUUID());
 expect(store.records.find(r=>r.kind==='message'&&(r.payload as {role:string}).role==='assistant')?.payload).toMatchObject({content:'社区共享电钻先邀请一位邻居试用。',citations:[a]});
});
test('disabled chat and exhausted budget stop AI; failed answer preserves question',async()=>{const store=new Store();store.records.push({...record(SETTINGS_ID,''),kind:'settings',payload:{...defaultSettings,chat:false}});const service=new ResearchService(store,model({answer:'x',citations:[]}),{});await expect(service.chat('Q',null,crypto.randomUUID(),crypto.randomUUID())).rejects.toThrow('关闭');store.records.pop();store.calls=100;await expect(service.chat('Q',null,crypto.randomUUID(),crypto.randomUUID())).rejects.toThrow('上限');expect(store.records.filter(r=>r.kind==='message')).toHaveLength(1);});
test('rejected relation feedback suppresses repeated recommendation',async()=>{const store=new Store();store.records.push({...record(crypto.randomUUID(),''),kind:'relation',payload:{source:a,target:b,type:'combine',reason:'曾建议',state:'rejected',origin:'ai'}});await new ResearchService(store,model({relations:[{source:a,target:b,type:'combine',reason:'重复建议'}]}),{}).relations('job');expect(store.records.filter(r=>r.kind==='relation')).toHaveLength(1);});
test('research requires explicit search consent',async()=>{const store=new Store();await expect(new ResearchService(store,model({}),{}).research(a,'job')).rejects.toThrow('授权');});
test('queued automatic relations stop after active mode is disabled, manual analysis still works',async()=>{
 const store=new Store(),service=new ResearchService(store,model({relations:[{source:a,target:b,type:'combine',reason:'教学与共享结合'}]}),{});
 await service.relations('job',undefined,true);
 expect(store.calls).toBe(0);expect(store.records.filter(r=>r.kind==='relation')).toHaveLength(0);
 await service.relations('manual');expect(store.records.filter(r=>r.kind==='relation')).toHaveLength(1);
});
test('research stores a complete sourced report once and preserves idea originals',async()=>{
 const store=new Store();store.records.push({...record(SETTINGS_ID,''),kind:'settings',payload:{...defaultSettings,researchConsent:true}});
 const headings=['想法摘要','现实问题与价值','目标用户群体','竞品对比','主要差异化','技术实现方案','开发难度','预计时间','工具、材料与资源','成本估算及依据','市场需求假设','商业模式可能性','主要风险','反对意见','最小可行产品建议','第一项可执行任务'];
 const sections=headings.map(heading=>({heading,content:heading==='成本估算及依据'?'成本待验证，先列出工具、托管和维护成本；市场规模未知。':'依据 s1 的共享工具实现，先访谈三位邻居验证。',sourceIds:['s1']}));
 let aiCalls=0;const ai=new AIProvider({AI_API_KEY:'test-only',AI_MODEL:'test'},async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(++aiCalls===1?{zh:'共享工具',en:'tool sharing'}:{sections})}}]})));
 const search:typeof fetch=async()=>new Response(JSON.stringify({items:[{full_name:'owner/tool',html_url:'https://github.com/owner/tool',description:'shared tools',stargazers_count:2,updated_at:'2026-10-17T00:00:00Z'}]}));
 const service=new ResearchService(store,ai,{},search);await service.research(a,'same-job');await service.research(a,'same-job');
 const reports=store.records.filter(r=>r.kind==='report');expect(reports).toHaveLength(1);expect(reports[0].payload).toMatchObject({ideaId:a,sections,queries:['共享工具','tool sharing'],sources:[{url:'https://github.com/owner/tool',provider:'github'}]});expect(aiCalls).toBe(2);expect(store.records.find(r=>r.id===a)?.payload).toMatchObject({body:'社区共享电钻'});
});
test('an exhausted brief budget stops before contacting a paid search service',async()=>{
 const store=new Store();store.calls=10;store.records.push({...record(SETTINGS_ID,''),kind:'settings',payload:{...defaultSettings,dailyBrief:true,researchConsent:true}});
 let searches=0;const search:typeof fetch=async()=>{searches++;return new Response(JSON.stringify({items:[]}));};
 await expect(new ResearchService(store,model({}),{},search).brief('2026-10-17')).rejects.toThrow();expect(searches).toBe(0);
});
