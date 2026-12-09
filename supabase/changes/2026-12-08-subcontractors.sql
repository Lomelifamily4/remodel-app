-- 2026-12-08: Subcontractors see only their own work. Additive: one new column, helper functions,
-- and tighter read rules. No data changes. Everyone else sees exactly what they saw before.
alter table public.activities add column if not exists sub_emails text[] not null default '{}';

create or replace function public.is_sub(p uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.my_role(p) = 'sub' $$;
create or replace function public.sees_all(p uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.is_member(p) and public.my_role(p) <> 'sub' $$;
create or replace function public.sub_on_activity(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.activities x where x.id = a and public.my_role(x.project_id) = 'sub' and public.jwt_email() = any(x.sub_emails)) $$;
-- Subs never see money, whatever the checkbox says.
create or replace function public.sees_money(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','admin','lead') or (sees_money and role <> 'sub') from public.members
    where project_id = p and email = public.jwt_email()
      and (status = 'active' or (status = 'invited' and invite_expires_at > now()))), false)
$$;

-- Who is on the job: subs see the team and themselves only.
select public._pol('members','members_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and (role in (''owner'',''admin'',''lead'') or email = public.jwt_email()))');
-- Their work, their visits, the rooms and finish choices for that work.
select public._pol('activities','activities_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and public.jwt_email() = any(sub_emails))');
select public._pol('visits','visits_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and exists (select 1 from public.activities a where a.id = activity_id))');
select public._pol('visit_versions','visit_versions_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and exists (select 1 from public.visits v where v.id = visit_id))');
select public._pol('rooms','rooms_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and exists (select 1 from public.activities a where rooms.id = any(a.room_ids)))');
select public._pol('selections','selections_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and exists (select 1 from public.rooms r where r.id = room_id))');
select public._pol('selection_versions','selection_versions_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and exists (select 1 from public.selections s where s.id = selection_id))');
select public._pol('access_responses','access_read','select','public.sees_all(project_id) or (public.is_sub(project_id) and exists (select 1 from public.visits v where v.id = visit_id))');
select public._pol('punch_items','punch_items_read','select','public.sees_all(project_id) or owner_email = public.jwt_email()');
select public._pol('punch_items','punch_items_sub_update','update','public.is_sub(project_id) and owner_email = public.jwt_email()');
select public._pol('tasks','tasks_read','select','public.sees_all(project_id) or owner_email = public.jwt_email() or public.jwt_email() = any(coalesce(assignees, array[owner_email]))');
-- Family-only records stay family-only.
select public._pol('household_blocks','blocks_read','select','public.sees_all(project_id)');
select public._pol('flag_reviews','flags_read','select','public.sees_all(project_id)');
select public._pol('room_items','room_items_read','select','public.sees_all(project_id)');
select public._pol('documents','documents_read','select','public.sees_all(project_id) and (published or public.is_team(project_id))');
select public._pol('record_translations','record_translations_read','select','public.sees_all(project_id) or (kind = ''visit_version'' and exists (select 1 from public.visit_versions vv where vv.id = record_id))');
-- Chat: a "crew" thread per piece of work is for the team and that work's subs only. Subs see nothing else.
select public._pol('threads','threads_read','select','public.is_member(project_id) and (case when kind = ''crew'' then public.is_team(project_id) or public.sub_on_activity(ref_id) else not public.is_sub(project_id) end)');
select public._pol('threads','threads_insert','insert',null,'public.is_member(project_id) and public.my_role(project_id) <> ''viewer'' and (case when kind = ''crew'' then public.is_team(project_id) or public.sub_on_activity(ref_id) else not public.is_sub(project_id) end)');
select public._pol('messages','messages_read','select','public.is_member(project_id) and exists (select 1 from public.threads t where t.id = thread_id)');
select public._pol('messages','messages_insert','insert',null,'public.is_member(project_id) and public.my_role(project_id) <> ''viewer'' and author_email = public.jwt_email() and exists (select 1 from public.threads t where t.id = thread_id)');
select public._pol('attachments','attachments_read','select','public.is_member(project_id) and (not private_to_team or public.is_team(project_id)) and (public.sees_all(project_id) or uploader = public.jwt_email()
  or (parent_kind = ''visit'' and exists (select 1 from public.visits v where v.id = parent_id))
  or (parent_kind = ''message'' and exists (select 1 from public.messages m where m.id = parent_id))
  or (parent_kind = ''selection'' and exists (select 1 from public.selections s where s.id = parent_id))
  or (parent_kind = ''punch'' and exists (select 1 from public.punch_items p where p.id = parent_id)))');

-- "On the way / Running late / Arrived / Done for today" for a sub's own visit.
create or replace function public.crew_status(p_visit uuid, p_status text, p_eta text, p_body text, p_meta jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v record; th uuid;
begin
  select * into v from public.visits where id = p_visit;
  if v is null then return 'not_found'; end if;
  if not (public.is_team(v.project_id) or public.sub_on_activity(v.activity_id)) then return 'not_allowed'; end if;
  if p_status not in ('on_the_way','late','arrived','done') then return 'bad_status'; end if;
  update public.visits set crew_status = p_status, eta = nullif(p_eta, '') where id = p_visit;
  select id into th from public.threads where project_id = v.project_id and kind = 'visit' and ref_id = p_visit limit 1;
  if th is null then insert into public.threads(project_id, kind, ref_id) values (v.project_id, 'visit', p_visit) returning id into th; end if;
  insert into public.messages(project_id, thread_id, author_email, kind, body, lang, meta)
    values (v.project_id, th, public.jwt_email(), 'quick', left(coalesce(p_body, ''), 500), 'en', coalesce(p_meta, '{}'::jsonb));
  return 'ok';
end $$;
revoke execute on function public.crew_status(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.crew_status(uuid, text, text, text, jsonb) to authenticated;
select 'subcontractors ok' as result;
