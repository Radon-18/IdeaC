// First two migrations for the local atomic-init test. No network.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const approved=[
  {version:'202610170001',name:'core',sha256:'54a5b2e4d882cf6edb272d433198f99b8347c7af3aa01a97c1907cdb92f3d4e1'},
  {version:'202610170002',name:'jobs',sha256:'aec016823bec0dd7647edd34a72afd95b33de468be2a8f3afd19426e001b343b'},
] as const;

export function buildCloudInitialization() {
  const sources=approved.map(m=>{
    const bytes=readFileSync(resolve(root,`supabase/migrations/${m.version}_${m.name}.sql`));
    if(createHash('sha256').update(bytes).digest('hex')!==m.sha256)
      throw new Error(`Approved migration changed: ${m.version}_${m.name}.sql`);
    const text=bytes.toString('utf8'),tag=`$ideac_${m.name}_source$`;
    if(text.includes(tag))throw new Error('SQL quoting delimiter collision');
    return {...m,text,tag};
  });
  return `-- Test fixture for an empty local database. Not a deployment script.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
select pg_advisory_xact_lock(hashtextextended('IdeaC:approved-initialization',0));
do $ideac_preflight$
begin
  if current_user <> 'postgres' then raise exception 'Use the postgres role in SQL Editor'; end if;
  if exists(select 1 from pg_tables where schemaname='public') then
    raise exception 'Public schema is not empty; stop for review, never delete existing tables';
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    raise exception 'Migration history already initialized; stop and verify before retry';
  end if;
  if not exists(select 1 from pg_publication where pubname='supabase_realtime') then
    raise exception 'Realtime publication is missing; stop for review';
  end if;
end $ideac_preflight$;

-- Official migration bookkeeping. Keep originals in supabase/migrations/.
create schema if not exists supabase_migrations;
create table supabase_migrations.schema_migrations (
  version text primary key not null, statements text[], name text
);
revoke all on supabase_migrations.schema_migrations from public,anon,authenticated;

${sources.map(m=>`-- BEGIN APPROVED ${m.version}_${m.name}.sql (SHA256 ${m.sha256})
${m.text}
-- END APPROVED ${m.version}_${m.name}.sql
insert into supabase_migrations.schema_migrations(version,name,statements)
values('${m.version}','${m.name}',array[${m.tag}${m.text}${m.tag}]);
`).join('\n')}
do $ideac_verify$
declare table_name text;
begin
  foreach table_name in array array['records','record_history','operation_receipts','jobs','call_usage','worker_health']
  loop
    if not exists(select 1 from pg_tables t where t.schemaname='public' and t.tablename=table_name and t.rowsecurity) then
      raise exception 'RLS verification failed: %',table_name;
    end if;
    if has_table_privilege('anon','public.'||table_name,'SELECT,INSERT,UPDATE,DELETE')
      or has_table_privilege('authenticated','public.'||table_name,'INSERT,UPDATE,DELETE') then
      raise exception 'Client grants verification failed: %',table_name;
    end if;
  end loop;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='records') then
    raise exception 'Realtime records publication verification failed';
  end if;
end $ideac_verify$;
notify pgrst, 'reload schema';
commit;

select 'IDEAC_CORE_JOBS_APPLIED' as result,
  (select count(*) from pg_tables where schemaname='public') as business_tables,
  (select count(*) from pg_tables where schemaname='public' and rowsecurity) as rls_enabled_tables,
  (select count(*) from supabase_migrations.schema_migrations
    where version in ('202610170001','202610170002')) as recorded_migrations;
`;
}

