// POST /api/cron  (called by the timer Worker in workers/cron every hour, with header x-cron-token)
// Each run:
//   1. Sends any held emails that are now due (quiet hours ended).
//   2. Copies any file that is missing its second home (R2 -> Supabase storage).
//   3. Hourly backup to R2: approvals, payments, messages, visit versions, access responses and the other key tables.
//   4. At 7 PM Pacific: reminds the project lead (in Spanish) about today's work days with no crew hours yet.
//   5. Once a night (the 2 AM run, Pacific): a full backup of every table to R2.
// Backups are written as JSON files under backups/ in the private R2 bucket. Nothing is ever deleted.
import { json, db, sendEmail, emailHtml } from "../../lib/server.js";
import { crewSweep, crewReminders } from "./crew-notify.js";
import { nightly, nightlyDue, retention, mirror, morningCheck, copyNow } from "../../lib/backups.js";

const HOURLY = ["approvals", "payments", "payment_schedule", "contract", "messages", "visit_versions", "visits", "access_responses",
  "changes", "change_versions", "members", "tasks", "household_blocks", "activities", "rooms"];
const ALL = HOURLY.concat(["projects", "threads", "message_edits", "message_reads", "attachments", "glossary", "selections", "selection_versions",
  "invoices", "costs", "documents", "punch_items", "flag_reviews", "outbox", "audit_log",
  "work_budgets", "materials", "change_costs", "option_costs", "sub_agreements", "crew", "crew_rates", "crew_logs", "message_reactions", "store_finds",
  "agreements", "agreement_signatures", "esign_consents", "room_items", "cost_lines", "record_translations", "push_subscriptions",
  // Added 2026-12-15: tables from the dated changes (master layer, estimate, estimate-actual, contracts, phases) that weren't backed up yet.
  "company_people", "estimates", "estimate_lines", "estimate_line_costs", "estimate_usage", "estimate_notices", "company_settings", "contract_cancellations", "job_phases",
  // Added 2026-12-28: the day plan (missed before) and the crew portal.
  "day_plans", "day_items", "workers", "shifts", "shift_people", "time_punches", "worker_requests", "worker_tasks", "worker_days", "client_preferences"]);
export const ALL_TABLES = ALL;

function same(a, b) { a = String(a || ""); b = String(b || ""); if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function pacific() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return { day: `${g("year")}-${g("month")}-${g("day")}`, hour: g("hour") };
}
export async function dumpTable(env, t) {
  const out = []; let from = 0;
  for (;;) {
    const rows = await db(env, "GET", `${t}?select=*&offset=${from}&limit=1000`);
    out.push(...(rows || [])); if (!rows || rows.length < 1000) break; from += 1000;
    if (from > 200000) break;
  }
  return out;
}
// Many tables per request (backup_export, 2026-12-16-backup-export.sql), so a backup stays far under Cloudflare's
// ~50 requests per run however many tables there are. Without that function it falls back to one request per table.
const BATCH = 10;
export async function dumpTables(env, tables, data, counts, errors) {
  let batched = true;
  for (let i = 0; i < tables.length; i += BATCH) {
    const part = tables.slice(i, i + BATCH);
    if (batched) {
      try {
        const got = await db(env, "POST", "rpc/backup_export", { p_tables: part });
        for (const t of part) { if (got && Array.isArray(got[t])) { data[t] = got[t]; counts[t] = got[t].length; } else { counts[t] = null; errors[t] = "table not found"; } }
        continue;
      } catch (e) { if (!/backup_export|PGRST202|404/.test(String(e.message || e))) { part.forEach((t) => { errors[t] = String(e.message || e).slice(0, 160); counts[t] = null; }); continue; } batched = false; }
    }
    for (const t of part) {
      try { data[t] = await dumpTable(env, t); counts[t] = data[t].length; if (counts[t] > 200000) errors[t] = "over 200,000 rows: partial"; }
      catch (e) { errors[t] = String(e.message || e).slice(0, 160); counts[t] = null; }
    }
  }
}
// Every table, every row, into one JSON file in the private R2 bucket. Returns the file name and row counts.
export async function fullBackup(env, key, kind) {
  const data = {}, counts = {}, errors = {};
  await dumpTables(env, ALL, data, counts, errors);
  const body = JSON.stringify({ at: new Date().toISOString(), kind, tables: ALL.length, counts, errors, data });
  await env.FILES.put(key, body, { httpMetadata: { contentType: "application/json" } });
  const check = await env.FILES.head(key);
  await copyNow(env, key);
  return { key, counts, errors, bytes: check ? check.size : 0, saved: !!check };
}
async function lastCounts(env, key) { try { const o = await env.FILES.get(key); return o ? JSON.parse(await o.text()).counts || {} : {}; } catch (e) { return {}; } }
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

