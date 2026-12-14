-- 2026-12-14: Estimate vs actual. Receipts tied to an estimate line, the date and time of each logged day or load,
-- flat and at-cost items billed through "Bill it", and the family's "OK, got it" when the job goes past the estimate.
-- Additive only: new columns and one new table. Take a backup first (Settings > Back up now). Safe to run more than once.

-- 1. Receipts: which estimate line they're for, and the invoice an at-cost receipt was billed on (set once).
alter table public.costs add column if not exists estimate_line_id uuid references public.estimate_lines(id);
alter table public.costs add column if not exists billed_schedule_id uuid references public.payment_schedule(id);
alter table public.cost_lines add column if not exists estimate_line_id uuid references public.estimate_lines(id);

-- 2. Usage: the time it happened (the day was already there) and an optional ticket photo (team only).
alter table public.estimate_usage add column if not exists logged_at timestamptz;
alter table public.estimate_usage add column if not exists attachment_id uuid references public.attachments(id);
create or replace function public.estimate_usage_guard() returns trigger
language plpgsql as $$
begin
  if new.line_id <> old.line_id or new.day <> old.day or new.qty <> old.qty or coalesce(new.note,'') <> coalesce(old.note,'')
     or new.created_by is distinct from old.created_by or new.logged_at is distinct from old.logged_at or new.attachment_id is distinct from old.attachment_id then
    raise exception 'usage records are permanent: archive this one and add the right one';
  end if;
  if old.billed_schedule_id is not null and new.billed_schedule_id is distinct from old.billed_schedule_id then raise exception 'already billed'; end if;
  return new;
end $$;

-- A billed receipt stays billed (no double billing, no un-billing).
create or replace function public.cost_billed_guard() returns trigger
language plpgsql as $$
begin
  if old.billed_schedule_id is not null and new.billed_schedule_id is distinct from old.billed_schedule_id then raise exception 'already billed'; end if;
  return new;
end $$;
drop trigger if exists cost_billed_guard on public.costs;
create trigger cost_billed_guard before update on public.costs for each row execute function public.cost_billed_guard();

-- 3. Going past the estimate: a heads-up the family sees, and their "OK, got it" (permanent, with the time).
create table if not exists public.estimate_notices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  line_id uuid not null references public.estimate_lines(id),
  used_qty numeric not null,                     -- how much was used when it went over
  est_qty numeric not null,                      -- the estimate at that time
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by text,
  archived_at timestamptz
);
create index if not exists estimate_notices_project on public.estimate_notices(project_id);
alter table public.estimate_notices enable row level security;
grant select, insert, update on public.estimate_notices to authenticated, service_role;
drop trigger if exists estimate_notices_audit on public.estimate_notices;
create trigger estimate_notices_audit before insert or update on public.estimate_notices for each row execute function public.audit_change();
drop trigger if exists estimate_notices_no_delete on public.estimate_notices;
create trigger estimate_notices_no_delete before delete on public.estimate_notices for each row execute function public.no_delete();
select public._pol('estimate_notices','estimate_notices_read','select','public.is_team(project_id) or (public.sees_money(project_id) and public.estimate_shown(project_id))');
select public._pol('estimate_notices','estimate_notices_insert','insert',null,'public.is_team(project_id)');
-- The team may only archive a notice; the family's OK goes through ack_estimate_notice().
select public._pol('estimate_notices','estimate_notices_update','update','public.is_team(project_id)');
create or replace function public.estimate_notice_guard() returns trigger
language plpgsql as $$
begin
  if new.line_id <> old.line_id or new.used_qty <> old.used_qty or new.est_qty <> old.est_qty or new.created_at <> old.created_at then raise exception 'notices are permanent'; end if;
  if old.acknowledged_at is not null and (new.acknowledged_at is distinct from old.acknowledged_at or new.acknowledged_by is distinct from old.acknowledged_by) then raise exception 'already acknowledged'; end if;
  -- Only the family's own tap (ack_estimate_notice) can record their OK; nobody can write it for them.
  if (new.acknowledged_at is distinct from old.acknowledged_at or new.acknowledged_by is distinct from old.acknowledged_by) and current_user in ('authenticated','anon') then raise exception 'only the family can acknowledge'; end if;
  return new;
end $$;
drop trigger if exists estimate_notice_guard on public.estimate_notices;
create trigger estimate_notice_guard before update on public.estimate_notices for each row execute function public.estimate_notice_guard();

create or replace function public.ack_estimate_notice(p_notice uuid) returns text
language plpgsql security definer set search_path = public as $$
declare n record;
begin
  select * into n from public.estimate_notices where id = p_notice and archived_at is null;
  if n.id is null then return 'not_found'; end if;
  if not (public.sees_money(n.project_id) and public.estimate_shown(n.project_id) and public.my_role(n.project_id) in ('decision','owner','admin')) then return 'not_allowed'; end if;
  if n.acknowledged_at is not null then return 'already'; end if;
  update public.estimate_notices set acknowledged_at = now(), acknowledged_by = public.jwt_email() where id = p_notice;
  return 'ok';
end $$;
revoke execute on function public.ack_estimate_notice(uuid) from public, anon;
grant execute on function public.ack_estimate_notice(uuid) to authenticated;

select 'estimate actual ok' as result,
  (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'costs' and column_name in ('estimate_line_id','billed_schedule_id')) or (table_name = 'estimate_usage' and column_name in ('logged_at','attachment_id')) or (table_name = 'cost_lines' and column_name = 'estimate_line_id'))) as new_columns,
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'estimate_notices') as notices_table;
