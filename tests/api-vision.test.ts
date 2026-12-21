import {test,expect,vi,afterEach} from 'vitest';
const fixture=vi.hoisted(()=>({valid:true,quota:true}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getUser:async()=>({data:{user:fixture.valid?{id:'fixture-user'}:null},error:null})}})}));
vi.mock('../supabase/functions/_shared/store.ts',()=>({SupabaseStore:class{async list(){return [];}async reserve(){return fixture.quota;}async put(){throw new Error('must not write');}}}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
test('vision authenticates before accepting images and enforces quota and request limits',async()=>{
 let handle:(r:Request)=>Promise<Response>=async()=>new Response();let calls=0;
 vi.stubGlobal('Deno',{env:{toObject:()=>({PRIVATE_AI_OWNER_ID:'fixture-user',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_ANON_KEY:'public',DEEPSEEK_API_KEY:'server-private',DEEPSEEK_MODEL:'deepseek-flash',ALLOWED_ORIGIN:'https://localhost'})},serve:(fn:typeof handle)=>handle=fn});
 vi.stubGlobal('fetch',async()=>{calls++;return Response.json({choices:[{message:{content:'{"analysis":"图片上有三个圆形"}'}}]});});
 await import('../supabase/functions/api/index');
 const request=(body:unknown,auth=true,origin='https://localhost')=>new Request('https://fixture/api',{method:'POST',headers:{Origin:origin,...(auth?{Authorization:'Bearer fixture'}:{})},body:JSON.stringify(body)});
 const input={action:'vision',src:'data:image/jpeg;base64,/9j/2Q==',context:'想法'};
 expect((await handle(request(input,false))).status).toBe(401);fixture.valid=false;expect((await handle(request(input))).status).toBe(401);fixture.valid=true;
 expect((await handle(request(input,true,'https://evil.invalid'))).status).toBe(403);
 expect((await handle(request({...input,src:'https://private.invalid/photo'}))).status).toBe(400);
 expect((await handle(request({...input,src:'x'.repeat(300001)}))).status).toBe(413);expect(calls).toBe(0);
 fixture.quota=false;expect((await handle(request(input))).status).toBe(502);expect(calls).toBe(0);
 fixture.quota=true;const result=await handle(request(input));expect(result.status).toBe(200);expect(await result.json()).toEqual({analysis:'图片上有三个圆形'});expect(calls).toBe(1);
});
