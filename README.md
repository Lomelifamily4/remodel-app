# Remodel app

Private contractor–client app for remodel jobs. First project: Jamison Remodel (pilot, Dec 2026).

- `public/`: the app (Cloudflare Pages output directory). `app.js` is the whole app, `i18n.js` the English/Spanish labels.
- `functions/api/`: server endpoints (Cloudflare Pages Functions): `people` (invites), `upload` (files to R2 + Supabase), `file` (private file viewing), `translate` (voice transcription + translation), `notify` (email alerts).
- `lib/server.js`: shared server helpers and the list of settings each endpoint needs.
- `supabase/schema.sql`: run once in the Supabase SQL editor (safe to re-run). Later changes go in `supabase/changes/`, in date order.

Cloudflare Pages settings: framework preset None, build command empty, output directory `public`.
Bindings: R2 bucket `FILES` → `remodel-app-files`; Workers AI `AI`.

Read CLAUDE.md, MIGRATIONS.md and SECURITY.md before changing anything.
