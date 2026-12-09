-- 2026-12-09: Itemized receipts. Each line of a receipt can go to its own trade and piece of work.
-- A blank trade or work on a line means "same as the receipt". Team only (owner, admin, project lead).
-- Additive only: one new table. Nothing existing changes. Nothing can be deleted; every change is in the audit log.
create table if not exists public.cost_lines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  cost_id uuid not null references public.costs(id),
  n int not null default 0,                         -- order on the receipt
  name text not null,
  qty numeric,
  amount_cents bigint not null default 0,           -- line price as printed (before tax)
  share_cents bigint not null default 0,            -- real cost: line price plus its share of tax; lines add up to the receipt total
  trade text,                                       -- blank = same as the receipt
  activity_id uuid references public.activities(id),-- blank = same as the receipt
  material_id uuid references public.materials(id), -- shopping-list item it matched
  is_rest boolean not null default false,           -- "Rest of receipt" (lines that couldn't be read)
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists cost_lines_cost on public.cost_lines(cost_id);
drop trigger if exists cost_lines_audit on public.cost_lines;
create trigger cost_lines_audit before insert or update on public.cost_lines for each row execute function public.audit_change();
drop trigger if exists cost_lines_no_delete on public.cost_lines;
create trigger cost_lines_no_delete before delete on public.cost_lines for each row execute function public.no_delete();
alter table public.cost_lines enable row level security;
grant select, insert, update on public.cost_lines to authenticated, service_role;
select public._pol('cost_lines', 'cost_lines_read', 'select', 'public.is_team(project_id)');
select public._pol('cost_lines', 'cost_lines_insert', 'insert', null, 'public.is_team(project_id)');
select public._pol('cost_lines', 'cost_lines_update', 'update', 'public.is_team(project_id)');
select 'receipt items ok' as result;
