// Automatic backups (Phase 1). Plain-words summary:
//  - nightly(): at 2 AM Pacific, saves every table to backups/nightly/DATE.json in the private R2 bucket and writes a status file.
//    If the 2 AM run fails, it tries again at 3, 4 and 5 AM. The first good copy each month is also kept as backups/monthly/YYYY-MM.json, forever.
//  - retention(): keeps the 90 most recent days of nightly copies in the main bucket. An older nightly copy is only removed after
//    (1) its month has a monthly copy and (2) it is safely in the second bucket. The second bucket never removes anything.
//  - mirror(): keeps a second copy of every photo, file and backup in a separate R2 bucket (FILES_COPY). Runs every hour, a batch at a time.
//  - morningCheck(): at 7 AM Pacific, emails the owners if last night's copy failed or the second bucket is behind. Silent when all is well.
import { db, sendEmail } from "./server.js";

export const KEEP_DAYS = 90;
const DAY_MS = 86400e3;
const addDays = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * DAY_MS).toISOString().slice(0, 10);
async function readJson(bucket, key) { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch (e) { return null; } }
async function copyObject(from, to, key, toKey) {
  const o = await from.get(key); if (!o) return false;
  await to.put(toKey || key, await o.arrayBuffer(), { httpMetadata: o.httpMetadata, customMetadata: o.customMetadata });
  return true;
}

// ---------- 1. nightly export + monthly keeper ----------
export async function nightly(env, day, fullBackup) {
  const key = `backups/nightly/${day}.json`, statusKey = `backups/status/nightly-${day}.json`;
  const prev = await readJson(env.FILES, statusKey);
  const attempt = (prev && prev.attempt ? prev.attempt : 0) + 1;
  let status;
  try {
    const r = await fullBackup(env, key, "nightly");
    const rows = Object.values(r.counts).reduce((t, n) => t + (n || 0), 0);
    const bad = Object.keys(r.errors || {});
    status = { ok: r.saved && !bad.length && r.bytes > 0, day, key, at: new Date().toISOString(), attempt, bytes: r.bytes, tables: Object.keys(r.counts).length, rows, errors: r.errors || {} };
  } catch (e) {
    status = { ok: false, day, key, at: new Date().toISOString(), attempt, errors: { backup: String(e.message || e).slice(0, 300) } };
  }
  if (status.ok) {
    const monthKey = `backups/monthly/${day.slice(0, 7)}.json`;
    try { if (!(await env.FILES.head(monthKey))) { await copyObject(env.FILES, env.FILES, key, monthKey); status.monthly = monthKey; } } catch (e) { status.monthly_error = String(e.message || e).slice(0, 200); }
  }
  await env.FILES.put(statusKey, JSON.stringify(status), { httpMetadata: { contentType: "application/json" } });
  return status;
}
// Should this hour run the nightly copy? 2 AM always; 3–5 AM only if tonight's copy is missing or failed.
export async function nightlyDue(env, day, hour) {
  if (hour === "02") return true;
  if (!["03", "04", "05"].includes(hour)) return false;
  const s = await readJson(env.FILES, `backups/status/nightly-${day}.json`);
  return !s || !s.ok;
}

// ---------- 2. keep 90 nightly copies (+ monthly forever) ----------
export async function retention(env, today, max = 40) {
  const cutoff = addDays(today, -(KEEP_DAYS - 1)), removed = [], kept = []; // today plus the 89 days before it = 90 copies
  let cursor;
  do {
    const page = await env.FILES.list({ prefix: "backups/nightly/", cursor, limit: 1000 });
    for (const o of page.objects) {
      const m = o.key.match(/^backups\/nightly\/(\d{4}-\d{2}-\d{2})\.json$/); if (!m || m[1] >= cutoff) continue;
      if (removed.length >= max) break;
      const monthKey = `backups/monthly/${m[1].slice(0, 7)}.json`;
      if (!(await env.FILES.head(monthKey))) await copyObject(env.FILES, env.FILES, o.key, monthKey); // a month from before this feature: keep this one as its monthly copy
      const mirrored = env.FILES_COPY ? await env.FILES_COPY.head(o.key) : null;
      if (!mirrored || !(await env.FILES.head(monthKey))) { kept.push(o.key); continue; } // not safe yet: leave it
      await env.FILES.delete(o.key); removed.push(o.key);
    }
    cursor = page.truncated && removed.length < max ? page.cursor : null;
  } while (cursor);
  if (removed.length || kept.length) await env.FILES.put(`backups/retention-log/${today}.json`, JSON.stringify({ at: new Date().toISOString(), keep_days: KEEP_DAYS, removed, kept_not_yet_safe: kept }), { httpMetadata: { contentType: "application/json" } });
  return { removed: removed.length, kept_not_yet_safe: kept.length };
}

