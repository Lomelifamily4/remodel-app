-- Client preferences rules. Run after schema + changes.
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@x.com','Marc','owner') on conflict do nothing;
set role authenticated; select as_user('marc@x.com');
select create_job('Prefs Test','1 Main St', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','kim@x.com','Kim','decision','active',true),(:'job','josh@x.com','Josh','viewer','active',false),(:'job','lead@x.com','Lead','lead','active',false),(:'job','sub@x.com','Sub','sub','active',false);
set role authenticated;
select as_user('kim@x.com');
select 'family sends want -1', send_prefs(:'job', array['josh@x.com']);
select as_user('lead@x.com');
select 'lead sends to kim+josh+sub want 2', send_prefs(:'job', array['kim@x.com','JOSH@x.com','sub@x.com']);
select as_user('kim@x.com');
select 'kim sees own row only want 1', count(*) from client_preferences;
select 'kim saves step want ok', prefs_save(:'job', '{"comm":"balanced","channels":["text","chat"]}', 3, false);
select 'kim status in_progress', status, step from client_preferences;
select 'kim finishes want ok', prefs_save(:'job', '{"comm":"detailed","channels":["text"],"priorities":["quality","budget","time"]}', 13, true);
select 'kim completed', status, submitted_at is not null, answers->>'comm' from client_preferences;
select 'kim edits later stays completed want ok', prefs_save(:'job', '{"comm":"minimal"}', 2, false);
select 'still completed', status from client_preferences;
select as_user('josh@x.com');
select 'josh answers his own want ok', prefs_save(:'job', '{"comm":"overcommunicate"}', 1, false);
select 'josh cannot see kim want 1', count(*) from client_preferences;
select as_user('sub@x.com');
select 'sub cannot answer want not_allowed', prefs_save(:'job', '{}', 1, false);
select 'sub reads none want 0', count(*) from client_preferences;
select as_user('lead@x.com');
select 'team sees both want 2', count(*) from client_preferences;
select 'kept separate', respondent_email, answers->>'comm', status from client_preferences order by respondent_email;
select 'bad answers want bad_answers', (select as_user('kim@x.com')), prefs_save(:'job', '"x"', 1, false);
reset role;
select 'delete blocked want error'; delete from client_preferences;
