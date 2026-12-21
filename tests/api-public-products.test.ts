import {test,expect,vi,afterEach} from 'vitest';
const fixture=vi.hoisted(()=>({valid:true,quota:true,owners:[] as string[],records:[] as unknown[]}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getUser:async()=>({data:{user:fixture.valid?{id:'authenticated-owner'}:null},error:null})}})}));
vi.mock('../supabase/functions/_shared/store.ts',()=>({SupabaseStore:class{constructor(_client:unknown,owner:string){fixture.owners.push(owner);}async list(){return fixture.records;}async reserve(){return fixture.quota;}}}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
test('public lookup requires authentication and consent, uses authenticated owner, and returns only verified links',async()=>{
 const id=crypto.randomUUID();fixture.records=[{id,kind:'idea',payload:{title:'音乐节拍',body:'跟随音乐互动',tags:[]},deleted:false}];fixture.valid=true;fixture.quota=true;fixture.owners=[];
 let handle:(r:Request)=>Promise<Response>=async()=>new Response(),calls=0;
 vi.stubGlobal('Deno',{env:{toObject:()=>({PRIVATE_AI_OWNER_ID:'authenticated-owner',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_ANON_KEY:'public',AI_API_KEY:'fixture-private',AI_MODEL:'model',TAVILY_API_KEY:'fixture-search',ALLOWED_ORIGIN:'https://localhost'})},serve:(fn:typeof handle)=>handle=fn});
 vi.stubGlobal('fetch',async(url:string)=>{calls++;return url.includes('tavily')?Response.json({results:[{title:'音乐玩具',url:'https://product.example/',content:'随音乐互动'}]}):Response.json({choices:[{message:{content:JSON.stringify({items:[{sourceId:'s1',evidence:'随音乐互动',similarity:'同样用音乐让宠物动起来。'}]})}}]});});
 await import('../supabase/functions/api/index');const input={action:'public-products',ideaId:id,query:'音乐节拍',consent:true,ownerId:'forged-owner'};
 const request=(body:unknown=input,auth=true)=>new Request('https://fixture/api',{method:'POST',headers:{Origin:'https://localhost',...(auth?{Authorization:'Bearer fixture'}:{})},body:JSON.stringify(body)});
 expect((await handle(request(input,false))).status).toBe(401);fixture.valid=false;expect((await handle(request())).status).toBe(401);expect(calls).toBe(0);fixture.valid=true;
 expect((await handle(request({...input,consent:false}))).status).toBe(400);fixture.quota=false;expect((await handle(request())).status).toBe(502);expect(calls).toBe(0);fixture.quota=true;
 const response=await handle(request());expect(response.status).toBe(200);const data=await response.json();expect(data.products.items).toMatchObject([{url:'https://product.example/',similarity:'同样用音乐让宠物动起来。'}]);expect(calls).toBe(2);expect(new Set(fixture.owners)).toEqual(new Set(['authenticated-owner']));
});
