-- 2026-12-15: Phases, job expenses and close-out.
-- A job can run in phases (Phase 1 demo, Phase 2 landscaping …). Each phase has its own estimate lines, contract, bills,
-- final bill and a saved close-out report (scorecard snapshot). When the last phase is done, the whole job is closed.
-- Job expenses (gas, food and water, tools, dump fees, rentals) are receipts with their own kind; tools can count only
-- part of their cost against the job.
-- Additive only: one new table, new columns with defaults, new functions; two policies and accept_estimate are replaced
-- with versions that do the same for one-phase jobs. Nothing existing is removed. Safe to run twice.
-- Run after: estimate (2026-12-13), estimate-actual (2026-12-14), contracts (2026-12-15).

-- 1. Phases. Row n of a job; the open one is the phase in progress. A job with no rows is in Phase 1.
create table if not exists public.job_phases (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  n integer not null,
  name text not null default '',
  status text not null default 'open',            -- open | closed
  started_on date,                                -- first day that belongs to this phase (null = start of the job)
  closed_on date,                                 -- last day that belongs to this phase
  closed_at timestamptz, closed_by text,
  estimate_agreement_id uuid references public.agreements(id),   -- the signed estimate/contract for this phase
  final_bill_agreement_id uuid references public.agreements(id), -- the final bill the family confirmed
  report jsonb,                                   -- the close-out report as it stood when closed (never changed after)
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (project_id, n),
  constraint job_phases_status_ok check (status in ('open','closed'))
);
alter table public.job_phases enable row level security;
grant select, insert, update on public.job_phases to authenticated, service_role;
drop trigger if exists job_phases_audit on public.job_phases;
create trigger job_phases_audit before insert or update on public.job_phases for each row execute function public.audit_change();
drop trigger if exists job_phases_no_delete on public.job_phases;
create trigger job_phases_no_delete before delete on public.job_phases for each row execute function public.no_delete();
-- Rows (with the money report) are read by full-money people only. Everyone else on the job gets names and dates from job_phase_list().
select public._pol('job_phases', 'job_phases_read', 'select', 'public.full_money(project_id)');
-- Writes only through the functions below.
create or replace function public.job_phase_list(p uuid) returns table (n integer, name text, status text, started_on date, closed_on date)
language sql stable security definer set search_path = public as $$
  select n, name, status, started_on, closed_on from public.job_phases where project_id = p and archived_at is null and public.is_member(p) order by n
$$;
revoke execute on function public.job_phase_list(uuid) from public, anon;
grant execute on function public.job_phase_list(uuid) to authenticated;

-- A closed report is permanent.
create or replace function public.job_phases_guard() returns trigger language plpgsql as $$
begin
  if old.status = 'closed' and (new.report is distinct from old.report or new.closed_on is distinct from old.closed_on or new.n <> old.n) then
    raise exception 'a closed phase is permanent';
  end if;
  return new;
end $$;
drop trigger if exists job_phases_guard on public.job_phases;
create trigger job_phases_guard before update on public.job_phases for each row execute function public.job_phases_guard();

-- 2. Estimate lines belong to a phase. Existing lines are Phase 1.
alter table public.estimate_lines add column if not exists phase integer not null default 1;
create or replace function public.phase_closed(p uuid, n integer) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.job_phases where project_id = p and n = phase_closed.n and status = 'closed')
$$;
grant execute on function public.phase_closed(uuid, integer) to authenticated;
-- Same rules as before, plus: a closed phase's lines can't be added to or changed.
select public._pol('estimate_lines','estimate_lines_insert','insert',null,'public.full_money(project_id) and not public.phase_closed(project_id, phase) and (section = ''addon'' or not public.estimate_locked(project_id))');
select public._pol('estimate_lines','estimate_lines_update','update','public.full_money(project_id) and not public.phase_closed(project_id, phase) and (section = ''addon'' or not public.estimate_locked(project_id))');

-- Scope without prices for no-money leads, now with the phase (estimate_scope stays as it was).
create or replace function public.estimate_scope_phased(p uuid) returns table (id uuid, n integer, section text, title text, details text, unit text, est_qty numeric, activity_id uuid, status text, used numeric, phase integer)
language sql stable security definer set search_path = public as $$
  select l.id, l.n, l.section, l.title, l.details, l.unit, l.est_qty, l.activity_id, l.status,
         coalesce((select sum(u.qty) from public.estimate_usage u where u.line_id = l.id and u.archived_at is null), 0), l.phase
  from public.estimate_lines l
  where l.project_id = p and l.archived_at is null and public.is_team(p)
  order by l.phase, l.section, l.n
$$;
revoke execute on function public.estimate_scope_phased(uuid) from public, anon;
grant execute on function public.estimate_scope_phased(uuid) to authenticated;

