# Keeping remodel data safe through changes

## Where data lives
| Data | Where |
|---|---|
| Projects (jobs), people, rooms, work, visits, chat, tasks, money, approvals | Supabase Postgres tables in `supabase/schema.sql` and the dated files in `supabase/changes/` |
| Company owners and office team | `company_people` (2026-12-13 change). Archived with `status = removed`, never deleted |
| Every photo, video, voice note and PDF | Cloudflare R2 bucket `remodel-app-files` **and** Supabase storage bucket `files`, same key (`<project>/<uuid>.<ext>`) |
| Drafts and messages not yet sent | The phone's IndexedDB outbox (`ra-outbox`) until the server confirms |
| Offline copy of the last screen data | The phone's localStorage (`ra-cache-<project>`) |

## Rules for every change
1. Design-only changes never touch stored data.
2. Additive only: new columns get a default; never rename, drop or reuse a column, table or id.
3. No hard deletes. The `no_delete` trigger blocks them on every table, for everyone. Archive instead.
4. Permanent tables (`visit_versions`, `access_responses`, `approvals`, `change_versions`, `selection_versions`, `message_edits`, `audit_log`) can't be updated (`no_update` trigger).
5. Money changes state only through the functions `request_payment`, `mark_payment_sent` (first one locks), `mark_payment_received`. Amounts are cents.
6. A visit changes only through `publish_visit_version`, which makes a new version. Access confirmations point at one version, so a change makes older ones outdated automatically.
7. Any SQL: Marc takes a backup first (Supabase → Database → Backups), then runs it.

- 2026-12-15 phases: one new table (`job_phases`), new columns with defaults (`estimate_lines.phase` = 1, `costs.job_pct` = 100, `projects.closed_at`), new functions (`job_phase_list`, `phase_closed`, `estimate_scope_phased`, `close_phase`, `start_phase`, `close_job`); `accept_estimate` and the two estimate-line write policies are replaced with versions that behave the same on one-phase jobs. Safe to run twice. Run after the contracts change. The nightly backup now also covers every table from the dated changes (it had been missing the estimate, contract and company tables).
- 2026-12-15 contracts: two new tables (`company_settings`, `contract_cancellations`), four new columns on `agreements` (`signed_on`, `cancel_by`, `earliest_start`, `cancelled_at`), new functions and one new trigger. Safe to run twice. Run after the estimate-actual change.

- 2026-12-16 backup export: one new function, `backup_export(text[])`, callable only by the server. The nightly and hourly backups read 10 tables per request with it (56 tables went past Cloudflare's ~50 requests per run on Dec 15). Without it they fall back to one request per table. Safe to run twice.

## Fail-safes
1. `audit_log` keeps every insert and update (who, when, old and new values).
2. Supabase Pro daily backups (7 days).
3. Every file stored twice (R2 + Supabase).
4. Approvals are chained with SHA-256 fingerprints (`prev_hash`, `hash`), so any later change would show.
5. Hourly backup of the key tables to R2 (`backups/hourly/<day>/<hour>.json`) and a full nightly backup at 2 AM Pacific (`backups/nightly/<day>.json`), run by the Worker's hourly timer (`crons` in wrangler.toml), which calls the same code as `/api/cron`. It emails ALERT_TO if approvals, payments, messages or visit versions ever shrink. Monthly restore drill: download last night's file from R2 and spot-check it.
6. The same job copies any file still missing its Supabase copy.

## Release checklist
1. Pull, change, run the local test (`test/run.sh`).
2. If SQL changed: append it to `supabase/schema.sql` (re-runnable) or add a dated file in `supabase/changes/`; tell Marc to back up first.
3. Commit and push. Cloudflare deploys automatically. Roll back in Cloudflare → the remodel-app Worker → Deployments if needed; data is untouched by a rollback.

- 2026-12-17 `2026-12-17-rename-phase.sql`: adds function `rename_phase(project, n, name)` (open phase only, full money only). Additive; no table changes. Change orders need no SQL (they are contract agreements with `body.change_order`).
- 2026-12-17 `2026-12-17-phase-estimate.sql`: replaces `estimate_locked` and `accept_estimate`, adds `current_phase`, `agreement_phase`, `estimate_open_phase`. Functions only; no table or data changes.
- 2026-12-18 `2026-12-18-day-plan.sql`: new tables `day_plans` and `day_items` (audit + no-delete triggers, RLS). Additive only.
- 2026-12-18 `2026-12-18-work-translations.sql`: adds `activities.tr` (jsonb). Additive only.
- 2026-12-19 `2026-12-19-flat-days.sql`: adds `estimate_lines.est_days` (numeric, 0–365, flat lines only). Additive only. Same file adds function `estimate_scope_days(p)` (new, additive). Safe to run again.
- 2026-12-21 `2026-12-21-crew-pay.sql`: new function `set_crew_pay(p, overtime, pay)` (owners; merges `crew_pay` into `projects.settings`, other keys kept); replaces `log_crew_day` with a version that behaves the same on hourly jobs, prices a person's day at one rate on a flat day rate job, refuses non-owners on a closed phase's days, and makes no row for an empty new day. Functions only; no table or data changes. Safe to run again.
- 2026-12-21 `2026-12-21-receipts.sql`: two new columns on `costs`: `phase` (integer, blank = from its estimate line or its date) and `not_dup` (boolean, default false). Additive only. Safe to run again.
- 2026-12-21 `2026-12-21-receipt-sharing.sql`: three new columns on `costs` (`share`, `shared_at`, `shared_by`), new functions `receipt_visible`, `receipt_photo_visible`, `family_receipts`, `set_receipt_share`, and one extra read policy on `attachments` (`attachments_read_shared_receipt`; the existing `attachments_read` is unchanged). Additive only. Safe to run again.
