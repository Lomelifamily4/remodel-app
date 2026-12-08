-- 2026-12-08: each person can switch their own email alerts, phone alerts and chat alerts on or off.
-- Additive only: three new settings, everyone starts with all of them on.
alter table public.members add column if not exists email_alerts boolean not null default true;
alter table public.members add column if not exists push_alerts boolean not null default true;
alter table public.members add column if not exists chat_alerts boolean not null default true;

create or replace function public.update_my_alerts(p uuid, email_on boolean, push_on boolean, chat_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.members set email_alerts = coalesce(email_on, true), push_alerts = coalesce(push_on, true), chat_alerts = coalesce(chat_on, true)
  where project_id = p and email = public.jwt_email();
end $$;
revoke execute on function public.update_my_alerts(uuid, boolean, boolean, boolean) from public, anon;
grant execute on function public.update_my_alerts(uuid, boolean, boolean, boolean) to authenticated, service_role;
select 'alerts ok' as result;
