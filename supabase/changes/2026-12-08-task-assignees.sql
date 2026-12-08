-- 2026-12-08: a task can go to several people; the first one to finish closes it for everyone.
-- Additive only: two new columns, existing tasks keep their one person.
alter table public.tasks add column if not exists assignees text[];
alter table public.tasks add column if not exists done_by text;
update public.tasks set assignees = array[owner_email] where assignees is null;

-- Who finished it is recorded by the database, not typed by the app, so it's provable.
create or replace function public.task_done_stamp() returns trigger language plpgsql as $$
begin
  if new.status = 'done' and coalesce(old.status, '') <> 'done' then
    new.done_by := public.jwt_email(); new.done_at := now();
  elsif new.status <> 'done' then
    new.done_by := null; new.done_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists tasks_done_stamp on public.tasks;
create trigger tasks_done_stamp before update on public.tasks for each row execute function public.task_done_stamp();

-- Any assigned person can mark it done.
select public._pol('tasks','tasks_update','update','public.is_member(project_id) and (owner_email = public.jwt_email() or public.jwt_email() = any(coalesce(assignees, array[owner_email])) or created_by = public.jwt_email() or public.is_team(project_id))');
select 'tasks ok' as result;
