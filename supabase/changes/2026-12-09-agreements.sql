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
select 'agreements ok' as result;
