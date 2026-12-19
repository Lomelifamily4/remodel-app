-- Day plan (2026-12-18): a game plan under each day on the Schedule.
-- The team (owner, admin, project lead) writes each day's checklist and needs, and checks things off.
-- The family can ask for things on a day ("Ask for something this day") or ask for a new work day; the team answers
-- (Seen / Added to the plan / Another day). Only the team changes the crew's checklist. No prices anywhere here.
-- Subcontractors don't see day plans. Additive only: two new tables. Back up first.

create table if not exists public.day_plans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  day date not null,
  start_time text,                     -- '7:00'
  crew_count integer,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (project_id, day),
  constraint day_plans_crew_ok check (crew_count is null or (crew_count >= 0 and crew_count <= 50))
);

create table if not exists public.day_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  day date not null,
  kind text not null default 'work',   -- work | need | request
  title text not null,
  tr jsonb,                            -- {"en": "...", "es": "..."} when translated
  status text not null default 'open', -- work/need: open | done ; request: asked | seen | added | other_day
  reply text,                          -- the team's answer to a request ("Another day: Tuesday works better")
  want_day boolean not null default false, -- a request for a new work day
  line_id uuid references public.estimate_lines(id), -- work item tied to an estimate line (team only; fills Log today)
  qty numeric,
  added_item_id uuid,                  -- request -> the work item it became
  done_at timestamptz,
  done_by text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint day_items_kind_ok check (kind in ('work','need','request')),
  constraint day_items_status_ok check (status in ('open','done','asked','seen','added','other_day')),
  constraint day_items_title_ok check (length(trim(title)) between 1 and 500),
  constraint day_items_qty_ok check (qty is null or (qty > 0 and qty <= 1000))
);
create index if not exists day_items_project_day on public.day_items(project_id, day);

do $$ declare t text; begin
  foreach t in array array['day_plans','day_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.audit_change()', t || '_audit', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.no_delete()', t || '_no_delete', t);
  end loop;
end $$;

-- Everyone on the job but subcontractors reads the plan. Only the team writes it.
select public._pol('day_plans','day_plans_read','select','public.sees_all(project_id)');
select public._pol('day_plans','day_plans_insert','insert',null,'public.is_team(project_id)');
select public._pol('day_plans','day_plans_update','update','public.is_team(project_id)');

select public._pol('day_items','day_items_read','select','public.sees_all(project_id)');
-- The team adds anything; the family (decision-makers) adds only their own requests, as asked.
select public._pol('day_items','day_items_insert','insert',null,
  'public.is_team(project_id) or (public.can_decide(project_id) and kind = ''request'' and status = ''asked'' and line_id is null and created_by = public.jwt_email())');
-- The team updates anything; the family can change or take back only their own request while it's still just asked.
select public._pol('day_items','day_items_update','update',
  'public.is_team(project_id) or (kind = ''request'' and status = ''asked'' and created_by = public.jwt_email())',
  'public.is_team(project_id) or (kind = ''request'' and status = ''asked'' and line_id is null and created_by = public.jwt_email())');

select 'day plan ok' as result;
