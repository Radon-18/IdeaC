import {test,expect,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {AIProvider,aiEnvironment,aiConfiguration} from '../supabase/functions/_shared/providers';
import {SupabaseStore} from '../supabase/functions/_shared/store';
import {creativeError} from '../supabase/functions/_shared/creative-research-engine';
import {publicSearchProvider} from '../supabase/functions/_shared/public-search';
const server={PRIVATE_AI_OWNER_ID:'owner',DEEPSEEK_API_KEY:'private',PUBLIC_AI_TOKEN:'public',PUBLIC_AI_ACCOUNT:'a'.repeat(32)};
test('the two daily windows roll over independently, including year boundaries',async()=>{
 const {resetTimes}=await import('../supabase/functions/_shared/account-ai');
 expect(resetTimes(new Date('2026-12-31T15:59:59Z'))).toEqual({resetAt:'2026-12-31T16:00:00.000Z',poolResetAt:'2027-01-01T00:00:00.000Z'});
 expect(resetTimes(new Date('2026-12-31T16:00:00Z'))).toEqual({resetAt:'2027-01-01T16:00:00.000Z',poolResetAt:'2027-01-01T00:00:00.000Z'});
 expect(resetTimes(new Date('2027-01-01T00:00:00Z')).poolResetAt).toBe('2027-01-02T00:00:00.000Z');
});
test('personal chat selection is bound to the signed-in account and fails closed on unreadable keys',async()=>{
 const {chatEnv}=await import('../supabase/functions/_shared/account-ai');
 const rpc=vi.fn(),admin={rpc} as never;
 const original=aiEnvironment(server,'owner'),community=aiEnvironment(server,'member');
 expect(await chatEnv(admin,'owner',original)).toBe(original);expect(rpc).not.toHaveBeenCalled();
 rpc.mockResolvedValueOnce({data:null,error:null});
 expect(await chatEnv(admin,'member',community)).toBe(community);
 expect(rpc).toHaveBeenCalledWith('read_chat_key',{p_owner:'member'});
 rpc.mockResolvedValueOnce({data:null,error:{message:'private'}});
 await expect(chatEnv(admin,'member',community)).rejects.toThrow('无法确认');
 rpc.mockResolvedValueOnce({data:{provider:'deepseek',key:null},error:null});
 await expect(chatEnv(admin,'member',community)).rejects.toThrow('个人密钥');
});
test('public calls cannot raise the cap via settings or a research slot',async()=>{
 const rpc=vi.fn().mockResolvedValue({data:false,error:null});
 const s=new SupabaseStore({rpc} as never,'person','community');
 await expect(s.researchSlot(99)).rejects.toThrow(/00:00/);
 expect(rpc).toHaveBeenCalledWith('reserve_call',{p_owner:'person',p_limit:10});
 expect(rpc).not.toHaveBeenCalledWith('research_slot',expect.anything());
 expect(creativeError(new Error('Daily AI budget exceeded'))).toContain('00:00');
});
test('only provider code 3036 marks the shared quota as exhausted',async()=>{
 const notify=vi.fn().mockResolvedValue(undefined);
 for(const code of [3040,3036]){
  const request=vi.fn().mockResolvedValue(Response.json({errors:[{code}]},{status:429}));
  const ai=new AIProvider(aiEnvironment(server,'visitor'),request,notify);
  await expect(ai.complete('s','i')).rejects.toThrow(code===3036?/08:00/:/稍后/);
  expect(request).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenCalledTimes(code===3036?1:0);
 }
});
test('key changes require consent and pinned endpoints, model and credentials, no private fallback',async()=>{
 const {personalEnv,keyInput,verifyPersonalKey}=await import('../supabase/functions/_shared/account-ai');
 const key='sk-'+'x'.repeat(42);
 expect(keyInput.safeParse({action:'ai-key',provider:'deepseek',key}).success).toBe(false);
 expect(keyInput.safeParse({action:'ai-key',provider:'deepseek',key,consent:true,url:'https://example.com'}).success).toBe(false);
 for(const provider of ['deepseek','openai'] as const){
  const choice={provider,key,revision:crypto.randomUUID()};
  const env=personalEnv(choice),cfg=aiConfiguration(env);
  expect(cfg.key).toBe(key);expect(env.BALANCE_VIEWER_ID).toBeUndefined();
  expect(publicSearchProvider(env)).toBeNull();
  const request=vi.fn().mockResolvedValueOnce(Response.json({data:[{id:cfg.model}]})).mockResolvedValueOnce(Response.json({choices:[{message:{content:'{}'}}]}));
  await verifyPersonalKey(provider,key,request);
  expect(request.mock.calls[0][0]).toBe(cfg.baseUrl+'/models');
  await new AIProvider(env,request).complete('s','i','untrusted');
  const [url,init]=request.mock.calls[1];expect(url).toBe(cfg.baseUrl+'/chat/completions');
  expect(init.redirect).toBe('error');expect(JSON.parse(init.body).model).toBe(cfg.model);
  expect(init.headers.Authorization).toBe('Bearer '+key);
  await expect(verifyPersonalKey(provider,key,vi.fn().mockResolvedValue(new Response(key,{status:401})))).rejects.toThrow(/密钥/);
 }
});
test('database protects credentials and quota across accounts, replacement, removal and resets',async()=>{
 const sql=readFileSync('supabase/migrations/202612210005_account_ai.sql','utf8');
 const db=new PGlite(),a=crypto.randomUUID(),b=crypto.randomUUID();
 const query=async(sql:string,values:unknown[]=[])=> (await db.query<any>('select '+sql+' as value',values)).rows[0].value;
 try{
  // Test-only Vault substitute. Hosted Vault is checked independently.
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema vault;create table auth.users(id uuid primary key);create table vault.secrets(id uuid primary key default gen_random_uuid(),secret text);create view vault.decrypted_secrets as select id,secret as decrypted_secret from vault.secrets;create function vault.create_secret(text) returns uuid language sql as $$insert into vault.secrets(secret) values ($1) returning id$$;");
  await db.query('insert into auth.users(id) values($1),($2)',[a,b]);
  await db.exec(sql);
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await expect(db.query('select * from ai_chat_keys')).rejects.toThrow();
   await expect(query('read_chat_key($1)',[a])).rejects.toThrow();
   await expect(query('save_chat_key($1,$2,$3)',[a,'openai','not-a-real-key'])).rejects.toThrow();
   await expect(query('mark_ai_pool_empty()')).rejects.toThrow();
   await db.exec('reset role');
  }
  await db.exec('set role service_role');
  const save=(key:string|null)=>query('save_chat_key($1,$2,$3)',[a,key?'deepseek':null,key]);
  const read=(id:string)=>query('read_chat_key($1)',[id]);
  const key='sk-'+'m'.repeat(44);
  await save(key);
  const first=await read(a);expect(first.key).toBe(key);expect(await read(b)).toBeNull();
  expect(JSON.stringify(await query('ai_meter($1)',[a]))).not.toContain(key);
  await save(key+'p');
  expect(await query('reserve_chat_key($1,$2)',[a,first.revision])).toBe(false);
  const {revision}=await read(a);
  expect(await query('reserve_chat_key($1,$2)',[b,revision])).toBe(false);
  const calls=await Promise.all(Array.from({length:14},()=>query('reserve_chat_key($1,$2)',[a,revision])));
  expect(calls.filter(Boolean)).toHaveLength(10);
  await save(null);expect(await read(a)).toBeNull();
  await save(key);expect((await query('ai_meter($1)',[a])).personalUsed).toBe(10);
  await query('mark_ai_pool_empty()');
  expect((await query('ai_meter($1)',[b])).poolEmpty).toBe(true);
  await db.exec("reset role;update ai_chat_keys set usage_day=date '2001-01-01';update ai_pool_window set empty_day=date '2001-01-01'");
  expect((await query('ai_meter($1)',[a])).personalUsed).toBe(0);
  expect((await query('ai_meter($1)',[b])).poolEmpty).toBe(false);
  await db.query('delete from auth.users where id=$1',[a]);
  expect(await query('(select count(*)::int from vault.secrets)')).toBe(0);
 }finally{await db.close();}
},30000);
