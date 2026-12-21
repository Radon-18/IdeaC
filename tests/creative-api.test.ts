import {test,expect,vi,afterEach} from 'vitest';
const fixture=vi.hoisted(()=>({valid:true,enabled:'true',calls:[] as {name:string;args:unknown}[]}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getUser:async()=>({data:{user:fixture.valid?{id:'owner'}:null},error:null})},rpc:async(name:string,args:unknown)=>{fixture.calls.push({name,args});return {data:'job',error:null};}})}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
test('new API authenticates and enqueues only, cannot accept forged owners or charge providers in the request',async()=>{
 let handler:(r:Request)=>Promise<Response>=async()=>new Response();fixture.calls=[];
 vi.stubGlobal('Deno',{env:{toObject:()=>({PRIVATE_AI_OWNER_ID:'owner',SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'public',DEEPSEEK_API_KEY:'fixture',AI_PROVIDER:'deepseek',AI_MODEL:'deepseek-flash',CREATIVE_RESEARCH_ENABLED:fixture.enabled,ALLOWED_ORIGIN:'https://localhost'})},serve:(fn:typeof handler)=>handler=fn});
 const provider=vi.fn();vi.stubGlobal('fetch',provider);
 await import('../supabase/functions/creative-research/index');
 const body={action:'creative-start',ideaId:crypto.randomUUID(),depth:'light',requestId:crypto.randomUUID(),owner:'forged'};
 const req=(auth=true)=>new Request('https://example.test',{method:'POST',headers:{Origin:'https://localhost',...(auth?{Authorization:'Bearer user'}:{})},body:JSON.stringify(body)});
 expect((await handler(req(false))).status).toBe(401);fixture.valid=false;expect((await handler(req())).status).toBe(401);expect(fixture.calls).toHaveLength(0);fixture.valid=true;
 expect((await handler(req())).status).toBe(200);expect(fixture.calls[0]).toEqual({name:'enqueue_creative_research',args:{p_idea:body.ideaId,p_depth:'light',p_key:'manual:'+body.requestId}});expect(provider).not.toHaveBeenCalled();
});
