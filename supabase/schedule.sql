-- Run only after configuring Vault secrets in your own Supabase project.
-- Vault names: idealab_worker_url (full /functions/v1/worker URL), idealab_cron_secret.
-- Secret values must match the worker CRON_SECRET; do not commit them to this file.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
do $$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='idealab_worker_url') or not exists(select 1 from vault.decrypted_secrets where name='idealab_cron_secret') then
  raise exception 'Configure idealab_worker_url and idealab_cron_secret in Vault first';
 end if;
 if exists(select 1 from cron.job where jobname='idealab-worker-every-minute') then
  perform cron.unschedule('idealab-worker-every-minute');
 end if;
end $$;
select cron.schedule('idealab-worker-every-minute','* * * * *',$job$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='idealab_worker_url' limit 1),
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='idealab_cron_secret' limit 1)),
  body := '{}'::jsonb, timeout_milliseconds := 180000
 );
$job$);
