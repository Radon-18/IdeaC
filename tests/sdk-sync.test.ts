import 'fake-indexeddb/auto';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {createClient,type Session} from '@supabase/supabase-js';
import {expect,test,vi} from 'vitest';
import {LocalDB,saveRecord,resolveConflict} from '../src/data/database';
import {SyncEngine} from '../src/data/sync';
import {cloudTransport} from '../src/cloud';
import type {PushResult} from '../src/domain';

// Real SDK + PostgreSQL SQL + independent IndexedDB stores. HTTP/Auth are isolated
// fixtures; this is NOT a Supabase production or physical-device acceptance test.
test('official SDK clients synchronize CRUD, archive, position, links and reports, recover offline and resolve conflicts',async()=>{
 const sql=new PGlite(),a=new LocalDB(crypto.randomUUID()),b=new LocalDB(crypto.randomUUID()),owner='00000000-0000-4000-8000-000000000001';
 try{
  await sql.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql stable as $$select '${owner}'::uuid$$;create function auth.role() returns text language sql stable as $$select 'authenticated'::text$$;grant usage on schema auth to authenticated,anon,service_role;`);
  await sql.exec(readFileSync('supabase/migrations/202610170001_core.sql','utf8'));await sql.exec('set role authenticated');
  let offlineB=false,loseReply=false;
  function connection(device:'a'|'b'){
   const c=createClient('https://isolated.test','sb_publishable_fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(input,init)=>{
    if(device==='b'&&offlineB)return Response.json({message:'offline',code:'OFFLINE'},{status:503});
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer fixture-${device}`);
    const url=new URL(String(input));
    if(url.pathname.endsWith('/rpc/mutate_record')){
     const body=JSON.parse(String(init?.body));const result=await sql.query<{result:PushResult}>('select public.mutate_record($1::jsonb) as result',[JSON.stringify(body.p_operation)]);
     if(loseReply){loseReply=false;throw new Error('Lost reply after commit');}return Response.json(result.rows[0].result);
    }
    expect(url.searchParams.get('owner_id')).toBe(`eq.${owner}`);
    const result=await sql.query('select * from public.records order by id');return Response.json(result.rows);
   }}});
   vi.spyOn(c.auth,'getSession').mockResolvedValue({data:{session:{user:{id:owner},access_token:`fixture-${device}`} as Session},error:null});return cloudTransport(c,owner);
  }
  const sa=new SyncEngine(a,connection('a')),sb=new SyncEngine(b,connection('b'));
  const original={title:'手机想法',body:'初稿',tags:[],category:'工具',status:'new' as const,position:{x:20,y:30,z:-80},watch:false};
  const first=await saveRecord(a,'idea',original),second=await saveRecord(a,'idea',{...original,title:'第二个想法'});
  loseReply=true;await sa.sync(true);expect(await a.outbox.count()).toBe(1);await sa.sync(true);await sb.sync();
  expect(await b.records.count()).toBe(2);expect((await b.records.get(first.id))?.version).toBe(1);
  offlineB=true;await saveRecord(b,'idea',{...original,body:'iPad 离线修改',status:'paused',position:{x:200,y:-5,z:30}},first.id);
  await sb.sync();expect(await b.outbox.count()).toBe(1);expect((await b.syncMeta.get('state'))?.error).toContain('503');
  offlineB=false;await sb.sync(true);await sa.sync();expect((await a.records.get(first.id))?.payload).toMatchObject({body:'iPad 离线修改',status:'paused',position:{x:200,y:-5,z:30}});
  const link=await saveRecord(b,'relation',{source:first.id,target:second.id,type:'extend',reason:'测试关联原因',state:'confirmed',origin:'ai'});
  const report=await saveRecord(b,'report',{ideaId:first.id,title:'隔离测试报告',sections:[],sources:[],queries:[],limitations:['测试数据，不是实际研究'],generatedAt:new Date().toISOString()});
  await sb.sync();await sa.sync();expect((await a.records.get(link.id))?.payload).toEqual(link.payload);expect((await a.records.get(report.id))?.payload).toEqual(report.payload);
  await saveRecord(a,'idea',original,first.id,true);await saveRecord(b,'idea',{...original,body:'尚未上传的另一个版本'},first.id);
  await sa.sync();await sb.sync();expect(await b.conflicts.count()).toBe(1);expect((await b.records.get(first.id))?.payload).toMatchObject({body:'尚未上传的另一个版本'});
  await resolveConflict(b,first.id,'local');await sb.sync(true);await sa.sync();expect((await a.records.get(first.id))?.deleted).toBe(false);expect((await a.records.get(first.id))?.payload).toMatchObject({body:'尚未上传的另一个版本'});
  expect((await sql.query('select * from public.records')).rows).toHaveLength(4);
  expect(await a.outbox.count()).toBe(0);expect(await b.outbox.count()).toBe(0);
 }finally{await a.delete();await b.delete();await sql.close();}
},30000);
