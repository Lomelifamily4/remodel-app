-- Phase 2 estimate fix (2026-12-17). A signed estimate locks only the phase it was signed for.
-- Before: a job whose Phase 1 contract was signed stayed "signed" in Phase 2, so no new Phase 2 lines could be added.
-- Additive: replaces functions only. No table changes, no data removed. Back up first.

-- The phase in progress (the open one; with none open, the last one; with no phases, Phase 1).
create or replace function public.current_phase(p uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select n from public.job_phases where project_id = p and status = 'open' order by n desc limit 1),
                  (select max(n) from public.job_phases where project_id = p), 1)
$$;
-- Which phase an agreement was signed for (older contracts have no phase = Phase 1).
create or replace function public.agreement_phase(b jsonb) returns integer
language sql immutable as $$
  select case when coalesce(b->>'phase', '') ~ '^[0-9]+$' then (b->>'phase')::int else 1 end
$$;

-- Locked = the estimate is signed FOR THE PHASE IN PROGRESS.
create or replace function public.estimate_locked(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.estimates e left join public.agreements a on a.id = e.agreement_id
                  where e.project_id = p and e.status = 'accepted'
                    and public.agreement_phase(coalesce(a.body, '{}'::jsonb)) >= public.current_phase(p))
$$;

-- Repair: if the estimate is still marked signed from an earlier phase, open it as a draft for this phase.
-- The earlier phase's lines, contract and report are untouched.
create or replace function public.estimate_open_phase(p_project uuid) returns text
language plpgsql security definer set search_path = public as $$
declare e record; ph integer;
begin
  if not public.full_money(p_project) then return 'not_allowed'; end if;
  select es.*, public.agreement_phase(coalesce(a.body, '{}'::jsonb)) as aph into e
    from public.estimates es left join public.agreements a on a.id = es.agreement_id where es.project_id = p_project;
  if e.project_id is null then return 'none'; end if;
  ph := public.current_phase(p_project);
  if e.status in ('accepted', 'sent') and e.aph < ph then
    update public.estimates set status = 'draft', agreement_id = null, sent_at = null, accepted_at = null, updated_at = now() where project_id = p_project;
    return 'reset';
  end if;
  return 'ok';
end $$;
revoke execute on function public.estimate_open_phase(uuid) from public, anon;
grant execute on function public.estimate_open_phase(uuid) to authenticated;

-- Signing an earlier phase's contract again never re-locks the phase in progress (it still counts in the contract total).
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
  if public.agreement_phase(a.body) >= public.current_phase(a.project_id) then
    update public.estimates set status = 'accepted', accepted_at = coalesce(a.completed_at, now()), agreement_id = a.id, updated_at = now() where project_id = a.project_id;
  end if;
  select coalesce(sum(x.amount_cents), 0) into tot from public.agreements x
   where x.project_id = a.project_id and x.kind = 'contract' and coalesce(x.body->>'estimate', '') = 'true' and x.status = 'complete' and x.cancelled_at is null and x.archived_at is null;
  insert into public.contract(project_id, total_cents, signed_on) values (a.project_id, tot, coalesce(a.completed_at, now())::date)
    on conflict (project_id) do update set total_cents = excluded.total_cents, updated_at = now();
  return 'ok';
end $$;
revoke execute on function public.accept_estimate(uuid) from public, anon;
grant execute on function public.accept_estimate(uuid) to authenticated;

select 'phase estimate ok' as result;
