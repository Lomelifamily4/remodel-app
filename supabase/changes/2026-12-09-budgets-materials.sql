-- 2026-12-09: Job money. Budgets, materials, labor, sub agreements, and the cost behind change orders and
-- finish upgrades. TEAM ONLY (owner, admin, project lead): the family, the designer and subs never see any of it,
-- enforced here in the database. Additive only: new tables and new columns. Nothing existing changes.
-- Nothing here can be deleted (no_delete trigger); every change is in the audit log.

-- Expected cost for each piece of work, split by category.
create table if not exists public.work_budgets (
  activity_id uuid primary key references public.activities(id),
  project_id uuid not null references public.projects(id),
  materials_cents bigint not null default 0,
  labor_cents bigint not null default 0,
  subs_cents bigint not null default 0,
  updated_by text default public.jwt_email(),
  updated_at timestamptz not null default now()
);

-- What to buy for each piece of work.
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  name text not null,
  qty numeric,
  store text,
  est_cents bigint,                                 -- quoted or expected price for the whole line
  status text not null default 'to_buy',            -- to_buy | ordered | backordered | picked_up
  order_ref text,
  eta date,
  cost_id uuid references public.costs(id),         -- the receipt it was bought on
  notes text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists materials_work on public.materials(project_id, activity_id);

-- Your cost behind a change order version, and behind each finish option (the family sees only the price).
create table if not exists public.change_costs (
  change_version_id uuid primary key references public.change_versions(id),
  project_id uuid not null references public.projects(id),
  materials_cents bigint not null default 0,
  labor_cents bigint not null default 0,
  subs_cents bigint not null default 0,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now()
);
create table if not exists public.option_costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  selection_id uuid not null references public.selections(id),
  option_key text not null,
  cost_cents bigint not null default 0,
  updated_by text default public.jwt_email(),
  updated_at timestamptz not null default now(),
  unique (selection_id, option_key)
);

-- A subcontractor's agreed price for a piece of work. Payments to them are costs (category subs).
create table if not exists public.sub_agreements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  sub_name text not null,
  sub_email text,
  agreed_cents bigint not null default 0,
  scope text,
  attachment_id uuid,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

-- Every actual cost lives in costs: receipts (materials), sub payments (subs), returns (negative).
alter table public.costs add column if not exists activity_id uuid references public.activities(id);
alter table public.costs add column if not exists category text not null default 'materials';  -- materials | subs | other
alter table public.costs add column if not exists is_return boolean not null default false;
alter table public.costs add column if not exists split_group uuid;          -- one receipt split across works
alter table public.costs add column if not exists agreement_id uuid references public.sub_agreements(id);
alter table public.costs add column if not exists lien_attachment_id uuid;   -- signed lien release with a sub payment
alter table public.costs add column if not exists ref text;                  -- Zelle or check reference
alter table public.costs add column if not exists exported_at timestamptz;   -- sent to the bookkeeper

-- Crew and their real cost per hour. Rates: owner and admin only. Ramon sees names and daily totals.
create table if not exists public.crew (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  name text not null,
  role_label text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.crew_rates (
  crew_id uuid primary key references public.crew(id),
  project_id uuid not null references public.projects(id),
  rate_cents bigint not null default 0,
  updated_by text default public.jwt_email(),
  updated_at timestamptz not null default now()
);
-- One row per piece of work per day, from "Done for today". Cost is worked out by the database at today's rates.
create table if not exists public.crew_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  visit_id uuid references public.visits(id),
  work_day date not null,
  entries jsonb not null default '[]'::jsonb,       -- [{crew_id, name, hours}]
  total_hours numeric not null default 0,
  cost_cents bigint not null default 0,
  logged_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  exported_at timestamptz
);
create index if not exists crew_logs_day on public.crew_logs(project_id, work_day);

do $$ declare t text; begin
  foreach t in array array['work_budgets','materials','change_costs','option_costs','sub_agreements','crew','crew_rates','crew_logs'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.audit_change()', t || '_audit', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.no_delete()', t || '_no_delete', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update on public.%I to authenticated, service_role', t);
  end loop;
end $$;

do $$ declare t text; begin
  foreach t in array array['work_budgets','materials','change_costs','option_costs','sub_agreements','crew','crew_logs'] loop
    perform public._pol(t, t || '_read', 'select', 'public.is_team(project_id)');
    perform public._pol(t, t || '_insert', 'insert', null, 'public.is_team(project_id)');
    perform public._pol(t, t || '_update', 'update', 'public.is_team(project_id)');
  end loop;
end $$;
-- Rates: only the owner and admins.
select public._pol('crew_rates','crew_rates_read','select','public.my_role(project_id) in (''owner'',''admin'')');
select public._pol('crew_rates','crew_rates_insert','insert',null,'public.my_role(project_id) in (''owner'',''admin'')');
select public._pol('crew_rates','crew_rates_update','update','public.my_role(project_id) in (''owner'',''admin'')');

-- "Done for today": log who worked and how long; the database prices it at current rates (default $27/h if none set).
create or replace function public.log_crew_day(p_project uuid, p_activity uuid, p_visit uuid, p_day date, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e jsonb; hrs numeric := 0; cost numeric := 0; r bigint; clean jsonb := '[]'::jsonb; existing uuid;
begin
  if not public.is_team(p_project) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  for e in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    if coalesce((e->>'hours')::numeric, 0) <= 0 or coalesce((e->>'hours')::numeric, 0) > 24 then continue; end if;
    select rate_cents into r from public.crew_rates where crew_id = (e->>'crew_id')::uuid;
    hrs := hrs + (e->>'hours')::numeric;
    cost := cost + (e->>'hours')::numeric * coalesce(r, 2700);
    clean := clean || jsonb_build_array(jsonb_build_object('crew_id', e->>'crew_id', 'name', e->>'name', 'hours', (e->>'hours')::numeric));
  end loop;
  select id into existing from public.crew_logs where project_id = p_project and activity_id is not distinct from p_activity and work_day = p_day limit 1;
  if existing is null then
    insert into public.crew_logs(project_id, activity_id, visit_id, work_day, entries, total_hours, cost_cents)
      values (p_project, p_activity, p_visit, p_day, clean, hrs, round(cost)) returning id into existing;
  else
    update public.crew_logs set entries = clean, total_hours = hrs, cost_cents = round(cost), updated_at = now(), logged_by = public.jwt_email() where id = existing;
  end if;
  return jsonb_build_object('ok', true, 'id', existing, 'hours', hrs, 'cost_cents', round(cost));
end $$;
revoke execute on function public.log_crew_day(uuid, uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.log_crew_day(uuid, uuid, uuid, date, jsonb) to authenticated;
select 'job money ok' as result;