// 7 PM: which of today's work days still have no crew hours? One email per day to the project lead.
export async function laborReminder(env, day) {
  const marker = `reminders/labor-${day}.json`;
  if (await env.FILES.head(marker)) return "already_sent";
  let logs; try { logs = await db(env, "GET", `crew_logs?work_day=eq.${day}&select=activity_id,project_id`); } catch (e) { return "not_set_up"; }
  const vers = await db(env, "GET", `visit_versions?visit_date=eq.${day}&select=visit_id,version`);
  if (!vers || !vers.length) return "no_work_today";
  const visits = await db(env, "GET", `visits?id=in.(${[...new Set(vers.map((v) => v.visit_id))].join(",")})&archived_at=is.null&select=id,activity_id,project_id,current_version,crew_status`);
  const cur = (visits || []).filter((v) => v.crew_status !== "canceled" && vers.some((x) => x.visit_id === v.id && x.version === v.current_version));
  const acts = cur.length ? await db(env, "GET", `activities?id=in.(${[...new Set(cur.map((v) => v.activity_id))].join(",")})&select=id,title,sub_emails`) : [];
  const missing = cur.map((v) => acts.find((a) => a.id === v.activity_id)).filter((a) => a && !(a.sub_emails || []).length && !(logs || []).some((l) => l.activity_id === a.id));
  if (!missing.length) return "all_logged";
  const projects = [...new Set(cur.map((v) => v.project_id))];
  for (const pid of projects) {
    const leads = await db(env, "GET", `members?project_id=eq.${pid}&role=eq.lead&status=eq.active&select=email,name`);
    const titles = [...new Set(missing.map((a) => a.title))];
    for (const m of leads || []) await sendEmail(env, { to: m.email, subject: "Faltan las horas de hoy", text: `Hola ${String(m.name || "").split(" ")[0]},\n\nFaltan las horas del equipo de hoy para: ${titles.join(", ")}.\n\nAbre la app y toca "Terminamos hoy" en la visita, o Archivos → Dinero de la obra → Pendientes. Toma 30 segundos.\n\nApp de Mason Pacific Remodeling` });
  }
  await env.FILES.put(marker, JSON.stringify({ at: new Date().toISOString(), missing: missing.map((a) => a.id) }));
  return "sent";
}

