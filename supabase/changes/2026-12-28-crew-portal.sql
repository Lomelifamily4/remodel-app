-- 2026-12-28: Crew portal. Workers sign in, see the shifts they're scheduled for, clock in and out with their location,
-- claim open shifts and ask for things. Marc and John (company owners) and the office team schedule them.
-- Additive only: five new tables, two new columns, new functions. Nothing is deleted or renamed.
-- Take a backup first (Settings > Back up now, and Supabase > Database > Backups). Safe to run more than once.
--
-- Who sees what after this runs:
--   * Workers are NOT added to any job. They can't read a single table. Everything they see comes from the worker_*
--     functions below, which hand back only: the job name and address, the shift (day, times, note), the work title,
--     the day plan's work and "bring" items, their own clock-ins and hours, open shifts and their own requests.
--     Never prices, money, rates, estimates, receipts, the family's names, phone numbers, email or chat.
--   * A worker can clock in only on a shift they're scheduled for, on that day (from an hour before the start).
--   * Location is saved only at the two taps (in and out). Being away from the job is flagged for John, never blocked.
--   * Company owners and the office team see and run the crew (office: Mason Pacific jobs only, never the pilot).
--   * Clock-ins are permanent. A fix is a new entry marked as a fix, with who made it.

-- 1. Tables ------------------------------------------------------------------
create table if not exists public.workers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null default '',
  phone text,
  language text not null default 'es-MX-SON',     -- 'en' | 'es-MX-SON'
  status text not null default 'active',          -- active | removed
  added_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint workers_email_lower check (email = lower(email)),
  constraint workers_status_ok check (status in ('active','removed')),
  constraint workers_lang_ok check (language in ('en','es-MX-SON'))
);

-- Links a job's crew row (rates, crew hours) to the worker who signs in.
alter table public.crew add column if not exists worker_id uuid references public.workers(id);
-- The job's spot for clock-in distance: {"lat": 32.74, "lng": -117.13, "radius_ft": 300}
alter table public.projects add column if not exists geo jsonb;

create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  day date not null,
  start_time text not null default '07:00',
  end_time text,
  note text,                                       -- "Side gate, code 2468. Bring the impact driver."
  spots integer not null default 1,
  open_to_all boolean not null default false,     -- anyone on the crew can claim it while spots are left
  status text not null default 'open',            -- open | canceled
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint shifts_spots_ok check (spots between 1 and 20),
  constraint shifts_status_ok check (status in ('open','canceled')),
  constraint shifts_time_ok check (start_time ~ '^\d{1,2}:\d{2}$' and (end_time is null or end_time ~ '^\d{1,2}:\d{2}$')),
  constraint shifts_note_ok check (note is null or length(note) <= 600)
);
create index if not exists shifts_day on public.shifts(day);

-- Who is on a shift. assigned (by John), offered (waiting for a yes), accepted, claimed (took an open shift),
-- declined, removed. Working = assigned, accepted or claimed.
create table if not exists public.shift_people (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.shifts(id),
  worker_id uuid not null references public.workers(id),
  status text not null,
  by_email text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shift_id, worker_id),
  constraint shift_people_status_ok check (status in ('assigned','offered','accepted','claimed','declined','removed'))
);

-- Clock in / clock out. Permanent: never edited, never deleted. A fix is a new row with manual = true.
create table if not exists public.time_punches (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  project_id uuid not null references public.projects(id),
  shift_id uuid not null references public.shifts(id),
  kind text not null,                              -- in | out
  at timestamptz not null default now(),
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  distance_ft integer,                             -- from the job's spot, when it's set
  away boolean not null default false,
  manual boolean not null default false,           -- added by John or Marc as a fix
  note text,
  by_email text default public.jwt_email(),
  created_at timestamptz not null default now(),
  constraint time_punches_kind_ok check (kind in ('in','out')),
  constraint time_punches_note_ok check (note is null or length(note) <= 300)
);
create index if not exists time_punches_shift on public.time_punches(shift_id, at);
create index if not exists time_punches_worker on public.time_punches(worker_id, at);

