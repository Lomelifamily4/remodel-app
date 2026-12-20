-- 2026-12-19: a flat price for a set number of labor days ("$10,000 flat, about 4 days of labor").
-- Additive: one new column on estimate lines. Only flat-price lines use it; the price never depends on it.
alter table public.estimate_lines add column if not exists est_days numeric
  constraint estimate_lines_days_ok check (est_days is null or (est_days > 0 and est_days <= 365));

-- Leads and office people without money read the estimate's scope (no prices). This version adds the days on flat lines,
-- and its "used" leaves out the billing records on flat lines (only days worked). Safe to run again.
create or replace function public.estimate_scope_days(p uuid) returns table (id uuid, n integer, section text, title text, details text, unit text, est_qty numeric, est_days numeric, activity_id uuid, status text, used numeric, phase integer)
language sql stable security definer set search_path = public as $$
  select l.id, l.n, l.section, l.title, l.details, l.unit, l.est_qty, l.est_days, l.activity_id, l.status,
         coalesce((select sum(u.qty) from public.estimate_usage u where u.line_id = l.id and u.archived_at is null and not (l.unit = 'lump' and u.billed_schedule_id is not null)), 0), l.phase
  from public.estimate_lines l
  where l.project_id = p and l.archived_at is null and public.is_team(p)
  order by l.phase, l.section, l.n
$$;
revoke execute on function public.estimate_scope_days(uuid) from public, anon;
grant execute on function public.estimate_scope_days(uuid) to authenticated;

select 'flat days ok' as result;
