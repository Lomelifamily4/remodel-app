-- Crew pay rules (after schema + master layer + phases + crew pay). Run on a scratch database.
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@masonpacificconstruction.com','Marc','owner') on conflict do nothing;
set role authenticated; select as_user('marc@masonpacificconstruction.com');
select create_job('Crew Pay Test','3 Main St', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','lead@x.com','Lead','lead','active',false),(:'job','josh@x.com','Josh','decision','active',false);
update projects set settings = settings || '{"lead_full_money": false, "day_start": "07:00"}'::jsonb where id = :'job';
insert into crew(id,project_id,name) values ('00000000-0000-4000-8000-0000000000a1',:'job','Alfonso'),('00000000-0000-4000-8000-0000000000a2',:'job','Jr');
insert into crew_rates(crew_id,project_id,rate_cents) values ('00000000-0000-4000-8000-0000000000a1',:'job',3000);
set role authenticated;

-- Hourly (default): 10 h x $30 = $300; Jr has no rate: 10 h x $27 = $270
select as_user('lead@x.com');
select 'hourly cost want 57000', (log_crew_day(:'job', null, null, '2026-12-14', '[{"crew_id":"00000000-0000-4000-8000-0000000000a1","name":"Alfonso","hours":10},{"crew_id":"00000000-0000-4000-8000-0000000000a2","name":"Jr","hours":10}]'::jsonb))->>'cost_cents';
select 'lead sets crew pay want not_allowed', set_crew_pay(:'job', true, 'day');
select 'family logs hours want not_allowed', (select as_user('josh@x.com')), (log_crew_day(:'job', null, null, '2026-12-14', '[]'::jsonb))->>'code';

-- Owner switches to a flat day rate; other settings are kept
select as_user('marc@masonpacificconstruction.com');
select 'owner sets crew pay want ok', set_crew_pay(:'job', false, 'day');
select 'bad pay want bad_pay', set_crew_pay(:'job', false, 'week');
reset role;
select 'settings kept want 07:00 day false', settings->>'day_start', settings->'crew_pay'->>'pay', settings->'crew_pay'->>'overtime' from projects where id = :'job';
update crew_rates set rate_cents = 25000 where crew_id = '00000000-0000-4000-8000-0000000000a1';
set role authenticated; select as_user('lead@x.com');
-- Day rate: 10 h is one day: $250 + Jr default $216 = $466
select 'day rate cost want 46600', (log_crew_day(:'job', null, null, '2026-12-15', '[{"crew_id":"00000000-0000-4000-8000-0000000000a1","name":"Alfonso","hours":10},{"crew_id":"00000000-0000-4000-8000-0000000000a2","name":"Jr","hours":10}]'::jsonb))->>'cost_cents';
-- Empty save on a day with nothing: no row made
select 'empty new day want 0 rows', (log_crew_day(:'job', null, null, '2026-12-16', '[]'::jsonb))->>'hours', (select count(*) from crew_logs where project_id = :'job' and work_day = '2026-12-16');
-- Taking hours off keeps the row at 0 (no delete)
select 'take off want 0', (log_crew_day(:'job', null, null, '2026-12-15', '[]'::jsonb))->>'hours';
select 'row kept want 1 0', count(*), max(total_hours) from crew_logs where project_id = :'job' and work_day = '2026-12-15';

-- Closed phase: lead refused, owner allowed
reset role;
insert into job_phases(project_id,n,name,status,started_on,closed_on) values (:'job',1,'Demo','closed','2026-12-01','2026-12-14');
set role authenticated; select as_user('lead@x.com');
select 'lead closed phase want phase_closed', (log_crew_day(:'job', null, null, '2026-12-14', '[{"name":"X","hours":8}]'::jsonb))->>'code';
select 'lead open day want true', (log_crew_day(:'job', null, null, '2026-12-17', '[{"name":"X","hours":8}]'::jsonb))->>'ok';
select as_user('marc@masonpacificconstruction.com');
select 'owner closed phase want true', (log_crew_day(:'job', null, null, '2026-12-14', '[{"name":"X","hours":8}]'::jsonb))->>'ok';
select 'audit kept want >=4', count(*) >= 4 from audit_log where table_name = 'crew_logs';
