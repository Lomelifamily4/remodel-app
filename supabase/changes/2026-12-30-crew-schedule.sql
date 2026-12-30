-- 2026-12-30: Crew schedule. Run after 2026-12-28-crew-portal.sql. Take a backup first. Safe to run more than once.
-- Additive only: one new table, new columns, new and updated functions. Nothing is deleted or renamed.
--   1. Availability: workers tap days on a calendar (hotel-booking style) to mark days they can't work ("off") or extra
--      days they can work ("open", like a Saturday). Unmarked days are normal days.
--   2. Standard job hours (set_job_hours), used by "Hours each day" in Add work.
--   3. Add work assigns crew: each crew day (visit) gets a shift (shifts.visit_id); the crew is asked to confirm,
--      can say they can't work a day and change their answer later (worker_answer). Changing a day's hours asks again.
--   4. Email stamps for "you're scheduled" and the evening-before reminder (shift_people.notified_at, reminded_at).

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

-- 1. Availability ---------------------------------------------------------------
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

-- 2. Standard job hours --------------------------------------------------------
create or replace function public.set_job_hours(p uuid, p_start text, p_end text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_team(p), false) then return 'not_allowed'; end if;
  if coalesce(p_start, '') !~ '^\d{2}:\d{2}$' or coalesce(p_end, '') !~ '^\d{2}:\d{2}$' or p_end <= p_start then return 'bad_hours'; end if;
  update public.projects set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('day_start', p_start, 'day_end', p_end) where id = p;
  return 'ok';
end $$;

-- 3. Crew on scheduled work ----------------------------------------------------
alter table public.shifts add column if not exists visit_id uuid references public.visits(id);
create index if not exists shifts_visit on public.shifts(visit_id);
alter table public.shift_people add column if not exists answered_at timestamptz;
alter table public.shift_people add column if not exists reminded_at timestamptz;
-- Shifts made before this change count as already told, so the first run doesn't email everyone about old shifts.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shift_people' and column_name = 'notified_at') then
    alter table public.shift_people add column notified_at timestamptz;
    update public.shift_people set notified_at = now();
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shifts' and column_name = 'cancel_notified_at') then
    alter table public.shifts add column cancel_notified_at timestamptz;
    update public.shifts set cancel_notified_at = now() where status = 'canceled';
  end if;
end $$;

