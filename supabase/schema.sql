-- Remodel app: database setup
-- Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- Safe to run more than once. Everything is additive: nothing here drops or renames data.
--
-- Safety rules (see MIGRATIONS.md):
--   * Records are archived (archived_at), never deleted. No delete rights are granted to anyone.
--   * Every update is copied to audit_log (who, when, old and new values).
--   * Visit changes create a new visit_version; old versions are never edited.
--   * Approvals are insert-only and chained with a SHA-256 fingerprint, so any later change would show.
--   * Money moves only through the functions at the bottom (request, mark sent, mark received).
--   * Money is stored in cents.

create extension if not exists pgcrypto with schema extensions;

-- =========================================================================
-- 1. Projects and people
-- =========================================================================
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  branding jsonb not null default '{}'::jsonb,   -- {business, lead_label, phone, email, footer, logo_key}
  settings jsonb not null default '{}'::jsonb,   -- {day_start:"07:00", day_end:"18:00", quiet_after:"21:00", quiet_until:"07:00", tz:"America/Los_Angeles", deposit_cap_flag:false}
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- role: owner | admin | lead | decision | sub | viewer
create table if not exists public.members (
  project_id uuid not null references public.projects(id),
  email text not null,
  name text not null default '',
  role text not null default 'viewer',
  sees_money boolean not null default true,
  language text not null default 'en',            -- 'en' | 'es-MX-SON'
  phone text,
  contact_email text,
  quiet_hours boolean not null default true,
  email_alerts boolean not null default true,     -- each person's own switches
  push_alerts boolean not null default true,
  chat_alerts boolean not null default true,
  status text not null default 'invited',         -- invited | active | removed
  invited_by text,
  invited_at timestamptz default now(),
  invite_expires_at timestamptz default now() + interval '7 days',
  joined_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (project_id, email),
  constraint members_role_ok check (role in ('owner','admin','lead','decision','sub','viewer')),
  constraint members_email_lower check (email = lower(email))
);

create or replace function public.jwt_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

