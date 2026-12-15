-- Contract rules (after schema + agreements + master layer + estimate + estimate-actual + contracts).
-- Lines marked "want error" are meant to be refused.
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@masonpacificconstruction.com','Marc','owner') on conflict do nothing;

select 'business days: Mon Dec 21 2026 +3 want 2026-12-24', ca_business_days_after('2026-12-21', 3);
select 'next start after Dec 24 want 2026-12-26 (Christmas skipped)', ca_next_business_day('2026-12-24');
select 'Sat counts: Thu Dec 17 +3 want 2026-12-21', ca_business_days_after('2026-12-17', 3);
select 'Thanksgiving 2026-11-26 want f', ca_is_business_day('2026-11-26');
select 'Memorial Day 2027-05-31 want f', ca_is_business_day('2027-05-31');
select 'Columbus Day 2026-10-12 want f', ca_is_business_day('2026-10-12');
select 'Washington 2027-02-15 want f', ca_is_business_day('2027-02-15');
select 'plain Monday 2026-12-14 want t', ca_is_business_day('2026-12-14');

set role authenticated; select as_user('marc@masonpacificconstruction.com');
select 'owner reads details want 1', count(*) from company_settings where key = 'contract';
update company_settings set value = value || '{"cgl_phone":"(800) 555-0100"}' where key = 'contract';
select 'owner saved phone want (800) 555-0100', value->>'cgl_phone' from company_settings where key = 'contract';
select create_job('Contract Test','x', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','adam@x.com','Adam','decision','active',true),(:'job','john@x.com','John','lead','active',true),(:'job','des@x.com','Dee','decision','active',false);
set role authenticated; select as_user('adam@x.com');
select 'family reads details want 0', count(*) from company_settings;
select 'family edits details want 0 rows'; update company_settings set value = '{}' where key = 'contract';
select as_user('marc@masonpacificconstruction.com');
select 'set window on insert want error';
insert into agreements(project_id,number,level,kind,title,summary,amount_cents,cancel_by) values (:'job',1,2,'contract','x','y',375000,current_date);
insert into agreements(project_id,number,level,kind,title,summary,amount_cents,body) values (:'job',1,2,'contract','Contract','Backyard demo',375000,'{"estimate":true,"contract":{"cancel_days":3}}') returning id as a1 \gset
select 'send', send_agreement(:'a1','Marc Lomeli',gen_random_uuid(),'test');
select 'cancel before signed want not_open', record_contract_cancellation(:'a1','email',current_date,null)->>'code';
select as_user('adam@x.com');
insert into esign_consents(project_id,statement) values (:'job','I agree');
select 'adam signs', sign_agreement(:'a1','Adam',gen_random_uuid(),(select content_hash from agreements where id=:'a1'),'test');
select 'window set want t', signed_on = (now() at time zone 'America/Los_Angeles')::date and cancel_by = ca_business_days_after(signed_on,3) and earliest_start = ca_next_business_day(cancel_by) from agreements where id=:'a1';
select 'accept estimate', accept_estimate(:'a1');
select 'contract total want 375000', total_cents from contract where project_id=:'job';
select 'adam moves window want error'; update agreements set cancel_by = cancel_by + 30 where id=:'a1';
select as_user('marc@masonpacificconstruction.com');
select 'team moves window want error'; update agreements set cancel_by = cancel_by + 30 where id=:'a1';
select 'team fakes cancel want error'; update agreements set cancelled_at = now() where id=:'a1';
select 'team inserts cancellation want error'; insert into contract_cancellations(agreement_id,project_id,method,sent_on,on_time) values (:'a1',:'job','app',current_date,true);
select as_user('adam@x.com');
select 'family cancels in the app want no function (error)'; select cancel_contract(:'a1',null,'t');
select 'family records want not_allowed', record_contract_cancellation(:'a1','email',current_date,null)->>'code';
select as_user('john@x.com');
select 'lead without full money records want not_allowed', record_contract_cancellation(:'a1','email',current_date,null)->>'code';
select as_user('marc@masonpacificconstruction.com');
select 'owner records emailed cancel want true', record_contract_cancellation(:'a1','email',current_date,'Adam emailed')->>'on_time';
select 'again want already_cancelled', record_contract_cancellation(:'a1','email',current_date,null)->>'code';
select 'cancelled + on time want t t', cancelled_at is not null, (select on_time from contract_cancellations where agreement_id=:'a1') from agreements where id=:'a1';
select 'contract total after cancel want 0', total_cents from contract where project_id=:'job';
select as_user('adam@x.com');
select 'adam sees cancellation want 1', count(*) from contract_cancellations where agreement_id=:'a1';
select 'repair does not restore total want ok', accept_estimate(:'a1');
select 'total still want 0', total_cents from contract where project_id=:'job';
select as_user('marc@masonpacificconstruction.com');
select 'edit cancellation want error'; update contract_cancellations set note='x' where agreement_id=:'a1';
select 'delete cancellation want error'; delete from contract_cancellations where agreement_id=:'a1';
select 'undo cancel want error'; update agreements set cancelled_at = null where id=:'a1';

-- Five-day contract (owner 65+), then a late-dated window and a mailed cancellation recorded by the team.
insert into agreements(project_id,number,level,kind,title,summary,amount_cents,body) values (:'job',2,2,'contract','Contract 2','Patio',500000,'{"contract":{"cancel_days":5}}') returning id as a2 \gset
select 'send 2', send_agreement(:'a2','Marc Lomeli',gen_random_uuid(),'test')->>'ok';
select as_user('adam@x.com');
select 'adam signs 2', sign_agreement(:'a2','Adam',gen_random_uuid(),(select content_hash from agreements where id=:'a2'),'test')->>'ok';
select '5-day want t', cancel_by = ca_business_days_after(signed_on,5) from agreements where id=:'a2';
reset role;
alter table agreements disable trigger agreements_a_window;
update agreements set signed_on = current_date - 10, cancel_by = current_date - 4, earliest_start = current_date - 3 where id=:'a2';
alter table agreements enable trigger agreements_a_window;
set role authenticated;
select as_user('marc@masonpacificconstruction.com');
select 'future date want bad_request', record_contract_cancellation(:'a2','mail',current_date + 1,null)->>'code';
select 'bad method want bad_request', record_contract_cancellation(:'a2','text',current_date - 5,null)->>'code';
select 'mailed on time want true', record_contract_cancellation(:'a2','mail',current_date - 5,'Letter postmarked in time')->>'on_time';
select as_user('stranger@x.com');
select 'stranger sees cancellations want 0', count(*) from contract_cancellations;
reset role;
