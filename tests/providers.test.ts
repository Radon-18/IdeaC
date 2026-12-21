import { expect,test } from 'vitest';
import { AIProvider, searchSources, dedupeSources } from '../supabase/functions/_shared/providers';
import { retrieveIdeas, validateAnswer, validateResearch, validateRelations } from '../supabase/functions/_shared/research';
import type { RecordEnvelope,Source } from '../src/domain';
const id='10000000-0000-4000-8000-000000000001';
const ideas:RecordEnvelope<'idea'>[]=[{id,kind:'idea',version:1,deleted:false,createdAt:'2026-10-17T01:00:00.000Z',updatedAt:'2026-10-17T01:00:00.000Z',payload:{title:'社区工具共享',body:'邻居可以共享电钻和工具',tags:['社区'],category:'生活',status:'new',position:{x:0,y:0},watch:false}}];
const sources:Source[]=[{id:'s1',url:'https://github.com/owner/project',title:'Project',snippet:'description',provider:'github',queriedAt:'2026-10-17T01:00:00.000Z',confidence:'source'}];
test('Chinese lexical retrieval finds history and excludes deleted or unrelated records',()=>{expect(retrieveIdeas(ideas,'邻居共享工具')[0]?.id).toBe(id);expect(retrieveIdeas([{...ideas[0],deleted:true}],'共享工具')).toEqual([]);});
test('AI cannot cite invented ideas or return incomplete research',()=>{
 expect(()=>validateAnswer({answer:'依据',citations:['20000000-0000-4000-8000-000000000002']},ideas)).toThrow();
 expect(validateAnswer({answer:'依据',citations:[id]},ideas).citations).toEqual([id]);
 expect(()=>validateResearch({sections:[{heading:'想法摘要',content:'test',sourceIds:['fake']}]},sources)).toThrow();
 expect(()=>validateRelations({relations:[{source:id,target:id,type:'combine',reason:'self'}]},ideas)).toThrow();
});
test('search dedupes canonical links and discards non-HTTP URLs',()=>{expect(dedupeSources([...sources,{...sources[0],id:'s2',url:'https://github.com/owner/project/?utm_source=x#readme'},{...sources[0],url:'javascript:alert(1)'}])).toHaveLength(1);});
test('provider missing config and upstream errors are explicit and do not leak keys',async()=>{
 await expect(new AIProvider({}).complete('s','u')).rejects.toThrow('未配置');
 const provider=new AIProvider({AI_API_KEY:'secret-test',AI_MODEL:'test',AI_BASE_URL:'https://example.com/v1'},async()=>new Response('secret-test leaked',{status:429}));
 await expect(provider.complete('s','u')).rejects.toThrow('429');
 try{await provider.complete('s','u');}catch(e){expect(String(e)).not.toContain('secret-test');}
});
test('real search boundary parses GitHub response and reports unconfigured web search',async()=>{
 const result=await searchSources(['工具','tool'],{},async(input)=>{
  expect(String(input)).toContain('api.github.com/search/repositories');
  return new Response(JSON.stringify({items:[{full_name:'owner/project',html_url:'https://github.com/owner/project',description:'Tool sharing',stargazers_count:5,updated_at:'2026-10-17T00:00:00Z'}]}),{status:200});
 });expect(result.sources).toHaveLength(1);expect(result.limitations.join()).toContain('未配置');
});
test('DeepSeek sends its own key and max_tokens server-side while OpenAI stays switchable',async()=>{
 const calls:{url:string;headers:Headers;body:Record<string,unknown>}[]=[];
 const request:typeof fetch=async(url,init)=>{calls.push({url:String(url),headers:new Headers(init?.headers),body:JSON.parse(String(init?.body))});return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"answer":"ok"}'}}]}));};
 await new AIProvider({AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'deepseek-test-value',DEEPSEEK_MODEL:'chosen-deepseek-model'},request).complete('返回 JSON','问题');
 expect(calls[0].url).toBe('https://api.deepseek.com/chat/completions');expect(calls[0].headers.get('Authorization')).toBe('Bearer deepseek-test-value');expect(calls[0].body).toMatchObject({model:'chosen-deepseek-model',max_tokens:5000,response_format:{type:'json_object'}});expect(calls[0].body).not.toHaveProperty('max_completion_tokens');
 await new AIProvider({AI_PROVIDER:'openai',OPENAI_API_KEY:'openai-test-value',OPENAI_MODEL:'chosen-openai-model'},request).complete('返回 JSON','问题');
 expect(calls[1].url).toBe('https://api.openai.com/v1/chat/completions');expect(calls[1].headers.get('Authorization')).toBe('Bearer openai-test-value');expect(calls[1].body).toMatchObject({model:'chosen-openai-model',max_completion_tokens:5000});
});
test('empty, truncated and malformed model replies fail without saving invented results',async()=>{
 for(const [content,finish_reason] of [['','stop'],['{"answer":"incomplete"}','length'],['not JSON','stop']]){
  const provider=new AIProvider({AI_API_KEY:'test-only',AI_MODEL:'test'},async()=>new Response(JSON.stringify({choices:[{finish_reason,message:{content}}]})));
  await expect(provider.complete('json','question')).rejects.toThrow();
 }
});
test('independent searches overlap but results keep query order when one provider fails',async()=>{
 const release:(()=>void)[]=[];let started=0;
 const searching=searchSources(['first','second'],{TAVILY_API_KEY:'test-only'},async(url,init)=>{
  started++;await new Promise<void>(resolve=>release.push(resolve));
  if(String(url).includes('tavily'))return new Response('unavailable',{status:503});
  const query=new URL(String(url)).searchParams.get('q')?.replace(/ is:public$/,'');
  return new Response(JSON.stringify({items:[{full_name:`owner/${query}`,html_url:`https://github.com/owner/${query}`,description:String(init?.method??'GET'),stargazers_count:1,updated_at:'2026-10-17T00:00:00Z'}]}));
 });
 await new Promise(resolve=>setTimeout(resolve,0));const initial=started;
 // Drain even the old sequential implementation before asserting.
 for(let i=0;i<6;i++){release.splice(0).forEach(resolve=>resolve());await new Promise(resolve=>setTimeout(resolve,0));}
 const result=await searching;expect(initial).toBe(4);expect(result.sources.map(s=>s.title)).toEqual(['owner/first','owner/second']);expect(result.limitations.filter(x=>x.includes('503'))).toHaveLength(2);
});