-- save_shift (replaces the 2026-12-28 version): also takes visit_id, and when the day or hours change, everyone who had
-- said yes is asked again (status back to "offered", email goes out again). People put on by John ("assigned") stay on.
create or replace function public.save_shift(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare sid uuid := nullif(p->>'id', '')::uuid; pid uuid := (p->>'project_id')::uuid; e jsonb; wid uuid; st text; keep uuid[] := '{}'; cur text; aid uuid; vid uuid;
  old record; nday date := (p->>'day')::date; nstart text := coalesce(nullif(p->>'start_time', ''), '07:00'); nend text := nullif(p->>'end_time', ''); changed boolean := false;
begin
  if not public.crew_job_ok(pid) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  aid := nullif(p->>'activity_id', '')::uuid;
  if aid is not null and not exists (select 1 from public.activities where id = aid and project_id = pid) then aid := null; end if;
  vid := nullif(p->>'visit_id', '')::uuid;
  if vid is not null and not exists (select 1 from public.visits where id = vid and project_id = pid) then vid := null; end if;
  if sid is null and vid is not null then select id into sid from public.shifts where visit_id = vid and archived_at is null order by created_at limit 1; end if;
  if sid is null then
    insert into public.shifts(project_id, activity_id, visit_id, day, start_time, end_time, note, spots, open_to_all)
    values (pid, aid, vid, nday, nstart, nend, nullif(trim(coalesce(p->>'note', '')), ''),
      greatest(1, least(20, coalesce((p->>'spots')::integer, 1))), coalesce((p->>'open_to_all')::boolean, false))
    returning id into sid;
  else
    select * into old from public.shifts where id = sid and project_id = pid;
    if old.id is null then return jsonb_build_object('ok', false, 'code', 'no_shift'); end if;
    changed := old.day <> nday or old.start_time <> nstart or old.end_time is distinct from nend or old.status = 'canceled';
    update public.shifts set activity_id = aid, visit_id = coalesce(vid, visit_id), day = nday, start_time = nstart, end_time = nend,
      note = case when p ? 'note' then nullif(trim(coalesce(p->>'note', '')), '') else note end,
      spots = greatest(1, least(20, coalesce((p->>'spots')::integer, spots))), open_to_all = coalesce((p->>'open_to_all')::boolean, open_to_all), status = 'open'
    where id = sid;
    if changed then
      update public.shift_people set status = 'offered', answered_at = null, notified_at = null, reminded_at = null, by_email = public.jwt_email()
        where shift_id = sid and status in ('accepted','claimed');
      update public.shift_people set notified_at = null, reminded_at = null where shift_id = sid and status in ('assigned','offered');
    end if;
  end if;
  if p ? 'people' then
    for e in select * from jsonb_array_elements(coalesce(p->'people', '[]'::jsonb)) loop
      wid := (e->>'worker_id')::uuid; st := case when e->>'status' = 'offered' then 'offered' else 'assigned' end;
      if not exists (select 1 from public.workers where id = wid and status = 'active') then continue; end if;
      keep := keep || wid;
      select status into cur from public.shift_people where shift_id = sid and worker_id = wid;
      if cur is null then insert into public.shift_people(shift_id, worker_id, status) values (sid, wid, st);
      elsif cur = 'removed' or (cur = 'offered' and st = 'assigned') then update public.shift_people set status = st, notified_at = null, by_email = public.jwt_email() where shift_id = sid and worker_id = wid;
      end if;
    end loop;
    update public.shift_people set status = 'removed', by_email = public.jwt_email()
      where shift_id = sid and not (worker_id = any(keep)) and status in ('assigned','offered','accepted','claimed','declined')
        and not exists (select 1 from public.time_punches t where t.shift_id = sid and t.worker_id = shift_people.worker_id);
  end if;
  update public.shifts set spots = greatest(spots, least(20, (select count(*) from public.shift_people z where z.shift_id = sid and z.status in ('assigned','offered','accepted','claimed'))))
    where id = sid;
  return jsonb_build_object('ok', true, 'id', sid, 'changed', changed);
end $$;

-- The worker says yes or no to a day, and can change it until the day is over (not after clocking in).
create or replace function public.worker_answer(p_shift uuid, p_yes boolean) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid := public.my_worker_id(); sh record; cur text;
begin
  if w is null then return 'not_worker'; end if;
  select * into sh from public.shifts where id = p_shift for update;
  if sh.id is null or sh.archived_at is not null or sh.status <> 'open' or sh.day < public.crew_today() then return 'no_shift'; end if;
  select status into cur from public.shift_people where shift_id = p_shift and worker_id = w;
  if cur is null or cur = 'removed' then return 'not_on_shift'; end if;
  if p_yes then
    if cur in ('assigned','accepted','claimed') then return 'ok'; end if;
    update public.shift_people set status = 'accepted', answered_at = now(), by_email = public.jwt_email() where shift_id = p_shift and worker_id = w;
  else
    if exists (select 1 from public.time_punches t where t.shift_id = p_shift and t.worker_id = w) then return 'clocked_in'; end if;
    update public.shift_people set status = 'declined', answered_at = now(), by_email = public.jwt_email() where shift_id = p_shift and worker_id = w;
  end if;
  update public.shifts set spots = greatest(spots, (select count(*) from public.shift_people z where z.shift_id = p_shift and z.status in ('assigned','offered','accepted','claimed'))) where id = p_shift;
  return 'ok';
end $$;

-- worker_home() (replaces the 2026-12-28 version): the same, plus each shift's activity_id so the app can group a
-- work's days into one "confirm" card, and declined days still listed (so a worker can change a no back to yes).
create or replace function public.worker_home() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w uuid := public.my_worker_id(); td date := public.crew_today(); res jsonb;
begin
  if w is null then return null; end if;
  select jsonb_build_object(
    'me', (select jsonb_build_object('id', id, 'name', name, 'language', language) from public.workers where id = w),
    'today', td,
    'now', now(),
    'shifts', coalesce((select jsonb_agg(x order by x->>'day', x->>'start_time') from (
      select jsonb_build_object('id', s.id, 'project_id', s.project_id, 'activity_id', s.activity_id, 'job', p.name, 'address', p.address, 'day', s.day,
        'start_time', s.start_time, 'end_time', s.end_time, 'note', s.note, 'status', sp.status, 'canceled', s.status = 'canceled',
        'work', a.title, 'work_tr', a.tr, 'geo_set', p.geo is not null,
        'punches', coalesce((select jsonb_agg(jsonb_build_object('kind', t.kind, 'at', t.at, 'away', t.away, 'manual', t.manual, 'distance_ft', t.distance_ft) order by t.at, t.created_at)
                    from public.time_punches t where t.shift_id = s.id and t.worker_id = w), '[]'::jsonb),
        'hours', public.shift_hours(s.id, w),
        'plan', case when s.day between td - 1 and td + 7 then coalesce((select jsonb_agg(jsonb_build_object('kind', i.kind, 'title', i.title, 'tr', i.tr, 'done', i.status = 'done') order by i.kind desc, i.created_at)
                    from public.day_items i where i.project_id = s.project_id and i.day = s.day and i.archived_at is null and i.kind in ('work','need')), '[]'::jsonb) end
      ) x
      from public.shift_people sp join public.shifts s on s.id = sp.shift_id join public.projects p on p.id = s.project_id
      left join public.activities a on a.id = s.activity_id
      where sp.worker_id = w and sp.status in ('assigned','offered','accepted','claimed','declined') and s.archived_at is null
        and (sp.status <> 'declined' or s.day >= td)
        and s.day between td - 14 and td + 60
    ) q), '[]'::jsonb),
    'open', coalesce((select jsonb_agg(x order by x->>'day', x->>'start_time') from (
      select jsonb_build_object('id', s.id, 'job', p.name, 'address', p.address, 'day', s.day, 'start_time', s.start_time, 'end_time', s.end_time,
        'note', s.note, 'work', a.title, 'work_tr', a.tr,
        'left', s.spots - (select count(*) from public.shift_people z where z.shift_id = s.id and z.status in ('assigned','accepted','claimed'))) x
      from public.shifts s join public.projects p on p.id = s.project_id left join public.activities a on a.id = s.activity_id
      where s.open_to_all and s.status = 'open' and s.archived_at is null and s.day >= td and p.archived_at is null
        and not exists (select 1 from public.shift_people z where z.shift_id = s.id and z.worker_id = w and z.status in ('assigned','offered','accepted','claimed','declined'))
        and s.spots > (select count(*) from public.shift_people z where z.shift_id = s.id and z.status in ('assigned','accepted','claimed'))
    ) q), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'body', r.body, 'day', r.day, 'status', r.status, 'reply', r.reply,
        'job', (select name from public.projects where id = r.project_id), 'created_at', r.created_at) order by r.created_at desc)
      from public.worker_requests r where r.worker_id = w and r.archived_at is null and r.created_at > now() - interval '45 days'), '[]'::jsonb),
    'tasks', public.worker_task_list(w),
    'jobs', coalesce((select jsonb_agg(distinct jsonb_build_object('id', p.id, 'name', p.name))
      from public.shift_people sp join public.shifts s on s.id = sp.shift_id join public.projects p on p.id = s.project_id
      where sp.worker_id = w and s.day between td - 14 and td + 30 and sp.status in ('assigned','accepted','claimed')), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- Keep shifts in step with the family's schedule, whoever changes it (the visit sheet, Remove, a lead):
-- a canceled crew day cancels its shift; a new date or hours on the crew day moves the shift and asks the crew again.
create or replace function public.visit_syncs_shift() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'visits' then
    if new.crew_status = 'canceled' and old.crew_status is distinct from 'canceled' then
      update public.shifts set status = 'canceled' where visit_id = new.id and status = 'open';
    end if;
  else
    update public.shift_people sp set status = 'offered', answered_at = null, notified_at = null, reminded_at = null
      from public.shifts s where s.id = sp.shift_id and s.visit_id = new.visit_id and s.status = 'open' and sp.status in ('accepted','claimed')
        and (s.day <> new.visit_date or s.start_time <> coalesce(to_char(new.arrive_from, 'HH24:MI'), s.start_time) or s.end_time is distinct from to_char(new.work_until, 'HH24:MI'));
    update public.shift_people sp set notified_at = null, reminded_at = null
      from public.shifts s where s.id = sp.shift_id and s.visit_id = new.visit_id and s.status = 'open' and sp.status in ('assigned','offered')
        and (s.day <> new.visit_date or s.start_time <> coalesce(to_char(new.arrive_from, 'HH24:MI'), s.start_time) or s.end_time is distinct from to_char(new.work_until, 'HH24:MI'));
    update public.shifts set day = new.visit_date, start_time = coalesce(to_char(new.arrive_from, 'HH24:MI'), start_time), end_time = to_char(new.work_until, 'HH24:MI')
      where visit_id = new.visit_id and status = 'open'
        and (day <> new.visit_date or start_time <> coalesce(to_char(new.arrive_from, 'HH24:MI'), start_time) or end_time is distinct from to_char(new.work_until, 'HH24:MI'));
  end if;
  return new;
end $$;
drop trigger if exists visits_sync_shift on public.visits;
create trigger visits_sync_shift after update of crew_status on public.visits for each row execute function public.visit_syncs_shift();
drop trigger if exists visit_versions_sync_shift on public.visit_versions;
create trigger visit_versions_sync_shift after insert on public.visit_versions for each row execute function public.visit_syncs_shift();

do $$ declare f text; begin
  foreach f in array array['set_job_hours(uuid, text, text)','save_shift(jsonb)','worker_answer(uuid, boolean)','worker_home()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

select 'crew schedule ok' as result;
