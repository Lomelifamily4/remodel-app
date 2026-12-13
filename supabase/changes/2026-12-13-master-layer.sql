-- 2026-12-13: Master layer. More than one job in one app, company owners and an office team.
-- Additive only: one new table, new columns with defaults, new functions, and updated rule functions.
-- Nothing is deleted or renamed. Take a backup first (Settings > Back up now, and Supabase > Database > Backups).
-- Safe to run more than once.
--
-- Who sees what after this runs:
--   * Company owners (Marc, John): every job, everything, including money and backups.
--   * Office team: every Mason Pacific job (not the pilot) to run the day. No contract, payments, budgets,
--     profit, crew rates, company totals or backups. Cannot add people.
--   * Everyone else: only the jobs they were added to, exactly as before.
--   * A project lead sees job money only on a job marked lead_full_money (Jamison). On Mason Pacific jobs a
--     lead gets status lights instead of dollars.
--   * Jamison is marked as a pilot: kept out of company totals.

-- 1. Company people --------------------------------------------------------
create table if not exists public.company_people (
  email text primary key,
  name text not null default '',
  role text not null default 'office',            -- owner | office
  language text not null default 'en',            -- 'en' | 'es-MX-SON'
  status text not null default 'active',          -- active | removed
  added_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint company_people_role_ok check (role in ('owner','office')),
  constraint company_people_status_ok check (status in ('active','removed')),
  constraint company_people_email_lower check (email = lower(email))
);
alter table public.company_people enable row level security;
grant select on public.company_people to authenticated, service_role;
grant insert, update on public.company_people to service_role;
drop trigger if exists company_people_audit on public.company_people;
create trigger company_people_audit before insert or update on public.company_people for each row execute function public.audit_change();
drop trigger if exists company_people_no_delete on public.company_people;
create trigger company_people_no_delete before delete on public.company_people for each row execute function public.no_delete();

-- 2. Job details -------------------------------------------------------------
alter table public.projects add column if not exists address text;
alter table public.projects add column if not exists is_pilot boolean not null default false;
alter table public.projects add column if not exists status text not null default 'active';   -- upcoming | active | done
alter table public.projects add column if not exists target_finish date;

-- 3. Roles -------------------------------------------------------------------
create or replace function public.company_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.company_people where email = public.jwt_email() and status = 'active'
$$;

