import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, expect, test } from 'vitest';
import { parseRecord } from '../src/domain';

let db: PGlite;
const alice='00000000-0000-4000-8000-000000000001', bob='00000000-0000-4000-8000-000000000002';
const id='10000000-0000-4000-8000-000000000001';
const op=(baseVersion=0,deleted=false)=>({opId:crypto.randomUUID(),id,kind:'idea',baseVersion,deleted,payload:{title:'原始想法',body:'记录',tags:[],category:'生活',status:'new',position:{x:0,y:0},watch:false}});
async function as(user:string){await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:user,role:'authenticated'})]);await db.exec('set role authenticated');}
async function push(operation:ReturnType<typeof op>){const r=await db.query<{result:{status:string;record:{version:number;deleted:boolean}}}>('select public.mutate_record($1::jsonb) as result',[JSON.stringify(operation)]);return r.rows[0].result;}
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
 create schema auth; create function auth.uid() returns uuid language sql stable as $$ select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid $$;
 create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb->>'role' $$;
 grant usage on schema auth to authenticated,anon,service_role;`);
 await db.exec(readFileSync('supabase/migrations/202610170001_core.sql','utf8'));
},30000);
afterAll(async()=>{await db?.close();});
test('atomic CAS, idempotency, tenant isolation, tombstones and history',async()=>{
 await as(alice); const first=op(); expect((await push(first)).record.version).toBe(1);
 expect(parseRecord((await push(first)).record).payload).toMatchObject({title:'原始想法'});
 expect((await push(first)).record.version).toBe(1);
 expect((await push(op())).status).toBe('conflict');
 expect((await db.query('select * from public.record_history')).rows).toHaveLength(1);
 await as(bob);expect((await db.query('select * from public.records')).rows).toHaveLength(0);
 await expect(db.query('update public.records set version=9')).rejects.toThrow();
 await expect(db.query('select public.mutate_record($1::jsonb,$2::uuid)',[JSON.stringify(op()),alice])).rejects.toThrow();
 await as(alice); expect((await push(op(1,true))).record.deleted).toBe(true);
 expect((await push(op(1,false))).status).toBe('conflict');
 expect((await db.query('select * from public.record_history')).rows).toHaveLength(2);
 expect((await push(op(2,false))).record.version).toBe(3);
});
test('receipt cannot be reused with another payload and unauthenticated cannot mutate',async()=>{
 await as(alice);const operation={...op(),id:crypto.randomUUID()}; await push(operation);
 await expect(push({...operation,payload:{...operation.payload,body:'different'}})).rejects.toThrow();
 await db.exec('reset role; set role anon');await expect(push(op())).rejects.toThrow();
});
