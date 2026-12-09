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
select 'price requests ok' as result;
