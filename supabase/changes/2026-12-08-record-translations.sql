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
select 'record translations ok' as result;
