-- REVIEW DRAFT ONLY. Restores effective grants observed on 2026-10-19, not ACL null.
-- This reopens the original advisory. Do not run unless explicitly approved.
-- Recheck ownership/ACL/definition for intervening changes before using this file.
begin;
grant execute on function public.rls_auto_enable() to public;
commit;
