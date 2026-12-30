-- 2026-12-30: Client preferences questionnaire ("Let's Get to Know You"). Take a backup first. Safe to run more than once.
-- Additive only: one new table and two functions. Nothing is deleted or renamed.
-- Each household member (decision-maker or viewer on the job) fills in their own answers; nobody's answers overwrite
-- anyone else's. Answers are stored as structured data (answers jsonb, one key per question), not as chat messages.
-- Who sees them: the person who answered, and the job's team (owner, admin, lead). Never subs or the designer.

create table if not exists public.client_preferences (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  respondent_email text not null,
  respondent_name text,
  version integer not null default 1,                   -- questionnaire version
  status text not null default 'not_started',           -- not_started | in_progress | completed
  answers jsonb not null default '{}'::jsonb,           -- {comm, channels[], priorities[], frustrations[], ..., hours{}, people{}, notes{}}
  step integer not null default 0,                      -- where they left off
  sent_by text,
  sent_at timestamptz,
  started_at timestamptz,
  submitted_at timestamptz,                             -- last time they tapped Finish
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (project_id, respondent_email, version),   -- the customer is the job member (project_id + email)
  constraint client_preferences_status_ok check (status in ('not_started','in_progress','completed')),
  constraint client_preferences_email_lower check (respondent_email = lower(respondent_email)),
  constraint client_preferences_size_ok check (length(answers::text) <= 20000)
);
create index if not exists client_preferences_project on public.client_preferences(project_id);
do $$ begin
  execute 'alter table public.client_preferences enable row level security';
  execute 'revoke all on public.client_preferences from anon';
  execute 'grant select on public.client_preferences to authenticated';
  execute 'grant select, insert, update on public.client_preferences to service_role';
  execute 'drop trigger if exists client_preferences_audit on public.client_preferences';
  execute 'create trigger client_preferences_audit before insert or update on public.client_preferences for each row execute function public.audit_change()';
  execute 'drop trigger if exists client_preferences_no_delete on public.client_preferences';
  execute 'create trigger client_preferences_no_delete before delete on public.client_preferences for each row execute function public.no_delete()';
end $$;
-- Read: your own answers, or the job's team. Changes only through the functions below.
select public._pol('client_preferences','client_preferences_read','select','respondent_email = public.jwt_email() or coalesce(public.is_team(project_id), false)');

-- The team sends it to household members (they also get the card in the chat). Re-sending only stamps sent_at again.
create or replace function public.send_prefs(p uuid, p_emails text[]) returns integer
language plpgsql security definer set search_path = public as $$
declare e text; m record; n integer := 0;
begin
  if not coalesce(public.is_team(p), false) then return -1; end if;
  foreach e in array coalesce(p_emails, '{}') loop
    select * into m from public.members where project_id = p and email = lower(trim(e)) and status <> 'removed' and role in ('decision','viewer') limit 1;
    if m.email is null then continue; end if;
    insert into public.client_preferences(project_id, respondent_email, respondent_name, sent_by, sent_at)
      values (p, m.email, m.name, public.jwt_email(), now())
    on conflict (project_id, respondent_email, version) do update set sent_by = excluded.sent_by, sent_at = now(), archived_at = null;
    n := n + 1;
  end loop;
  return n;
end $$;

-- The household member saves their own answers (after each question, so they can stop and come back), and finishes.
-- Finishing again later (editing) keeps it completed and updates submitted_at.
create or replace function public.prefs_save(p uuid, p_answers jsonb, p_step integer, p_submit boolean) returns text
language plpgsql security definer set search_path = public as $$
declare m record; me text := public.jwt_email();
begin
  select * into m from public.members where project_id = p and email = me and status <> 'removed' and role in ('decision','viewer') limit 1;
  if m.email is null then return 'not_allowed'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then return 'bad_answers'; end if;
  insert into public.client_preferences(project_id, respondent_email, respondent_name, status, answers, step, started_at, submitted_at)
    values (p, me, m.name, case when p_submit then 'completed' else 'in_progress' end, p_answers, greatest(0, least(20, coalesce(p_step, 0))), now(), case when p_submit then now() end)
  on conflict (project_id, respondent_email, version) do update set
    answers = excluded.answers, step = excluded.step, respondent_name = coalesce(public.client_preferences.respondent_name, excluded.respondent_name),
    status = case when p_submit or public.client_preferences.status = 'completed' then 'completed' else 'in_progress' end,
    started_at = coalesce(public.client_preferences.started_at, now()),
    submitted_at = case when p_submit then now() else public.client_preferences.submitted_at end, archived_at = null;
  return 'ok';
end $$;

do $$ declare f text; begin
  foreach f in array array['send_prefs(uuid, text[])','prefs_save(uuid, jsonb, integer, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

select 'client preferences ok' as result;
