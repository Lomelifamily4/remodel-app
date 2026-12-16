-- Phases, job expenses and close-out (after schema + agreements + master layer + estimate + estimate-actual + contracts + phases).
-- Lines marked "want error" are meant to be refused.
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@masonpacificconstruction.com','Marc','owner') on conflict do nothing;
set role authenticated; select as_user('marc@masonpacificconstruction.com');
select create_job('Phase Test','1 Main St', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','adam@x.com','Adam','decision','active',true),(:'job','john@x.com','John','lead','active',true),(:'job','sub@x.com','Sub','sub','active',false);
set role authenticated; select as_user('marc@masonpacificconstruction.com');
insert into estimates(project_id) values (:'job');
insert into estimate_lines(project_id,n,section,title,unit,unit_price_cents,est_qty) values (:'job',1,'base','Demo','day',150000,4) returning id as l1 \gset
select 'new line is phase 1 want 1', phase from estimate_lines where id=:'l1';
-- Phase 1 estimate signed (as a contract agreement) -> contract total 6000.00
reset role;
insert into agreements(project_id,number,level,kind,title,summary,amount_cents,body,status,completed_at) values (:'job',1,2,'contract','Phase 1 contract','Demo',600000,'{"estimate":true}','complete',now()) returning id as a1 \gset
set role authenticated; select as_user('marc@masonpacificconstruction.com');
select 'accept phase 1 want ok', accept_estimate(:'a1');
select 'contract total want 600000', total_cents from contract where project_id=:'job';
select 'start phase 2 before closing want error'; select start_phase(:'job','Landscaping',current_date);
-- Others can't close or read reports
select as_user('adam@x.com');
select 'adam close want not_allowed', close_phase(:'job',1,'Demo',current_date,'{"billed":1}',null);
select 'adam phase rows want 0', count(*) from job_phases;
select as_user('john@x.com');
select 'john (no money) close want not_allowed', close_phase(:'job',1,'Demo',current_date,'{"billed":1}',null);
select 'john phase rows want 0', count(*) from job_phases;
select as_user('sub@x.com');
select 'sub phase list want 0', count(*) from job_phase_list(:'job');
-- Owner closes Phase 1
select as_user('marc@masonpacificconstruction.com');
select 'close job with no closed phase want no_phase', close_job(:'job');
select 'owner close want ok', close_phase(:'job',1,'Demo',current_date,'{"billed":645000}',null);
select 'again want already', close_phase(:'job',1,'Demo',current_date,'{"billed":1}',null);
select 'report kept want 645000', report->>'billed', estimate_agreement_id = :'a1' as has_contract from job_phases where project_id=:'job' and n=1;
select 'change closed report want 0 changed / error'; update job_phases set report='{"billed":1}' where project_id=:'job' and n=1;
select 'report still want 645000', report->>'billed' from job_phases where project_id=:'job' and n=1;
select 'phase 1 line edit want 0 rows'; update estimate_lines set unit_price_cents=1 where id=:'l1';
select 'price unchanged want 150000', unit_price_cents from estimate_lines where id=:'l1';
select 'delete phase want error'; delete from job_phases where project_id=:'job';
-- Phase 2
select 'start phase 2 want 2', start_phase(:'job','Landscaping',current_date);
select 'estimate back to draft want draft', status, agreement_id is null from estimates where project_id=:'job';
insert into estimate_lines(project_id,n,section,title,unit,unit_price_cents,est_qty,phase) values (:'job',1,'base','Sod','sqft',300,1000,2) returning id as l2 \gset
select 'phase 2 line edit want 1 row'; update estimate_lines set unit_price_cents=350 where id=:'l2';
select 'add line to closed phase 1 want error'; insert into estimate_lines(project_id,n,section,title,unit,unit_price_cents,est_qty,phase) values (:'job',9,'base','Sneaky','each',100,1,1);
select as_user('john@x.com');
select 'john phase list want 2 rows', count(*) from job_phase_list(:'job');
select 'john scope phased want 2 lines, phases 1,2', count(*), string_agg(phase::text, ',' order by phase) from estimate_scope_phased(:'job');
select as_user('marc@masonpacificconstruction.com');
reset role;
insert into agreements(project_id,number,level,kind,title,summary,amount_cents,body,status,completed_at) values (:'job',2,2,'contract','Phase 2 contract','Sod',350000,'{"estimate":true}','complete',now()) returning id as a2 \gset
set role authenticated; select as_user('marc@masonpacificconstruction.com');
select 'accept phase 2 want ok', accept_estimate(:'a2');
select 'contract total both phases want 950000', total_cents from contract where project_id=:'job';
select 'close job with phase open want phase_open', close_job(:'job');
select 'close phase 2 want ok', close_phase(:'job',2,'Landscaping',current_date,'{"billed":350000}',null);
select 'close an old phase want already', close_phase(:'job',1,'x',current_date,'{}',null);
select 'close job want ok', close_job(:'job');
select 'closed want t done', closed_at is not null, status from projects where id=:'job';
select 'reopen want ok', close_job(:'job', true);
select 'reopened want t active', closed_at is null, status from projects where id=:'job';
select as_user('adam@x.com');
select 'adam close job want not_allowed', close_job(:'job');
-- Job expenses with a share
select as_user('marc@masonpacificconstruction.com');
insert into costs(project_id,vendor,total_cents,spent_on,category,job_pct) values (:'job','Home Depot',20000,current_date,'exp_tools',25) returning id as c1 \gset
select 'tool share want exp_tools 25', category, job_pct from costs where id=:'c1';
select 'share over 100 want error'; insert into costs(project_id,vendor,total_cents,category,job_pct) values (:'job','x',100,'exp_tools',150);
