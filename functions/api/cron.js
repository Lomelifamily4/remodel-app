// POST /api/cron  (called by the timer Worker in workers/cron every hour, with header x-cron-token)
// Each run:
//   1. Sends any held emails that are now due (quiet hours ended).
//   2. Copies any file that is missing its second home (R2 -> Supabase storage).
//   3. Hourly backup to R2: approvals, payments, messages, visit versions, access responses and the other key tables.
//   4. Once a night (the 2 AM run, Pacific): a full backup of every table to R2.
// Backups are written as JSON files under backups/ in the private R2 bucket. Nothing is ever deleted.
import { json, db, sendEmail } from "../../lib/server.js";

const HOURLY = ["approvals", "payments", "payment_schedule", "contract", "messages", "visit_versions", "visits", "access_responses",
  "changes", "change_versions", "members", "tasks", "household_blocks", "activities", "rooms"];
const ALL = HOURLY.concat(["projects", "threads", "message_edits", "message_reads", "attachments", "glossary", "selections", "selection_versions",
  "invoices", "costs", "documents", "punch_items", "flag_reviews", "outbox", "audit_log"]);

function same(a, b) { a = String(a || ""); b = String(b || ""); if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function pacific() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return { day: `${g("year")}-${g("month")}-${g("day")}`, hour: g("hour") };
}
async function dumpTable(env, t) {
  const out = []; let from = 0;
  for (;;) {
    const rows = await db(env, "GET", `${t}?select=*&offset=${from}&limit=1000`);
    out.push(...(rows || [])); if (!rows || rows.length < 1000) break; from += 1000;
    if (from > 200000) break;
  }
  return out;
}
async function sendDue(env) {
  const due = await db(env, "GET", `outbox?status=eq.queued&send_after=lte.${new Date().toISOString()}&order=created_at&limit=50&select=*`);
  let sent = 0;
  for (const o of due || []) {
    const r = await sendEmail(env, o.payload);
    await db(env, "PATCH", `outbox?id=eq.${o.id}`, { status: r.ok ? "sent" : "failed", sent_at: new Date().toISOString(), error: r.ok ? null : r.error }, { Prefer: "return=minimal" });
    if (r.ok) sent++;
  }
  return sent;
}
async function fixSecondCopies(env) {
  const rows = await db(env, "GET", `attachments?second_copy_ok=eq.false&select=id,storage_key,mime&limit=25`);
  let fixed = 0;
  for (const a of rows || []) {
    const obj = await env.FILES.get(a.storage_key); if (!obj) continue;
    const k = env.SUPABASE_SERVICE_KEY; const h = { apikey: k, "content-type": a.mime, "x-upsert": "true" }; if (/^eyJ/.test(k)) h.Authorization = `Bearer ${k}`;
    const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/files/${a.storage_key}`, { method: "POST", headers: h, body: await obj.arrayBuffer() });
    if (r.ok) { await db(env, "PATCH", `attachments?id=eq.${a.id}`, { second_copy_ok: true }, { Prefer: "return=minimal" }); fixed++; }
  }
  return fixed;
}

export async function onRequestPost({ request, env }) {
  if (!env.CRON_TOKEN || !same(request.headers.get("x-cron-token"), env.CRON_TOKEN)) return json({ ok: false, code: "not_allowed" }, 403);
  if (!env.FILES || !env.SUPABASE_SERVICE_KEY) return json({ ok: false, code: "not_configured" }, 503);
  const report = {};
  try { report.emails = await sendDue(env); } catch (e) { report.emails_error = String(e.message || e).slice(0, 200); }
  try { report.second_copies = await fixSecondCopies(env); } catch (e) { report.copies_error = String(e.message || e).slice(0, 200); }
  const { day, hour } = pacific();
  const url = new URL(request.url);
  const full = hour === "02" || url.searchParams.get("full") === "1";
  const tables = full ? ALL : HOURLY;
  const data = {}; const counts = {};
  for (const t of tables) {
    try { data[t] = await dumpTable(env, t); counts[t] = data[t].length; } catch (e) { counts[t] = "error: " + String(e.message || e).slice(0, 120); }
  }
  const body = JSON.stringify({ at: new Date().toISOString(), kind: full ? "nightly" : "hourly", counts, data });
  const key = full ? `backups/nightly/${day}.json` : `backups/hourly/${day}/${hour}.json`;
  await env.FILES.put(key, body, { httpMetadata: { contentType: "application/json" } });
  // Warn by email if approvals or payments ever shrink (they should only grow).
  try {
    const prev = await env.FILES.get("backups/last-counts.json");
    const p = prev ? JSON.parse(await prev.text()) : {};
    const shrank = ["approvals", "payments", "messages", "visit_versions"].filter((t) => typeof counts[t] === "number" && typeof p[t] === "number" && counts[t] < p[t]);
    if (shrank.length && env.ALERT_TO) {
      await sendEmail(env, { to: env.ALERT_TO, subject: "Remodel app backup warning", text: `These tables have fewer rows than last hour: ${shrank.join(", ")}. Nothing should ever be deleted. Check the app and the audit log.` });
    }
    await env.FILES.put("backups/last-counts.json", JSON.stringify(Object.assign({}, p, counts)));
  } catch (e) {}
  report.backup = key; report.counts = counts;
  return json({ ok: true, report });
}
