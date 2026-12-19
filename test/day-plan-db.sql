-- Day plan rules (after schema + master layer + estimate + day plan). Lines marked "want error" are meant to be refused.
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@masonpacificconstruction.com','Marc','owner') on conflict do nothing;
set role authenticated; select as_user('marc@masonpacificconstruction.com');
select create_job('Day Plan Test','2 Main St', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','josh@x.com','Josh','decision','active',false),(:'job','lead@x.com','Lead','lead','active',false),(:'job','sub@x.com','Sub','sub','active',false),(:'job','view@x.com','View','viewer','active',false);
set role authenticated;
select as_user('lead@x.com');
insert into day_plans(project_id,day,start_time,crew_count) values (:'job','2026-12-19','7:00',2);
insert into day_items(project_id,day,kind,title) values (:'job','2026-12-19','work','Baseboard') returning id as w1 \gset
insert into day_items(project_id,day,kind,title) values (:'job','2026-12-19','need','Side gate open');
with x as (update day_items set status='done', done_at=now() where id=:'w1' returning 1) select 'lead marks done want 1', count(*) from x;
select as_user('josh@x.com');
select 'josh reads plan want 2', count(*) from day_items where project_id=:'job';
insert into day_items(project_id,day,kind,title,status) values (:'job','2026-12-19','request','Prime the closet too?','asked') returning id as r1 \gset
select 'josh adds work want error'; insert into day_items(project_id,day,kind,title) values (:'job','2026-12-19','work','Sneaky');
select 'josh request as added want error'; insert into day_items(project_id,day,kind,title,status) values (:'job','2026-12-19','request','x','added');
with x as (update day_items set status='open' where id=:'w1' returning 1) select 'josh checks off work want 0', count(*) from x;
with x as (update day_items set title='Prime the closet too, please?' where id=:'r1' returning 1) select 'josh edits own request want 1', count(*) from x;
with x as (update day_plans set crew_count=9 returning 1) select 'josh changes plan want 0', count(*) from x;
select as_user('view@x.com');
select 'viewer reads want 3', count(*) from day_items where project_id=:'job';
select 'viewer asks want error'; insert into day_items(project_id,day,kind,title,status) values (:'job','2026-12-19','request','hi','asked');
select as_user('sub@x.com');
select 'sub reads want 0', count(*) from day_items where project_id=:'job';
select as_user('lead@x.com');
with x as (update day_items set status='added' where id=:'r1' returning 1) select 'lead answers request want 1', count(*) from x;
select as_user('josh@x.com');
with x as (update day_items set title='changed' where id=:'r1' returning 1) select 'josh edits answered request want 0', count(*) from x;
select 'delete want error'; delete from day_items where id=:'r1';
