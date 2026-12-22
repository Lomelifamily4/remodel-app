-- 2026-12-21: Receipts page. Take a backup first (Supabase -> Database -> Backups). Safe to run more than once.
-- Additive only: two new columns on receipts (costs). Nothing existing changes.
--   * phase: the phase a receipt counts toward when you set it by hand (blank = from its estimate line, else by its date).
--   * not_dup: you checked a "possible duplicate" and it isn't one.
alter table public.costs add column if not exists phase integer;
alter table public.costs add column if not exists not_dup boolean not null default false;
select 'receipts ok' as result;
