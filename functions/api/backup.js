// /api/backup  The owner's "Back up now".
// POST {project_id}: saves every table and every row to the private R2 bucket as backups/manual/YYYY-MM-DD-HHMM.json (Pacific time)
//   and returns the file name, its size and a row count per table. Only the owner (Marc) can run it. Nothing is changed or deleted.
// GET ?key=…&project_id=…: downloads a backup file (owner only; backups/manual or backups/nightly only).
// GET ?status=1&project_id=…: backup health for the Backups screen (owner only, read-only): the last 14 nights,
//   the newest nightly and manual files, the monthly copies and the second-bucket copy status.
import { json, bearer, caller, isUuid, configured } from "../../lib/server.js";
import { fullBackup } from "./cron.js";

function stamp() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}-${g("hour")}${g("minute")}`;
}
async function ownerOnly(request, env, projectId) {
  if (!isUuid(projectId)) return json({ ok: false, code: "bad_request" }, 400);
  const who = await caller(env, bearer(request), projectId);
  if (!who) return json({ ok: false, code: "not_signed_in" }, 401);
  if (who.role !== "owner") return json({ ok: false, code: "not_allowed", message: "Only the owner can make or download backups." }, 403);
  return null;
}
export async function onRequestPost({ request, env }) {
  if (!configured(env) || !env.FILES || !env.SUPABASE_SERVICE_KEY) return json({ ok: false, code: "not_configured" }, 503);
  let body = {}; try { body = await request.json(); } catch (e) {}
  const no = await ownerOnly(request, env, body.project_id); if (no) return no;
  const key = `backups/manual/${stamp()}.json`;
  const r = await fullBackup(env, key, "manual");
  if (!r.saved) return json({ ok: false, code: "not_saved", message: "The backup file wasn't saved. Nothing was changed." }, 500);
  return json({ ok: true, key: r.key, bytes: r.bytes, counts: r.counts, errors: r.errors, tables: Object.keys(r.counts).length });
}
export async function onRequestGet({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  const url = new URL(request.url), key = url.searchParams.get("key") || "";
  if (url.searchParams.get("status")) {
    const no0 = await ownerOnly(request, env, url.searchParams.get("project_id")); if (no0) return no0;
    return json(await health(env));
  }
  if (!/^backups\/(manual|nightly)\/[0-9-]+\.json$/.test(key)) return json({ ok: false, code: "bad_request" }, 400);
  const no = await ownerOnly(request, env, url.searchParams.get("project_id")); if (no) return no;
  const obj = await env.FILES.get(key); if (!obj) return json({ ok: false, code: "not_found" }, 404);
  return new Response(obj.body, { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="remodel-app-${key.split("/").pop()}"`, "cache-control": "no-store" } });
}

function pacificDay(d) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}
async function readJson(bucket, key) { try { const o = await bucket.get(key); return o ? JSON.parse(await o.text()) : null; } catch (e) { return null; } }
async function newest(bucket, prefix) {
  let cursor, last = null, n = 0;
  for (let i = 0; i < 20; i++) { const page = await bucket.list({ prefix, cursor, limit: 1000 }); page.objects.forEach((o) => { n++; if (!last || o.key > last.key) last = o; }); if (!page.truncated) break; cursor = page.cursor; }
  return { count: n, key: last ? last.key : null, at: last ? last.uploaded : null, bytes: last ? last.size : null };
}
// What the Backups screen shows. Nothing here changes anything.
export async function health(env) {
  const nights = [];
  for (let i = 14; i >= 1; i--) {
    const day = pacificDay(new Date(Date.now() - i * 864e5));
    const s = await readJson(env.FILES, `backups/status/nightly-${day}.json`);
    nights.push({ day, state: s ? (s.ok ? "ok" : "failed") : "none", at: s && s.at, tables: s && s.tables, rows: s && s.rows });
  }
  const nightly = await newest(env.FILES, "backups/nightly/");
  const manual = await newest(env.FILES, "backups/manual/");
  const monthly = await newest(env.FILES, "backups/monthly/");
  const mirror = (await readJson(env.FILES, "backups/status/mirror.json")) || null;
  let copies = null;
  if (env.FILES_COPY) { try { let cursor, n = 0; for (let i = 0; i < 20; i++) { const page = await env.FILES_COPY.list({ cursor, limit: 1000 }); n += page.objects.length; if (!page.truncated) break; cursor = page.cursor; } copies = n; } catch (e) {} }
  const lastNight = nights[nights.length - 1];
  return { ok: true, checked_at: new Date().toISOString(), nights, last_night: lastNight.state, nightly, manual, monthly,
    second_bucket: !!env.FILES_COPY, copies, mirror: mirror && { last_run_at: mirror.last_run_at, last_full_sweep_at: mirror.last_full_sweep_at, failures_in_a_row: mirror.failures_in_a_row || 0 } };
}