// One evening email to the project lead listing the family's new "please get this" store finds (never one email per item).
export async function findsDigest(env, day) {
  const marker = `reminders/finds-${day}.json`;
  if (await env.FILES.head(marker)) return "already_sent";
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  let finds; try { finds = await db(env, "GET", `store_finds?status=eq.requested&archived_at=is.null&requested_at=gte.${since}&select=project_id,name,qty,store,price_cents,created_by,room_id,list_name&order=requested_at`); } catch (e) { return "not_set_up"; }
  if (!finds || !finds.length) return "none";
  const appUrl = env.APP_URL || "https://remodel-app.marc-lomeli.workers.dev";
  for (const pid of [...new Set(finds.map((f) => f.project_id))]) {
    const proj = (await db(env, "GET", `projects?id=eq.${pid}&select=name,settings`))[0] || {};
    if (((proj.settings || {}).finds_digest) === false) continue;
    const mine = finds.filter((f) => f.project_id === pid);
    const people = await db(env, "GET", `members?project_id=eq.${pid}&status=neq.removed&select=email,name,role`);
    const nm = (e) => { const p = (people || []).find((x) => x.email === e); return String((p && p.name) || e || "").split(" ")[0]; };
    const who = [...new Set(mine.map((f) => nm(f.created_by)))].join(" y ");
    const lines = mine.map((f) => `• ${f.name}${f.qty && Number(f.qty) !== 1 ? " ×" + f.qty : ""}${f.store ? " · " + f.store : ""}${f.price_cents ? " · $" + (f.price_cents / 100).toFixed(2) : ""}`);
    for (const m of (people || []).filter((x) => x.role === "lead")) {
      await sendEmail(env, { to: m.email, subject: `${who}: ${mine.length} ${mine.length === 1 ? "cosa para comprar" : "cosas para comprar"}`,
        text: `Hola ${nm(m.email)},\n\n${who} ${mine.length === 1 ? "agregó esto" : "agregaron esto"} hoy para que lo consigas:\n${lines.join("\n")}\n\nAbre la Lista de compras para agregarlo, pedir precio o decir que no: ${appUrl}/#compras`,
        html: emailHtml([`Hola ${nm(m.email)},`, `${who} ${mine.length === 1 ? "agregó esto" : "agregaron esto"} hoy para que lo consigas:`, ...lines], { url: appUrl + "/#compras", label: "Abrir la lista de compras" }) });
    }
  }
  await env.FILES.put(marker, JSON.stringify({ at: new Date().toISOString(), count: finds.length }));
  return "sent";
}

export async function onRequestPost({ request, env }) {
  if (!env.CRON_TOKEN || !same(request.headers.get("x-cron-token"), env.CRON_TOKEN)) return json({ ok: false, code: "not_allowed" }, 403);
  if (!env.FILES || !env.SUPABASE_SERVICE_KEY) return json({ ok: false, code: "not_configured" }, 503);
  const report = {};
  try { report.emails = await sendDue(env); } catch (e) { report.emails_error = String(e.message || e).slice(0, 200); }
  try { report.second_copies = await fixSecondCopies(env); } catch (e) { report.copies_error = String(e.message || e).slice(0, 200); }
  const { day, hour } = pacific();
  if (hour === "19") { try { report.labor_reminder = await laborReminder(env, day); } catch (e) { report.labor_error = String(e.message || e).slice(0, 200); } }
  if (hour === "19") { try { report.finds_digest = await findsDigest(env, day); } catch (e) { report.finds_error = String(e.message || e).slice(0, 200); } }
  // Crew: any "please confirm" / "canceled" emails still waiting (the app also sends them right away), and at 5 PM tomorrow's reminder.
  try { report.crew = await crewSweep(env); } catch (e) { report.crew_error = String(e.message || e).slice(0, 200); }
  if (hour === "17") { try { report.crew_reminders = await crewReminders(env); } catch (e) { report.crew_reminders_error = String(e.message || e).slice(0, 200); } }
  const url = new URL(request.url);
  // Nightly: every table (2 AM, with retries at 3–5 AM if it failed), then the 90-day tidy-up. Other hours: the quick hourly copy.
  const full = url.searchParams.get("full") === "1" || (await nightlyDue(env, day, hour));
  let counts = {}, key;
  if (full) {
    const st = await nightly(env, day, fullBackup);
    report.nightly = { ok: st.ok, attempt: st.attempt, rows: st.rows, errors: st.errors };
    key = st.key; counts = await lastCounts(env, key);
    if (st.ok) { try { report.retention = await retention(env, day); } catch (e) { report.retention_error = String(e.message || e).slice(0, 200); } }
  } else {
    const data = {}, errs = {};
    await dumpTables(env, HOURLY, data, counts, errs);
    Object.keys(errs).forEach((t) => (counts[t] = "error: " + errs[t].slice(0, 120)));
    key = `backups/hourly/${day}/${hour}.json`;
    await env.FILES.put(key, JSON.stringify({ at: new Date().toISOString(), kind: "hourly", counts, data }), { httpMetadata: { contentType: "application/json" } });
  }
  try { report.second_bucket = await mirror(env); } catch (e) { report.second_bucket_error = String(e.message || e).slice(0, 200); }
  if (hour === "07") { try { report.morning_check = await morningCheck(env, day); } catch (e) { report.morning_check_error = String(e.message || e).slice(0, 200); } }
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
