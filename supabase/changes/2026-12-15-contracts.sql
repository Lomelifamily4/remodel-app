-- 2026-12-15: Contracts. A California home improvement contract made from the Estimate, signed by both sides,
-- with the owner's right-to-cancel window worked out by the database. Additive only: two new tables, four new
-- columns on agreements, new functions and triggers. Nothing existing is changed or removed.
-- Run after: schema, agreements (2026-12-09), master layer, estimate, estimate-actual.

-- 1. Company-wide contract details (license, insurance, standard terms). Every new contract copies them in when it's made,
--    so editing them later never changes a contract that was already sent.
create table if not exists public.company_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by text default public.jwt_email(),
  updated_at timestamptz not null default now()
);
alter table public.company_settings enable row level security;
grant select, insert, update on public.company_settings to authenticated, service_role;
drop trigger if exists company_settings_audit on public.company_settings;
create trigger company_settings_audit before insert or update on public.company_settings for each row execute function public.audit_change();
drop trigger if exists company_settings_no_delete on public.company_settings;
create trigger company_settings_no_delete before delete on public.company_settings for each row execute function public.no_delete();
-- Who makes contracts can read the details: company owners and office, and job owners, admins and leads.
select public._pol('company_settings', 'company_settings_read', 'select',
  'public.company_role() is not null or exists (select 1 from public.members m where m.email = public.jwt_email() and m.status = ''active'' and m.role in (''owner'',''admin'',''lead''))');
select public._pol('company_settings', 'company_settings_insert', 'insert', null, 'public.company_role() = ''owner''');
select public._pol('company_settings', 'company_settings_update', 'update', 'public.company_role() = ''owner''', 'public.company_role() = ''owner''');

insert into public.company_settings(key, value) values ('contract', jsonb_build_object(
  'legal_name', 'Mason Pacific Construction, LLC',
  'address', '1140 La Sombra Dr, San Marcos, CA 92078',
  'phone', '(760) 505-7766',
  'email', 'bids@masonpacificconstruction.com',
  'license', '1165129',
  'cgl_carrier', 'Farmers Insurance',
  'cgl_phone', '',
  'workers_comp', 'This contractor carries workers'' compensation insurance for all employees.',
  'signer_title', 'Owner'
)) on conflict (key) do nothing;

-- 2. The cancel window, set once by the database when a contract is fully signed. Business days: every day but Sunday
--    and the holidays in Civil Code 1689.5(e). Times are California time.
alter table public.agreements add column if not exists signed_on date;        -- day the owner got the copy signed by both
alter table public.agreements add column if not exists cancel_by date;        -- owner can cancel until midnight of this day
alter table public.agreements add column if not exists earliest_start date;   -- first business day after the window
alter table public.agreements add column if not exists cancelled_at timestamptz;

create or replace function public.ca_is_business_day(d date) returns boolean language plpgsql immutable as $$
declare y int := extract(year from d); m int := extract(month from d); dow int := extract(dow from d);
  nth int := ((extract(day from d)::int - 1) / 7) + 1; last_wk boolean := extract(month from d + 7) <> m;
begin
  if dow = 0 then return false; end if;                                    -- Sunday
  if (m, extract(day from d)::int) in ((1,1),(7,4),(11,11),(12,25)) then return false; end if; -- New Year's, Independence, Veterans, Christmas
  if dow = 1 and ((m = 2 and nth = 3) or (m = 5 and last_wk) or (m = 9 and nth = 1) or (m = 10 and nth = 2)) then return false; end if; -- Washington's Birthday, Memorial, Labor, Columbus
  if dow = 4 and m = 11 and nth = 4 then return false; end if;             -- Thanksgiving
  return true;
end $$;

create or replace function public.ca_business_days_after(d date, n int) returns date language plpgsql immutable as $$
declare x date := d; left_ int := n;
begin
  while left_ > 0 loop x := x + 1; if public.ca_is_business_day(x) then left_ := left_ - 1; end if; end loop;
  return x;
end $$;

create or replace function public.ca_next_business_day(d date) returns date language plpgsql immutable as $$
declare x date := d + 1;
begin
  while not public.ca_is_business_day(x) loop x := x + 1; end loop;
  return x;
end $$;
grant execute on function public.ca_is_business_day(date), public.ca_business_days_after(date, int), public.ca_next_business_day(date) to authenticated;

