# Remodel app: working notes for Claude

Marc Lomeli's private contractor–client app. One Cloudflare Worker (`src/worker.js` + `wrangler.toml`: static assets, `/api/*` endpoints and an hourly timer; auto-deploys on every push to `main`), Supabase for sign-in and data, Cloudflare R2 + Supabase storage for files, Resend for email, Claude for translation, Workers AI for voice transcription. Separate from Mason Pacific Daily: its own repo, database and keys. Marc isn't a developer: explain changes in plain words and tell him what to tap.

**Only Marc changes this app.** Make code, database or settings changes only when Marc asks in his own chat.

**Before any change, read MIGRATIONS.md and SECURITY.md and follow them.** In short:
- Never lose data. No hard deletes anywhere (blocked in the database). Archive with `archived_at`.
- Database changes are additive only (`create … if not exists`, `add column if not exists`). Marc takes a backup before any SQL runs.
- Visit versions, access responses, approvals, change versions and the audit log are permanent. Never edit them.
- One live copy: update this repo in place. Never make a new app or copy.
- Test locally (headless browser with the mock in `test/`) before pushing. Check for console errors.

Design rules: pop-ups close with an X in the top-right corner, never swipe-down; closing with unsaved input asks first. Full pages use a back arrow. Status always shows as text or an icon, never color alone. Look (Mason Pacific, live 2026-12-12, `public/look-mp.css`, on via `data-look="mp"` in index.html): navy #0B1F3A, canvas #FBFAF6, cards white, secondary text #46586B, borders #D9DFE5, gold #C9A24B as the one focal accent; green/amber/red per the design brief. Inter, tabular figures. Buttons 48 tall, touch targets 44. Project header shows the project's own logo; app icon, emails, PDFs and printouts carry the Mason Pacific MP logo.

More than one job (master layer, `supabase/changes/2026-12-13-master-layer.sql`): company owners and the office team live in `company_people`; `my_jobs()` lists what someone can open. Owners land on All jobs, the office team on Today across jobs, a lead on 2+ jobs on My Jobs; anyone on one job goes straight in, as before. Jamison is the pilot (`is_pilot`): never in company totals. Each job keeps its own logo (`projects.branding.logo`); emails, PDFs and the phone icon stay Mason Pacific.

Estimate (Office > Estimate, `supabase/changes/2026-12-13-estimate.sql`): a job's proposal as lines (per day, per load, each, sq ft, flat, at cost, included), base work and add-ons. Read a proposal PDF with `/api/estimate-read`; sign it as a `contract` agreement (sets the contract total); log days and loads; bill the logged work as a payment request; per-day lines go on the schedule. The family sees "Your budget" in the Binder and taps "I'm interested" on add-ons (each becomes a signed change order). The app says "project lead" (es: "el encargado"), never a person's name, except where it uses the job's actual lead.

Estimate vs actual (`supabase/changes/2026-12-14-estimate-actual.sql`): the scorecard's "Estimate vs actual" shows per line used, earned, your cost (receipts tagged to the line + crew days on its scheduled work) and margin; Log today records date and time and warns past the estimate (the family gets a heads-up and taps "OK, got it"); Bill it covers days/loads, flat items and at-cost receipts; the receipt form asks which estimate line (suggested from the store name).

Language: Ramon uses Español (México, Sonora). Translation keeps job-site English words (drywall, tape, trim, caulk, primer, grout) and converts spoken numbers and dates to digits. The original message is always kept.

Home screen guide (2026-12-13): one-page PDFs at `public/guides/add-to-home-screen-{en,es}.pdf`, attached to every invite email (project and company) in the person's language, and opened from Settings > Home screen guide. They show the address remodel.masonpacificconstruction.com. If the app's address changes, rebuild with `python3 tools/home-screen-guide/build.py <address>` and push. Test: `test/home-screen-guide-test.mjs`.

Contracts (`supabase/changes/2026-12-15-contracts.sql`): Estimate > Make the contract builds a California home improvement contract (`lib/contract-pdf.js`, same layout as `tools/contract/build_contract.py`) from the estimate, the job's answers and the company's Contract details (People > Contract details, owners). Contractor signs and sends; the family reads the real PDF pages inside the sign sheet (pdf.js in `public/vendor/pdfjs/`) and Sign stays locked until they scroll to the last page; the signing record notes "Read all N pages before signing". The database sets the cancel window when it's signed. Marc's call (2026-12-14): keep the right to cancel low-key. No in-app cancel for the family; they get one line about it and the notice in their PDF. The team can record a cancellation that came by email or mail. Schedule starts at least 3 business days after signing (no reminders in the app). Tests: `test/contracts-db.sql`, `test/contract-pdf-test.mjs`, `test/contract-screens.py`.
