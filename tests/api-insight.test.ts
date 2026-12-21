import {test,expect,vi,afterEach} from 'vitest';
import {ideaFingerprint} from '../supabase/functions/_shared/insight';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope} from '../src/domain';
const fixture=vi.hoisted(()=>({valid:true,quota:true,records:[] as unknown[]}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth:{getUser:async()=>({data:{user:fixture.valid?{id:'fixture-user'}:null},error:null})}})}));
vi.mock('../supabase/functions/_shared/store.ts',()=>({SupabaseStore:class{async list(){return fixture.records;}async reserve(){return fixture.quota;}async put(kind:string,payload:unknown,id:string){const record={id,kind,payload};fixture.records.push(record);return record;}}}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
test('automatic insight authenticates, checks quota and keeps model work idempotent',async()=>{
 const id=crypto.randomUUID(),idea={id,kind:'idea',payload:{title:'声音玩具',body:'跟着音乐互动',tags:[],category:'',status:'new',position:{x:0,y:0},watch:false},version:1,deleted:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()} as RecordEnvelope<'idea'>;
 fixture.records=[idea,{id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,saveAnalysis:true},deleted:false}];fixture.quota=true;fixture.valid=true;
 let handle:(r:Request)=>Promise<Response>=async()=>new Response(),calls=0;
 vi.stubGlobal('Deno',{env:{toObject:()=>({PRIVATE_AI_OWNER_ID:'fixture-user',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_ANON_KEY:'public',DEEPSEEK_API_KEY:'fixture-server-private',ALLOWED_ORIGIN:'https://localhost'})},serve:(fn:typeof handle)=>handle=fn});
 vi.stubGlobal('fetch',async()=>{calls++;return Response.json({choices:[{message:{content:JSON.stringify({advice:'先让玩具跟着一段音乐动起来。',relations:[]})}}]});});
 await import('../supabase/functions/api/index');const input={action:'insight',ideaId:id,fingerprint:await ideaFingerprint(idea.payload)};
 const request=(body:unknown=input,auth=true)=>new Request('https://fixture/api',{method:'POST',headers:{Origin:'https://localhost',...(auth?{Authorization:'Bearer fixture'}:{})},body:JSON.stringify(body)});
 expect((await handle(request(input,false))).status).toBe(401);fixture.valid=false;expect((await handle(request())).status).toBe(401);fixture.valid=true;
 fixture.quota=false;expect((await handle(request())).status).toBe(502);expect(calls).toBe(0);fixture.quota=true;
 expect((await handle(request())).status).toBe(200);expect((await handle(request())).status).toBe(200);expect(calls).toBe(1);
});