-- The contract total is every signed estimate contract on the job (one per phase), not only the latest.
create or replace function public.accept_estimate(p_agreement uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a record; tot bigint;
begin
  select * into a from public.agreements where id = p_agreement;
  if a.id is null then return 'not_found'; end if;
  if not public.is_member(a.project_id) then return 'not_allowed'; end if;
  if a.kind <> 'contract' or coalesce(a.body->>'estimate', '') <> 'true' then return 'not_estimate'; end if;
  if a.status <> 'complete' then return 'not_signed'; end if;
  if exists (select 1 from public.estimates where project_id = a.project_id and status = 'accepted' and agreement_id = a.id) then return 'ok'; end if;
  insert into public.estimates(project_id, status) values (a.project_id, 'draft') on conflict (project_id) do nothing;
  update public.estimates set status = 'accepted', accepted_at = coalesce(a.completed_at, now()), agreement_id = a.id, updated_at = now() where project_id = a.project_id;
  select coalesce(sum(x.amount_cents), 0) into tot from public.agreements x
   where x.project_id = a.project_id and x.kind = 'contract' and coalesce(x.body->>'estimate', '') = 'true' and x.status = 'complete' and x.cancelled_at is null and x.archived_at is null;
  insert into public.contract(project_id, total_cents, signed_on) values (a.project_id, tot, coalesce(a.completed_at, now())::date)
    on conflict (project_id) do update set total_cents = excluded.total_cents, updated_at = now();
  return 'ok';
end $$;
revoke execute on function public.accept_estimate(uuid) from public, anon;
grant execute on function public.accept_estimate(uuid) to authenticated;

-- 3. Close a phase: saves the report for good. Full-money people only (owners, company owners, a lead with full money).
create or replace function public.close_phase(p_project uuid, p_n integer, p_name text, p_closed_on date, p_report jsonb, p_final_bill uuid)
returns text language plpgsql security definer set search_path = public as $$
declare cur record; est uuid;
begin
  if not public.full_money(p_project) then return 'not_allowed'; end if;
  if p_report is null then return 'no_report'; end if;
  select * into cur from public.job_phases where project_id = p_project and n = p_n;
  if cur.id is not null and cur.status = 'closed' then return 'already'; end if;
  if exists (select 1 from public.job_phases where project_id = p_project and n > p_n) then return 'not_current'; end if;
  select agreement_id into est from public.estimates where project_id = p_project and status = 'accepted';
  if cur.id is null then
    insert into public.job_phases(project_id, n, name, status, closed_on, closed_at, closed_by, estimate_agreement_id, final_bill_agreement_id, report)
    values (p_project, p_n, coalesce(nullif(p_name, ''), 'Phase ' || p_n), 'closed', coalesce(p_closed_on, current_date), now(), public.jwt_email(), est, p_final_bill, p_report);
  else
    update public.job_phases set name = coalesce(nullif(p_name, ''), name), status = 'closed', closed_on = coalesce(p_closed_on, current_date), closed_at = now(),
      closed_by = public.jwt_email(), estimate_agreement_id = coalesce(estimate_agreement_id, est), final_bill_agreement_id = p_final_bill, report = p_report where id = cur.id;
  end if;
  return 'ok';
end $$;
revoke execute on function public.close_phase(uuid, integer, text, date, jsonb, uuid) from public, anon;
grant execute on function public.close_phase(uuid, integer, text, date, jsonb, uuid) to authenticated;

-- Start the next phase: a fresh estimate (the closed phase keeps its lines, contract and report).
create or replace function public.start_phase(p_project uuid, p_name text, p_start date) returns integer
language plpgsql security definer set search_path = public as $$
declare last_n integer; last_closed boolean;
begin
  if not public.full_money(p_project) then raise exception 'not allowed'; end if;
  select n, status = 'closed' into last_n, last_closed from public.job_phases where project_id = p_project order by n desc limit 1;
  if last_n is null or not last_closed then raise exception 'close the current phase first'; end if;
  insert into public.job_phases(project_id, n, name, status, started_on) values (p_project, last_n + 1, coalesce(nullif(p_name, ''), 'Phase ' || (last_n + 1)), 'open', coalesce(p_start, current_date));
  update public.estimates set status = 'draft', agreement_id = null, sent_at = null, accepted_at = null, notes = null, updated_at = now() where project_id = p_project;
  return last_n + 1;
end $$;
revoke execute on function public.start_phase(uuid, text, date) from public, anon;
grant execute on function public.start_phase(uuid, text, date) to authenticated;

-- 4. Close the whole job (after the last phase): status 'done' (listed last in All jobs, out of the active totals) and closed_at.
--    It stays readable; nothing is removed. Reopening sets it back to active.
alter table public.projects add column if not exists closed_at timestamptz;
create or replace function public.close_job(p_project uuid, p_reopen boolean default false) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.full_money(p_project) then return 'not_allowed'; end if;
  if not p_reopen and exists (select 1 from public.job_phases where project_id = p_project and status = 'open') then return 'phase_open'; end if;
  if not p_reopen and not exists (select 1 from public.job_phases where project_id = p_project and status = 'closed') then return 'no_phase'; end if;
  update public.projects set closed_at = case when p_reopen then null else now() end, status = case when p_reopen then 'active' else 'done' end where id = p_project;
  return 'ok';
end $$;
revoke execute on function public.close_job(uuid, boolean) from public, anon;
grant execute on function public.close_job(uuid, boolean) to authenticated;

-- 5. Job expenses: costs.category can now be exp_gas, exp_food, exp_tools, exp_dump, exp_rental, exp_other.
--    job_pct: how much of the receipt counts against this job (tools you'll reuse: less than 100).
alter table public.costs add column if not exists job_pct numeric not null default 100;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'costs_job_pct_ok') then
    alter table public.costs add constraint costs_job_pct_ok check (job_pct >= 0 and job_pct <= 100);
  end if;
end $$;

select 'phases ok' as result,
  (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'estimate_lines' and column_name = 'phase') or (table_name = 'costs' and column_name = 'job_pct') or (table_name = 'projects' and column_name = 'closed_at'))) as columns_ready;
