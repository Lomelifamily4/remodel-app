-- Estimate vs actual rules (after schema + master layer + estimate + estimate-actual).
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@masonpacificconstruction.com','Marc','owner') on conflict do nothing;
set role authenticated; select as_user('marc@masonpacificconstruction.com');
select create_job('Adam Backyard','x', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','adam@x.com','Adam','decision','active',true),(:'job','john@x.com','John','lead','active',true);
set role authenticated; select as_user('marc@masonpacificconstruction.com');
insert into estimates(project_id,status) values (:'job','sent');
insert into estimate_lines(project_id,n,title,unit,unit_price_cents,est_qty) values (:'job',1,'Haul-off','load',30000,2) returning id as l1 \gset
insert into costs(project_id,vendor,total_cents,estimate_line_id) values (:'job','Miramar Landfill',18000,:'l1') returning id as c1 \gset
insert into payment_schedule(project_id,n,label,amount_cents) values (:'job',1,'Work done',90000) returning id as ps \gset
update costs set billed_schedule_id=:'ps' where id=:'c1';
select 'rebill want error'; update costs set billed_schedule_id=null where id=:'c1';
select as_user('john@x.com');
insert into estimate_usage(project_id,line_id,day,qty,logged_at) values (:'job',:'l1',current_date,1,now()) returning id as u1 \gset
select 'change time want error'; update estimate_usage set logged_at=now()-interval '1 day' where id=:'u1';
insert into estimate_notices(project_id,line_id,used_qty,est_qty) values (:'job',:'l1',3,2) returning id as n1 \gset
select 'john fakes OK want error'; update estimate_notices set acknowledged_at=now(), acknowledged_by='adam@x.com' where id=:'n1';
select 'john ack via fn want not_allowed', ack_estimate_notice(:'n1');
select as_user('adam@x.com');
select 'adam sees notice want 1', count(*) from estimate_notices where project_id=:'job';
select 'adam sees costs want 0', count(*) from costs where project_id=:'job';
select 'adam ack want ok', ack_estimate_notice(:'n1');
select 'adam ack twice want already', ack_estimate_notice(:'n1');
select 'acknowledged by want adam@x.com', acknowledged_by from estimate_notices where id=:'n1';
select as_user('stranger@x.com');
select 'stranger notices want 0', count(*) from estimate_notices;
reset role;
select 'delete notice blocked?'; delete from estimate_notices where id=:'n1';
