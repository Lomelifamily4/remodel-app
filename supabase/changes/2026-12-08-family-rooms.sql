-- 2026-12-08: Josh, Annabel and the designer can add rooms and list what needs to be done in each room.
-- Additive only: one new table and new permissions. Nothing existing changes.
select public._pol('rooms','rooms_decide_insert','insert',null,'public.can_decide(project_id)');
select public._pol('rooms','rooms_decide_update','update','public.can_decide(project_id)');

create table if not exists public.room_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  room_id uuid not null references public.rooms(id),
  title text not null,
  notes text,
  status text not null default 'open',            -- open | scheduled | done | not_doing
  activity_id uuid references public.activities(id),
  response text,                                   -- the team's answer (e.g. why not doing)
  responded_by text,
  responded_at timestamptz,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists room_items_room on public.room_items(project_id, room_id);

-- Who answered is stamped by the database, so it's provable.
create or replace function public.room_item_stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.responded_by := public.jwt_email(); new.responded_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists room_items_stamp on public.room_items;
create trigger room_items_stamp before update on public.room_items for each row execute function public.room_item_stamp();
drop trigger if exists room_items_audit on public.room_items;
create trigger room_items_audit before insert or update on public.room_items for each row execute function public.audit_change();
drop trigger if exists room_items_no_delete on public.room_items;
create trigger room_items_no_delete before delete on public.room_items for each row execute function public.no_delete();

alter table public.room_items enable row level security;
select public._pol('room_items','room_items_read','select','public.is_member(project_id)');
select public._pol('room_items','room_items_insert','insert',null,'public.can_decide(project_id) and created_by = public.jwt_email()');
select public._pol('room_items','room_items_update','update','public.is_team(project_id) or (created_by = public.jwt_email() and status = ''open'')');
grant select, insert, update on public.room_items to authenticated;
grant select, insert, update on public.room_items to service_role;
select 'rooms ok' as result;
