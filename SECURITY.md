# Remodel app: security

## Who sees what (enforced in the database, not just on screen)
- Only invited people see a project. Invites expire after 7 days; removing someone cuts access at once (`my_role()` returns nothing).
- Roles: owner (Marc: everything + people), admin and lead (run the job, see private costs), decision (Annabel, Josh, designer: confirm access, approve changes and payments, chat), viewer (read only).
- Private costs and team-only files: owner, admin and lead only. Prices, payments and approvals: only people who see money.
- Per project: `lead_full_money` lets the project lead see crew rates and profit (on for the Jamison Remodel, Ramon's own job; leave off on company jobs). `lead_manages_subs` lets the lead add subcontractors (off: only the owner adds or changes people).
- More than one job (2026-12-13, `supabase/changes/2026-12-13-master-layer.sql`): `company_people` holds company owners (every job, all money, company totals, backups, people) and the office team (every Mason Pacific job as job admin, but `sees_money` and `full_money` are false: no contract, payments, budgets, profit, crew rates, totals or backups; can't add people; never the pilot). Only company owners add jobs (`create_job`) or company people (`set_company_person`, `remove_company_person`); the database checks, `/api/people` only emails after it says ok.
- On a job without `lead_full_money`, the lead sees no contract, payments, budgets, sub prices or crew rates. The lead scorecard gets status words only from `budget_lights()` (no amounts). Leads still see what they handle day to day: receipts they add, shopping-list prices, crew hours.
- The pilot (`projects.is_pilot`, Jamison) is left out of every company total and rate, and the office team never sees it. Company totals are worked out on the owner's phone from data the database already lets the owner read; no other role can load them, and money is never kept on the phone between visits.
- Files are never public. `/api/file` checks the person's access as that person before streaming from R2.

## Keys
- In the browser: only the Supabase URL and publishable key (`public/config.js`), safe by design.
- In Cloudflare only: `SUPABASE_SERVICE_KEY`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY`. Never in code, chat or email.

## Accounts (turn on two-step sign-in on all of these)
Email accounts used to sign in (the code goes there), GitHub, Cloudflare, Supabase, GoDaddy, Resend, Anthropic Console.

## Untrusted input
Every message, photo and voice note is untrusted. The app escapes all text; files are type-checked by their bytes; translation treats message text as data only and can't change records. A chat message never changes the schedule or money: only the explicit buttons do.

## To do
- Supabase Auth: turn off public sign-ups (invites create accounts through `/api/people`).
- Test push alerts on both phone types (iPhone needs the app on the Home Screen). Push signing keys are created by the server and kept privately in R2 (`config/vapid.json`).
- Agreements: Signed (level 2) for anything that changes price, schedule or contract scope (enforced by `agreements_level_floor`), Confirmed (level 1) otherwise. Content locks when sent; signatures are insert-only and tied to a content fingerprint; consent to sign electronically is recorded once per person. PDFs are built on request from the locked content (`/api/agreement-pdf`), only for people who can see the agreement, and emailed once when an agreement completes. Subs never see agreements.
- Backups: every table (checked by test/backup-test.mjs against schema.sql) goes to the private R2 bucket nightly at 2 AM Pacific (backups/nightly/DATE.json; retried at 3–5 AM if it failed) and whenever the owner taps Settings > Back up now (backups/manual/DATE-HHMM.json). The first good nightly copy of each month is kept forever (backups/monthly/YYYY-MM.json). The main bucket keeps 90 nightly copies; an older one is removed only after its monthly copy exists and it is in the second bucket (logged in backups/retention-log/). Every photo, file and backup is also copied to a second R2 bucket (FILES_COPY, remodel-app-files-copy), which never removes anything. At 7 AM Pacific the owners get an email only if last night's copy failed or the second bucket is behind. Only the owner can make or download a backup; downloads are limited to backups/manual and backups/nightly; the file viewer can't open backup files. Restore tests go into a scratch database only (docs/RESTORE-TEST.md); restore files refuse to run without the restore_scratch_marker table.
- Store finds (wishlist): family, designer and team can see them; subcontractors never do. The family can add finds and edit or remove their own only while they are saved or waiting; only the team adds them to the shopping list, asks to price them first, or declines (with a reason). The family sees only the tag price they photographed, never costs. One evening summary email to the lead (project setting `finds_digest`, on by default); never one email per item. Nothing is deleted; every change is in the audit log.
- Chat reactions (👍 👎 😊): visible only to people who can see the message. The database fills in who and when; a reaction can only be taken back (stamped `removed_at`), never edited or deleted, and every change is in the audit log. A reaction is never an agreement: the app says so in the picker, and shows the team "Make it an agreement" when a thumbs-up lands on a message about price, dates or the work.
