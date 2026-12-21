import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { buildCloudInitialization } from '../scripts/prepare-cloud-init';

async function database() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$select current_user::text$$;
    grant usage on schema auth to anon,authenticated,service_role;
    create publication supabase_realtime;`);
  return db;
}

test('approved bundle installs six private tables and records both original migrations atomically', async () => {
  const db=await database();
  try {
    await db.exec(buildCloudInitialization());
    const {rows}=await db.query<{tablename:string;rowsecurity:boolean}>("select tablename,rowsecurity from pg_tables where schemaname='public' order by tablename");
    expect(rows.map(r=>r.tablename)).toEqual(['call_usage','jobs','operation_receipts','record_history','records','worker_health']);
    expect(rows.every(r=>r.rowsecurity)).toBe(true);
    const history=await db.query<{version:string;name:string;statements:string[]}>(
      'select version,name,statements from supabase_migrations.schema_migrations order by version');
    expect(history.rows).toEqual([
      {version:'202610170001',name:'core',statements:[readFileSync('supabase/migrations/202610170001_core.sql','utf8')]},
      {version:'202610170002',name:'jobs',statements:[readFileSync('supabase/migrations/202610170002_jobs.sql','utf8')]},
    ]);
    expect((await db.query("select tablename from pg_publication_tables where pubname='supabase_realtime'")).rows).toEqual([{tablename:'records'}]);
    await db.exec('set role anon');
    await expect(db.exec('select * from public.records')).rejects.toThrow(/permission denied/);
    await db.exec('reset role; set role authenticated');
    expect((await db.query('select * from public.records')).rows).toEqual([]);
    await expect(db.exec('delete from public.records')).rejects.toThrow(/permission denied/);
    await expect(db.exec('select public.claim_job()')).rejects.toThrow(/permission denied/);
  } finally { await db.close(); }
},30000);

test('repeat run stops before changing existing tables or data',async()=>{
  const db=await database();
  try {
    await db.exec(buildCloudInitialization());
    await db.exec("insert into public.records(owner_id,id,kind,payload,version) values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','idea','{\"title\":\"keep\"}',1)");
    await expect(db.exec(buildCloudInitialization())).rejects.toThrow(/not empty|already initialized/i);
    await db.exec('rollback');
    expect((await db.query('select payload from public.records')).rows).toEqual([{payload:{title:'keep'}}]);
    expect((await db.query('select count(*)::int as n from supabase_migrations.schema_migrations')).rows).toEqual([{n:2}]);
  } finally { await db.close(); }
},30000);

test('unrelated existing table is preserved and initialization refuses to proceed',async()=>{
  const db=await database();
  try {
    await db.exec('create table public.existing_user_data(id int); insert into public.existing_user_data values(42)');
    await expect(db.exec(buildCloudInitialization())).rejects.toThrow(/not empty/i);
    await db.exec('rollback');
    expect((await db.query('select * from public.existing_user_data')).rows).toEqual([{id:42}]);
    expect((await db.query("select to_regclass('public.records')::text as table_name")).rows).toEqual([{table_name:null}]);
  } finally { await db.close(); }
},30000);

test('failure in jobs rolls back core tables and migration history too',async()=>{
  const db=await database();
  try {
    const original=buildCloudInitialization();
    expect(original).toContain('create table public.jobs (');
    const broken=original.replace('create table public.jobs (',"select 1 / 0;\ncreate table public.jobs (");
    await expect(db.exec(broken)).rejects.toThrow(/division by zero/);
    await db.exec('rollback');
    expect((await db.query("select tablename from pg_tables where schemaname='public'")).rows).toEqual([]);
    expect((await db.query("select to_regclass('supabase_migrations.schema_migrations')::text as table_name")).rows).toEqual([{table_name:null}]);
  } finally { await db.close(); }
},30000);
