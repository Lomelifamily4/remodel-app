-- 2026-12-08: room to-do items keep an English/Spanish translation next to the original wording. Additive only.
alter table public.room_items add column if not exists translations jsonb;
select 'translations ok' as result;