create table if not exists public.worker_requests (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  project_id uuid references public.projects(id),
  kind text not null default 'other',              -- material | day_off | question | other
  body text not null,
  day date,
  status text not null default 'asked',            -- asked | seen | done | no
  reply text,
  answered_by text,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint worker_requests_kind_ok check (kind in ('material','day_off','question','other')),
  constraint worker_requests_status_ok check (status in ('asked','seen','done','no')),
  constraint worker_requests_body_ok check (length(trim(body)) between 1 and 500),
  constraint worker_requests_reply_ok check (reply is null or length(reply) <= 500)
);

do $$ declare t text; begin
  foreach t in array array['workers','shifts','shift_people','time_punches','worker_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.audit_change()', t || '_audit', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.no_delete()', t || '_no_delete', t);
  end loop;
end $$;

-- Clock-ins are never changed.
create or replace function public.punch_locked() returns trigger language plpgsql as $$
begin raise exception 'Clock-ins are permanent. Add a fix instead.'; end $$;
drop trigger if exists time_punches_locked on public.time_punches;
create trigger time_punches_locked before update on public.time_punches for each row execute function public.punch_locked();

-- 2. Who runs the crew --------------------------------------------------------
-- Company owners and the office team. On a job, the office team only where my_role gives them admin (never the pilot).
create or replace function public.crew_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.company_role() in ('owner','office'), false)
$$;
create or replace function public.crew_job_ok(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.crew_manager() and public.my_role(p) in ('owner','admin'), false)
$$;

-- Read rules: only the people who run the crew read these tables. Workers read nothing directly.
select public._pol('workers','workers_read','select','public.crew_manager()');
select public._pol('shifts','shifts_read','select','public.crew_job_ok(project_id)');
select public._pol('shift_people','shift_people_read','select','exists (select 1 from public.shifts s where s.id = shift_id and public.crew_job_ok(s.project_id))');
select public._pol('time_punches','time_punches_read','select','public.crew_job_ok(project_id)');
select public._pol('worker_requests','worker_requests_read','select','public.crew_manager() and (project_id is null or public.crew_job_ok(project_id))');
-- No insert/update rules: every change goes through the functions below.

create or replace function public.my_worker_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.workers where email = public.jwt_email() and status = 'active'
$$;
create or replace function public.crew_today() returns date
language sql stable as $$ select (now() at time zone 'America/Los_Angeles')::date $$;
create or replace function public.crew_local(d date, t text) returns timestamptz
language sql immutable as $$ select ((d::text || ' ' || coalesce(nullif(t, ''), '00:00'))::timestamp) at time zone 'America/Los_Angeles' $$;

-- Feet between two points (haversine).
create or replace function public.crew_feet(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision) returns integer
language sql immutable as $$
  select round(2 * 20902231 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))::integer
$$;

-- 3. Hours: clock-ins become crew hours --------------------------------------
-- Hours for one worker on one shift: each "in" paired with the next "out", in quarter hours.
create or replace function public.shift_hours(s uuid, w uuid) returns numeric
language sql stable security definer set search_path = public as $$
  with p as (
    select kind, at, lead(kind) over (order by at, created_at) nk, lead(at) over (order by at, created_at) nat
    from public.time_punches where shift_id = s and worker_id = w
  )
  select coalesce(round(sum(extract(epoch from (nat - at)) / 3600.0) * 4) / 4, 0)
  from p where kind = 'in' and nk = 'out' and nat > at
$$;

