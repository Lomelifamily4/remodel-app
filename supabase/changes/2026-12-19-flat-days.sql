-- 2026-12-19: a flat price for a set number of labor days ("$10,000 flat, about 4 days of labor").
-- Additive: one new column on estimate lines. Only flat-price lines use it; the price never depends on it.
alter table public.estimate_lines add column if not exists est_days numeric
  constraint estimate_lines_days_ok check (est_days is null or (est_days > 0 and est_days <= 365));
select 'flat days ok' as result;
