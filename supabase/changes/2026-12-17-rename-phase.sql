-- 2026-12-17: Rename a phase while it's in progress (Adam's Phase 2 became the front yard demo).
-- Additive only: one new function. Full-money people only; a closed phase keeps its name.
create or replace function public.rename_phase(p_project uuid, p_n integer, p_name text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.full_money(p_project) then return 'not_allowed'; end if;
  if coalesce(trim(p_name), '') = '' then return 'bad_name'; end if;
  update public.job_phases set name = left(trim(p_name), 60) where project_id = p_project and n = p_n and status = 'open';
  if not found then return 'not_open'; end if;
  return 'ok';
end $$;
revoke execute on function public.rename_phase(uuid, integer, text) from public, anon;
grant execute on function public.rename_phase(uuid, integer, text) to authenticated;
select 'rename phase ok' as result;
