-- 2026-12-09: Per-project choice: the project lead sees everything about money (crew rates included),
-- for projects that are the lead's own business. On a company job, leave it off.
-- Turns it on for the Jamison Remodel. Nothing is deleted; the project's other settings are kept.
create or replace function public.full_money(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role(p) in ('owner','admin')
    or (public.my_role(p) = 'lead' and coalesce((select (settings->>'lead_full_money')::boolean from public.projects where id = p), false)), false)
$$;
revoke execute on function public.full_money(uuid) from public, anon;
grant execute on function public.full_money(uuid) to authenticated;
select public._pol('crew_rates','crew_rates_read','select','public.full_money(project_id)');
select public._pol('crew_rates','crew_rates_insert','insert',null,'public.full_money(project_id)');
select public._pol('crew_rates','crew_rates_update','update','public.full_money(project_id)');
update public.projects set settings = coalesce(settings, '{}'::jsonb) || '{"lead_full_money": true}'::jsonb where name = 'Jamison Remodel';
select 'lead money ok' as result, name, settings->>'lead_full_money' as lead_full_money from public.projects where name = 'Jamison Remodel';