// ---------- 3. second copy of every file in a separate bucket ----------
const SKIP = /^reminders\//;
export async function mirror(env, { maxCopies = 150, maxBytes = 150 * 1024 * 1024 } = {}) {
  if (!env.FILES_COPY) return { ok: false, reason: "second_bucket_not_connected" };
  const state = (await readJson(env.FILES, "backups/status/mirror.json")) || {};
  let cursor = state.cursor || undefined, copied = 0, bytes = 0, failed = [], checked = 0, done = false;
  for (;;) {
    const page = await env.FILES.list({ cursor, limit: 500, include: ["httpMetadata", "customMetadata"] });
    for (const o of page.objects) {
      if (SKIP.test(o.key) || o.key === "backups/status/mirror.json") continue;
      checked++;
      const there = await env.FILES_COPY.head(o.key);
      if (there && there.size === o.size) continue;
      if (copied >= maxCopies || bytes + o.size > maxBytes) { done = null; break; }
      try { await copyObject(env.FILES, env.FILES_COPY, o.key); copied++; bytes += o.size; } catch (e) { failed.push(o.key); }
    }
    if (done === null) break; // batch limit reached: continue from this page next hour
    if (!page.truncated) { done = true; cursor = undefined; break; }
    cursor = page.cursor;
  }
  const now = new Date().toISOString();
  const next = { cursor: done ? null : cursor || null, last_run_at: now, last_full_sweep_at: done ? now : state.last_full_sweep_at || null,
    copied_last_run: copied, failed_last_run: failed.slice(0, 20), failures_in_a_row: failed.length ? (state.failures_in_a_row || 0) + 1 : 0 };
  await env.FILES.put("backups/status/mirror.json", JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
  return { ok: !failed.length, copied, checked, failed: failed.length, full_sweep_done: !!done };
}
// Called right after a new file is saved, so most copies happen at once; mirror() catches anything missed.
export async function copyNow(env, key) {
  if (!env.FILES_COPY) return false;
  try { return await copyObject(env.FILES, env.FILES_COPY, key); } catch (e) { return false; }
}

// ---------- 4. 7 AM: tell the owners if something went wrong ----------
export async function morningCheck(env, day) {
  const marker = `reminders/backup-check-${day}.json`;
  if (await env.FILES.head(marker)) return "already_checked";
  const problems = [];
  const s = await readJson(env.FILES, `backups/status/nightly-${day}.json`);
  if (!s) problems.push("Last night's backup didn't run at all (no backup file for " + day + ").");
  else if (!s.ok) problems.push(`Last night's backup failed after ${s.attempt || 1} ${s.attempt === 1 ? "try" : "tries"}. ${Object.entries(s.errors || {}).map(([k, v]) => k + ": " + v).join("; ")}`.trim());
  const m = await readJson(env.FILES, "backups/status/mirror.json");
  if (!env.FILES_COPY) problems.push("The second backup bucket isn't connected, so photos and files have no second R2 copy.");
  else if (!m || !m.last_full_sweep_at || Date.now() - Date.parse(m.last_full_sweep_at) > 3 * DAY_MS) problems.push("The second copy of photos and files is more than 3 days behind.");
  else if ((m.failures_in_a_row || 0) >= 3) problems.push(`Copying files to the second bucket has failed ${m.failures_in_a_row} hours in a row (${(m.failed_last_run || []).slice(0, 3).join(", ")}).`);
  await env.FILES.put(marker, JSON.stringify({ at: new Date().toISOString(), problems }));
  if (!problems.length) return "all_good";
  let to = [];
  try { to = [...new Set(((await db(env, "GET", "members?role=eq.owner&status=eq.active&select=email")) || []).map((x) => x.email))]; } catch (e) {}
  if (!to.length && env.ALERT_TO) to = [env.ALERT_TO];
  const appUrl = env.APP_URL || "https://remodel-app.marc-lomeli.workers.dev";
  for (const e of to) await sendEmail(env, { to: e, subject: "Remodel app: backup problem this morning",
    text: `Good morning,\n\nThe automatic backup check found a problem:\n\n- ${problems.join("\n- ")}\n\nNothing in the app was changed or lost. To make a fresh copy now, open the app > Settings (gear) > Back up now.\n${appUrl}\n\nThe older backups are still in the private R2 bucket under backups/.` });
  return "emailed";
}
