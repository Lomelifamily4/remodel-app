\set ON_ERROR_STOP 0
\set J '11111111-1111-4111-8111-111111111111'
select id as jam from projects where name='Jamison Remodel' limit 1 \gset
insert into members (project_id,email,name,role,status) values (:'jam','marc@masonpacificconstruction.com','Marc','owner','active'),(:'jam','ramon@x.com','Ramon','lead','active'),(:'jam','mario@x.com','Mario','admin','active'),(:'jam','annabel@x.com','Annabel','decision','active'),(:'jam','omar@x.com','Omar','sub','active') on conflict do nothing;
insert into contract(project_id,total_cents) values (:'jam',2500000) on conflict do nothing;
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
set role authenticated;

select as_user('marc@masonpacificconstruction.com');
select 'marc add john', set_company_person('john@masonpacific.com','John Pinedo','owner','en');
select 'marc add donna office', set_company_person('donna@x.com','Donna','office','en');
select create_job('Smith Kitchen','123 Main St, Oceanside', '2027-02-01', null) as job \gset
select 'marc jobs', name, role, sees_money, is_pilot from my_jobs();
reset role; insert into members(project_id,email,name,role,status) values (:'job','tony@x.com','Tony','lead','active'); set role authenticated;
insert into contract(project_id,total_cents) values (:'job',4000000);
insert into activities(project_id,title,start_date,end_date) values (:'job','Cabinets','2026-12-01','2026-12-20') returning id as act \gset
insert into work_budgets(activity_id,project_id,materials_cents,labor_cents,subs_cents) values (:'act',:'job',100000,50000,0);
insert into costs(project_id,vendor,total_cents,spent_on,category) values (:'job','HD',95000,'2026-12-02','materials');
select 'marc lights', budget_lights(:'job');

select as_user('john@masonpacificconstruction.com');
select 'john(no row) jobs count want 0', count(*) from my_jobs();
select as_user('john@masonpacific.com');
select 'john jobs', name, role, sees_money from my_jobs();
select 'john jamison contract want 1', count(*) from contract where project_id=:'jam';

select as_user('donna@x.com');
select 'donna jobs (want Smith only, admin, no money)', name, role, sees_money from my_jobs();
select 'donna contract want 0', count(*) from contract;
select 'donna budgets want 0', count(*) from work_budgets;
select 'donna activities want 1', count(*) from activities;
select 'donna costs (receipts) want 1', count(*) from costs;
select 'donna jamison rooms want 0', count(*) from rooms where project_id=:'jam';
select 'donna add person want not_allowed', set_company_person('x@x.com','X','office','en');
select 'donna new job want error'; select create_job('Hack','', null, null);
select 'donna lights', budget_lights(:'job');
select 'donna company list want 1 (self)', count(*) from company_people;
select 'donna update job want not_allowed', update_job(:'job','x',null,null,null,null);

select as_user('tony@x.com');
select 'tony jobs', name, role, sees_money from my_jobs();
select 'tony contract want 0', count(*) from contract;
select 'tony budgets want 0', count(*) from work_budgets;
select 'tony lights (want materials watch)', budget_lights(:'job');
select 'tony crew rates want 0', count(*) from crew_rates;

select as_user('ramon@x.com');
select 'ramon jobs (Jamison only, money)', name, role, sees_money from my_jobs();
select 'ramon jamison contract want 1', count(*) from contract where project_id=:'jam';
select 'ramon smith contract want 0', count(*) from contract where project_id=:'job';
select 'ramon smith activities want 0', count(*) from activities where project_id=:'job';

select as_user('mario@x.com');
select 'mario jobs', name, role, sees_money from my_jobs();
select 'mario jamison contract want 1', count(*) from contract;
select as_user('annabel@x.com');
select 'annabel jobs', name, role, sees_money from my_jobs();
select 'annabel smith want 0', count(*) from projects where id=:'job';
select as_user('omar@x.com');
select 'omar jobs', name, role, sees_money from my_jobs();
select 'omar lights want ok false', budget_lights(:'jam');
select as_user('stranger@x.com');
select 'stranger jobs want 0', count(*) from my_jobs();
select 'stranger my_projects want 0', count(*) from my_projects();

select as_user('marc@masonpacificconstruction.com');
select 'marc remove self want cant', remove_company_person('marc@masonpacificconstruction.com');
select 'marc remove donna', remove_company_person('donna@x.com');
select as_user('donna@x.com');
select 'donna after removal want 0 jobs', count(*) from my_jobs();
reset role;
select 'delete blocked?'; delete from company_people where email='donna@x.com';
select 'audit rows', count(*) from audit_log where table_name='company_people';