-- Role from being added to this one job (what my_role used to be).
create or replace function public.job_role(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.members
  where project_id = p and email = public.jwt_email()
    and (status = 'active' or (status = 'invited' and invite_expires_at > now()))
$$;

-- Company owners are owners on every job. The office team works as job admin on every Mason Pacific job
-- they aren't otherwise on (never the pilot). Everyone else: their own job role, as before.
create or replace function public.my_role(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.company_role() = 'owner' and exists (select 1 from public.projects where id = p) then 'owner'
    else coalesce(public.job_role(p),
      case when public.company_role() = 'office' and exists (select 1 from public.projects where id = p and not is_pilot and archived_at is null) then 'admin' end)
  end
$$;

create or replace function public.is_office_only(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.company_role() = 'office' and public.job_role(p) is null
$$;

-- Contract, payments, approvals, changes. Leads only on a lead_full_money job. Office team never.
create or replace function public.sees_money(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case
    when public.company_role() = 'owner' and exists (select 1 from public.projects where id = p) then true
    when public.job_role(p) is null then false
    else (select case m.role
                   when 'owner' then true
                   when 'admin' then true
                   when 'lead' then coalesce((select (settings->>'lead_full_money')::boolean from public.projects where id = p), false)
                   else m.sees_money end
          from public.members m
          where m.project_id = p and m.email = public.jwt_email()
            and (m.status = 'active' or (m.status = 'invited' and m.invite_expires_at > now())))
  end, false)
$$;

-- Budgets, your cost behind changes and options, sub prices, crew rates.
create or replace function public.full_money(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case
    when public.company_role() = 'owner' and exists (select 1 from public.projects where id = p) then true
    when public.job_role(p) in ('owner','admin') then true
    when public.job_role(p) = 'lead' then coalesce((select (settings->>'lead_full_money')::boolean from public.projects where id = p), false)
    else false
  end, false)
$$;
revoke execute on function public.full_money(uuid) from public, anon;
grant execute on function public.full_money(uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['work_budgets','change_costs','option_costs','sub_agreements','crew_rates'] loop
    perform public._pol(t, t || '_read', 'select', 'public.full_money(project_id)');
    perform public._pol(t, t || '_insert', 'insert', null, 'public.full_money(project_id)');
    perform public._pol(t, t || '_update', 'update', 'public.full_money(project_id)');
  end loop;
end $$;
select public._pol('crew_rates','crew_rates_read','select','public.full_money(project_id)');
select public._pol('crew_rates','crew_rates_insert','insert',null,'public.full_money(project_id)');
select public._pol('crew_rates','crew_rates_update','update','public.full_money(project_id)');

-- Company people: you see your own row; company owners see everyone. Changes go through the functions below.
select public._pol('company_people','company_people_read','select','email = public.jwt_email() or public.company_role() = ''owner''');

-- 4. Jobs list -----------------------------------------------------------------
-- Old app versions still call my_projects: it now includes the jobs a company person can open.
create or replace function public.my_projects() returns table (project_id uuid, name text, role text, language text, sees_money boolean, member_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, public.my_role(p.id), coalesce(m.language, c.language, 'en'), public.sees_money(p.id), coalesce(nullif(m.name, ''), c.name, '')
  from public.projects p
  left join public.members m on m.project_id = p.id and m.email = public.jwt_email()
    and (m.status = 'active' or (m.status = 'invited' and m.invite_expires_at > now()))
  left join public.company_people c on c.email = public.jwt_email() and c.status = 'active'
  where p.archived_at is null and public.my_role(p.id) is not null
  order by p.is_pilot, p.created_at
$$;

create or replace function public.my_jobs() returns table (
  project_id uuid, name text, role text, language text, sees_money boolean, member_name text,
  address text, is_pilot boolean, status text, logo text, company_role text, lead_name text, target_finish date, created_at timestamptz, job_role text, settings jsonb)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, public.my_role(p.id), coalesce(m.language, c.language, 'en'), public.sees_money(p.id), coalesce(nullif(m.name, ''), c.name, ''),
    p.address, p.is_pilot, p.status, coalesce(p.branding->>'logo', ''), public.company_role(),
    (select coalesce(nullif(l.name, ''), l.email) from public.members l where l.project_id = p.id and l.role = 'lead' and l.status <> 'removed' order by l.created_at limit 1),
    p.target_finish, p.created_at, public.job_role(p.id), coalesce(p.settings, '{}'::jsonb)
  from public.projects p
  left join public.members m on m.project_id = p.id and m.email = public.jwt_email()
    and (m.status = 'active' or (m.status = 'invited' and m.invite_expires_at > now()))
  left join public.company_people c on c.email = public.jwt_email() and c.status = 'active'
  where p.archived_at is null and public.my_role(p.id) is not null
  order by p.is_pilot, p.created_at
$$;
revoke execute on function public.my_jobs() from public, anon;
grant execute on function public.my_jobs() to authenticated;

-- 5. New job (company owners only) ---------------------------------------------
create or replace function public.create_job(p_name text, p_address text, p_target date, p_logo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if public.company_role() is distinct from 'owner' then raise exception 'owners only'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name needed'; end if;
  if length(coalesce(p_logo, '')) > 400000 then raise exception 'logo too large'; end if;
  insert into public.projects(name, address, target_finish, branding, settings)
  values (trim(p_name), nullif(trim(p_address), ''), p_target,
          jsonb_build_object('business', 'Mason Pacific Remodeling') || case when coalesce(p_logo, '') <> '' then jsonb_build_object('logo', p_logo) else '{}'::jsonb end,
          '{"day_start":"07:00","day_end":"18:00","quiet_after":"21:00","quiet_until":"07:00","tz":"America/Los_Angeles"}'::jsonb)
  returning id into pid;
  -- Company owners join every new job as owner so they get its alerts.
  insert into public.members(project_id, email, name, role, status, joined_at, invited_by, sees_money)
  select pid, c.email, c.name, 'owner', 'active', now(), public.jwt_email(), true
  from public.company_people c where c.role = 'owner' and c.status = 'active'
  on conflict (project_id, email) do nothing;
  insert into public.threads(project_id, kind) values (pid, 'general');
  return pid;
end $$;
revoke execute on function public.create_job(text, text, date, text) from public, anon;
grant execute on function public.create_job(text, text, date, text) to authenticated;

-- Job details (name, address, target finish, status, logo). Owners only. Never deletes.
create or replace function public.update_job(p uuid, p_name text, p_address text, p_target date, p_status text, p_logo text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role(p) is distinct from 'owner' then return 'not_allowed'; end if;
  if p_status is not null and p_status not in ('upcoming','active','done') then return 'bad_status'; end if;
  if length(coalesce(p_logo, '')) > 400000 then return 'logo_too_large'; end if;
  update public.projects set
    name = coalesce(nullif(trim(p_name), ''), name),
    address = case when p_address is null then address else nullif(trim(p_address), '') end,
    target_finish = coalesce(p_target, target_finish),
    status = coalesce(p_status, status),
    branding = case when p_logo is null then branding else coalesce(branding, '{}'::jsonb) || jsonb_build_object('logo', p_logo) end
  where id = p;
  return 'ok';
end $$;
revoke execute on function public.update_job(uuid, text, text, date, text, text) from public, anon;
grant execute on function public.update_job(uuid, text, text, date, text, text) to authenticated;

-- 6. Company people (company owners only) ----------------------------------------
create or replace function public.set_company_person(p_email text, p_name text, p_role text, p_language text) returns text
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email));
begin
  if public.company_role() is distinct from 'owner' then return 'not_allowed'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'bad_email'; end if;
  if p_role not in ('owner','office') then return 'bad_role'; end if;
  if coalesce(p_language, 'en') not in ('en','es-MX-SON') then return 'bad_language'; end if;
  if e = public.jwt_email() and p_role <> 'owner' then return 'cant_change_self'; end if;
  insert into public.company_people(email, name, role, language, status)
  values (e, coalesce(trim(p_name), ''), p_role, coalesce(p_language, 'en'), 'active')
  on conflict (email) do update set name = coalesce(nullif(excluded.name, ''), company_people.name), role = excluded.role,
    language = excluded.language, status = 'active', removed_at = null;
  return 'ok';
end $$;
create or replace function public.remove_company_person(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email));
begin
  if public.company_role() is distinct from 'owner' then return 'not_allowed'; end if;
  if e = public.jwt_email() then return 'cant_remove_self'; end if;
  update public.company_people set status = 'removed', removed_at = now() where email = e and status = 'active';
  return 'ok';
end $$;
revoke execute on function public.set_company_person(text, text, text, text) from public, anon;
revoke execute on function public.remove_company_person(text) from public, anon;
grant execute on function public.set_company_person(text, text, text, text) to authenticated;
grant execute on function public.remove_company_person(text) to authenticated;

-- 7. Budget lights: status words only, no dollars. For the job team (lead scorecard). ------
-- Also: whether sub payments match agreed prices, the next payment step's name and late payment requests.
-- As of the end of last week (Sunday). Spent counts receipts, crew hours and what's still to pay
-- (ordered materials, the unpaid part of sub agreements). Watch = 90% of budget used. Over = past budget.
create or replace function public.budget_lights(p uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare asof date := (date_trunc('week', (now() at time zone 'America/Los_Angeles')::date)::date - 1);
  b_m bigint; b_l bigint; b_s bigint; s_m bigint; s_l bigint; s_s bigint;
  subs_over integer; subs_n integer; pay_next text; pay_late integer; pay_wait integer;
begin
  if not public.is_team(p) then return jsonb_build_object('ok', false); end if;
  select coalesce(sum(w.materials_cents),0), coalesce(sum(w.labor_cents),0), coalesce(sum(w.subs_cents),0) into b_m, b_l, b_s
    from public.work_budgets w join public.activities a on a.id = w.activity_id where w.project_id = p and a.archived_at is null;
  select coalesce(sum(case when c.is_return then -c.total_cents else c.total_cents end) filter (where coalesce(c.category,'materials') <> 'subs'),0),
         coalesce(sum(case when c.is_return then -c.total_cents else c.total_cents end) filter (where c.category = 'subs'),0)
    into s_m, s_s from public.costs c where c.project_id = p and c.archived_at is null and (c.spent_on is null or c.spent_on <= asof);
  s_m := s_m + coalesce((select sum(est_cents) from public.materials where project_id = p and archived_at is null and status <> 'picked_up' and cost_id is null), 0);
  s_s := s_s + coalesce((select sum(greatest(0, g.agreed_cents - coalesce((select sum(case when c.is_return then -c.total_cents else c.total_cents end) from public.costs c where c.agreement_id = g.id and c.archived_at is null), 0)))
                          from public.sub_agreements g where g.project_id = p and g.archived_at is null), 0);
  select coalesce(sum(cost_cents),0) into s_l from public.crew_logs where project_id = p and work_day <= asof;
  -- Sub invoice check: has any sub been paid more than their agreed price? (a yes/no, no amounts)
  select count(*) filter (where paid > g_agreed), count(*) into subs_over, subs_n from (
    select g.agreed_cents as g_agreed, coalesce((select sum(case when c.is_return then -c.total_cents else c.total_cents end) from public.costs c where c.agreement_id = g.id and c.archived_at is null), 0) as paid
    from public.sub_agreements g where g.project_id = p and g.archived_at is null) x;
  -- Payments for the lead's scorecard: the next step's name and how many requests are late. No amounts.
  select ps.label into pay_next from public.payment_schedule ps
    where ps.project_id = p and ps.archived_at is null and not exists (select 1 from public.payments y where y.schedule_id = ps.id and y.status = 'received')
    order by ps.n limit 1;
  select count(*) filter (where status = 'requested' and coalesce(requested_at, created_at) < now() - interval '7 days'),
         count(*) filter (where status in ('requested','sent'))
    into pay_late, pay_wait from public.payments where project_id = p;
  return jsonb_build_object('ok', true, 'asof', asof,
    'sub_invoices', case when subs_n = 0 then 'none' when subs_over > 0 then 'check' else 'match' end,
    'pay_next', pay_next, 'pay_late', pay_late, 'pay_waiting', pay_wait,
    'materials', case when b_m = 0 then 'none' when s_m > b_m then 'over' when s_m >= b_m * 0.9 then 'watch' else 'ok' end,
    'labor',     case when b_l = 0 then 'none' when s_l > b_l then 'over' when s_l >= b_l * 0.9 then 'watch' else 'ok' end,
    'subs',      case when b_s = 0 then 'none' when s_s > b_s then 'over' when s_s >= b_s * 0.9 then 'watch' else 'ok' end);
end $$;
revoke execute on function public.budget_lights(uuid) from public, anon;
grant execute on function public.budget_lights(uuid) to authenticated;

-- 8. Starting data ---------------------------------------------------------------
insert into public.company_people(email, name, role, added_by) values ('marc@masonpacificconstruction.com', 'Marc Lomeli', 'owner', 'setup')
  on conflict (email) do nothing;
-- Jamison is Ramon's own job: he keeps seeing its money (same as the 2026-12-09 change).
update public.projects set is_pilot = true,
  settings = coalesce(settings, '{}'::jsonb) || '{"lead_full_money": true}'::jsonb,
  branding = coalesce(branding, '{}'::jsonb) || case when coalesce(branding->>'logo', '') = '' then '{"logo":"/brand/logo.png"}'::jsonb else '{}'::jsonb end
  where name = 'Jamison Remodel';

select 'master layer ok' as result,
  (select count(*) from public.company_people where status = 'active') as company_people,
  (select string_agg(name || case when is_pilot then ' (pilot)' else '' end, ', ') from public.projects where archived_at is null) as jobs,
  (select settings->>'lead_full_money' from public.projects where name = 'Jamison Remodel') as jamison_lead_sees_money;
