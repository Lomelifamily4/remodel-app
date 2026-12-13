-- 2026-12-13: Estimate. A job's proposal as line items: base work the family signs for, add-ons to offer later,
-- what's been used (days worked, loads hauled) and what's been billed. Additive only: new tables and functions.
-- Take a backup first (Settings > Back up now). Safe to run more than once.
--
-- Who sees what:
--   * Lines with prices: owners, job admins, a lead with lead_full_money (they write the estimate), and the family
--     (people who see money) once the estimate has been sent. Draft estimates stay with the team.
--   * Your own cost behind each line: only people with full money rights. Never the family, never a no-money lead.
--   * A lead without money rights sees the scope and quantities through estimate_scope(), no prices.
--   * Usage (days, loads) and billing: the job team writes it; the family sees it once the estimate is sent.
--   * Nothing is ever deleted. Lines are archived; usage rows are permanent (archive a mistake, add the right one).

create table if not exists public.estimates (
  project_id uuid primary key references public.projects(id),
  status text not null default 'draft',          -- draft | sent | accepted
  notes text,                                    -- shown to the family under the lines
  valid_until date,
  agreement_id uuid references public.agreements(id),
  sent_at timestamptz,
  accepted_at timestamptz,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint estimates_status_ok check (status in ('draft','sent','accepted'))
);

create table if not exists public.estimate_lines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  n integer not null default 1,                  -- order on the page
  section text not null default 'base',          -- base | addon
  title text not null,
  details text,
  unit text not null default 'each',             -- day | load | each | hour | sqft | lump | at_cost | included
  unit_price_cents bigint not null default 0,
  est_qty numeric not null default 1,
  activity_id uuid references public.activities(id),   -- the scheduled work this line is done by
  requested_at timestamptz, requested_by text,   -- add-on: the family said "I'm interested"
  change_id uuid references public.changes(id),  -- add-on: the change order it became
  status text not null default 'active',         -- active | declined
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint estimate_lines_section_ok check (section in ('base','addon')),
  constraint estimate_lines_unit_ok check (unit in ('day','load','each','hour','sqft','lump','at_cost','included')),
  constraint estimate_lines_status_ok check (status in ('active','declined')),
  constraint estimate_lines_money_ok check (unit_price_cents >= 0 and est_qty >= 0)
);
create index if not exists estimate_lines_project on public.estimate_lines(project_id);

create table if not exists public.estimate_line_costs (
  line_id uuid primary key references public.estimate_lines(id),
  project_id uuid not null references public.projects(id),
  unit_cost_cents bigint not null default 0,     -- your cost per unit (private)
  updated_at timestamptz not null default now()
);

create table if not exists public.estimate_usage (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  line_id uuid not null references public.estimate_lines(id),
  day date not null,
  qty numeric not null,
  note text,
  billed_schedule_id uuid references public.payment_schedule(id),   -- set once, when it's billed
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint estimate_usage_qty_ok check (qty > 0 and qty <= 1000)
);
create index if not exists estimate_usage_project on public.estimate_usage(project_id);

