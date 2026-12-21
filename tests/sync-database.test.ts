import 'fake-indexeddb/auto';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect,test } from 'vitest';
import { LocalDB,saveRecord,resolveConflict } from '../src/data/database';
import { SyncEngine } from '../src/data/sync';
import { parseRecord,type PushResult,type SyncTransport } from '../src/domain';
test('two real IndexedDB clients converge through PostgreSQL RPC after offline edits, lost reply and deletion conflict',async()=>{
 const sql=new PGlite(),a=new LocalDB(crypto.randomUUID()),b=new LocalDB(crypto.randomUUID());
 try{
  await sql.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create function auth.uid() returns uuid language sql stable as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;create function auth.role() returns text language sql stable as $$select 'authenticated'::text$$;grant usage on schema auth to authenticated,anon,service_role;`);
  await sql.exec(readFileSync('supabase/migrations/202610170001_core.sql','utf8'));await sql.exec('set role authenticated');let loseReply=true;
  const transport:SyncTransport={async push(op){const {rows}=await sql.query<{result:PushResult}>('select public.mutate_record($1::jsonb) as result',[JSON.stringify(op)]);if(loseReply){loseReply=false;throw new Error('response lost');}return {status:rows[0].result.status,record:parseRecord(rows[0].result.record)};},async pull(){const {rows}=await sql.query<{record:unknown}>('select public.record_json(records) as record from public.records');return rows.map(r=>parseRecord(r.record));}};
  const initial={title:'真实链路',body:'离线初稿',tags:[],category:'工具',status:'new' as const,position:{x:120,y:70,z:-85},watch:false,appearance:{shape:'circle' as const,color:'#83bddd'},notes:[{id:crypto.randomUUID(),title:'行程',blocks:[{id:crypto.randomUUID(),type:'image' as const,src:'data:image/jpeg;base64,/9j/2Q==',caption:'同步照片'}]}]};const record=await saveRecord(a,'idea',initial);await saveRecord(a,'idea',{...initial,body:'离线再改一次'},record.id);
  const sa=new SyncEngine(a,transport),sb=new SyncEngine(b,transport);await sa.sync(true);expect(await a.outbox.count()).toBe(2);await sa.sync(true);await sb.sync();expect((await b.records.get(record.id))?.payload).toMatchObject({body:'离线再改一次',position:{x:120,y:70,z:-85}});expect((await b.records.get(record.id))?.version).toBe(2);expect((await b.records.get(record.id))?.payload).toMatchObject({notes:initial.notes,appearance:initial.appearance});
  await saveRecord(a,'idea',{...initial,body:'手机删除前内容'},record.id,true);await saveRecord(b,'idea',{...initial,body:'iPad 离线编辑'},record.id);await sa.sync();await sb.sync();expect(await b.conflicts.count()).toBe(1);expect((await b.records.get(record.id))?.payload).toMatchObject({body:'iPad 离线编辑'});
  await resolveConflict(b,record.id,'remote');expect((await b.records.get(record.id))?.deleted).toBe(true);expect((await sql.query('select * from public.record_history')).rows).toHaveLength(3);
 }finally{await a.delete();await b.delete();await sql.close();}
},30000);
