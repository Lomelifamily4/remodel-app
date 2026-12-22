-- 2026-12-21: Share chosen receipts with the family. Take a backup first (Supabase -> Database -> Backups). Safe to run more than once.
-- Additive only: three new columns on receipts, three new functions and one new read rule for photos. Nothing existing changes.
--   * costs.share: null (default), 'shown' (you shared it) or 'hidden' (you hid it on an "every at-cost receipt" job).
--   * projects.settings.receipts_share: 'none' | 'pick' (default) | 'at_cost', set by owners with set_receipt_share().
--   * The family's decision-makers who see money (not viewers, the designer or subs) read shared receipts only through family_receipts(): store, date, total,
--     photo, estimate line name, phase, billed or not, and the items read off it. Never notes, kind, work, margins or crew.
--   * A shared receipt's photo can be opened by the family (extra read rule on attachments); unshare it and it's closed again.
alter table public.costs add column if not exists share text;
alter table public.costs add column if not exists shared_at timestamptz;
alter table public.costs add column if not exists shared_by text;

create or replace function public.receipt_visible(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.costs c
      join public.projects p on p.id = c.project_id
      left join public.estimate_lines l on l.id = c.estimate_line_id
     where c.id = cid and c.archived_at is null
       and public.my_role(c.project_id) = 'decision' and public.sees_money(c.project_id)
       and coalesce(p.settings->>'receipts_share', 'pick') <> 'none'
       and (c.share = 'shown'
            or (coalesce(p.settings->>'receipts_share', 'pick') = 'at_cost' and l.unit = 'at_cost' and coalesce(c.share, '') <> 'hidden')))
$$;
revoke execute on function public.receipt_visible(uuid) from public, anon;
grant execute on function public.receipt_visible(uuid) to authenticated;

create or replace function public.receipt_photo_visible(att uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.costs c where c.attachment_id = att and public.receipt_visible(c.id))
$$;
revoke execute on function public.receipt_photo_visible(uuid) from public, anon;
grant execute on function public.receipt_photo_visible(uuid) to authenticated;
-- An extra read rule (rules add up): the family can open the photo of a receipt shared with them. The existing rule is unchanged.
select public._pol('attachments', 'attachments_read_shared_receipt', 'select', 'public.receipt_photo_visible(id)');

create or replace function public.family_receipts(p uuid) returns table (id uuid, vendor text, spent_on date, total_cents bigint, is_return boolean,
  attachment_id uuid, attachment_mime text, line_title text, line_phase integer, phase integer, billed boolean, items jsonb)
language sql stable security definer set search_path = public as $$
  select c.id, c.vendor, c.spent_on, c.total_cents, c.is_return, c.attachment_id, a.mime, l.title, l.phase, c.phase, c.billed_schedule_id is not null,
         coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'cents', coalesce(x.share_cents, x.amount_cents)) order by x.n)
                     from public.cost_lines x where x.cost_id = c.id), '[]'::jsonb)
    from public.costs c
    left join public.estimate_lines l on l.id = c.estimate_line_id
    left join public.attachments a on a.id = c.attachment_id
   where c.project_id = p and public.receipt_visible(c.id)
   order by c.spent_on desc nulls last
$$;
revoke execute on function public.family_receipts(uuid) from public, anon;
grant execute on function public.family_receipts(uuid) to authenticated;

create or replace function public.set_receipt_share(p uuid, mode text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p) then return 'not_allowed'; end if;
  if mode not in ('none', 'pick', 'at_cost') then return 'bad_mode'; end if;
  update public.projects set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('receipts_share', mode) where id = p;
  return 'ok';
end $$;
revoke execute on function public.set_receipt_share(uuid, text) from public, anon;
grant execute on function public.set_receipt_share(uuid, text) to authenticated;

select 'receipt sharing ok' as result;
