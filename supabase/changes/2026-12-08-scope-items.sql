-- 2026-12-08: "What's included" counts on work (e.g. 6 lights, 4 switches). Additive only.
alter table public.activities add column if not exists scope_items jsonb;
select 'included ok' as result;
