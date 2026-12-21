import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'vitest';

// Isolated PostgreSQL WASM only. No network, Supabase credentials or real IndexedDB.
const sql = new PGlite();
const ownerA = '00000000-0000-4000-8000-000000000001';
const ownerB = '00000000-0000-4000-8000-000000000002';
const recordA = '00000000-0000-4000-8000-000000000011';
const recordB = '00000000-0000-4000-8000-000000000012';
const deleted = '00000000-0000-4000-8000-000000000013';
const unknown = '00000000-0000-4000-8000-000000000014';
const device = () => crypto.randomUUID();
const ack = (d: string | null, versions: unknown) => sql.query(
  'select public.acknowledge_records($1::uuid,$2::jsonb) as result', [d, JSON.stringify(versions)],
);
const receipts = (d: string) => sql.query<{received_version: number; received_at: string}>(
  'select received_version,received_at::text from public.device_sync_receipts where device_id=$1::uuid', [d],
);
async function asUser(id: string = ownerA) {
  await sql.exec('reset role');
  await sql.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await sql.exec('set role authenticated');
}

beforeAll(async () => {
  await sql.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$select current_user::text$$;
    grant usage on schema auth to authenticated,anon,service_role;
    -- An isolated event-trigger fixture: verifies revoking EXECUTE preserves DDL triggers.
    create function public.rls_auto_enable() returns event_trigger language plpgsql
    security definer set search_path=pg_catalog as $$
    declare cmd record;
    begin
      for cmd in select * from pg_event_trigger_ddl_commands()
        where object_type='table' and schema_name='public'
      loop execute format('alter table %s enable row level security',cmd.object_identity); end loop;
    end $$;
    create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE')
      execute function public.rls_auto_enable();
  `);
  await sql.exec(readFileSync('supabase/migrations/202610170001_core.sql','utf8'));
  await sql.exec(readFileSync('supabase/migration-drafts/202610190001_device_receipts.sql','utf8'));
  await sql.exec(readFileSync('supabase/migration-drafts/202610190002_rls_helper_permissions.sql','utf8'));
  await sql.query(`insert into public.records(owner_id,id,kind,payload,version,deleted) values
    ($1,$3,'idea','{}',3,false),($2,$4,'idea','{}',1,false),($1,$5,'idea','{}',2,true)`,
    [ownerA,ownerB,recordA,recordB,deleted]);
}, 30000);
afterAll(async () => { await sql.close(); });

test('device acknowledgement keeps one monotonic version and does not refresh duplicate timestamps', async () => {
  await asUser(); const d=device();
  await ack(d,[{id:recordA,version:2}]); const first=(await receipts(d)).rows[0];
  await ack(d,[{id:recordA,version:2}]); await ack(d,[{id:recordA,version:1}]);
  expect((await receipts(d)).rows).toEqual([first]);
  await ack(d,[{id:recordA,version:3}]);
  expect((await receipts(d)).rows).toMatchObject([{received_version:3}]);
});

test('a second device has a separate receipt and tombstones can be acknowledged', async () => {
  await asUser(); const a=device(),b=device();
  await ack(a,[{id:recordA,version:3}]);
  expect((await receipts(b)).rows).toHaveLength(0);
  await ack(b,[{id:recordA,version:3},{id:deleted,version:2}]);
  expect((await receipts(b)).rows).toHaveLength(2);
});

test('RLS hides another account receipts and rejects mixed-owner batch atomically', async () => {
  await asUser(); const a=device(); await ack(a,[{id:recordA,version:3}]);
  await asUser(ownerB);
  expect((await receipts(a)).rows).toHaveLength(0);
  const b=device();
  await expect(ack(b,[{id:recordB,version:1},{id:recordA,version:3}])).rejects.toThrow();
  expect((await receipts(b)).rows).toHaveLength(0);
  await ack(b,[{id:recordB,version:1}]);
  expect((await receipts(b)).rows).toHaveLength(1);
});

test('anonymous and missing-session requests cannot acknowledge any data', async () => {
  await sql.exec('reset role; set role anon');
  await expect(ack(device(),[{id:recordA,version:1}])).rejects.toThrow(/permission denied/i);
  await asUser('');
  await expect(ack(device(),[{id:recordA,version:1}])).rejects.toThrow(/Authentication required/);
});

test('authenticated clients cannot bypass RPC with direct INSERT UPDATE or DELETE', async () => {
  await asUser(); const d=device(); await ack(d,[{id:recordA,version:1}]);
  await expect(sql.query('insert into public.device_sync_receipts(owner_id,record_id,device_id,received_version) values($1,$2,$3,1)',[ownerA,recordA,device()])).rejects.toThrow(/permission denied/i);
  await expect(sql.exec('update public.device_sync_receipts set received_version=99')).rejects.toThrow(/permission denied/i);
  await expect(sql.exec('delete from public.device_sync_receipts')).rejects.toThrow(/permission denied/i);
  expect((await receipts(d)).rows).toMatchObject([{received_version:1}]);
});

test.each([
  ['future version',[{id:recordA,version:4}]],
  ['unknown record',[{id:unknown,version:1}]],
  ['duplicate IDs',[{id:recordA,version:1},{id:recordA,version:2}]],
  ['zero version',[{id:recordA,version:0}]],
  ['fractional version',[{id:recordA,version:1.5}]],
  ['string version',[{id:recordA,version:'1'}]],
  ['missing version',[{id:recordA}]],
  ['invalid UUID',[{id:'bad',version:1}]],
  ['object instead of array',{id:recordA,version:1}],
  ['empty batch',[]],
  ['oversize batch',Array.from({length:201},()=>({id:recordA,version:1}))],
])('invalid receipt: %s leaves no partial rows',async (_label,batch) => {
  await asUser(); const d=device();
  await expect(ack(d,batch)).rejects.toThrow();
  expect((await receipts(d)).rows).toHaveLength(0);
});

test('a null device is rejected', async () => {
  await asUser(); await expect(ack(null,[{id:recordA,version:1}])).rejects.toThrow(/Invalid device/);
});

test('failed second acknowledgement rolls back earlier writes in the same batch', async () => {
  await asUser(); const d=device();
  await expect(ack(d,[{id:recordA,version:3},{id:unknown,version:1}])).rejects.toThrow();
  expect((await receipts(d)).rows).toHaveLength(0);
});

test('RLS helper permissions are restricted while its event trigger and owner privileges remain intact', async () => {
  await sql.exec('reset role');
  const {rows}=await sql.query<{anon:boolean;authenticated:boolean;owner:boolean}>(`select
    has_function_privilege('anon','public.rls_auto_enable()','EXECUTE') as anon,
    has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE') as authenticated,
    has_function_privilege(current_user,'public.rls_auto_enable()','EXECUTE') as owner`);
  expect(rows[0]).toEqual({anon:false,authenticated:false,owner:true});
  await sql.exec('create table public.audit_trigger_probe(id integer)');
  const check=await sql.query<{relrowsecurity:boolean}>("select relrowsecurity from pg_class where oid='public.audit_trigger_probe'::regclass");
  expect(check.rows[0].relrowsecurity).toBe(true);
});

test('receipt rollback disables client access and retains all records and receipts', async () => {
  await asUser(); const d=device(); await ack(d,[{id:recordA,version:3}]);
  await sql.exec('reset role');
  const count=await sql.query('select count(*)::int as n from public.device_sync_receipts');
  await sql.exec(readFileSync('supabase/migration-drafts/rollback/disable_device_receipts.sql','utf8'));
  await asUser();
  await expect(ack(d,[{id:recordA,version:3}])).rejects.toThrow(/permission denied/i);
  await expect(receipts(d)).rejects.toThrow(/permission denied/i);
  await sql.exec('reset role');
  expect((await sql.query('select count(*)::int as n from public.device_sync_receipts')).rows).toEqual(count.rows);
  expect((await sql.query('select count(*)::int as n from public.records')).rows).toEqual([{n:3}]);
});

test('helper rollback restores prior effective grants without replacing its definition', async () => {
  await sql.exec('reset role');
  const before=await sql.query("select pg_get_functiondef('public.rls_auto_enable()'::regprocedure) as definition");
  await sql.exec(readFileSync('supabase/migration-drafts/rollback/restore_rls_helper_permissions.sql','utf8'));
  const {rows}=await sql.query("select has_function_privilege('anon','public.rls_auto_enable()','EXECUTE') as anon, has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE') as authenticated");
  expect(rows[0]).toEqual({anon:true,authenticated:true});
  expect((await sql.query("select pg_get_functiondef('public.rls_auto_enable()'::regprocedure) as definition")).rows).toEqual(before.rows);
});