-- The job's crew row for a worker: linked one, else one with the same name not linked yet, else a new one
-- (its rate copied from the worker's most recent rate on another job, so John doesn't type it twice).
create or replace function public._worker_crew(p uuid, w uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; nm text; r bigint;
begin
  select id into cid from public.crew where project_id = p and worker_id = w order by created_at limit 1;
  if cid is not null then return cid; end if;
  select name into nm from public.workers where id = w;
  select id into cid from public.crew where project_id = p and worker_id is null and lower(trim(name)) = lower(trim(nm)) order by created_at limit 1;
  if cid is not null then update public.crew set worker_id = w, active = true where id = cid; return cid; end if;
  insert into public.crew(project_id, name, role_label, active, worker_id) values (p, nm, 'Crew', true, w) returning id into cid;
  select cr.rate_cents into r from public.crew_rates cr join public.crew c on c.id = cr.crew_id
    where c.worker_id = w and c.project_id <> p order by cr.updated_at desc limit 1;
  if r is not null then insert into public.crew_rates(crew_id, project_id, rate_cents) values (cid, p, r) on conflict (crew_id) do nothing; end if;
  return cid;
end $$;

-- Writes this worker's clocked hours into the job's crew hours for that day and work (same pricing as log_crew_day).
-- Other people's hours on that day stay as they are. Days inside a closed phase are left alone.
create or replace function public._post_worker_hours(s uuid, w uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare sh record; cid uuid; nm text; hrs numeric := 0; e jsonb; clean jsonb := '[]'::jsonb; tot numeric := 0; cost numeric := 0;
  r bigint; by_day boolean; existing uuid; old jsonb;
begin
  select * into sh from public.shifts where id = s;
  if sh.id is null then return 0; end if;
  if exists (select 1 from public.job_phases ph where ph.project_id = sh.project_id and ph.archived_at is null
       and ph.status = 'closed' and ph.closed_on >= sh.day and (ph.started_on is null or ph.started_on <= sh.day)) then return 0; end if;
  cid := public._worker_crew(sh.project_id, w);
  select name into nm from public.workers where id = w;
  -- Every shift this worker has on this job, day and work.
  select coalesce(sum(public.shift_hours(x.id, w)), 0) into hrs from public.shifts x
    where x.project_id = sh.project_id and x.day = sh.day and x.activity_id is not distinct from sh.activity_id;
  select id, entries into existing, old from public.crew_logs
    where project_id = sh.project_id and activity_id is not distinct from sh.activity_id and work_day = sh.day limit 1;
  for e in select * from jsonb_array_elements(coalesce(old, '[]'::jsonb)) loop
    if (e->>'crew_id') = cid::text then continue; end if;
    clean := clean || jsonb_build_array(e);
  end loop;
  if hrs > 0 then clean := clean || jsonb_build_array(jsonb_build_object('crew_id', cid, 'name', nm, 'hours', hrs, 'clock', true)); end if;
  select coalesce(settings->'crew_pay'->>'pay', 'hour') = 'day' into by_day from public.projects where id = sh.project_id;
  for e in select * from jsonb_array_elements(clean) loop
    if coalesce((e->>'hours')::numeric, 0) <= 0 then continue; end if;
    r := null;
    if (e->>'crew_id') is not null and (e->>'crew_id') <> '' then select rate_cents into r from public.crew_rates where crew_id = (e->>'crew_id')::uuid; end if;
    tot := tot + (e->>'hours')::numeric;
    if coalesce(by_day, false) then cost := cost + coalesce(r, 21600); else cost := cost + (e->>'hours')::numeric * coalesce(r, 2700); end if;
  end loop;
  if existing is null then
    if hrs <= 0 then return 0; end if;
    insert into public.crew_logs(project_id, activity_id, work_day, entries, total_hours, cost_cents, logged_by)
      values (sh.project_id, sh.activity_id, sh.day, clean, tot, round(cost), 'clock-in') ;
  else
    update public.crew_logs set entries = clean, total_hours = tot, cost_cents = round(cost), updated_at = now(), logged_by = 'clock-in' where id = existing;
  end if;
  return hrs;
end $$;
revoke execute on function public._worker_crew(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._post_worker_hours(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.shift_hours(uuid, uuid) from public, anon, authenticated;

-- 4. What a worker sees -------------------------------------------------------
create or replace function public.worker_me() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'name', name, 'language', language) from public.workers where email = public.jwt_email() and status = 'active'
$$;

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
      select jsonb_build_object('id', s.id, 'project_id', s.project_id, 'job', p.name, 'address', p.address, 'day', s.day,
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
      where sp.worker_id = w and sp.status in ('assigned','offered','accepted','claimed') and s.archived_at is null
        and s.day between td - 14 and td + 30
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

-- Clock in or out. Only on a shift you're working, on its day; "in" from an hour before the start.
create or replace function public.worker_punch(p_shift uuid, p_kind text, p_lat double precision, p_lng double precision, p_acc double precision) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w uuid := public.my_worker_id(); sh record; g jsonb; dist integer; away boolean := false; last_kind text; last_at timestamptz; hrs numeric; rad integer;
begin
  if w is null then return jsonb_build_object('ok', false, 'code', 'not_worker'); end if;
  if p_kind not in ('in','out') then return jsonb_build_object('ok', false, 'code', 'bad_kind'); end if;
  select s.*, p.geo pgeo, p.archived_at parch into sh from public.shifts s join public.projects p on p.id = s.project_id where s.id = p_shift;
  if sh.id is null or sh.archived_at is not null or sh.parch is not null then return jsonb_build_object('ok', false, 'code', 'no_shift'); end if;
  if not exists (select 1 from public.shift_people where shift_id = p_shift and worker_id = w and status in ('assigned','accepted','claimed')) then
    return jsonb_build_object('ok', false, 'code', 'not_scheduled');
  end if;
  select kind, at into last_kind, last_at from public.time_punches where shift_id = p_shift and worker_id = w order by at desc, created_at desc limit 1;
  if p_kind = 'in' then
    if sh.status = 'canceled' then return jsonb_build_object('ok', false, 'code', 'canceled'); end if;
    if sh.day <> public.crew_today() then return jsonb_build_object('ok', false, 'code', 'not_today'); end if;
    if now() < public.crew_local(sh.day, sh.start_time) - interval '60 minutes' then return jsonb_build_object('ok', false, 'code', 'too_early'); end if;
    if last_kind = 'in' then return jsonb_build_object('ok', false, 'code', 'already_in'); end if;
  else
    if last_kind is distinct from 'in' then return jsonb_build_object('ok', false, 'code', 'not_in'); end if;
    if now() - last_at > interval '20 hours' then return jsonb_build_object('ok', false, 'code', 'too_late'); end if;
  end if;
  if p_lat is not null and p_lng is not null and p_lat between -90 and 90 and p_lng between -180 and 180 then
    g := sh.pgeo;
    if g is not null and (g->>'lat') is not null then
      dist := public.crew_feet((g->>'lat')::double precision, (g->>'lng')::double precision, p_lat, p_lng);
      rad := coalesce((g->>'radius_ft')::integer, 300);
      away := dist > rad + least(coalesce(p_acc, 0) * 3.28084, 330);
    end if;
  else
    p_lat := null; p_lng := null; p_acc := null;
  end if;
  insert into public.time_punches(worker_id, project_id, shift_id, kind, lat, lng, accuracy_m, distance_ft, away)
    values (w, sh.project_id, p_shift, p_kind, p_lat, p_lng, p_acc, dist, away);
  hrs := 0;
  if p_kind = 'out' then hrs := public._post_worker_hours(p_shift, w); end if;
  return jsonb_build_object('ok', true, 'away', away, 'distance_ft', dist, 'no_location', p_lat is null, 'hours', public.shift_hours(p_shift, w));
end $$;

-- Take an open shift (while spots are left), or answer an offer.
create or replace function public.worker_claim(p_shift uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid := public.my_worker_id(); sh record; cur text; n integer;
begin
  if w is null then return 'not_worker'; end if;
  select * into sh from public.shifts where id = p_shift for update;
  if sh.id is null or sh.archived_at is not null or sh.status <> 'open' or sh.day < public.crew_today() then return 'no_shift'; end if;
  select status into cur from public.shift_people where shift_id = p_shift and worker_id = w;
  if cur in ('assigned','accepted','claimed') then return 'ok'; end if;
  select count(*) into n from public.shift_people where shift_id = p_shift and status in ('assigned','accepted','claimed');
  if n >= sh.spots then return 'full'; end if;
  if cur = 'offered' then update public.shift_people set status = 'accepted', by_email = public.jwt_email() where shift_id = p_shift and worker_id = w; return 'ok'; end if;
  if not sh.open_to_all then return 'not_open'; end if;
  if cur is not null then update public.shift_people set status = 'claimed', by_email = public.jwt_email() where shift_id = p_shift and worker_id = w;
  else insert into public.shift_people(shift_id, worker_id, status) values (p_shift, w, 'claimed'); end if;
  return 'ok';
end $$;
create or replace function public.worker_decline(p_shift uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid := public.my_worker_id();
begin
  if w is null then return 'not_worker'; end if;
  update public.shift_people set status = 'declined', by_email = public.jwt_email() where shift_id = p_shift and worker_id = w and status = 'offered';
  if not found then return 'not_offered'; end if;
  return 'ok';
end $$;

create or replace function public.worker_ask(p_kind text, p_body text, p_day date, p_project uuid) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid := public.my_worker_id();
begin
  if w is null then return 'not_worker'; end if;
  if coalesce(p_kind, 'other') not in ('material','day_off','question','other') then return 'bad_kind'; end if;
  if length(trim(coalesce(p_body, ''))) not between 1 and 500 then return 'bad_body'; end if;
  -- Only a job the worker is on (recently or coming up).
  if p_project is not null and not exists (select 1 from public.shift_people sp join public.shifts s on s.id = sp.shift_id
      where sp.worker_id = w and s.project_id = p_project and s.day between public.crew_today() - 30 and public.crew_today() + 60) then p_project := null; end if;
  insert into public.worker_requests(worker_id, project_id, kind, body, day) values (w, p_project, coalesce(p_kind, 'other'), trim(p_body), p_day);
  return 'ok';
end $$;
create or replace function public.worker_take_back(p_req uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  update public.worker_requests set archived_at = now() where id = p_req and worker_id = public.my_worker_id() and status = 'asked' and archived_at is null;
  if not found then return 'not_allowed'; end if;
  return 'ok';
end $$;

-- 5. What Marc, John and the office do ----------------------------------------
create or replace function public.set_worker(p_email text, p_name text, p_phone text, p_language text) returns text
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email));
begin
  if not public.crew_manager() then return 'not_allowed'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'bad_email'; end if;
  if coalesce(p_language, 'es-MX-SON') not in ('en','es-MX-SON') then return 'bad_language'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 then return 'bad_name'; end if;
  insert into public.workers(email, name, phone, language, status)
  values (e, trim(p_name), nullif(trim(coalesce(p_phone, '')), ''), coalesce(p_language, 'es-MX-SON'), 'active')
  on conflict (email) do update set name = excluded.name, phone = excluded.phone, language = excluded.language, status = 'active', removed_at = null;
  return 'ok';
end $$;
create or replace function public.remove_worker(p_email text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.crew_manager() then return 'not_allowed'; end if;
  update public.workers set status = 'removed', removed_at = now() where email = lower(trim(p_email)) and status = 'active';
  return 'ok';
end $$;

-- Add or change a shift. p: {id?, project_id, activity_id?, day, start_time, end_time?, note?, spots, open_to_all,
-- people: [{worker_id, status: "assigned"|"offered"}]}. Anyone left off the list is taken off (kept as "removed").
create or replace function public.save_shift(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare sid uuid := nullif(p->>'id', '')::uuid; pid uuid := (p->>'project_id')::uuid; e jsonb; wid uuid; st text; keep uuid[] := '{}'; cur text; aid uuid;
begin
  if not public.crew_job_ok(pid) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  aid := nullif(p->>'activity_id', '')::uuid;
  if aid is not null and not exists (select 1 from public.activities where id = aid and project_id = pid) then aid := null; end if;
  if sid is null then
    insert into public.shifts(project_id, activity_id, day, start_time, end_time, note, spots, open_to_all)
    values (pid, aid, (p->>'day')::date, coalesce(nullif(p->>'start_time', ''), '07:00'), nullif(p->>'end_time', ''), nullif(trim(coalesce(p->>'note', '')), ''),
      greatest(1, least(20, coalesce((p->>'spots')::integer, 1))), coalesce((p->>'open_to_all')::boolean, false))
    returning id into sid;
  else
    if not exists (select 1 from public.shifts where id = sid and project_id = pid) then return jsonb_build_object('ok', false, 'code', 'no_shift'); end if;
    update public.shifts set activity_id = aid, day = (p->>'day')::date, start_time = coalesce(nullif(p->>'start_time', ''), '07:00'),
      end_time = nullif(p->>'end_time', ''), note = nullif(trim(coalesce(p->>'note', '')), ''),
      spots = greatest(1, least(20, coalesce((p->>'spots')::integer, 1))), open_to_all = coalesce((p->>'open_to_all')::boolean, false), status = 'open'
    where id = sid;
  end if;
  for e in select * from jsonb_array_elements(coalesce(p->'people', '[]'::jsonb)) loop
    wid := (e->>'worker_id')::uuid; st := case when e->>'status' = 'offered' then 'offered' else 'assigned' end;
    if not exists (select 1 from public.workers where id = wid and status = 'active') then continue; end if;
    keep := keep || wid;
    select status into cur from public.shift_people where shift_id = sid and worker_id = wid;
    if cur is null then insert into public.shift_people(shift_id, worker_id, status) values (sid, wid, st);
    -- A yes or a claim stays a yes; an offer can become an assignment; a no or removed can be asked again.
    elsif cur in ('declined','removed') or (cur = 'offered' and st = 'assigned') then update public.shift_people set status = st, by_email = public.jwt_email() where shift_id = sid and worker_id = wid;
    end if;
  end loop;
  update public.shift_people set status = 'removed', by_email = public.jwt_email()
    where shift_id = sid and not (worker_id = any(keep)) and status in ('assigned','offered','accepted','claimed')
      and not exists (select 1 from public.time_punches t where t.shift_id = sid and t.worker_id = shift_people.worker_id);
  -- Room for everyone John put on it.
  update public.shifts set spots = greatest(spots, least(20, (select count(*) from public.shift_people z where z.shift_id = sid and z.status in ('assigned','offered','accepted','claimed'))))
    where id = sid;
  return jsonb_build_object('ok', true, 'id', sid);
end $$;
create or replace function public.cancel_shift(p_shift uuid) returns text
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  select project_id into pid from public.shifts where id = p_shift;
  if pid is null or not public.crew_job_ok(pid) then return 'not_allowed'; end if;
  update public.shifts set status = 'canceled' where id = p_shift;
  return 'ok';
end $$;

-- A fix: a missed clock-out (or in) at the time it really happened. Kept as a new entry with who added it.
create or replace function public.fix_punch(p_shift uuid, p_worker uuid, p_kind text, p_at timestamptz, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  select project_id into pid from public.shifts where id = p_shift;
  if pid is null or not public.crew_job_ok(pid) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  if p_kind not in ('in','out') or p_at is null or p_at > now() + interval '5 minutes' then return jsonb_build_object('ok', false, 'code', 'bad_fix'); end if;
  if not exists (select 1 from public.shift_people where shift_id = p_shift and worker_id = p_worker) then return jsonb_build_object('ok', false, 'code', 'not_on_shift'); end if;
  insert into public.time_punches(worker_id, project_id, shift_id, kind, at, manual, note)
    values (p_worker, pid, p_shift, p_kind, p_at, true, nullif(trim(coalesce(p_note, '')), ''));
  return jsonb_build_object('ok', true, 'hours', public._post_worker_hours(p_shift, p_worker));
end $$;

create or replace function public.answer_worker_request(p_req uuid, p_status text, p_reply text) returns text
language plpgsql security definer set search_path = public as $$
declare pid uuid; found_it boolean;
begin
  select true, project_id into found_it, pid from public.worker_requests where id = p_req and archived_at is null;
  if found_it is null or not public.crew_manager() or (pid is not null and not public.crew_job_ok(pid)) then return 'not_allowed'; end if;
  if p_status not in ('seen','done','no') then return 'bad_status'; end if;
  update public.worker_requests set status = p_status, reply = nullif(trim(coalesce(p_reply, '')), ''), answered_by = public.jwt_email(), answered_at = now() where id = p_req;
  return 'ok';
end $$;

-- The job's spot for clock-in distance. Owners and admins of the job (the office team included).
create or replace function public.set_job_geo(p uuid, p_lat double precision, p_lng double precision, p_radius integer) returns text
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(p) not in ('owner','admin'), true) then return 'not_allowed'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then return 'bad_spot'; end if;
  update public.projects set geo = jsonb_build_object('lat', p_lat, 'lng', p_lng, 'radius_ft', greatest(100, least(2000, coalesce(p_radius, 300)))) where id = p;
  return 'ok';
end $$;

do $$ declare f text; begin
  foreach f in array array['crew_manager()','crew_job_ok(uuid)','my_worker_id()','worker_me()','worker_home()',
    'worker_punch(uuid, text, double precision, double precision, double precision)','worker_claim(uuid)','worker_decline(uuid)',
    'worker_ask(text, text, date, uuid)','worker_take_back(uuid)','set_worker(text, text, text, text)','remove_worker(text)',
    'save_shift(jsonb)','cancel_shift(uuid)','fix_punch(uuid, uuid, text, timestamptz, text)','answer_worker_request(uuid, text, text)',
    'set_job_geo(uuid, double precision, double precision, integer)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 6. Tasks for the crew --------------------------------------------------------
-- John or Marc gives a person (or everyone on the job that day) tasks; the worker checks them off or says they're stuck.
create table if not exists public.worker_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  day date not null,
  worker_id uuid references public.workers(id),   -- null = everyone with a shift on this job that day
  title text not null,
  tr jsonb,                                         -- {"en": "...", "es": "..."}
  note text,
  status text not null default 'open',             -- open | done | stuck
  worker_note text,                                -- "Ran out of screws"
  done_by uuid references public.workers(id),
  done_at timestamptz,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint worker_tasks_status_ok check (status in ('open','done','stuck')),
  constraint worker_tasks_title_ok check (length(trim(title)) between 1 and 300),
  constraint worker_tasks_note_ok check ((note is null or length(note) <= 600) and (worker_note is null or length(worker_note) <= 300))
);
create index if not exists worker_tasks_day on public.worker_tasks(day);
do $$ begin
  execute 'alter table public.worker_tasks enable row level security';
  execute 'revoke all on public.worker_tasks from anon';
  execute 'grant select on public.worker_tasks to authenticated';
  execute 'grant select, insert, update on public.worker_tasks to service_role';
  execute 'drop trigger if exists worker_tasks_audit on public.worker_tasks';
  execute 'create trigger worker_tasks_audit before insert or update on public.worker_tasks for each row execute function public.audit_change()';
  execute 'drop trigger if exists worker_tasks_no_delete on public.worker_tasks';
  execute 'create trigger worker_tasks_no_delete before delete on public.worker_tasks for each row execute function public.no_delete()';
end $$;
select public._pol('worker_tasks','worker_tasks_read','select','public.crew_job_ok(project_id)');

-- A worker's tasks: theirs, or everyone's on a job and day they have a shift. Unfinished ones from the last 7 days carry over.
create or replace function public.worker_task_list(w uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'job', p.name, 'project_id', t.project_id, 'day', t.day, 'title', t.title, 'tr', t.tr, 'note', t.note,
      'status', t.status, 'worker_note', t.worker_note, 'everyone', t.worker_id is null, 'done_at', t.done_at,
      'done_by_me', t.done_by = w) order by t.day, t.created_at), '[]'::jsonb)
  from public.worker_tasks t join public.projects p on p.id = t.project_id
  where t.archived_at is null and t.day between public.crew_today() - 7 and public.crew_today() + 14
    and (t.status <> 'done' or t.day >= public.crew_today() - 1)
    and (t.worker_id = w or (t.worker_id is null and exists (select 1 from public.shift_people sp join public.shifts s on s.id = sp.shift_id
          where sp.worker_id = w and sp.status in ('assigned','accepted','claimed') and s.project_id = t.project_id and s.day = t.day and s.archived_at is null)))
$$;
revoke execute on function public.worker_task_list(uuid) from public, anon, authenticated;

-- The worker marks a task done, stuck (with a note) or open again.
create or replace function public.worker_task_mark(p_task uuid, p_status text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare w uuid := public.my_worker_id();
begin
  if w is null then return 'not_worker'; end if;
  if p_status not in ('open','done','stuck') then return 'bad_status'; end if;
  if not exists (select 1 from jsonb_array_elements(public.worker_task_list(w)) x where (x->>'id')::uuid = p_task) then return 'not_yours'; end if;
  update public.worker_tasks set status = p_status, worker_note = case when p_status = 'open' then null else nullif(trim(coalesce(p_note, '')), '') end,
    done_by = case when p_status = 'open' then null else w end, done_at = case when p_status = 'open' then null else now() end
  where id = p_task;
  return 'ok';
end $$;

-- Add, change or take off a task. p: {id?, project_id, day, worker_id? (null = everyone), title, tr?, note?, remove?}
create or replace function public.save_worker_task(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tid uuid := nullif(p->>'id', '')::uuid; pid uuid := (p->>'project_id')::uuid; wid uuid := nullif(p->>'worker_id', '')::uuid;
begin
  if not public.crew_job_ok(pid) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  if wid is not null and not exists (select 1 from public.workers where id = wid and status = 'active') then return jsonb_build_object('ok', false, 'code', 'no_worker'); end if;
  if tid is not null and not exists (select 1 from public.worker_tasks where id = tid and project_id = pid) then return jsonb_build_object('ok', false, 'code', 'no_task'); end if;
  if coalesce((p->>'remove')::boolean, false) then
    update public.worker_tasks set archived_at = now() where id = tid; return jsonb_build_object('ok', true, 'id', tid);
  end if;
  if length(trim(coalesce(p->>'title', ''))) = 0 then return jsonb_build_object('ok', false, 'code', 'bad_title'); end if;
  if tid is null then
    insert into public.worker_tasks(project_id, day, worker_id, title, tr, note)
    values (pid, (p->>'day')::date, wid, trim(p->>'title'), p->'tr', nullif(trim(coalesce(p->>'note', '')), '')) returning id into tid;
  else
    update public.worker_tasks set day = (p->>'day')::date, worker_id = wid, title = trim(p->>'title'),
      tr = case when title = trim(p->>'title') and p->'tr' is null then tr else p->'tr' end, note = nullif(trim(coalesce(p->>'note', '')), '')
    where id = tid;
  end if;
  return jsonb_build_object('ok', true, 'id', tid);
end $$;
do $$ declare f text; begin
  foreach f in array array['worker_task_mark(uuid, text, text)','save_worker_task(jsonb)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

select 'crew portal ok' as result;
