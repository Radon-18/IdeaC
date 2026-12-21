import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {test,expect} from 'vitest';
test('device credentials are private and brief leases prevent overlapping generations',async()=>{
 const db=new PGlite();try{
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(readFileSync('supabase/migrations/202610290003_brief_notifications.sql','utf8'));
  for(const role of ['anon','authenticated']){await db.exec(`set role ${role}`);await expect(db.exec('select * from public.brief_devices')).rejects.toThrow(/permission denied/);await expect(db.exec("select public.claim_brief_day('00000000-0000-4000-8000-000000000001','2026-10-29')")).rejects.toThrow(/permission denied/);await db.exec('reset role');}
  await db.exec('set role service_role');const sql="select public.claim_brief_day('00000000-0000-4000-8000-000000000001','2026-10-29') as lease";
  const first=await db.query<{lease:string}>(sql);expect(first.rows[0].lease).toBeTruthy();expect((await db.query<{lease:null}>(sql)).rows[0].lease).toBeNull();
  const done=await db.query<{ok:boolean}>("select public.finish_brief_day('00000000-0000-4000-8000-000000000001','2026-10-29',$1,null) as ok",[first.rows[0].lease]);expect(done.rows[0].ok).toBe(true);expect((await db.query<{lease:null}>(sql)).rows[0].lease).toBeNull();
  const device={id:crypto.randomUUID(),owner_id:crypto.randomUUID(),kind:'web',subscription:{endpoint:'https://example.invalid'},preview:false,enabled:true,last_day:null,next_attempt_at:'2020-01-01',expires_at:'2100-01-01'};
  await db.query('select public.register_brief_device($1)',[JSON.stringify(device)]);
  await expect(db.query('select public.register_brief_device($1)',[JSON.stringify({...device,owner_id:crypto.randomUUID()})])).rejects.toThrow(/another account/);
  const claim='select public.claim_brief_delivery($1,$2) as delivery';expect((await db.query<{delivery:unknown}>(claim,[device.id,'2026-10-29'])).rows[0].delivery).toBeTruthy();expect((await db.query<{delivery:unknown}>(claim,[device.id,'2026-10-29'])).rows[0].delivery).toBeNull();
  await db.query("update public.brief_devices set next_attempt_at='2020-01-01',enabled=false where id=$1",[device.id]);expect((await db.query<{delivery:unknown}>(claim,[device.id,'2026-10-29'])).rows[0].delivery).toBeNull();
 }finally{await db.close();}
},30000);
