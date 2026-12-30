-- Run after test/crew-portal-db.sql on the same scratch database.
reset role;
select id as job from projects where name = 'Crew Test' \gset
select id as mario from workers where email = 'mario@x.com' \gset
set role authenticated;
select as_user('marc@x.com');
select set_worker('ana@x.com','Ana','','es-MX-SON');
select as_user('ana@x.com');
select 'mark off want ok', worker_set_days(crew_today()+5, crew_today()+2, 'off', 'Family trip');
select 'mark open want ok', worker_set_days(crew_today()+9, crew_today()+9, 'open', null);
select 'past is clipped want ok', worker_set_days(crew_today()-3, crew_today(), 'off', null);
select 'too long want too_long', worker_set_days(crew_today(), crew_today()+400, 'off', null);
select 'bad mark want bad_mark', worker_set_days(crew_today(), crew_today(), 'maybe', null);
select 'my marks want 6', jsonb_array_length(worker_avail());
select 'clear one want ok', worker_set_days(crew_today()+3, crew_today()+3, 'none', null);
select 'after clear want 5', jsonb_array_length(worker_avail());
select 'worker reads table want 0', count(*) from worker_days;
select as_user('josh@x.com');
select 'family sets want not_worker', worker_set_days(crew_today(), crew_today(), 'off', null);
select 'family avail want null', worker_avail() is null;
select 'family reads table want 0', count(*) from worker_days;
select as_user('rosie@x.com');
select 'office reads marks want 6 rows', count(*) from worker_days;

-- Standard hours
select as_user('josh@x.com');
select 'family sets hours want not_allowed', set_job_hours(:'job', '07:00', '15:30');
select as_user('marc@x.com');
select 'owner sets hours want ok', set_job_hours(:'job', '07:00', '15:30');
select 'bad hours want bad_hours', set_job_hours(:'job', '15:30', '07:00');

-- Add work with crew: a visit with a shift; Ana asked to confirm
reset role;
insert into visits(id, project_id, activity_id) values ('00000000-0000-4000-8000-0000000000e1', :'job', '00000000-0000-4000-8000-0000000000c1');
set role authenticated; select as_user('marc@x.com');
select publish_visit_version('00000000-0000-4000-8000-0000000000e1', crew_today()+1, '07:00', null, '15:30', '{}', null, null, false, null, false) is not null as v1;
select id as ana from workers where email = 'ana@x.com' \gset
select save_shift(jsonb_build_object('project_id',:'job','activity_id','00000000-0000-4000-8000-0000000000c1','visit_id','00000000-0000-4000-8000-0000000000e1','day',crew_today()+1,'start_time','07:00','end_time','15:30','people',jsonb_build_array(jsonb_build_object('worker_id',:'ana','status','offered'))))->>'id' as sv \gset
select 'same visit reuses shift want t', save_shift(jsonb_build_object('project_id',:'job','visit_id','00000000-0000-4000-8000-0000000000e1','day',crew_today()+1,'start_time','07:00','end_time','15:30'))->>'id' = :'sv';
select as_user('ana@x.com');
select 'ana sees offered', (select x->>'status' from jsonb_array_elements(worker_home()->'shifts') x where x->>'id' = :'sv');
select 'ana says no want ok', worker_answer(:'sv', false);
select 'declined still listed', (select x->>'status' from jsonb_array_elements(worker_home()->'shifts') x where x->>'id' = :'sv');
select 'ana changes to yes want ok', worker_answer(:'sv', true);
select 'now accepted', (select x->>'status' from jsonb_array_elements(worker_home()->'shifts') x where x->>'id' = :'sv');
select 'not on shift want not_on_shift', (select as_user('mario@x.com')), worker_answer(:'sv', true);
-- Marc moves the hours on the crew day: Ana is asked again, the shift follows
select as_user('marc@x.com');
select publish_visit_version('00000000-0000-4000-8000-0000000000e1', crew_today()+1, '08:00', null, '12:00', '{}', null, null, false, 'later start', false) is not null as v2;
reset role;
select 'shift follows the crew day', start_time, end_time from shifts where id = :'sv';
select 'ana asked again want offered', status, notified_at is null as needs_email from shift_people where shift_id = :'sv' and worker_id = :'ana';
-- Removing the crew day cancels the shift
set role authenticated; select as_user('marc@x.com');
update visits set crew_status = 'canceled' where id = '00000000-0000-4000-8000-0000000000e1';
reset role;
select 'shift canceled with the day', status from shifts where id = :'sv';
