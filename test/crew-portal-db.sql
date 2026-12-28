-- Crew portal rules (after schema + every change file). Run on a scratch database.
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@x.com','Marc','owner'),('rosie@x.com','Rosie','office') on conflict do nothing;
set role authenticated; select as_user('marc@x.com');
select create_job('Crew Test','3736 Louisiana St', null, null) as job \gset
select create_job('Pilot','1 Pilot Way', null, null) as pilot \gset
reset role;
update projects set is_pilot = true where id = :'pilot';
insert into members(project_id,email,name,role,status,sees_money) values (:'job','josh@x.com','Josh','decision','active',true),(:'job','lead@x.com','Lead','lead','active',false);
insert into activities(id,project_id,title,start_date,end_date,status) values ('00000000-0000-4000-8000-0000000000c1',:'job','Frame the deck',current_date,current_date,'confirmed');
insert into crew(id,project_id,name) values ('00000000-0000-4000-8000-0000000000a1',:'job','Luis Perez');
insert into crew_rates(crew_id,project_id,rate_cents) values ('00000000-0000-4000-8000-0000000000a1',:'job',3000);
insert into day_items(project_id,day,kind,title,line_id) values (:'job',crew_today(),'work','Set 8 posts',null),(:'job',crew_today(),'need','Impact driver',null),(:'job',crew_today(),'request','Family asks for quiet',null);
set role authenticated;

-- People who run the crew
select as_user('rosie@x.com');
select 'office adds worker want ok', set_worker('Luis@x.com','Luis Perez','619-555-0101','es-MX-SON');
select 'office adds worker 2 want ok', set_worker('mario@x.com','Mario','','es-MX-SON');
select 'bad email want bad_email', set_worker('nope','X','','en');
select as_user('josh@x.com');
select 'family adds worker want not_allowed', set_worker('evil@x.com','Evil','','en');
select 'family reads workers want 0', count(*) from workers;
select as_user('lead@x.com');
select 'lead adds worker want not_allowed', set_worker('evil@x.com','Evil','','en');
select as_user('marc@x.com');
select id as luis from workers where email = 'luis@x.com' \gset
select id as mario from workers where email = 'mario@x.com' \gset

-- Shifts
select as_user('rosie@x.com');
select 'office shift on pilot want not_allowed', save_shift(jsonb_build_object('project_id',:'pilot','day',crew_today(),'start_time','07:00'))->>'code';
select as_user('marc@x.com');
select save_shift(jsonb_build_object('project_id',:'job','activity_id','00000000-0000-4000-8000-0000000000c1','day',crew_today(),'start_time','00:00','note','Side gate',
  'people',jsonb_build_array(jsonb_build_object('worker_id',:'luis','status','assigned'),jsonb_build_object('worker_id',:'mario','status','offered'))))->>'id' as s1 \gset
select save_shift(jsonb_build_object('project_id',:'job','day',crew_today()+2,'start_time','07:00','spots',1,'open_to_all',true))->>'id' as s2 \gset
select save_shift(jsonb_build_object('project_id',:'job','day',crew_today()+1,'start_time','07:00','people',jsonb_build_array(jsonb_build_object('worker_id',:'luis','status','assigned'))))->>'id' as s3 \gset
select 'pilot shift by owner want ok', save_shift(jsonb_build_object('project_id',:'pilot','day',crew_today(),'start_time','07:00'))->>'ok';
update projects set geo = '{"lat":32.7500,"lng":-117.1300,"radius_ft":300}' where id = :'job';
select 'family sets geo want not_allowed', (select as_user('josh@x.com')), set_job_geo(:'job', 1, 1, 300);
select as_user('marc@x.com');
select 'owner sets geo want ok', set_job_geo(:'job', 32.75, -117.13, 300);

-- What Luis sees
select as_user('luis@x.com');
select 'worker reads shifts table want 0', count(*) from shifts;
select 'worker reads punches table want 0', count(*) from time_punches;
select 'worker reads crew_logs want 0', count(*) from crew_logs;
select 'worker reads projects want 0', count(*) from projects;
select 'worker reads members want 0', count(*) from members;
select 'worker reads estimate lines want 0', count(*) from estimate_lines;
select 'worker sees 2 shifts', jsonb_array_length(worker_home()->'shifts');
select 'worker sees 1 open shift', jsonb_array_length(worker_home()->'open');
select 'plan has work+need only want 2', jsonb_array_length((worker_home()->'shifts'->0)->'plan');
select 'no money words in home want f', worker_home()::text ~* '(price|cents|rate|cost|email|phone)';
select 'shift work title', (worker_home()->'shifts'->0)->>'work';

