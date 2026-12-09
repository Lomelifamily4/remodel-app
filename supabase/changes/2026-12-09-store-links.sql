-- 2026-12-09: Store links on shopping list items. Additive only: two new columns, nothing existing changes.
alter table public.materials add column if not exists link text;      -- product page at the store (https only)
alter table public.materials add column if not exists item_no text;   -- store item number, for the Pro Desk
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'materials_link_https') then
    alter table public.materials add constraint materials_link_https check (link is null or (link ~* '^https://' and length(link) <= 1000));
  end if;
end $$;
select 'store links ok' as result;