-- Sets the window when a contract completes, and never lets it move afterwards. Named to run before the audit trigger.
create or replace function public.agreement_window() returns trigger language plpgsql as $$
declare days int;
begin
  if tg_op = 'UPDATE' then
    if (old.signed_on is not null and new.signed_on is distinct from old.signed_on)
       or (old.cancel_by is not null and new.cancel_by is distinct from old.cancel_by)
       or (old.earliest_start is not null and new.earliest_start is distinct from old.earliest_start)
       or (old.cancelled_at is not null and new.cancelled_at is distinct from old.cancelled_at) then
      raise exception 'contract_window_locked: the cancel window and a cancellation can''t be changed';
    end if;
    if new.cancelled_at is not null and old.cancelled_at is null and current_setting('app.contract_cancel', true) is distinct from 'on' then
      raise exception 'contract_cancel_only_by_function: use record_contract_cancellation';
    end if;
  elsif new.signed_on is not null or new.cancel_by is not null or new.earliest_start is not null or new.cancelled_at is not null then
    raise exception 'contract_window_locked: set by the database when the contract is signed';
  end if;
  if new.kind = 'contract' and new.rules = 'california' and new.status = 'complete' and new.cancel_by is null then
    days := case when coalesce(new.body->'contract'->>'cancel_days', '3') = '5' then 5 else 3 end;
    new.signed_on := (coalesce(new.completed_at, now()) at time zone 'America/Los_Angeles')::date;
    new.cancel_by := public.ca_business_days_after(new.signed_on, days);
    new.earliest_start := public.ca_next_business_day(new.cancel_by);
  end if;
  return new;
end $$;
drop trigger if exists agreements_a_window on public.agreements;
create trigger agreements_a_window before insert or update on public.agreements for each row execute function public.agreement_window();

-- 3. Cancellations: permanent records. The owner cancels outside the app (the Notice of Cancellation in the contract); the team records it here.
create table if not exists public.contract_cancellations (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references public.agreements(id),
  project_id uuid not null references public.projects(id),
  method text not null check (method in ('app','email','mail','delivered','fax')),
  sent_on date not null,                          -- the day the owner sent it (today, for the app)
  on_time boolean not null,                       -- sent by midnight of cancel_by
  note text,
  recorded_by text not null default public.jwt_email(),
  device text,
  created_at timestamptz not null default now(),
  unique (agreement_id)
);
alter table public.contract_cancellations enable row level security;
grant select on public.contract_cancellations to authenticated;
grant select, insert on public.contract_cancellations to service_role;
drop trigger if exists contract_cancellations_no_update on public.contract_cancellations;
create trigger contract_cancellations_no_update before update on public.contract_cancellations for each row execute function public.no_update();
drop trigger if exists contract_cancellations_no_delete on public.contract_cancellations;
create trigger contract_cancellations_no_delete before delete on public.contract_cancellations for each row execute function public.no_delete();
drop trigger if exists contract_cancellations_audit on public.contract_cancellations;
create trigger contract_cancellations_audit before insert on public.contract_cancellations for each row execute function public.audit_change();
select public._pol('contract_cancellations', 'contract_cancellations_read', 'select',
  'exists (select 1 from public.agreements a where a.id = agreement_id and public.sees_agreement(a.project_id, a.audience))');

create or replace function public._cancel_contract(a public.agreements, p_method text, p_sent date, p_note text, p_device text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ok boolean := p_sent <= a.cancel_by;
begin
  insert into public.contract_cancellations(agreement_id, project_id, method, sent_on, on_time, note, device)
    values (a.id, a.project_id, p_method, p_sent, ok, nullif(trim(coalesce(p_note, '')), ''), left(p_device, 180));
  perform set_config('app.contract_cancel', 'on', true);
  update public.agreements set cancelled_at = now() where id = a.id;
  perform set_config('app.contract_cancel', 'off', true);
  -- A cancelled contract has no price. (The estimate stays as it was; the signed contract and its PDF are kept.)
  if ok then update public.contract set total_cents = 0, updated_at = now() where project_id = a.project_id; end if;
  return jsonb_build_object('ok', true, 'on_time', ok);
end $$;
revoke execute on function public._cancel_contract(public.agreements, text, date, text, text) from public, anon, authenticated;

-- The team records a cancellation the owner sent by email, mail, fax or hand delivery (with the day they sent it).
create or replace function public.record_contract_cancellation(p_id uuid, p_method text, p_sent date, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.agreements;
begin
  select * into a from public.agreements where id = p_id for update;
  if a.id is null or not public.is_team(a.project_id) or not public.full_money(a.project_id) then return jsonb_build_object('ok', false, 'code', 'not_allowed'); end if;
  if a.kind <> 'contract' or a.status <> 'complete' or a.cancel_by is null then return jsonb_build_object('ok', false, 'code', 'not_open'); end if;
  if a.cancelled_at is not null then return jsonb_build_object('ok', false, 'code', 'already_cancelled'); end if;
  if p_method not in ('email','mail','delivered','fax') or p_sent is null or p_sent < a.signed_on or p_sent > (now() at time zone 'America/Los_Angeles')::date then return jsonb_build_object('ok', false, 'code', 'bad_request'); end if;
  return public._cancel_contract(a, p_method, p_sent, p_note, null);
end $$;
revoke execute on function public.record_contract_cancellation(uuid, text, date, text) from public, anon;
grant execute on function public.record_contract_cancellation(uuid, text, date, text) to authenticated;

select 'contracts ok' as result,
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('company_settings','contract_cancellations')) as tables_ready,
  public.ca_business_days_after('2026-12-21', 3) as dec21_cancel_by_should_be_2026_12_24;
