-- 2026-12-11: Store finds. The family snaps a shelf tag or product at the store; the app reads it; they save it to a wishlist
-- or ask Ramon to get it. Ramon adds it to his shopping list, asks to price it first, or says "not this one".
-- Additive only: one new table. Nothing existing changes. Subcontractors never see these.
create table if not exists public.store_finds (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  list_name text,                                   -- a wishlist name ("Lighting ideas"); null means the room's list
  room_id uuid references public.rooms(id),
  name text not null check (char_length(name) between 1 and 200),
  brand text, model text, sku text, internet_no text, store text, color text, unit text,
  price_cents bigint check (price_cents is null or price_cents >= 0),   -- the price on the tag (what the family saw)
  qty numeric not null default 1 check (qty > 0),
  link text check (link is null or link ~ '^https://'),
  note text,                                        -- the family's note to Ramon
  photo_ids uuid[] not null default '{}',
  status text not null default 'saved' check (status in ('saved','requested','on_list','needs_price','declined','bought')),
  requested_at timestamptz,
  reply text, replied_by text, replied_at timestamptz,   -- Ramon's answer ("won't fit, try the 30 in.")
  material_id uuid references public.materials(id),     -- the shopping-list line it became
  created_by text not null default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists store_finds_project on public.store_finds(project_id, status, created_at);

-- The family can only save, ask, edit or remove their own finds while they're waiting; only the team moves them along.
create or replace function public.store_find_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(nullif(public.jwt_email(), ''), new.created_by);
    new.created_at := now(); new.updated_at := now();
    if new.status = 'requested' then new.requested_at := now(); end if;
    if not public.is_team(new.project_id) and new.status not in ('saved','requested') then raise exception 'Only the team can change that'; end if;
    if not public.is_team(new.project_id) then new.reply := null; new.replied_by := null; new.replied_at := null; new.material_id := null; end if;
    return new;
  end if;
  new.updated_at := now();
  if new.project_id is distinct from old.project_id or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'That can''t be changed';
  end if;
  if not public.is_team(new.project_id) then
    if old.status not in ('saved','requested') or new.status not in ('saved','requested')
       or new.reply is distinct from old.reply or new.material_id is distinct from old.material_id then
      raise exception 'Ramon is already working on this one';
    end if;
  end if;
  if new.status = 'requested' and old.status is distinct from 'requested' then new.requested_at := now(); end if;
  if new.reply is distinct from old.reply then new.replied_by := public.jwt_email(); new.replied_at := now(); end if;
  return new;
end $$;
drop trigger if exists store_finds_a_guard on public.store_finds;
create trigger store_finds_a_guard before insert or update on public.store_finds for each row execute function public.store_find_guard();
drop trigger if exists store_finds_audit on public.store_finds;
create trigger store_finds_audit before insert or update on public.store_finds for each row execute function public.audit_change();
drop trigger if exists store_finds_no_delete on public.store_finds;
create trigger store_finds_no_delete before delete on public.store_finds for each row execute function public.no_delete();

alter table public.store_finds enable row level security;
grant select, insert, update on public.store_finds to authenticated, service_role;
select public._pol('store_finds', 'store_finds_read', 'select', 'public.sees_all(project_id)');
select public._pol('store_finds', 'store_finds_insert', 'insert', null, 'public.can_decide(project_id) and created_by = public.jwt_email()');
select public._pol('store_finds', 'store_finds_update', 'update', 'public.is_team(project_id) or (created_by = public.jwt_email() and public.can_decide(project_id))');

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'store_finds') then
    alter publication supabase_realtime add table public.store_finds;
  end if;
end $$;
select 'store finds ok' as result;
