import {test,expect,vi,afterEach} from 'vitest';
declare global {const Deno:{env:{toObject:()=>Record<string,string>};serve:(handler:(request:Request)=>Promise<Response>)=>void};}
const fixture=vi.hoisted(()=>({userId:'',valid:true}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getUser:async()=>({data:{user:fixture.valid?{id:fixture.userId}:null},error:fixture.valid?null:new Error('expired')})}})}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
test('deployed API route requires a valid session and the designated balance owner before any provider request',async()=>{
 let handler:(r:Request)=>Promise<Response>=async()=>new Response('',{status:500});const owner='00000000-0000-4000-8000-000000000001';let requests=0;
 vi.stubGlobal('Deno',{env:{toObject:()=>({SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_ANON_KEY:'anon-fixture',PRIVATE_AI_OWNER_ID:owner,BALANCE_VIEWER_ID:owner,AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'private-fixture',DEEPSEEK_MODEL:'model',ALLOWED_ORIGIN:'https://localhost'})},serve:(fn:typeof handler)=>{handler=fn;}});
 vi.stubGlobal('fetch',async(url:unknown)=>{expect(String(url)).toBe('https://api.deepseek.com/user/balance');requests++;return Response.json({is_available:true,balance_infos:[{currency:'CNY',total_balance:'3.40',granted_balance:'0',topped_up_balance:'3.40'}]});});
 await import('../supabase/functions/api/index');
 const req=(token=true)=>new Request('https://fixture/functions/v1/api',{method:'POST',headers:{Origin:'https://localhost','Content-Type':'application/json',...(token?{Authorization:'Bearer fixture-session'}:{})},body:JSON.stringify({action:'balance'})});
 expect((await handler(req(false))).status).toBe(401);fixture.valid=false;expect((await handler(req())).status).toBe(401);fixture.valid=true;fixture.userId='someone-else';expect((await handler(req())).status).toBe(403);expect(requests).toBe(0);
 fixture.userId=owner;const result=await handler(req());expect(result.status).toBe(200);expect(result.headers.get('cache-control')).toBe('no-store');expect(await result.json()).toMatchObject({balances:[{currency:'CNY',total:'3.40'}]});expect(requests).toBe(1);
});