-- Clock in / out
select 'not scheduled (s2) want not_scheduled', worker_punch(:'s2','in',32.75,-117.13,10)->>'code';
select 'tomorrow (s3) want not_today', worker_punch(:'s3','in',32.75,-117.13,10)->>'code';
select 'out before in want not_in', worker_punch(:'s1','out',32.75,-117.13,10)->>'code';
select 'clock in on site want away false', worker_punch(:'s1','in',32.7501,-117.1301,10)->>'away';
select 'clock in twice want already_in', worker_punch(:'s1','in',32.75,-117.13,10)->>'code';
select 'clock out far away want away true', worker_punch(:'s1','out',32.80,-117.13,10)->>'away';
select 'no location ok want true', worker_punch(:'s1','in',null,null,null)->>'no_location';
select 'mario not working (offered) want not_scheduled', (select as_user('mario@x.com')), worker_punch(:'s1','in',32.75,-117.13,10)->>'code';

-- Requests and claims
select as_user('mario@x.com');
select 'mario accepts offer want ok', worker_claim(:'s1');
select 'mario claims open want ok', worker_claim(:'s2');
select as_user('luis@x.com');
select 'luis claims full shift want no longer open', jsonb_array_length(worker_home()->'open');
select 'luis claims full want full', worker_claim(:'s2');
select 'luis asks want ok', worker_ask('material','2 boxes of deck screws', crew_today()+1, :'job');
select 'luis asks bad want bad_body', worker_ask('material','   ', null, null);
select 'luis asks wrong job → no job', (select as_user('luis@x.com')), worker_ask('question','hi', null, :'pilot');
select 'requests 2', jsonb_array_length(worker_home()->'requests');

-- Marc fixes the missed clock-out; hours land in crew hours on the linked crew row (rate $30/h)
select as_user('marc@x.com');
reset role;
-- Make the punches an 8-hour day for the hours check (only the test touches the clock).
alter table time_punches disable trigger time_punches_locked;
update time_punches set at = crew_local(crew_today(),'07:00') where shift_id = :'s1' and kind = 'in' and lat is not null;
update time_punches set at = crew_local(crew_today(),'11:00') where shift_id = :'s1' and kind = 'out';
alter table time_punches enable trigger time_punches_locked;
set role authenticated; select as_user('marc@x.com');
select 'fix out want ok', fix_punch(:'s1', :'luis', 'out', crew_local(crew_today(),'11:00') + interval '5 hours', 'Forgot to clock out')->>'ok';
reset role;
select 'luis crew row linked want 1', count(*) from crew where worker_id = :'luis' and id = '00000000-0000-4000-8000-0000000000a1';
select 'crew hours', entries::text, total_hours, cost_cents from crew_logs where project_id = :'job' and work_day = crew_today();
select 'update punch blocked want error';
update time_punches set note = 'x';
select 'delete punch blocked want error';
delete from time_punches;
set role authenticated;
select as_user('rosie@x.com');
select 'office answers want ok', answer_worker_request((select id from worker_requests where body like '2 boxes%'), 'done', 'Got them');
select 'office reads punches on job', count(*) from time_punches where project_id = :'job';
select 'office reads pilot shifts want 0', count(*) from shifts where project_id = :'pilot';
select as_user('josh@x.com');
select 'family reads shifts want 0', count(*) from shifts;
select 'family worker_home want null', worker_home() is null;
select 'family punch want not_worker', worker_punch(:'s1','in',1,1,1)->>'code';
select as_user('marc@x.com');
select 'remove worker want ok', remove_worker('luis@x.com');
select as_user('luis@x.com');
select 'removed worker home want null', worker_home() is null;

-- Tasks
select as_user('marc@x.com');
select 'office/owner adds task want true', save_worker_task(jsonb_build_object('project_id',:'job','day',crew_today(),'worker_id',:'mario','title','Haul old boards','tr',jsonb_build_object('en','Haul old boards','es','Sacar las tablas viejas')))->>'ok';
select save_worker_task(jsonb_build_object('project_id',:'job','day',crew_today(),'title','Sweep the site'))->>'id' as t_all \gset
select save_worker_task(jsonb_build_object('project_id',:'job','day',crew_today(),'worker_id',:'mario','title','Secret'))->>'id' as t_m \gset
select as_user('rosie@x.com');
select 'office task on pilot want not_allowed', save_worker_task(jsonb_build_object('project_id',:'pilot','day',crew_today(),'title','x'))->>'code';
select as_user('mario@x.com');
select 'mario sees 3 tasks (his 2 + everyone)', jsonb_array_length(worker_home()->'tasks');
select 'mario marks done want ok', worker_task_mark(:'t_all','done',null);
select 'mario stuck with note want ok', worker_task_mark(:'t_m','stuck','No truck today');
select as_user('josh@x.com');
select 'family marks task want not_worker', worker_task_mark(:'t_all','done',null);
select 'family reads tasks want 0', count(*) from worker_tasks;
select as_user('marc@x.com');
select 'owner sees status', title, status, worker_note from worker_tasks where id in (:'t_all', :'t_m') order by title;
select 'remove task want true', save_worker_task(jsonb_build_object('id',:'t_m','project_id',:'job','remove',true))->>'ok';
select as_user('mario@x.com');
select 'removed task gone want 2', jsonb_array_length(worker_home()->'tasks');
