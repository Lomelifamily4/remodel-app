-- 2026-12-16: Backups read many tables in one request.
-- Why: the nightly backup read one table per request; with 58 tables it went past Cloudflare's limit of about 50
-- requests per run (Dec 15 night). This function returns a batch of tables at once, so a full backup takes about 6 requests.
-- Additive only: one new function. Only the server (service role) can call it; nobody signed in to the app can.
create or replace function public.backup_export(p_tables text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text; out jsonb := '{}'::jsonb; rows jsonb;
begin
  foreach t in array coalesce(p_tables, '{}') loop
    if to_regclass(format('public.%I', t)) is null then
      out := out || jsonb_build_object(t, null);   -- a table that doesn't exist yet: reported, not an error
      continue;
    end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into rows;
    out := out || jsonb_build_object(t, rows);
  end loop;
  return out;
end $$;
revoke all on function public.backup_export(text[]) from public, anon, authenticated;
grant execute on function public.backup_export(text[]) to service_role;

select 'backup export ok' as result, jsonb_array_length(public.backup_export(array['projects'])->'projects') >= 0 as works;
