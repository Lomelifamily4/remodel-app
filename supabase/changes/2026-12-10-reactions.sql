-- 2026-12-10: Reactions on chat messages (👍 👎 😊).
-- Anyone who can see a message can react to it. A reaction is NOT an agreement; agreements live in the Agreements tab.
-- Additive only: one new table. Nothing existing changes.
-- Nothing is ever deleted: taking a reaction back stamps removed_at; reacting again adds a new row. Every change goes to the audit log.
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  message_id uuid not null references public.messages(id),
  email text not null default public.jwt_email(),
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists message_reactions_msg on public.message_reactions(message_id);
create index if not exists message_reactions_project on public.message_reactions(project_id, created_at);
-- One live reaction of each kind per person per message.
create unique index if not exists message_reactions_one on public.message_reactions(message_id, email, emoji) where removed_at is null;

-- The database fills in who and when (so it can't be faked), and only allows taking a reaction back.
create or replace function public.reaction_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.email := coalesce(nullif(public.jwt_email(), ''), new.email);
    new.created_at := now(); new.removed_at := null;
    select m.project_id into new.project_id from public.messages m where m.id = new.message_id;
    return new;
  end if;
  if new.message_id is distinct from old.message_id or new.email is distinct from old.email or new.emoji is distinct from old.emoji
     or new.project_id is distinct from old.project_id or new.created_at is distinct from old.created_at or old.removed_at is not null then
    raise exception 'A reaction can only be taken back';
  end if;
  new.removed_at := now();
  return new;
end $$;
drop trigger if exists message_reactions_a_guard on public.message_reactions;
create trigger message_reactions_a_guard before insert or update on public.message_reactions for each row execute function public.reaction_guard();
drop trigger if exists message_reactions_audit on public.message_reactions;
create trigger message_reactions_audit before insert or update on public.message_reactions for each row execute function public.audit_change();
drop trigger if exists message_reactions_no_delete on public.message_reactions;
create trigger message_reactions_no_delete before delete on public.message_reactions for each row execute function public.no_delete();

alter table public.message_reactions enable row level security;
grant select, insert, update on public.message_reactions to authenticated, service_role;
-- See reactions only on messages you can see (subs only see their own crew chats).
select public._pol('message_reactions', 'reactions_read', 'select',
  'public.is_member(project_id) and exists (select 1 from public.messages m where m.id = message_id)');
select public._pol('message_reactions', 'reactions_insert', 'insert', null,
  'email = public.jwt_email() and public.is_member(project_id) and public.my_role(project_id) <> ''viewer'' and exists (select 1 from public.messages m where m.id = message_id and m.project_id = message_reactions.project_id)');
select public._pol('message_reactions', 'reactions_update_own', 'update', 'email = public.jwt_email() and public.is_member(project_id)');

-- Live updates in the chat.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;
select 'reactions ok' as result;