do $$ declare t text; begin
  foreach t in array array['estimates','estimate_lines','estimate_line_costs','estimate_usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.audit_change()', t || '_audit', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.no_delete()', t || '_no_delete', t);
  end loop;
end $$;

-- Has the family been shown this job's estimate?
create or replace function public.estimate_shown(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.estimates where project_id = p and status in ('sent','accepted'))
$$;
create or replace function public.estimate_locked(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.estimates where project_id = p and status = 'accepted')
$$;

select public._pol('estimates','estimates_read','select','public.full_money(project_id) or (public.sees_money(project_id) and status in (''sent'',''accepted'')) or public.is_team(project_id)');
select public._pol('estimates','estimates_insert','insert',null,'public.full_money(project_id)');
select public._pol('estimates','estimates_update','update','public.full_money(project_id)');
select public._pol('estimate_lines','estimate_lines_read','select','public.full_money(project_id) or (public.sees_money(project_id) and public.estimate_shown(project_id))');
select public._pol('estimate_lines','estimate_lines_insert','insert',null,'public.full_money(project_id) and (section = ''addon'' or not public.estimate_locked(project_id))');
-- Once the family signed, base lines are part of the contract: change them with a change order, not an edit.
select public._pol('estimate_lines','estimate_lines_update','update','public.full_money(project_id) and (section = ''addon'' or not public.estimate_locked(project_id))');
select public._pol('estimate_line_costs','estimate_line_costs_read','select','public.full_money(project_id)');
select public._pol('estimate_line_costs','estimate_line_costs_insert','insert',null,'public.full_money(project_id)');
select public._pol('estimate_line_costs','estimate_line_costs_update','update','public.full_money(project_id)');
select public._pol('estimate_usage','estimate_usage_read','select','public.is_team(project_id) or (public.sees_money(project_id) and public.estimate_shown(project_id))');
select public._pol('estimate_usage','estimate_usage_insert','insert',null,'public.is_team(project_id)');
-- A usage row is permanent. The only later changes: archive a mistake, or mark it billed (once).
select public._pol('estimate_usage','estimate_usage_update','update','public.is_team(project_id)');
create or replace function public.estimate_usage_guard() returns trigger
language plpgsql as $$
begin
  if new.line_id <> old.line_id or new.day <> old.day or new.qty <> old.qty or coalesce(new.note,'') <> coalesce(old.note,'') or new.created_by is distinct from old.created_by then
    raise exception 'usage records are permanent: archive this one and add the right one';
  end if;
  if old.billed_schedule_id is not null and new.billed_schedule_id is distinct from old.billed_schedule_id then raise exception 'already billed'; end if;
  return new;
end $$;
drop trigger if exists estimate_usage_guard on public.estimate_usage;
create trigger estimate_usage_guard before update on public.estimate_usage for each row execute function public.estimate_usage_guard();

-- Scope without prices, for a lead who doesn't see money (they still need to know what's planned and used).
create or replace function public.estimate_scope(p uuid) returns table (id uuid, n integer, section text, title text, details text, unit text, est_qty numeric, activity_id uuid, status text, used numeric)
language sql stable security definer set search_path = public as $$
  select l.id, l.n, l.section, l.title, l.details, l.unit, l.est_qty, l.activity_id, l.status,
         coalesce((select sum(u.qty) from public.estimate_usage u where u.line_id = l.id and u.archived_at is null), 0)
  from public.estimate_lines l
  where l.project_id = p and l.archived_at is null and public.is_team(p)
  order by l.section, l.n
$$;
revoke execute on function public.estimate_scope(uuid) from public, anon;
grant execute on function public.estimate_scope(uuid) to authenticated;

-- The family says "I'm interested" in an add-on. People who decide and see money only. Once.
create or replace function public.request_addon(p_line uuid) returns text
language plpgsql security definer set search_path = public as $$
declare l record;
begin
  select * into l from public.estimate_lines where id = p_line and archived_at is null;
  if l.id is null then return 'not_found'; end if;
  if l.section <> 'addon' then return 'not_addon'; end if;
  if not (public.my_role(l.project_id) in ('decision','owner','admin') and public.sees_money(l.project_id) and public.estimate_shown(l.project_id)) then return 'not_allowed'; end if;
  if l.requested_at is not null then return 'already'; end if;
  update public.estimate_lines set requested_at = now(), requested_by = public.jwt_email(), updated_at = now() where id = p_line;
  return 'ok';
end $$;
revoke execute on function public.request_addon(uuid) from public, anon;
grant execute on function public.request_addon(uuid) to authenticated;

-- After the family signs the estimate agreement: the estimate is accepted and the contract total becomes its base total.
-- Anyone on the job may call it; it only acts on a fully signed estimate agreement of that job.
create or replace function public.accept_estimate(p_agreement uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from public.agreements where id = p_agreement;
  if a.id is null then return 'not_found'; end if;
  if not public.is_member(a.project_id) then return 'not_allowed'; end if;
  if a.kind <> 'contract' or coalesce(a.body->>'estimate', '') <> 'true' then return 'not_estimate'; end if;
  if a.status <> 'complete' then return 'not_signed'; end if;
  if exists (select 1 from public.estimates where project_id = a.project_id and status = 'accepted' and agreement_id = a.id) then return 'ok'; end if;
  insert into public.estimates(project_id, status) values (a.project_id, 'draft') on conflict (project_id) do nothing;
  update public.estimates set status = 'accepted', accepted_at = coalesce(a.completed_at, now()), agreement_id = a.id, updated_at = now() where project_id = a.project_id;
  insert into public.contract(project_id, total_cents, signed_on) values (a.project_id, a.amount_cents, coalesce(a.completed_at, now())::date)
    on conflict (project_id) do update set total_cents = excluded.total_cents, signed_on = excluded.signed_on, updated_at = now();
  return 'ok';
end $$;
revoke execute on function public.accept_estimate(uuid) from public, anon;
grant execute on function public.accept_estimate(uuid) to authenticated;

select 'estimate ok' as result,
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('estimates','estimate_lines','estimate_line_costs','estimate_usage')) as tables_ready;