-- Active membership. An unexpired invite counts as active (first sign-in flips it to active).
create or replace function public.my_role(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.members
  where project_id = p and email = public.jwt_email()
    and (status = 'active' or (status = 'invited' and invite_expires_at > now()))
$$;
create or replace function public.is_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.my_role(p) is not null $$;
create or replace function public.is_team(p uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.my_role(p) in ('owner','admin','lead') $$;
create or replace function public.is_owner(p uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.my_role(p) = 'owner' $$;
create or replace function public.can_decide(p uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.my_role(p) in ('owner','admin','lead','decision') $$;
create or replace function public.sees_money(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','admin','lead') or sees_money from public.members
    where project_id = p and email = public.jwt_email()
      and (status = 'active' or (status = 'invited' and invite_expires_at > now()))), false)
$$;

-- What the signed-in person belongs to (used right after sign-in).
create or replace function public.my_projects() returns table (project_id uuid, name text, role text, language text, sees_money boolean, member_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, m.role, m.language, (m.role in ('owner','admin','lead') or m.sees_money), m.name
  from public.members m join public.projects p on p.id = m.project_id
  where m.email = public.jwt_email() and p.archived_at is null
    and (m.status = 'active' or (m.status = 'invited' and m.invite_expires_at > now()))
$$;

-- First sign-in: invited -> active.
create or replace function public.claim_invites() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.members set status = 'active', joined_at = now()
  where email = public.jwt_email() and status = 'invited' and invite_expires_at > now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Everyone may change their own language, phone, contact email and quiet hours. Nothing else.
create or replace function public.update_my_settings(p uuid, lang text, ph text, cemail text, quiet boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if lang not in ('en','es-MX-SON') then raise exception 'bad language'; end if;
  update public.members set language = lang, phone = nullif(trim(ph),''), contact_email = nullif(lower(trim(cemail)),''), quiet_hours = quiet
  where project_id = p and email = public.jwt_email();
end $$;

alter table public.members add column if not exists email_alerts boolean not null default true;
alter table public.members add column if not exists push_alerts boolean not null default true;
alter table public.members add column if not exists chat_alerts boolean not null default true;

create or replace function public.update_my_alerts(p uuid, email_on boolean, push_on boolean, chat_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.members set email_alerts = coalesce(email_on, true), push_alerts = coalesce(push_on, true), chat_alerts = coalesce(chat_on, true)
  where project_id = p and email = public.jwt_email();
end $$;
revoke execute on function public.update_my_alerts(uuid, boolean, boolean, boolean) from public, anon;
grant execute on function public.update_my_alerts(uuid, boolean, boolean, boolean) to authenticated, service_role;

-- =========================================================================
-- 2. Rooms, work, visits
-- =========================================================================
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  name text not null,
  type text not null default 'other',            -- kitchen | bathroom | bedroom | living | hallway | stairs | laundry | exterior | yard | other
  work_types text[] not null default '{}',       -- paint | flooring | fixtures | lighting | tile | drywall | plumbing | electrical
  size text default 'medium',
  daily_use boolean not null default true,
  must_empty boolean not null default false,
  only_bathroom boolean not null default false,
  sleepers boolean not null default false,       -- kids or pets sleep here
  notes text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  title text not null,
  trade text not null default 'other',           -- paint | flooring | lighting | electrical | plumbing | tile | drywall | fixtures | demo | other
  done_by text default 'crew',                   -- crew, or the subcontractor's company name
  room_ids uuid[] not null default '{}',
  start_date date not null,
  end_date date not null,
  status text not null default 'tentative',      -- tentative | confirmed | in_progress | waiting | complete
  progress integer not null default 0,
  dust boolean not null default false,           -- sanding, drywall, tile cutting
  fumes boolean not null default false,
  shutoff text,                                  -- null | water | power
  cure_hours integer default 0,
  needs_inspection boolean not null default false,
  inspection_passed_at timestamptz,
  material_status text,                          -- null | ordered | received
  material_note text,
  scope_items jsonb,                             -- what's included, e.g. {"lights":6,"switches":4}
  depends_on uuid[] not null default '{}',
  notes text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint activities_dates_ok check (end_date >= start_date)
);

create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  current_version integer not null default 0,
  crew_status text not null default 'scheduled', -- scheduled | on_the_way | late | arrived | done | canceled
  eta text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

-- Never edited. A change to a visit is a new row with version + 1.
create table if not exists public.visit_versions (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id),
  project_id uuid not null references public.projects(id),
  version integer not null,
  visit_date date not null,
  arrive_from time,
  arrive_to time,
  work_until time,
  room_ids uuid[] not null default '{}',
  prep text,
  shutoff text,
  needs_access boolean not null default true,
  change_note text,                              -- what changed, shown to the family
  agreed_by_phone boolean not null default false,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  unique (visit_id, version)
);

-- Insert-only. Tied to one version, so a newer version makes older responses outdated automatically.
create table if not exists public.access_responses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  visit_id uuid not null references public.visits(id),
  version_id uuid not null references public.visit_versions(id),
  email text not null default public.jwt_email(),
  response text not null,                        -- confirmed | suggested
  suggested_date date,
  suggested_from time,
  suggested_to time,
  reason text,
  created_at timestamptz not null default now(),
  constraint access_response_ok check (response in ('confirmed','suggested'))
);

create table if not exists public.household_blocks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  room_id uuid references public.rooms(id),      -- null = whole house
  starts_on date not null,
  ends_on date not null,
  from_time time,
  to_time time,
  reason text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- Flags are worked out by the app; this table remembers the ones someone reviewed ("OK as is").
create table if not exists public.flag_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  flag_key text not null,
  decision text not null default 'ok',           -- ok | will_fix
  note text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  unique (project_id, flag_key)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  title text not null,
  owner_email text not null,
  due_on date,
  link_kind text,                                -- visit | room | activity | change | payment
  link_id uuid,
  status text not null default 'open',           -- open | done | clarify
  done_at timestamptz,
  assignees text[],                              -- everyone it's assigned to; first to finish closes it
  done_by text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

-- =========================================================================
-- 3. Chat, files, translation
-- =========================================================================
create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  kind text not null default 'general',          -- general | visit | room | activity | change | payment
  ref_id uuid,
  title text,
  created_at timestamptz not null default now(),
  unique (project_id, kind, ref_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  thread_id uuid not null references public.threads(id),
  author_email text not null default public.jwt_email(),
  kind text not null default 'text',             -- text | voice | photo | video | quick | system | approval
  body text,
  lang text,                                     -- language the author wrote in
  translations jsonb not null default '{}'::jsonb, -- {"en": "...", "es-MX-SON": "...", flagged:[words]}
  transcript text,
  attachment_ids uuid[] not null default '{}',
  needs_answer_from text,
  answered_at timestamptz,
  urgent boolean not null default false,
  meta jsonb not null default '{}'::jsonb,       -- quick button key, approval card ref, etc.
  client_id text unique,                         -- stops duplicates when a phone retries
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists messages_thread_idx on public.messages (thread_id, created_at);
create index if not exists messages_project_idx on public.messages (project_id, created_at);

create table if not exists public.message_edits (
  id bigserial primary key,
  message_id uuid not null references public.messages(id),
  body text,
  edited_at timestamptz not null default now()
);

create table if not exists public.message_reads (
  message_id uuid not null references public.messages(id),
  email text not null default public.jwt_email(),
  read_at timestamptz not null default now(),
  primary key (message_id, email)
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  parent_kind text,                              -- message | visit | room | activity | task | payment | document | cost | punch | selection
  parent_id uuid,
  uploader text not null,
  kind text not null default 'photo',            -- photo | video | voice | pdf
  mime text not null,
  size_bytes bigint not null default 0,
  storage_key text not null unique,              -- same key in R2 and Supabase storage
  private_to_team boolean not null default false,
  markup jsonb,                                  -- drawn circles, arrows, notes
  caption text,
  label text,                                    -- before | progress | complete
  captured_at timestamptz,
  client_id text unique,
  second_copy_ok boolean not null default false, -- saved in both R2 and Supabase storage
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create table if not exists public.glossary (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id),   -- null = shared by all projects
  es text not null,
  en text not null,
  keep_english boolean not null default false,
  note text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- =========================================================================
-- 4. Selections, changes, approvals
-- =========================================================================
create table if not exists public.selections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  room_id uuid references public.rooms(id),
  title text not null,
  need_by date,
  lead_days integer,
  current_version integer not null default 0,
  chosen_option text,
  buyer text,                                    -- who purchases: lead | family
  order_status text,                             -- null | ordered | received | installed
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create table if not exists public.selection_versions (
  id uuid primary key default gen_random_uuid(),
  selection_id uuid not null references public.selections(id),
  project_id uuid not null references public.projects(id),
  version integer not null,
  options jsonb not null default '[]'::jsonb,    -- [{key, name, price_delta_cents, days_delta, attachment_id, link}]
  note text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  unique (selection_id, version)
);

create table if not exists public.changes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  number integer not null,
  title text not null,
  current_version integer not null default 0,
  status text not null default 'draft',          -- draft | sent | approved | declined | withdrawn
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (project_id, number)
);
create table if not exists public.change_versions (
  id uuid primary key default gen_random_uuid(),
  change_id uuid not null references public.changes(id),
  project_id uuid not null references public.projects(id),
  version integer not null,
  scope text not null,
  price_cents bigint,                            -- null = still being priced
  days_impact integer,                           -- null = still being worked out
  room_ids uuid[] not null default '{}',
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  unique (change_id, version)
);

-- Insert-only, chained fingerprints.
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  seq bigserial,
  project_id uuid not null references public.projects(id),
  record_kind text not null,                     -- change | selection | payment_schedule
  record_id uuid not null,
  version_id uuid,
  version integer,
  email text not null default public.jwt_email(),
  decision text not null,                        -- approved | declined
  amount_cents bigint,
  days_impact integer,
  summary text not null,                         -- exactly what the person saw
  device text,
  prev_hash text,
  hash text,
  created_at timestamptz not null default now()
);

create or replace function public.approval_chain() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  select hash into new.prev_hash from public.approvals where project_id = new.project_id order by seq desc limit 1;
  new.hash := encode(extensions.digest(
    coalesce(new.prev_hash,'') || '|' || new.project_id || '|' || new.record_kind || '|' || new.record_id || '|' ||
    coalesce(new.version::text,'') || '|' || new.email || '|' || new.decision || '|' || coalesce(new.amount_cents::text,'') || '|' ||
    coalesce(new.days_impact::text,'') || '|' || new.summary || '|' || new.created_at::text, 'sha256'), 'hex');
  return new;
end $$;
drop trigger if exists approvals_chain on public.approvals;
create trigger approvals_chain before insert on public.approvals for each row execute function public.approval_chain();

-- =========================================================================
-- 5. Money (decision-makers who see money, and the project team)
-- =========================================================================
create table if not exists public.contract (
  project_id uuid primary key references public.projects(id),
  total_cents bigint not null default 0,
  signed_on date,
  document_id uuid,
  updated_at timestamptz not null default now()
);
create table if not exists public.payment_schedule (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  n integer not null,
  label text not null,
  amount_cents bigint not null,
  trigger_note text,
  approved_at timestamptz,
  approved_by text,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (project_id, n)
);
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  schedule_id uuid references public.payment_schedule(id),
  amount_cents bigint not null,
  status text not null default 'requested',      -- requested | sent | received | mismatch
  requested_by text, requested_at timestamptz,
  invoice_id uuid,
  sent_by text, sent_at timestamptz, sent_amount_cents bigint, sent_ref text, sent_attachment uuid,
  received_by text, received_at timestamptz, received_amount_cents bigint,
  note text,
  created_at timestamptz not null default now()
);
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  number integer not null,
  amount_cents bigint not null,
  items jsonb not null default '[]'::jsonb,
  pdf_key text,                                  -- issued PDF, never changed
  issued_at timestamptz, issued_by text,
  replaces uuid,
  created_at timestamptz not null default now(),
  unique (project_id, number)
);
-- Private job costs: project team only.
create table if not exists public.costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  vendor text, spent_on date, total_cents bigint not null default 0,
  trade text, room_id uuid, change_id uuid, attachment_id uuid, note text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- =========================================================================
-- 6. Documents, punch list, notifications, audit
-- =========================================================================
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  title text not null,
  kind text not null default 'other',            -- contract | permit | invoice | change_order | warranty | other
  attachment_id uuid references public.attachments(id),
  published boolean not null default true,       -- false = project team only
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create table if not exists public.punch_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  room_id uuid,
  title text not null,
  owner_email text,
  due_on date,
  status text not null default 'open',           -- open | resolved | reopened
  resolved_by text, resolved_at timestamptz, proof_attachment uuid,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create table if not exists public.outbox (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id),
  event text not null,
  recipient text not null,
  channel text not null,                         -- email | push | sms_link
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued',         -- queued | sent | failed | skipped
  dedupe_key text unique,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  email text not null default public.jwt_email(),
  keys jsonb not null,
  user_agent text,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create table if not exists public.audit_log (
  id bigserial primary key,
  project_id uuid,
  actor text,
  action text not null,
  table_name text not null,
  record_id text,
  old_row jsonb,
  new_row jsonb,
  at timestamptz not null default now()
);

create or replace function public.audit_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid; rid text;
begin
  begin pid := (to_jsonb(coalesce(new, old)) ->> 'project_id')::uuid; exception when others then pid := null; end;
  rid := coalesce(to_jsonb(coalesce(new, old)) ->> 'id', to_jsonb(coalesce(new, old)) ->> 'email');
  insert into public.audit_log (project_id, actor, action, table_name, record_id, old_row, new_row)
  values (pid, coalesce(nullif(public.jwt_email(),''), 'system'), lower(tg_op), tg_table_name, rid,
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end);
  if tg_op = 'UPDATE' and to_jsonb(new) ? 'updated_at' then new.updated_at := now(); end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['projects','members','rooms','activities','visits','household_blocks','tasks','messages','attachments',
    'glossary','selections','changes','contract','payment_schedule','payments','invoices','costs','documents','punch_items']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.audit_change()', t || '_audit', t);
  end loop;
end $$;

-- Keep every earlier wording of an edited message.
create or replace function public.keep_message_edit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.body is distinct from old.body then
    insert into public.message_edits (message_id, body) values (old.id, old.body);
    new.edited_at := now();
  end if;
  return new;
end $$;
drop trigger if exists messages_keep_edit on public.messages;
create trigger messages_keep_edit before update on public.messages for each row execute function public.keep_message_edit();

-- Hard deletes are blocked on every table, for everyone (including the server key).
create or replace function public.no_delete() returns trigger language plpgsql as $$
begin raise exception 'Records are archived, never deleted (remodel app safety rule).'; end $$;
do $$
declare t text;
begin
  foreach t in array array['projects','members','rooms','activities','visits','visit_versions','access_responses','household_blocks',
    'flag_reviews','tasks','threads','messages','message_edits','attachments','glossary','selections','selection_versions','changes',
    'change_versions','approvals','contract','payment_schedule','payments','invoices','costs','documents','punch_items','audit_log']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.no_delete()', t || '_no_delete', t);
  end loop;
end $$;

-- Insert-only tables can't be edited either.
create or replace function public.no_update() returns trigger language plpgsql as $$
begin raise exception 'This record is permanent and can''t be edited (remodel app safety rule).'; end $$;
do $$
declare t text;
begin
  foreach t in array array['visit_versions','access_responses','approvals','change_versions','selection_versions','message_edits','audit_log']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_update', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.no_update()', t || '_no_update', t);
  end loop;
