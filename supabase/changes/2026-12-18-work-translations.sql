-- 2026-12-18: scheduled work titles in both languages (Ramon types "Pintura Exterior"; English readers see "Exterior paint").
-- Additive: one new column. The title as typed is kept; the translation sits beside it ({"en","es","of"}).
alter table public.activities add column if not exists tr jsonb;
select 'work translations ok' as result;
