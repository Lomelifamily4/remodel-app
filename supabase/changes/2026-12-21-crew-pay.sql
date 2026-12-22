-- 2026-12-21: Crew pay per job, and hours on closed phases.
-- Take a backup first (Supabase -> Database -> Backups). Safe to run more than once.
-- Additive only: no tables or columns change. Two functions:
--   * set_crew_pay(p, overtime, pay): owners set the job's crew pay settings, merged into projects.settings.crew_pay
--     {overtime: true|false (alerts only, default off), pay: 'hour' | 'day'}. Other settings keys are kept.
--   * log_crew_day(...) is replaced with a version that behaves the same on hourly jobs, and on a flat day rate job
--     prices each person's day at their rate (rate_cents is per day there; default $216 a day if no rate is set).
--     Hours on a day inside a closed phase can be changed by owners only.

create or replace function public.set_crew_pay(p uuid, overtime boolean, pay text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p) then return 'not_allowed'; end if;
  if pay not in ('hour', 'day') then return 'bad_pay'; end if;
  update public.projects
     set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('crew_pay', jsonb_build_object('overtime', coalesce(overtime, false), 'pay', pay))
   where id = p;
  return 'ok';
end $$;
revoke execute on function public.set_crew_pay(uuid, boolean, text) from public, anon;
grant execute on function public.set_crew_pay(uuid, boolean, text) to authenticated;

create or replace function public.log_crew_day(p_project uuid, p_activity uuid, p_visit uuid, p_day date, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e jsonb; hrs numeric := 0; cost numeric := 0; r bigint; clean jsonb := '[]'::jsonb; existing uuid; by_day boolean;
begin
  if not public.is_team(p_project) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  -- A day inside a closed phase: owners only (the saved phase report never changes either way).
  if not public.is_owner(p_project) and exists (select 1 from public.job_phases ph where ph.project_id = p_project and ph.archived_at is null
       and ph.status = 'closed' and ph.closed_on >= p_day and (ph.started_on is null or ph.started_on <= p_day)) then
    return jsonb_build_object('ok', false, 'code', 'phase_closed');
  end if;
  select coalesce(settings->'crew_pay'->>'pay', 'hour') = 'day' into by_day from public.projects where id = p_project;
  for e in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    if coalesce((e->>'hours')::numeric, 0) <= 0 or coalesce((e->>'hours')::numeric, 0) > 24 then continue; end if;
    r := null;
    if (e->>'crew_id') is not null and (e->>'crew_id') <> '' then select rate_cents into r from public.crew_rates where crew_id = (e->>'crew_id')::uuid; end if;
    hrs := hrs + (e->>'hours')::numeric;
    if coalesce(by_day, false) then cost := cost + coalesce(r, 21600);
    else cost := cost + (e->>'hours')::numeric * coalesce(r, 2700); end if;
    clean := clean || jsonb_build_array(jsonb_build_object('crew_id', e->>'crew_id', 'name', e->>'name', 'hours', (e->>'hours')::numeric));
  end loop;
  select id into existing from public.crew_logs where project_id = p_project and activity_id is not distinct from p_activity and work_day = p_day limit 1;
  if existing is null then
    if jsonb_array_length(clean) = 0 then return jsonb_build_object('ok', true, 'id', null, 'hours', 0, 'cost_cents', 0); end if;
    insert into public.crew_logs(project_id, activity_id, visit_id, work_day, entries, total_hours, cost_cents)
      values (p_project, p_activity, p_visit, p_day, clean, hrs, round(cost)) returning id into existing;
  else
    update public.crew_logs set entries = clean, total_hours = hrs, cost_cents = round(cost), updated_at = now(), logged_by = public.jwt_email(),
      visit_id = coalesce(visit_id, p_visit) where id = existing;
  end if;
  return jsonb_build_object('ok', true, 'id', existing, 'hours', hrs, 'cost_cents', round(cost));
end $$;
revoke execute on function public.log_crew_day(uuid, uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.log_crew_day(uuid, uuid, uuid, date, jsonb) to authenticated;

select 'crew pay ok' as result;