end $$;

-- =========================================================================
-- 7. Row-level security: who can see and change what
-- =========================================================================
do $$
declare t text;
begin
  foreach t in array array['projects','members','rooms','activities','visits','visit_versions','access_responses','household_blocks',
    'flag_reviews','tasks','threads','messages','message_edits','message_reads','attachments','glossary','selections','selection_versions',
    'changes','change_versions','approvals','contract','payment_schedule','payments','invoices','costs','documents','punch_items',
    'outbox','push_subscriptions','audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- helper to (re)create a policy
create or replace function public._pol(tbl text, name text, cmd text, using_sql text, check_sql text default null) returns void
language plpgsql as $$
begin
  execute format('drop policy if exists %I on public.%I', name, tbl);
  if cmd = 'insert' then
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', name, tbl, check_sql);
  elsif cmd = 'update' then
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', name, tbl, using_sql, coalesce(check_sql, using_sql));
  else
    execute format('create policy %I on public.%I for %s to authenticated using (%s)', name, tbl, cmd, using_sql);
  end if;
end $$;

select public._pol('projects','projects_read','select','public.is_member(id)');
select public._pol('projects','projects_owner_update','update','public.is_owner(id)');

select public._pol('members','members_read','select','public.is_member(project_id)');

-- Plain project records: everyone on the project reads; the project team writes.
do $$
declare t text;
begin
  foreach t in array array['rooms','activities','visits','visit_versions','selections','selection_versions','changes','change_versions','punch_items']
  loop
    perform public._pol(t, t || '_read', 'select', 'public.is_member(project_id)');
    perform public._pol(t, t || '_team_insert', 'insert', null, 'public.is_team(project_id)');
    if t not in ('visit_versions','selection_versions','change_versions') then
      perform public._pol(t, t || '_team_update', 'update', 'public.is_team(project_id)');
    end if;
  end loop;
end $$;
-- Changes carry prices: only people who see money read them.
select public._pol('changes','changes_read','select','public.is_member(project_id) and public.sees_money(project_id)');
select public._pol('change_versions','change_versions_read','select','public.is_member(project_id) and public.sees_money(project_id)');
-- Punch items: decision-makers can add and resolve them too.
select public._pol('punch_items','punch_items_team_insert','insert',null,'public.can_decide(project_id)');
select public._pol('punch_items','punch_items_team_update','update','public.can_decide(project_id)');

-- Anyone on the project: access responses (as themselves), household blocks, tasks, threads, messages, reads.
select public._pol('access_responses','access_read','select','public.is_member(project_id)');
select public._pol('access_responses','access_insert','insert',null,'public.can_decide(project_id) and email = public.jwt_email()');

select public._pol('household_blocks','blocks_read','select','public.is_member(project_id)');
select public._pol('household_blocks','blocks_insert','insert',null,'public.can_decide(project_id) and created_by = public.jwt_email()');
select public._pol('household_blocks','blocks_update','update','public.can_decide(project_id) and (created_by = public.jwt_email() or public.is_team(project_id))');

select public._pol('flag_reviews','flags_read','select','public.is_member(project_id)');
select public._pol('flag_reviews','flags_insert','insert',null,'public.is_team(project_id)');

select public._pol('tasks','tasks_read','select','public.is_member(project_id)');
select public._pol('tasks','tasks_insert','insert',null,'public.can_decide(project_id) and created_by = public.jwt_email()');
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

select public._pol('threads','threads_read','select','public.is_member(project_id)');
select public._pol('threads','threads_insert','insert',null,'public.is_member(project_id) and public.my_role(project_id) <> ''viewer''');

select public._pol('messages','messages_read','select','public.is_member(project_id)');
select public._pol('messages','messages_insert','insert',null,'public.is_member(project_id) and public.my_role(project_id) <> ''viewer'' and author_email = public.jwt_email()');
select public._pol('messages','messages_update_own','update','public.is_member(project_id) and author_email = public.jwt_email()');
select public._pol('message_edits','edits_read','select','exists (select 1 from public.messages m where m.id = message_id and public.is_member(m.project_id))');
select public._pol('message_reads','reads_read','select','exists (select 1 from public.messages m where m.id = message_id and public.is_member(m.project_id))');
select public._pol('message_reads','reads_insert','insert',null,'email = public.jwt_email() and exists (select 1 from public.messages m where m.id = message_id and public.is_member(m.project_id))');

-- Files: team-only files stay with the team. Uploads go through /api/upload (server key).
select public._pol('attachments','attachments_read','select','public.is_member(project_id) and (not private_to_team or public.is_team(project_id))');
select public._pol('attachments','attachments_update','update','public.is_member(project_id) and (uploader = public.jwt_email() or public.is_team(project_id))');

select public._pol('glossary','glossary_read','select','project_id is null or public.is_member(project_id)');
select public._pol('glossary','glossary_insert','insert',null,'project_id is not null and public.is_team(project_id)');
select public._pol('glossary','glossary_update','update','project_id is not null and public.is_team(project_id)');

-- Approvals: read by people who see money; written only by approve_record().
select public._pol('approvals','approvals_read','select','public.is_member(project_id) and public.sees_money(project_id)');

-- Money: read by people who see money; written by the team or the functions below.
select public._pol('contract','contract_read','select','public.sees_money(project_id)');
select public._pol('contract','contract_team_insert','insert',null,'public.is_team(project_id)');
select public._pol('contract','contract_team_update','update','public.is_team(project_id)');
select public._pol('payment_schedule','schedule_read','select','public.sees_money(project_id)');
select public._pol('payment_schedule','schedule_team_insert','insert',null,'public.is_team(project_id)');
select public._pol('payment_schedule','schedule_team_update','update','public.is_team(project_id) and approved_at is null');
select public._pol('payments','payments_read','select','public.sees_money(project_id)');
select public._pol('invoices','invoices_read','select','public.sees_money(project_id)');
select public._pol('invoices','invoices_team_insert','insert',null,'public.is_team(project_id)');

-- Private costs: project team only.
select public._pol('costs','costs_team_read','select','public.is_team(project_id)');
select public._pol('costs','costs_team_insert','insert',null,'public.is_team(project_id)');
select public._pol('costs','costs_team_update','update','public.is_team(project_id)');

select public._pol('documents','documents_read','select','public.is_member(project_id) and (published or public.is_team(project_id))');
select public._pol('documents','documents_team_insert','insert',null,'public.is_team(project_id)');
select public._pol('documents','documents_team_update','update','public.is_team(project_id)');

select public._pol('push_subscriptions','push_own','select','email = public.jwt_email()');
select public._pol('push_subscriptions','push_insert','insert',null,'email = public.jwt_email()');
select public._pol('push_subscriptions','push_update','update','email = public.jwt_email()');

select public._pol('audit_log','audit_owner_read','select','project_id is not null and public.is_owner(project_id)');
-- outbox: server only (no policies).

-- =========================================================================
-- 8. Functions for actions that must be exact
-- =========================================================================

-- Publish a new version of a visit (team only). Returns the new version number.
create or replace function public.publish_visit_version(
  p_visit uuid, p_date date, p_from time, p_to time, p_until time, p_rooms uuid[], p_prep text,
  p_shutoff text, p_needs_access boolean, p_note text, p_by_phone boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare v public.visits; nv integer;
begin
  select * into v from public.visits where id = p_visit for update;
  if v.id is null or not public.is_team(v.project_id) then raise exception 'not allowed'; end if;
  nv := v.current_version + 1;
  insert into public.visit_versions (visit_id, project_id, version, visit_date, arrive_from, arrive_to, work_until, room_ids, prep, shutoff, needs_access, change_note, agreed_by_phone)
  values (p_visit, v.project_id, nv, p_date, p_from, p_to, p_until, coalesce(p_rooms,'{}'), p_prep, p_shutoff, coalesce(p_needs_access,true), p_note, coalesce(p_by_phone,false));
  update public.visits set current_version = nv, crew_status = case when crew_status = 'canceled' then 'scheduled' else crew_status end where id = p_visit;
  return nv;
end $$;

-- Confirm or suggest, only against the CURRENT version. An old link fails safely.
create or replace function public.respond_access(p_visit uuid, p_version integer, p_response text,
  p_date date default null, p_from time default null, p_to time default null, p_reason text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v public.visits; vv uuid;
begin
  select * into v from public.visits where id = p_visit;
  if v.id is null or not public.can_decide(v.project_id) then raise exception 'not allowed'; end if;
  if p_version <> v.current_version then return 'outdated'; end if;
  select id into vv from public.visit_versions where visit_id = p_visit and version = p_version;
  insert into public.access_responses (project_id, visit_id, version_id, response, suggested_date, suggested_from, suggested_to, reason)
  values (v.project_id, p_visit, vv, p_response, p_date, p_from, p_to, nullif(trim(p_reason),''));
  return 'ok';
end $$;

-- Approve or decline a change or selection version. Records exactly what was shown.
create or replace function public.approve_record(p_kind text, p_record uuid, p_version integer, p_decision text, p_summary text, p_device text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid; cur integer; vid uuid; amt bigint; days integer; aid uuid;
begin
  if p_decision not in ('approved','declined') then raise exception 'bad decision'; end if;
  if p_kind = 'change' then
    select project_id, current_version into pid, cur from public.changes where id = p_record;
    select id, price_cents, days_impact into vid, amt, days from public.change_versions where change_id = p_record and version = p_version;
  elsif p_kind = 'selection' then
    select project_id, current_version into pid, cur from public.selections where id = p_record;
    select id into vid from public.selection_versions where selection_id = p_record and version = p_version;
  elsif p_kind = 'payment_schedule' then
    pid := p_record; cur := p_version;
  else raise exception 'bad kind'; end if;
  if pid is null or not public.can_decide(pid) then raise exception 'not allowed'; end if;
  if p_version <> cur then raise exception 'outdated: a newer version exists'; end if;
  insert into public.approvals (project_id, record_kind, record_id, version_id, version, decision, amount_cents, days_impact, summary, device)
  values (pid, p_kind, p_record, vid, p_version, p_decision, amt, days, p_summary, left(p_device, 200))
  returning id into aid;
  if p_kind = 'change' then update public.changes set status = p_decision where id = p_record; end if;
  if p_kind = 'payment_schedule' and p_decision = 'approved' then
    update public.payment_schedule set approved_at = now(), approved_by = public.jwt_email() where project_id = pid and approved_at is null and archived_at is null;
  end if;
  return aid;
end $$;

-- Payments: request (team) -> sent (customer, first one locks) -> received (team).
create or replace function public.request_payment(p_schedule uuid, p_amount bigint, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.payment_schedule; pid uuid;
begin
  select * into s from public.payment_schedule where id = p_schedule;
  if s.id is null or not public.is_team(s.project_id) then raise exception 'not allowed'; end if;
  insert into public.payments (project_id, schedule_id, amount_cents, requested_by, requested_at, note)
  values (s.project_id, s.id, coalesce(p_amount, s.amount_cents), public.jwt_email(), now(), p_note) returning id into pid;
  return pid;
end $$;

create or replace function public.mark_payment_sent(p_payment uuid, p_amount bigint, p_ref text, p_attachment uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare p public.payments;
begin
  select * into p from public.payments where id = p_payment for update;
  if p.id is null or not public.can_decide(p.project_id) or not public.sees_money(p.project_id) then raise exception 'not allowed'; end if;
  if p.sent_by is not null then return 'already_sent_by:' || p.sent_by; end if;
  update public.payments set status = 'sent', sent_by = public.jwt_email(), sent_at = now(), sent_amount_cents = p_amount,
    sent_ref = nullif(trim(p_ref),''), sent_attachment = p_attachment where id = p_payment;
  return 'ok';
end $$;

create or replace function public.mark_payment_received(p_payment uuid, p_amount bigint) returns text
language plpgsql security definer set search_path = public as $$
declare p public.payments; st text;
begin
  select * into p from public.payments where id = p_payment for update;
  if p.id is null or not public.is_team(p.project_id) then raise exception 'not allowed'; end if;
  if p.received_by is not null then return 'already_received'; end if;
  st := case when p.sent_amount_cents is not null and p.sent_amount_cents <> p_amount then 'mismatch'
             when p_amount <> p.amount_cents then 'mismatch' else 'received' end;
  update public.payments set status = st, received_by = public.jwt_email(), received_at = now(), received_amount_cents = p_amount where id = p_payment;
  return st;
end $$;

-- Mark messages as seen.
create or replace function public.mark_read(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  insert into public.message_reads (message_id, email)
  select m.id, public.jwt_email() from public.messages m
  where m.id = any(p_ids) and public.is_member(m.project_id)
  on conflict do nothing
$$;

-- =========================================================================
-- 9. Grants. Nobody gets delete. Insert-only tables get no update.
-- =========================================================================
revoke all on all tables in schema public from anon;
revoke delete on all tables in schema public from authenticated;
-- 2026-12-07: let the app's server (service_role) read and add records.
-- Newer Supabase projects don't grant this automatically. No data is changed.
-- Deliberately no DELETE or TRUNCATE: records are archived, never removed.
grant usage on schema public to service_role;
grant select, insert, update on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant select, insert, update on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

grant select on public.projects, public.members to authenticated;
grant update on public.projects to authenticated;
grant select, insert, update on public.rooms, public.activities, public.visits, public.household_blocks, public.tasks, public.messages,
  public.attachments, public.glossary, public.selections, public.changes, public.contract, public.payment_schedule, public.costs,
  public.documents, public.punch_items, public.push_subscriptions to authenticated;
grant select, insert on public.visit_versions, public.selection_versions, public.change_versions, public.access_responses,
  public.flag_reviews, public.threads, public.message_reads, public.invoices to authenticated;
grant select on public.message_edits, public.approvals, public.payments, public.audit_log to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.my_role(uuid), public.is_member(uuid), public.is_team(uuid), public.is_owner(uuid), public.can_decide(uuid),
  public.sees_money(uuid), public.my_projects(), public.claim_invites(), public.update_my_settings(uuid,text,text,text,boolean),
  public.publish_visit_version(uuid,date,time,time,time,uuid[],text,text,boolean,text,boolean),
  public.respond_access(uuid,integer,text,date,time,time,text), public.approve_record(text,uuid,integer,text,text,text),
  public.request_payment(uuid,bigint,text), public.mark_payment_sent(uuid,bigint,text,uuid), public.mark_payment_received(uuid,bigint),
  public.mark_read(uuid[]) to authenticated;
revoke execute on function public._pol(text,text,text,text,text) from public, anon, authenticated;

-- =========================================================================
-- 10. Starter data: the Jamison Remodel, its people, and the glossary
--     Emails marked TODO are filled in from the People screen once known.
-- =========================================================================
insert into public.projects (id, name, branding, settings)
values ('11111111-1111-4111-8111-111111111111', 'Jamison Remodel',
  '{"business":"Ramon Rodriguez","lead_label":"Project lead"}',
  '{"day_start":"07:00","day_end":"18:00","quiet_after":"21:00","quiet_until":"07:00","tz":"America/Los_Angeles","deposit_cap_flag":false}')
on conflict (id) do nothing;

insert into public.threads (project_id, kind, ref_id, title)
select '11111111-1111-4111-8111-111111111111', 'general', null, 'Project chat'
where not exists (select 1 from public.threads where project_id = '11111111-1111-4111-8111-111111111111' and kind = 'general');

insert into public.members (project_id, email, name, role, language, status, invited_by, joined_at)
values ('11111111-1111-4111-8111-111111111111', 'marc@masonpacificconstruction.com', 'Marc Lomeli', 'owner', 'en', 'active', 'setup', now())
on conflict (project_id, email) do nothing;

insert into public.glossary (project_id, es, en, keep_english)
select * from (values
  (null::uuid,'pintura','paint',false),(null,'sellador','primer',true),(null,'rodillo','roller',false),(null,'brocha','brush',false),
  (null,'cinta de pintor, masking, el tape','painter''s tape',true),(null,'resanar','patch',false),(null,'lijar','sand',false),
  (null,'mate / satinado / semibrillo','flat / satin / semi-gloss',false),(null,'zoclo','baseboard',false),(null,'moldura','trim',true),
  (null,'plafón','ceiling',false),(null,'tablaroca, sheetrock, el drywall','drywall',true),(null,'textura','texture',false),
  (null,'subpiso','subfloor',false),(null,'piso laminado','laminate',false),(null,'piso vinílico','vinyl plank',false),
  (null,'loseta, azulejo','tile',false),(null,'boquilla','grout',true),(null,'bajo piso','underlayment',false),
  (null,'nivelador','self-leveler',false),(null,'alfombra, carpeta','carpet',false),(null,'luminaria','light fixture',false),
  (null,'foco','bulb',false),(null,'luz empotrada','recessed light',false),(null,'apagador','switch',false),(null,'contacto','outlet',false),
  (null,'centro de carga','breaker panel',false),(null,'inodoro, taza','toilet',false),(null,'sello de cera','wax ring',false),
  (null,'lavabo, lavamanos','sink',false),(null,'tocador','vanity',false),(null,'regadera','shower',false),(null,'tina','tub',false),
  (null,'llave','faucet',false),(null,'llave de paso','shutoff valve',false),(null,'silicón','caulk',true),
  (null,'cancel de baño','shower door',false),(null,'permiso','permit',false),(null,'inspección','inspection',false),
  (null,'orden de cambio','change order',false),(null,'anticipo','deposit',false),(null,'recibo','receipt',false),
  (null,'la troca','the truck',false),(null,'la yarda','the yard',false),(null,'parquear','to park',false),(null,'el rufo, la rufa','the roof',false),
  (null,'el bil, la bila','the bill',false),(null,'el lonche','lunch',false),(null,'chequear','to check',false),(null,'el estimado','the estimate',false),
  (null,'ahorita','right now or soon (ask for a time)',false),(null,'al rato','later today',false),(null,'el patrón, la patrona','the homeowner',false),
  (null::uuid,'lista de pendientes','punch list',false),(null,'tiempo de secado','cure time',false)
) as g(project_id, es, en, keep_english)
where not exists (select 1 from public.glossary where project_id is null);

-- =========================================================================
-- 11. Live updates for chat and visits (Supabase Realtime). Safe to re-run.
-- =========================================================================
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages','visits'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- =========================================================================
-- 12. Private file bucket in Supabase storage (second home for every file; R2 is the first).
-- =========================================================================
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values ('files', 'files', false) on conflict (id) do nothing;
  end if;
end $$;

-- =========================================================================
-- 13. Finish decisions: a decision-maker picks one option of the CURRENT version.
--     The pick is stamped in approvals (with the option name in the summary) and saved on the selection.
-- =========================================================================
create or replace function public.choose_option(p_selection uuid, p_version integer, p_option text, p_summary text, p_device text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.selections; sv public.selection_versions; opt jsonb; aid uuid;
begin
  select * into s from public.selections where id = p_selection for update;
  if s.id is null or not public.can_decide(s.project_id) then raise exception 'not allowed'; end if;
  if p_version <> s.current_version then raise exception 'outdated: a newer version exists'; end if;
  select * into sv from public.selection_versions where selection_id = p_selection and version = p_version;
  select o into opt from jsonb_array_elements(sv.options) o where o ->> 'key' = p_option;
  if opt is null then raise exception 'unknown option'; end if;
  insert into public.approvals (project_id, record_kind, record_id, version_id, version, decision, amount_cents, days_impact, summary, device)
  values (s.project_id, 'selection', p_selection, sv.id, p_version, 'approved', nullif(opt ->> 'price_delta_cents','')::bigint, nullif(opt ->> 'days_delta','')::integer, p_summary, left(p_device, 200))
  returning id into aid;
  update public.selections set chosen_option = p_option where id = p_selection;
  return aid;
end $$;
grant execute on function public.choose_option(uuid,integer,text,text,text) to authenticated;

-- Publish a new version of a selection's options (team). Clears the earlier pick, which stays in approvals.
create or replace function public.publish_selection_version(p_selection uuid, p_options jsonb, p_note text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare s public.selections; nv integer;
begin
  select * into s from public.selections where id = p_selection for update;
  if s.id is null or not public.is_team(s.project_id) then raise exception 'not allowed'; end if;
  nv := s.current_version + 1;
  insert into public.selection_versions (selection_id, project_id, version, options, note) values (p_selection, s.project_id, nv, coalesce(p_options,'[]'::jsonb), p_note);
  update public.selections set current_version = nv, chosen_option = null where id = p_selection;
  return nv;
end $$;
grant execute on function public.publish_selection_version(uuid,jsonb,text) to authenticated;

-- =========================================================================
-- Family can add rooms and room to-dos (2026-12-08)
-- =========================================================================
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
alter table public.room_items add column if not exists translations jsonb;   -- English/Spanish next to the original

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

-- Translations of visit notes and change orders (2026-12-08)
-- 2026-12-08: English/Spanish translations of what Ramon types on visits and change orders.
-- Additive only. Visit and change versions stay permanent and untouched; translations sit beside them.
create table if not exists public.record_translations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  kind text not null,                 -- visit_version | change_version
  record_id uuid not null,
  en jsonb not null default '{}'::jsonb,
  es jsonb not null default '{}'::jsonb,
  original jsonb not null default '{}'::jsonb,   -- the exact wording that was translated
  created_at timestamptz not null default now(),
  unique (kind, record_id)
);
drop trigger if exists record_translations_no_delete on public.record_translations;
create trigger record_translations_no_delete before delete on public.record_translations for each row execute function public.no_delete();
drop trigger if exists record_translations_no_update on public.record_translations;
create trigger record_translations_no_update before update on public.record_translations for each row execute function public.no_update();
alter table public.record_translations enable row level security;
select public._pol('record_translations','record_translations_read','select','public.is_member(project_id)');
grant select on public.record_translations to authenticated;
grant select, insert on public.record_translations to service_role;

alter table public.activities add column if not exists scope_items jsonb;   -- 2026-12-08

-- Subcontractors see only their own work (2026-12-08)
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

-- ========================================================================= Job money (2026-12-09)
-- 2026-12-09: Job money. Budgets, materials, labor, sub agreements, and the cost behind change orders and
-- finish upgrades. TEAM ONLY (owner, admin, project lead): the family, the designer and subs never see any of it,
-- enforced here in the database. Additive only: new tables and new columns. Nothing existing changes.
-- Nothing here can be deleted (no_delete trigger); every change is in the audit log.

-- Expected cost for each piece of work, split by category.
create table if not exists public.work_budgets (
  activity_id uuid primary key references public.activities(id),
  project_id uuid not null references public.projects(id),
  materials_cents bigint not null default 0,
  labor_cents bigint not null default 0,
  subs_cents bigint not null default 0,
  updated_by text default public.jwt_email(),
  updated_at timestamptz not null default now()
);

-- What to buy for each piece of work.
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  name text not null,
  qty numeric,
  store text,
  est_cents bigint,                                 -- quoted or expected price for the whole line
  status text not null default 'to_buy',            -- to_buy | ordered | backordered | picked_up
  order_ref text,
  eta date,
  cost_id uuid references public.costs(id),         -- the receipt it was bought on
  notes text,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists materials_work on public.materials(project_id, activity_id);

-- Your cost behind a change order version, and behind each finish option (the family sees only the price).
create table if not exists public.change_costs (
  change_version_id uuid primary key references public.change_versions(id),
  project_id uuid not null references public.projects(id),
  materials_cents bigint not null default 0,
  labor_cents bigint not null default 0,
  subs_cents bigint not null default 0,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now()
);
create table if not exists public.option_costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  selection_id uuid not null references public.selections(id),
  option_key text not null,
  cost_cents bigint not null default 0,
  updated_by text default public.jwt_email(),
  updated_at timestamptz not null default now(),
  unique (selection_id, option_key)
);

-- A subcontractor's agreed price for a piece of work. Payments to them are costs (category subs).
create table if not exists public.sub_agreements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  sub_name text not null,
  sub_email text,
  agreed_cents bigint not null default 0,
  scope text,
  attachment_id uuid,
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

-- Every actual cost lives in costs: receipts (materials), sub payments (subs), returns (negative).
alter table public.costs add column if not exists activity_id uuid references public.activities(id);
alter table public.costs add column if not exists category text not null default 'materials';  -- materials | subs | other
alter table public.costs add column if not exists is_return boolean not null default false;
alter table public.costs add column if not exists split_group uuid;          -- one receipt split across works
alter table public.costs add column if not exists agreement_id uuid references public.sub_agreements(id);
alter table public.costs add column if not exists lien_attachment_id uuid;   -- signed lien release with a sub payment
alter table public.costs add column if not exists ref text;                  -- Zelle or check reference
alter table public.costs add column if not exists exported_at timestamptz;   -- sent to the bookkeeper

-- Crew and their real cost per hour. Rates: owner and admin only. Ramon sees names and daily totals.
create table if not exists public.crew (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  name text not null,
  role_label text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.crew_rates (
  crew_id uuid primary key references public.crew(id),
  project_id uuid not null references public.projects(id),
  rate_cents bigint not null default 0,
  updated_by text default public.jwt_email(),
  updated_at timestamptz not null default now()
);
-- One row per piece of work per day, from "Done for today". Cost is worked out by the database at today's rates.
create table if not exists public.crew_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  activity_id uuid references public.activities(id),
  visit_id uuid references public.visits(id),
  work_day date not null,
  entries jsonb not null default '[]'::jsonb,       -- [{crew_id, name, hours}]
  total_hours numeric not null default 0,
  cost_cents bigint not null default 0,
  logged_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  exported_at timestamptz
);
create index if not exists crew_logs_day on public.crew_logs(project_id, work_day);

do $$ declare t text; begin
  foreach t in array array['work_budgets','materials','change_costs','option_costs','sub_agreements','crew','crew_rates','crew_logs'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.audit_change()', t || '_audit', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.no_delete()', t || '_no_delete', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update on public.%I to authenticated, service_role', t);
  end loop;
end $$;

do $$ declare t text; begin
  foreach t in array array['work_budgets','materials','change_costs','option_costs','sub_agreements','crew','crew_logs'] loop
    perform public._pol(t, t || '_read', 'select', 'public.is_team(project_id)');
    perform public._pol(t, t || '_insert', 'insert', null, 'public.is_team(project_id)');
    perform public._pol(t, t || '_update', 'update', 'public.is_team(project_id)');
  end loop;
end $$;
-- Rates: only the owner and admins.
select public._pol('crew_rates','crew_rates_read','select','public.my_role(project_id) in (''owner'',''admin'')');
select public._pol('crew_rates','crew_rates_insert','insert',null,'public.my_role(project_id) in (''owner'',''admin'')');
select public._pol('crew_rates','crew_rates_update','update','public.my_role(project_id) in (''owner'',''admin'')');

-- "Done for today": log who worked and how long; the database prices it at current rates (default $27/h if none set).
create or replace function public.log_crew_day(p_project uuid, p_activity uuid, p_visit uuid, p_day date, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e jsonb; hrs numeric := 0; cost numeric := 0; r bigint; clean jsonb := '[]'::jsonb; existing uuid;
begin
  if not public.is_team(p_project) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  for e in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    if coalesce((e->>'hours')::numeric, 0) <= 0 or coalesce((e->>'hours')::numeric, 0) > 24 then continue; end if;
    select rate_cents into r from public.crew_rates where crew_id = (e->>'crew_id')::uuid;
    hrs := hrs + (e->>'hours')::numeric;
    cost := cost + (e->>'hours')::numeric * coalesce(r, 2700);
    clean := clean || jsonb_build_array(jsonb_build_object('crew_id', e->>'crew_id', 'name', e->>'name', 'hours', (e->>'hours')::numeric));
  end loop;
  select id into existing from public.crew_logs where project_id = p_project and activity_id is not distinct from p_activity and work_day = p_day limit 1;
  if existing is null then
    insert into public.crew_logs(project_id, activity_id, visit_id, work_day, entries, total_hours, cost_cents)
      values (p_project, p_activity, p_visit, p_day, clean, hrs, round(cost)) returning id into existing;
  else
    update public.crew_logs set entries = clean, total_hours = hrs, cost_cents = round(cost), updated_at = now(), logged_by = public.jwt_email() where id = existing;
  end if;
  return jsonb_build_object('ok', true, 'id', existing, 'hours', hrs, 'cost_cents', round(cost));
end $$;
revoke execute on function public.log_crew_day(uuid, uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.log_crew_day(uuid, uuid, uuid, date, jsonb) to authenticated;

-- ========================================================================= Itemized receipts (2026-12-09)
-- 2026-12-09: Itemized receipts. Each line of a receipt can go to its own trade and piece of work.
-- A blank trade or work on a line means "same as the receipt". Team only (owner, admin, project lead).
-- Additive only: one new table. Nothing existing changes. Nothing can be deleted; every change is in the audit log.
create table if not exists public.cost_lines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  cost_id uuid not null references public.costs(id),
  n int not null default 0,                         -- order on the receipt
  name text not null,
  qty numeric,
  amount_cents bigint not null default 0,           -- line price as printed (before tax)
  share_cents bigint not null default 0,            -- real cost: line price plus its share of tax; lines add up to the receipt total
  trade text,                                       -- blank = same as the receipt
  activity_id uuid references public.activities(id),-- blank = same as the receipt
  material_id uuid references public.materials(id), -- shopping-list item it matched
  is_rest boolean not null default false,           -- "Rest of receipt" (lines that couldn't be read)
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists cost_lines_cost on public.cost_lines(cost_id);
drop trigger if exists cost_lines_audit on public.cost_lines;
create trigger cost_lines_audit before insert or update on public.cost_lines for each row execute function public.audit_change();
drop trigger if exists cost_lines_no_delete on public.cost_lines;
create trigger cost_lines_no_delete before delete on public.cost_lines for each row execute function public.no_delete();
alter table public.cost_lines enable row level security;
grant select, insert, update on public.cost_lines to authenticated, service_role;
select public._pol('cost_lines', 'cost_lines_read', 'select', 'public.is_team(project_id)');
select public._pol('cost_lines', 'cost_lines_insert', 'insert', null, 'public.is_team(project_id)');
select public._pol('cost_lines', 'cost_lines_update', 'update', 'public.is_team(project_id)');

-- ========================================================================= Store links (2026-12-09)
-- 2026-12-09: Store links on shopping list items. Additive only: two new columns, nothing existing changes.
alter table public.materials add column if not exists link text;      -- product page at the store (https only)
alter table public.materials add column if not exists item_no text;   -- store item number, for the Pro Desk
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'materials_link_https') then
    alter table public.materials add constraint materials_link_https check (link is null or (link ~* '^https://' and length(link) <= 1000));
  end if;
end $$;

-- ========================================================================= Lead sees full money when the project says so (2026-12-09)
-- 2026-12-09: Per-project choice: the project lead sees everything about money (crew rates included),
-- for projects that are the lead's own business. On a company job, leave it off.
-- Turns it on for the Jamison Remodel. Nothing is deleted; the project's other settings are kept.
create or replace function public.full_money(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role(p) in ('owner','admin')
    or (public.my_role(p) = 'lead' and coalesce((select (settings->>'lead_full_money')::boolean from public.projects where id = p), false)), false)
$$;
revoke execute on function public.full_money(uuid) from public, anon;
grant execute on function public.full_money(uuid) to authenticated;
select public._pol('crew_rates','crew_rates_read','select','public.full_money(project_id)');
select public._pol('crew_rates','crew_rates_insert','insert',null,'public.full_money(project_id)');
select public._pol('crew_rates','crew_rates_update','update','public.full_money(project_id)');

-- ========================================================================= Price requests (2026-12-09)
-- 2026-12-09: Family price requests, and change orders that say what's included, what's not and how long the price is good.
-- Additive only: new columns. Nothing existing changes.
alter table public.room_items add column if not exists kind text not null default 'task';   -- task | quote
alter table public.room_items add column if not exists category text;                        -- flooring, paint, tile, lighting, faucet, cabinets, doors, appliance, other
alter table public.room_items add column if not exists answers jsonb;                        -- the family's answers, screenshots and own details
alter table public.room_items add column if not exists links jsonb;                          -- product links (https only)
alter table public.room_items add column if not exists change_id uuid references public.changes(id); -- the change order that priced it
alter table public.change_versions add column if not exists includes jsonb;                  -- ["Remove and haul away carpet", ...]
alter table public.change_versions add column if not exists excludes jsonb;                  -- ["Moving furniture", ...]
alter table public.change_versions add column if not exists valid_until date;               -- price good until

-- ========================================================================= Agreements and the Vault (2026-12-09)
-- 2026-12-09: Agreements and the Vault.
-- Level 2 Signed (price, schedule or contract scope changes; the contract and payment schedule) · Level 1 Recorded (confirmed, locked)
-- Level 0 Saved stays in documents and payments. Additive only: new tables and functions. Nothing existing changes.
-- Once an agreement is sent its content can't change (a change is a new agreement). Signatures can never be edited or deleted.

create table if not exists public.agreements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  number integer not null,                       -- A-1, A-2 … per project
  level smallint not null check (level in (1, 2)),
  kind text not null,                            -- change_order | payment_schedule | contract | finish_choice | chat | plan_approval | final_signoff | schedule_confirm
  audience text not null default 'money' check (audience in ('all', 'money', 'team')),  -- all: everyone but subs · money: people who see prices · team: owner, admin, lead
  title text not null,
  summary text not null,                         -- plain-English statement of what was agreed (what goes on the PDF)
  body jsonb not null default '{}'::jsonb,       -- scope, includes, excludes, new total, payment effect, product, links …
  amount_cents bigint not null default 0,        -- + adds, − credit
  days_impact integer not null default 0,
  changes_scope boolean not null default false,
  valid_until date,
  source_kind text, source_id uuid, source_version integer,   -- change / selection / message / document it came from
  owner_signers smallint not null default 1 check (owner_signers in (1, 2)),  -- family signatures needed
  status text not null default 'draft' check (status in ('draft','sent','partly_signed','complete','declined','void','expired')),
  content_hash text,                             -- fingerprint of the content when sent; every signature points at it
  supersedes uuid references public.agreements(id),
  pdf_attachment_id uuid,
  rules text not null default 'california',
  created_by text default public.jwt_email(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  completed_at timestamptz,
  archived_at timestamptz,
  unique (project_id, number),
  -- The legal floor, enforced here and not just on screen: anything that changes money or time, and the contract itself, must be signed.
  constraint agreements_level_floor check (level = 2 or not (kind in ('change_order','payment_schedule','contract') or amount_cents <> 0 or days_impact <> 0 or (changes_scope and rules = 'california')))
);
create index if not exists agreements_project on public.agreements(project_id, status);

create table if not exists public.agreement_signatures (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references public.agreements(id),
  project_id uuid not null references public.projects(id),
  email text not null default public.jwt_email(),
  name text not null,                            -- typed full name (Level 2) or account name (Level 1)
  party text not null check (party in ('contractor', 'owner')),
  method text not null check (method in ('signature', 'confirm', 'paper')),
  signature_attachment_id uuid,                  -- finger signature image (Level 2)
  content_hash text not null,                    -- what exactly was signed
  device text,
  created_at timestamptz not null default now()
);
create index if not exists agreement_signatures_agreement on public.agreement_signatures(agreement_id);

create table if not exists public.esign_consents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  email text not null default public.jwt_email(),
  statement text not null,
  device text,
  created_at timestamptz not null default now(),
  unique (project_id, email)
);

-- Fingerprint of an agreement's content (what people agree to).
create or replace function public.agreement_hash(a public.agreements) returns text language sql immutable as $$
  select encode(extensions.digest(convert_to(concat_ws('|', a.id, a.level, a.kind, a.title, a.summary, a.body::text, a.amount_cents, a.days_impact, a.changes_scope, a.valid_until, a.owner_signers), 'UTF8'), 'sha256'), 'hex')
$$;

-- Content is locked once sent. Only status, PDF and dates move forward.
create or replace function public.agreement_lock() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.sent_at is not null then
    if (new.level, new.kind, new.title, new.summary, new.body, new.amount_cents, new.days_impact, new.changes_scope, new.valid_until, new.owner_signers, new.content_hash, new.number, new.audience)
       is distinct from (old.level, old.kind, old.title, old.summary, old.body, old.amount_cents, old.days_impact, old.changes_scope, old.valid_until, old.owner_signers, old.content_hash, old.number, old.audience) then
      raise exception 'agreement_locked: a sent agreement can''t be changed; make a new one';
    end if;
    if old.pdf_attachment_id is not null and new.pdf_attachment_id is distinct from old.pdf_attachment_id then raise exception 'agreement_locked: the PDF is already saved'; end if;
  end if;
  return new;
end $$;

drop trigger if exists agreements_lock on public.agreements;
create trigger agreements_lock before update on public.agreements for each row execute function public.agreement_lock();
drop trigger if exists agreements_audit on public.agreements;
create trigger agreements_audit before insert or update on public.agreements for each row execute function public.audit_change();
drop trigger if exists agreements_no_delete on public.agreements;
create trigger agreements_no_delete before delete on public.agreements for each row execute function public.no_delete();
do $$ declare t text; begin
  foreach t in array array['agreement_signatures','esign_consents'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_no_update', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.no_update()', t || '_no_update', t);
    execute format('drop trigger if exists %I on public.%I', t || '_no_delete', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.no_delete()', t || '_no_delete', t);
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I before insert on public.%I for each row execute function public.audit_change()', t || '_audit', t);
  end loop;
end $$;

alter table public.agreements enable row level security;
alter table public.agreement_signatures enable row level security;
alter table public.esign_consents enable row level security;
grant select, insert, update on public.agreements to authenticated, service_role;
grant select on public.agreement_signatures to authenticated;
grant select, insert on public.agreement_signatures to service_role;
grant select, insert on public.esign_consents to authenticated, service_role;

-- Who sees an agreement: subs never; team-only ones only the team; priced ones only people who see money.
create or replace function public.sees_agreement(p uuid, aud text) returns boolean language sql stable security definer set search_path = public as $$
  select case aud when 'team' then public.is_team(p) when 'money' then public.sees_all(p) and public.sees_money(p) else public.sees_all(p) end
$$;
select public._pol('agreements', 'agreements_read', 'select', 'public.sees_agreement(project_id, audience) and (status <> ''draft'' or public.is_team(project_id))');
select public._pol('agreements', 'agreements_insert', 'insert', null, 'public.is_team(project_id) and status = ''draft'' and sent_at is null');
select public._pol('agreements', 'agreements_update', 'update', 'public.is_team(project_id)');
select public._pol('agreement_signatures', 'agreement_signatures_read', 'select', 'exists (select 1 from public.agreements a where a.id = agreement_id and public.sees_agreement(a.project_id, a.audience))');
select public._pol('esign_consents', 'esign_consents_read', 'select', 'public.sees_all(project_id)');
select public._pol('esign_consents', 'esign_consents_insert', 'insert', null, 'public.sees_all(project_id) and email = public.jwt_email()');

-- Send: locks the content and fingerprints it. The contractor's side signs or confirms in the same step.
create or replace function public.send_agreement(p_id uuid, p_name text, p_signature uuid, p_device text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.agreements; h text;
begin
  select * into a from public.agreements where id = p_id for update;
  if a.id is null or not public.is_team(a.project_id) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  if a.status <> 'draft' then return jsonb_build_object('ok', false, 'code', 'already_sent'); end if;
  if a.level = 2 and (coalesce(trim(p_name), '') = '' or p_signature is null) then return jsonb_build_object('ok', false, 'code', 'signature_needed'); end if;
  h := public.agreement_hash(a);
  update public.agreements set content_hash = h, status = 'sent', sent_at = now() where id = p_id;
  insert into public.agreement_signatures(agreement_id, project_id, name, party, method, signature_attachment_id, content_hash, device)
    values (p_id, a.project_id, coalesce(nullif(trim(p_name), ''), public.jwt_email()), 'contractor', case when a.level = 2 then 'signature' else 'confirm' end, p_signature, h, left(p_device, 180));
  return jsonb_build_object('ok', true, 'hash', h);
end $$;

-- The family signs (Level 2) or confirms (Level 1). Refused if it changed, expired, or they haven't agreed to sign electronically.
create or replace function public.sign_agreement(p_id uuid, p_name text, p_signature uuid, p_hash text, p_device text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.agreements; n int; me text := public.jwt_email();
begin
  select * into a from public.agreements where id = p_id for update;
  if a.id is null or public.my_role(a.project_id) is distinct from 'decision' or not public.sees_agreement(a.project_id, a.audience) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  if a.status not in ('sent', 'partly_signed') then return jsonb_build_object('ok', false, 'code', 'not_open'); end if;
  if a.content_hash is distinct from p_hash or a.content_hash is distinct from public.agreement_hash(a) then return jsonb_build_object('ok', false, 'code', 'changed'); end if;
  if a.valid_until is not null and a.valid_until < current_date then update public.agreements set status = 'expired' where id = p_id; return jsonb_build_object('ok', false, 'code', 'expired'); end if;
  if not exists (select 1 from public.esign_consents where project_id = a.project_id and email = me) then return jsonb_build_object('ok', false, 'code', 'consent_needed'); end if;
  if exists (select 1 from public.agreement_signatures where agreement_id = p_id and email = me) then return jsonb_build_object('ok', false, 'code', 'already_signed'); end if;
  if a.level = 2 and (coalesce(trim(p_name), '') = '' or p_signature is null) then return jsonb_build_object('ok', false, 'code', 'signature_needed'); end if;
  insert into public.agreement_signatures(agreement_id, project_id, name, party, method, signature_attachment_id, content_hash, device)
    values (p_id, a.project_id, coalesce(nullif(trim(p_name), ''), me), 'owner', case when a.level = 2 then 'signature' else 'confirm' end, p_signature, a.content_hash, left(p_device, 180));
  select count(*) into n from public.agreement_signatures where agreement_id = p_id and party = 'owner';
  update public.agreements set status = case when n >= a.owner_signers then 'complete' else 'partly_signed' end,
    completed_at = case when n >= a.owner_signers then now() else null end where id = p_id;
  return jsonb_build_object('ok', true, 'complete', n >= a.owner_signers);
end $$;

-- A paper-signed contract uploaded by the team: recorded as signed outside the app, no re-signing.
create or replace function public.record_paper_agreement(p_id uuid, p_owner_names text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.agreements; h text;
begin
  select * into a from public.agreements where id = p_id for update;
  if a.id is null or not public.is_team(a.project_id) or a.status <> 'draft' or a.pdf_attachment_id is null then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  h := public.agreement_hash(a);
  update public.agreements set content_hash = h, status = 'complete', sent_at = now(), completed_at = now() where id = p_id;
  insert into public.agreement_signatures(agreement_id, project_id, name, party, method, content_hash) values (p_id, a.project_id, coalesce(nullif(trim(p_owner_names), ''), 'Owner'), 'owner', 'paper', h);
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.send_agreement(uuid, text, uuid, text) from public, anon;
revoke execute on function public.sign_agreement(uuid, text, uuid, text, text) from public, anon;
revoke execute on function public.record_paper_agreement(uuid, text) from public, anon;
grant execute on function public.send_agreement(uuid, text, uuid, text) to authenticated;
grant execute on function public.sign_agreement(uuid, text, uuid, text, text) to authenticated;
grant execute on function public.record_paper_agreement(uuid, text) to authenticated;

-- ===== 2026-12-10-reactions.sql =====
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

-- ===== 2026-12-11-store-finds.sql =====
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
