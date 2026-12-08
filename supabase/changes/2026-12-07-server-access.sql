-- 2026-12-07: let the app's server (service_role) read and add records.
-- Newer Supabase projects don't grant this automatically. No data is changed.
-- Deliberately no DELETE or TRUNCATE: records are archived, never removed.
grant usage on schema public to service_role;
grant select, insert, update on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant select, insert, update on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
select 'server access ok' as result;
