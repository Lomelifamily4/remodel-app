# Remodel app

Private contractor–client app for remodel jobs. First project: Jamison Remodel (pilot, Dec 2026).

- `public/`: the app (Cloudflare Pages output directory). `app.js` is the whole app, `i18n.js` the English/Spanish labels.
- `functions/api/`: server endpoints (routed by `src/worker.js`): `people` (invites), `upload` (files to R2 + Supabase), `file` (private file viewing), `translate` (voice transcription + translation), `notify` (email alerts).
- `lib/server.js`: shared server helpers and the list of settings each endpoint needs.
- `supabase/schema.sql`: run once in the Supabase SQL editor (safe to re-run). Later changes go in `supabase/changes/`, in date order.

Runs as one Cloudflare Worker (`src/worker.js`, settings in `wrangler.toml`): static assets from `public/`, the endpoints under `/api/`, and an hourly timer for backups and held emails. Cloudflare builds it on every push to `main` (deploy command `npx wrangler deploy`).
Bindings (in wrangler.toml): R2 bucket `FILES` → `remodel-app-files`; Workers AI `AI`. Secrets set once in the dashboard: `SUPABASE_SERVICE_KEY`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY`.

Read CLAUDE.md, MIGRATIONS.md and SECURITY.md before changing anything.
