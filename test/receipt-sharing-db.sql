-- Receipt sharing rules (after schema + master layer + estimate + receipts + receipt sharing). Scratch database only.
\set ON_ERROR_STOP 0
create or replace function as_user(e text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claims', json_build_object('email',e)::text, false); end $$;
grant execute on function as_user(text) to authenticated;
insert into company_people(email,name,role) values ('marc@masonpacificconstruction.com','Marc','owner') on conflict do nothing;
set role authenticated; select as_user('marc@masonpacificconstruction.com');
select create_job('Share Test','4 Main St', null, null) as job \gset
reset role;
insert into members(project_id,email,name,role,status,sees_money) values (:'job','adam@x.com','Adam','decision','active',true),(:'job','view@x.com','View','viewer','active',true),(:'job','kid@x.com','Kid','decision','active',false),(:'job','sub@x.com','Sub','sub','active',false),(:'job','lead@x.com','Lead','lead','active',false);
insert into estimate_lines(id,project_id,n,section,title,unit,unit_price_cents,est_qty,status) values ('7e571111-0000-4000-8000-0000000000e1',:'job',1,'base','Materials','at_cost',0,1,'active'),('7e571111-0000-4000-8000-0000000000e2',:'job',2,'base','Deck labor','lump',1000000,1,'active');
insert into attachments(id,project_id,parent_kind,uploader,kind,mime,size_bytes,storage_key,private_to_team) values ('7e571111-0000-4000-8000-0000000000a1',:'job','cost','marc@masonpacificconstruction.com','photo','image/jpeg',1,'ts-k1-'||gen_random_uuid(),true),('7e571111-0000-4000-8000-0000000000a2',:'job','cost','marc@masonpacificconstruction.com','photo','image/jpeg',1,'ts-k2-'||gen_random_uuid(),true);
insert into costs(id,project_id,vendor,spent_on,total_cents,category,estimate_line_id,attachment_id,note) values
 ('7e571111-0000-4000-8000-0000000000c1',:'job','Dixieline','2026-12-20',51240,'materials','7e571111-0000-4000-8000-0000000000e1','7e571111-0000-4000-8000-0000000000a1','my margin note'),
 ('7e571111-0000-4000-8000-0000000000c2',:'job','Home Depot','2026-12-19',29800,'materials','7e571111-0000-4000-8000-0000000000e2','7e571111-0000-4000-8000-0000000000a2',null),
 ('7e571111-0000-4000-8000-0000000000c3',:'job','Chevron','2026-12-19',6400,'exp_gas',null,null,null);
insert into cost_lines(project_id,cost_id,n,name,amount_cents,share_cents) values (:'job','7e571111-0000-4000-8000-0000000000c1',0,'2x6x12',34200,34200);
set role authenticated;
-- Default (pick), nothing shared: family sees nothing, not even the photo
select as_user('adam@x.com');
select 'pick none shared want 0', count(*) from family_receipts(:'job');
select 'photo closed want 0', count(*) from attachments where id = '7e571111-0000-4000-8000-0000000000a1';
select 'family reads costs table want 0', count(*) from costs where project_id = :'job';
select 'family shares a receipt want 0'; with x as (update costs set share='shown' where id='7e571111-0000-4000-8000-0000000000c1' returning 1) select count(*) from x;
-- Owner shares one
select as_user('marc@masonpacificconstruction.com');
with x as (update costs set share='shown', shared_at=now() where id='7e571111-0000-4000-8000-0000000000c1' returning 1) select 'owner shares want 1', count(*) from x;
select as_user('adam@x.com');
select 'one shared want 1 Dixieline 1 item', count(*), max(vendor), max(jsonb_array_length(items)) from family_receipts(:'job');
select 'shared photo opens want 1', count(*) from attachments where id = '7e571111-0000-4000-8000-0000000000a1';
select 'other photo closed want 0', count(*) from attachments where id = '7e571111-0000-4000-8000-0000000000a2';
select as_user('view@x.com');
select 'viewer (designer) sees none want 0', count(*) from family_receipts(:'job');
select as_user('kid@x.com');
select 'decision without money want 0', count(*) from family_receipts(:'job');
select as_user('sub@x.com');
select 'sub sees none want 0', count(*) from family_receipts(:'job');
select 'sub photo closed want 0', count(*) from attachments where id = '7e571111-0000-4000-8000-0000000000a1';
-- Lead can't change the job setting; owner sets every at-cost receipt
select as_user('lead@x.com');
select 'lead sets mode want not_allowed', set_receipt_share(:'job','at_cost');
select as_user('marc@masonpacificconstruction.com');
select 'owner sets at_cost want ok', set_receipt_share(:'job','at_cost');
with x as (update costs set share=null where id='7e571111-0000-4000-8000-0000000000c1' returning 1) select 'unshare c1', count(*) from x;
select as_user('adam@x.com');
select 'at_cost auto want 1 (Dixieline, not the flat line, not gas)', count(*), max(vendor) from family_receipts(:'job');
select as_user('marc@masonpacificconstruction.com');
with x as (update costs set share='hidden' where id='7e571111-0000-4000-8000-0000000000c1' returning 1) select 'hide c1', count(*) from x;
select as_user('adam@x.com');
select 'hidden want 0', count(*) from family_receipts(:'job');
-- None: nothing even if shown
select as_user('marc@masonpacificconstruction.com');
select set_receipt_share(:'job','none'); with x as (update costs set share='shown' where id='7e571111-0000-4000-8000-0000000000c2' returning 1) select count(*) from x;
select as_user('adam@x.com');
select 'none want 0', count(*) from family_receipts(:'job');
select 'none photo closed want 0', count(*) from attachments where id = '7e571111-0000-4000-8000-0000000000a2';
