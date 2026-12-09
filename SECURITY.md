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
