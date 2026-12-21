import {expect,test,vi} from 'vitest';
import {findPublicProducts} from '../supabase/functions/_shared/public-products';
import {AIProvider} from '../supabase/functions/_shared/providers';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope} from '../src/domain';
const id='10000000-0000-4000-8000-000000000001';
const env={AI_API_KEY:'fixture-key',AI_MODEL:'fixture-model',TAVILY_API_KEY:'fixture-search'};
const input={ideaId:id,query:'互动音乐节拍 产品',consent:true as const};
const sources=[1,2,3].map(i=>({title:`宠物产品 ${i}`,url:`https://product${i}.example/app`,content:`产品 ${i} 会随音乐互动，支持节奏动作。`}));
const choices=sources.map((s,i)=>({sourceId:`s${i+1}`,evidence:s.content,similarity:'都用音乐节奏驱动宠物动作，可以参考互动方式。'}));
function fixture(output:unknown={items:choices},hits=sources){
 const records:RecordEnvelope[]=[{id,kind:'idea',version:1,deleted:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),payload:{title:'音乐节拍',body:'我的私密细节：让宠物随音乐动起来',tags:[],category:'生活',status:'new',watch:false,position:{x:0,y:0}}}];
 records.push({...records[0],id:crypto.randomUUID(),payload:{...records[0].payload,title:'不相关的私人旧笔记'}} as RecordEnvelope);
 records.push({...records[0],id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,profile:'私人个人资料'}} as RecordEnvelope);
 const request=vi.fn<typeof fetch>(async(url)=>String(url).includes('tavily')?Response.json({results:hits}):Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(output)}}]}));
 const store={list:vi.fn(async()=>records),reserve:vi.fn(async(_limit:number)=>true)};
 return {records,store,request,ai:new AIProvider(env,request)};
}
test('returns three grounded public sources, sends only edited keywords to search and excludes old notes/profile from AI',async()=>{
 const f=fixture(),result=await findPublicProducts(f.store,f.ai,env,input,f.request);
 expect(result.items).toHaveLength(3);expect(result.items.map(s=>s.url)).toEqual(sources.map(s=>s.url));
 expect(result.items[0]).toMatchObject({title:sources[0].title,excerpt:sources[0].content,similarity:choices[0].similarity});
 expect(f.request).toHaveBeenCalledTimes(2);expect(f.store.reserve).toHaveBeenCalledOnce();
 const search=JSON.parse(String(f.request.mock.calls[0][1]?.body));expect(search.query).toBe(input.query);expect(JSON.stringify(search)).not.toContain('私密');
 const model=String(f.request.mock.calls[1][1]?.body);expect(model).toContain('我的私密细节');expect(model).not.toContain('不相关的私人旧笔记');expect(model).not.toContain('私人个人资料');
 expect(f.records).toHaveLength(3);
});

test('DeepSeek search and comparison use one daily reservation and return only verified sources',async()=>{
 const f=fixture(),deepseek={AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'fixture-key',DEEPSEEK_MODEL:'deepseek-flash'};
 const request=vi.fn<typeof fetch>(async url=>String(url).endsWith('/tools/search')?Response.json({results:sources}):Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({items:choices})}}]}));
 const result=await findPublicProducts(f.store,new AIProvider(deepseek,request),deepseek,input,request);
 expect(result.items.map(s=>s.url)).toEqual(sources.map(s=>s.url));expect(request).toHaveBeenCalledTimes(2);expect(f.store.reserve).toHaveBeenCalledOnce();
 expect(request.mock.calls[0][0]).toBe('https://api.deepseek.com/v1/tools/search');
 const limited=fixture();await expect(findPublicProducts(limited.store,new AIProvider(deepseek,request),deepseek,{...input,query:'字'.repeat(129)},request)).rejects.toThrow('128');expect(limited.store.reserve).not.toHaveBeenCalled();expect(request).toHaveBeenCalledTimes(2);
});
test('consent, missing search configuration, missing idea, and budget stop before any paid request',async()=>{
 for(const reason of ['consent','config','idea','budget']){
  const f=fixture();if(reason==='budget')f.store.reserve.mockResolvedValue(false);
  await expect(findPublicProducts(f.store,f.ai,reason==='config'?{...env,TAVILY_API_KEY:''}:env,{...input,consent:reason!=='consent',ideaId:reason==='idea'?crypto.randomUUID():id},f.request)).rejects.toThrow();
  expect(f.request).not.toHaveBeenCalled();
 }
});
test('deduplicates sources, excludes private or unsafe URLs, and never pads sparse results',async()=>{
 const f=fixture({items:[choices[0]]},[sources[0],{...sources[0],url:sources[0].url+'?utm_source=test'},...['http://127.0.0.1/a','http://localhost/a','javascript:alert(1)','https://user:pass@example.com/a'].map(url=>({...sources[0],url}))]);
 const result=await findPublicProducts(f.store,f.ai,env,input,f.request);expect(result.items).toHaveLength(1);expect(result.notice).toContain('1');
 const sent=JSON.parse(String(f.request.mock.calls[1][1]?.body)).messages[1].content;expect(JSON.parse(sent).sources).toHaveLength(1);
});
test('no search results means no AI request and an explicit empty result',async()=>{
 const f=fixture({},[]),result=await findPublicProducts(f.store,f.ai,env,input,f.request);expect(result.items).toEqual([]);expect(result.notice).toContain('没有');expect(f.request).toHaveBeenCalledOnce();
});
test.each([
 {items:[{...choices[0],sourceId:'invented'}]},
 {items:[{...choices[0],evidence:'来源里没有的功能'}]},
 {items:[choices[0],choices[0]]},
 {items:[...choices,choices[0]]}
])('rejects fabricated citations, fabricated evidence, duplicate or excess results',async output=>{
 const f=fixture(output);await expect(findPublicProducts(f.store,f.ai,env,input,f.request)).rejects.toThrow();
});
test('provider failures expose a useful error without secrets and never fall back to old notes or GitHub',async()=>{
 const f=fixture();f.request.mockResolvedValue(new Response('fixture-search secret',{status:429}));
 await expect(findPublicProducts(f.store,f.ai,env,input,f.request)).rejects.toThrow('429');expect(f.request).toHaveBeenCalledOnce();
});
