-- Estimate privacy and rules, run against a local copy after schema + master layer + estimate changes.
\set ON_ERROR_STOP 0
select id as jam from projects where name='Jamison Remodel' limit 1 \gset
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@masonpacificconstruction.com','Marc','owner') on conflict do nothing;
set role authenticated;
select as_user('marc@masonpacificconstruction.com');
select create_job('Adam Backyard','3736 Louisiana St', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','adam@x.com','Adam','decision','active',true),(:'job','john@x.com','John','lead','active',true),(:'job','sub@x.com','Sub','sub','active',false);
set role authenticated;
select as_user('marc@masonpacificconstruction.com');
insert into estimates(project_id) values (:'job');
insert into estimate_lines(project_id,n,section,title,unit,unit_price_cents,est_qty) values (:'job',1,'base','Demolition and removal','day',150000,2) returning id as l1 \gset
insert into estimate_lines(project_id,n,section,title,unit,unit_price_cents,est_qty) values (:'job',2,'base','Haul-off','load',30000,2) returning id as l2 \gset
insert into estimate_lines(project_id,n,section,title,unit,unit_price_cents,est_qty) values (:'job',3,'addon','Paver patio','sqft',1800,400) returning id as l3 \gset
insert into estimate_line_costs(line_id,project_id,unit_cost_cents) values (:'l1',:'job',90000);
select 'owner sees lines (3)', count(*) from estimate_lines where project_id=:'job';
select as_user('adam@x.com');
select 'adam before sent want 0', count(*) from estimate_lines where project_id=:'job';
select 'adam request before sent want not_allowed', request_addon(:'l3');
select as_user('marc@masonpacificconstruction.com');
update estimates set status='sent', sent_at=now() where project_id=:'job';
select as_user('adam@x.com');
select 'adam after sent want 3', count(*) from estimate_lines where project_id=:'job';
select 'adam costs want 0', count(*) from estimate_line_costs;
select 'adam edit want 0 rows'; update estimate_lines set unit_price_cents=1 where id=:'l1';
select 'adam price unchanged want 150000', unit_price_cents from estimate_lines where id=:'l1';
select 'adam request addon want ok', request_addon(:'l3');
select 'adam again want already', request_addon(:'l3');
select 'adam request base want not_addon', request_addon(:'l1');
select 'adam log usage want error'; insert into estimate_usage(project_id,line_id,day,qty) values (:'job',:'l1',current_date,1);
select as_user('john@x.com');
select 'john lines want 0 (no money on company job)', count(*) from estimate_lines;
select 'john scope want 3 no prices', count(*) from estimate_scope(:'job');
select 'john log usage ok'; insert into estimate_usage(project_id,line_id,day,qty) values (:'job',:'l1',current_date,1) returning id as u1 \gset
select 'john change usage want error'; update estimate_usage set qty=5 where id=:'u1';
select 'john archive usage ok'; update estimate_usage set archived_at=now() where id=:'u1';
select 'john costs want 0', count(*) from estimate_line_costs;
select as_user('sub@x.com');
select 'sub lines want 0', count(*) from estimate_lines; select 'sub usage want 0', count(*) from estimate_usage; select 'sub scope want 0', count(*) from estimate_scope(:'job');
select as_user('stranger@x.com');
select 'stranger want 0', count(*) from estimate_lines;
-- Signing: agreement complete -> accept_estimate sets contract and locks base lines
reset role;
insert into agreements(project_id,number,level,kind,title,summary,body,amount_cents,status,completed_at) values (:'job',1,2,'contract','Estimate','x','{"estimate":true}',360000,'sent',null) returning id as ag \gset
set role authenticated; select as_user('adam@x.com');
select 'accept before signed want not_signed', accept_estimate(:'ag');
reset role; update agreements set status='complete', completed_at=now() where id=:'ag';
set role authenticated; select as_user('adam@x.com');
select 'accept want ok', accept_estimate(:'ag');
select 'accept twice want ok', accept_estimate(:'ag');
select 'contract want 360000', total_cents from contract where project_id=:'job';
select as_user('marc@masonpacificconstruction.com');
select 'owner edit base after signed want 0 rows'; update estimate_lines set unit_price_cents=1 where id=:'l1';
select 'base unchanged want 150000', unit_price_cents from estimate_lines where id=:'l1';
select 'owner edit addon ok'; update estimate_lines set unit_price_cents=1900 where id=:'l3';
select 'addon price want 1900', unit_price_cents from estimate_lines where id=:'l3';
reset role;
select 'delete blocked?'; delete from estimate_lines where id=:'l3';
select 'audit rows', count(*) > 0 from audit_log where table_name like 'estimate%';
