# Remodel app: security

## Who sees what (enforced in the database, not just on screen)
- Only invited people see a project. Invites expire after 7 days; removing someone cuts access at once (`my_role()` returns nothing).
- Roles: owner (Marc: everything + people), admin and lead (run the job, see private costs), decision (Annabel, Josh, designer: confirm access, approve changes and payments, chat), viewer (read only).
- Private costs and team-only files: owner, admin and lead only. Prices, payments and approvals: only people who see money.
- Per project: `lead_full_money` lets the project lead see crew rates and profit (on for the Jamison Remodel, Ramon's own job; leave off on company jobs). `lead_manages_subs` lets the lead add subcontractors (off: only the owner adds or changes people).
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
- Backups: every table (checked by test/backup-test.mjs against schema.sql) goes to the private R2 bucket nightly (backups/nightly/DATE.json) and whenever the owner taps Settings > Back up now (backups/manual/DATE-HHMM.json). Only the owner can make or download a backup; downloads are limited to backups/manual and backups/nightly. Backups are never deleted.
- Store finds (wishlist): family, designer and team can see them; subcontractors never do. The family can add finds and edit or remove their own only while they are saved or waiting; only the team adds them to the shopping list, asks to price them first, or declines (with a reason). The family sees only the tag price they photographed, never costs. One evening summary email to the lead (project setting `finds_digest`, on by default); never one email per item. Nothing is deleted; every change is in the audit log.
- Chat reactions (👍 👎 😊): visible only to people who can see the message. The database fills in who and when; a reaction can only be taken back (stamped `removed_at`), never edited or deleted, and every change is in the audit log. A reaction is never an agreement: the app says so in the picker, and shows the team "Make it an agreement" when a thumbs-up lands on a message about price, dates or the work.
