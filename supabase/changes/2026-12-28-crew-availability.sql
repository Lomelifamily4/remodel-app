-- 2026-12-28: Crew availability. Workers tap days on a calendar (hotel-booking style) to mark days they can't work
-- ("off") or extra days they can work ("open", like a Saturday). Unmarked days are normal days.
-- Marc, John and the office see it when they post shifts. Additive only: one new table and three functions.
-- Run after 2026-12-28-crew-portal.sql. Take a backup first. Safe to run more than once.

create table if not exists public.worker_days (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  day date not null,
  mark text not null,                               -- off | open | none (cleared; rows are never deleted)
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (worker_id, day),
  constraint worker_days_mark_ok check (mark in ('off','open','none')),
  constraint worker_days_note_ok check (note is null or length(note) <= 200)
);
create index if not exists worker_days_day on public.worker_days(day);
do $$ begin
  execute 'alter table public.worker_days enable row level security';
  execute 'revoke all on public.worker_days from anon';
  execute 'grant select on public.worker_days to authenticated';
  execute 'grant select, insert, update on public.worker_days to service_role';
  execute 'drop trigger if exists worker_days_audit on public.worker_days';
  execute 'create trigger worker_days_audit before insert or update on public.worker_days for each row execute function public.audit_change()';
  execute 'drop trigger if exists worker_days_no_delete on public.worker_days';
  execute 'create trigger worker_days_no_delete before delete on public.worker_days for each row execute function public.no_delete()';
end $$;
-- Only the people who run the crew read it directly. Workers get their own days through worker_avail().
select public._pol('worker_days','worker_days_read','select','public.crew_manager()');

-- The worker's own marks from today on (about 13 months).
create or replace function public.worker_avail() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.my_worker_id() is null then null else coalesce((
    select jsonb_agg(jsonb_build_object('day', day, 'mark', mark, 'note', note) order by day)
    from public.worker_days where worker_id = public.my_worker_id() and mark <> 'none'
      and day between public.crew_today() and public.crew_today() + 400), '[]'::jsonb) end
$$;

-- Mark a range of days (from today on, up to a year at a time): off, open, or none to clear.
create or replace function public.worker_set_days(p_from date, p_to date, p_mark text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid := public.my_worker_id(); a date := least(p_from, p_to); b date := greatest(p_from, p_to);
begin
  if w is null then return 'not_worker'; end if;
  if p_mark not in ('off','open','none') then return 'bad_mark'; end if;
  if a is null or b is null then return 'bad_days'; end if;
  if a < public.crew_today() then a := public.crew_today(); end if;
  if b < a then return 'past'; end if;
  if b - a > 366 then return 'too_long'; end if;
  insert into public.worker_days(worker_id, day, mark, note)
    select w, d::date, p_mark, case when p_mark = 'none' then null else nullif(trim(coalesce(p_note, '')), '') end
    from generate_series(a, b, interval '1 day') d
  on conflict (worker_id, day) do update set mark = excluded.mark, note = excluded.note;
  return 'ok';
end $$;

do $$ declare f text; begin
  foreach f in array array['worker_avail()','worker_set_days(date, date, text, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

select 'crew availability ok' as result;
