-- No changes to notes, auth, existing budgets or their policies.
-- Requires Supabase Vault. Only a verified server identity can use these RPCs.
create table public.ai_chat_keys (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 provider text check(provider in ('deepseek','openai')),
 secret_id uuid unique,
 usage_day date,
 calls int not null default 0 check(calls between 0 and 10),
 check ((provider is null) = (secret_id is null))
);
create table public.ai_pool_window (
 singleton boolean primary key default true check (singleton),
 empty_day date not null
);
alter table public.ai_chat_keys enable row level security;
alter table public.ai_pool_window enable row level security;
revoke all on public.ai_chat_keys,public.ai_pool_window from public,anon,authenticated,service_role;

create function public.retire_chat_key() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.secret_id is not null and (tg_op='DELETE' or old.secret_id is distinct from new.secret_id) then
  delete from vault.secrets where id=old.secret_id;
 end if;
 return null;
end $$;
create trigger retire_chat_key after update of secret_id or delete on public.ai_chat_keys
 for each row execute function public.retire_chat_key();

create function public.save_chat_key(p_owner uuid,p_provider text,p_key text) returns void
language plpgsql security definer set search_path='' as $$
declare fresh uuid;
begin
 if p_provider is null and p_key is null then
  update public.ai_chat_keys set secret_id=null,provider=null where owner_id=p_owner;
  return;
 end if;
 if p_provider is null or p_provider not in ('deepseek','openai') or p_key is null
    or length(p_key)>503 or p_key !~ '^sk-[a-zA-Z0-9_-]{16,}$' then raise exception 'Invalid configuration'; end if;
 fresh:=vault.create_secret(p_key);
 insert into public.ai_chat_keys(owner_id,provider,secret_id) values(p_owner,p_provider,fresh)
 on conflict(owner_id) do update set provider=excluded.provider,secret_id=excluded.secret_id;
end $$;

create function public.ai_meter(p_owner uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'personalProvider',k.provider,
  'personalUsed',case when k.usage_day=(now() at time zone 'Asia/Shanghai')::date then k.calls else 0 end,
  'poolEmpty',exists(select 1 from public.ai_pool_window where empty_day=(now() at time zone 'UTC')::date))
 from (values (p_owner)) as o(id) left join public.ai_chat_keys k on k.owner_id=o.id;
$$;
create function public.read_chat_key(p_owner uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('provider',k.provider,'key',s.decrypted_secret,'revision',k.secret_id)
 from public.ai_chat_keys k left join vault.decrypted_secrets s on s.id=k.secret_id
 where k.owner_id=p_owner and k.secret_id is not null;
$$;
create function public.reserve_chat_key(p_owner uuid,p_revision uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'Asia/Shanghai')::date;
begin
 update public.ai_chat_keys
 set calls=case when usage_day=today then calls+1 else 1 end,usage_day=today
 where owner_id=p_owner and secret_id=p_revision and (usage_day is distinct from today or calls<10);
 return found;
end $$;
create function public.mark_ai_pool_empty() returns void
language sql security definer set search_path='' as $$
 insert into public.ai_pool_window(empty_day) values((now() at time zone 'UTC')::date)
 on conflict(singleton) do update set empty_day=excluded.empty_day;
$$;
revoke all on function public.retire_chat_key(), public.save_chat_key(uuid,text,text), public.ai_meter(uuid),
 public.read_chat_key(uuid), public.reserve_chat_key(uuid,uuid), public.mark_ai_pool_empty() from public,anon,authenticated,service_role;
grant execute on function public.save_chat_key(uuid,text,text), public.ai_meter(uuid),
 public.read_chat_key(uuid), public.reserve_chat_key(uuid,uuid), public.mark_ai_pool_empty() to service_role;
