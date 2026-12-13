// Phase 1 automatic backups: nightly copy + retries, monthly copies kept forever, 90-day tidy-up only when safe,
// second R2 bucket for every file, and the 7 AM email only when something went wrong.
import { nightly, nightlyDue, retention, mirror, morningCheck, KEEP_DAYS } from "../lib/backups.js";
let fail = 0; const check = (ok, msg) => { console.log((ok ? "OK   " : "FAIL ") + msg); if (!ok) fail++; };
function bucket() {
  const m = new Map();
  return { m,
    put: async (k, v, o = {}) => { const body = typeof v === "string" ? v : Buffer.from(v).toString("latin1"); m.set(k, { body, httpMetadata: o.httpMetadata, customMetadata: o.customMetadata }); },
    head: async (k) => (m.has(k) ? { size: m.get(k).body.length } : null),
    get: async (k) => { const x = m.get(k); if (!x) return null; return { text: async () => x.body, arrayBuffer: async () => Buffer.from(x.body, "latin1"), httpMetadata: x.httpMetadata, customMetadata: x.customMetadata }; },
    delete: async (k) => { m.delete(k); },
    list: async ({ prefix = "", cursor, limit = 1000 }) => { const keys = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); const start = cursor ? Number(cursor) : 0; const page = keys.slice(start, start + limit);
      return { objects: page.map((k) => ({ key: k, size: m.get(k).body.length })), truncated: start + limit < keys.length, cursor: String(start + limit) }; },
  };
}
const emails = [];
globalThis.fetch = async (url, init = {}) => { url = String(url); const J = (o) => new Response(JSON.stringify(o));
  if (url.includes("/rest/v1/members")) return J([{ email: "marc@x.com" }]);
  if (url.includes("api.resend.com")) { emails.push(JSON.parse(init.body)); return J({ id: "e" }); }
  return J([]); };
const base = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "sb_secret_t", RESEND_API_KEY: "r", MAIL_FROM: "a@b.c" };
let good = true;
const fakeFull = async (env, key) => { if (!good) throw new Error("database timed out"); await env.FILES.put(key, JSON.stringify({ counts: { messages: 5 } })); await env.FILES_COPY.put(key, "copy"); return { key, counts: { messages: 5, agreements: 2 }, errors: {}, bytes: 40, saved: true }; };

// 1. nightly + retries + monthly
let env = Object.assign({ FILES: bucket(), FILES_COPY: bucket() }, base);
check(await nightlyDue(env, "2026-12-13", "02") && !(await nightlyDue(env, "2026-12-13", "14")), "runs at 2 AM, not in the afternoon");
good = false; let st = await nightly(env, "2026-12-13", fakeFull);
check(!st.ok && st.attempt === 1 && st.errors.backup, "a failed night is recorded as failed");
check(await nightlyDue(env, "2026-12-13", "03"), "so it tries again at 3 AM");
good = true; st = await nightly(env, "2026-12-13", fakeFull);
check(st.ok && st.attempt === 2 && st.rows === 7, "3 AM retry works (attempt 2, 7 rows)");
check(!(await nightlyDue(env, "2026-12-13", "04")), "no more retries once it worked");
check(env.FILES.m.has("backups/monthly/2026-12.json"), "first good copy of December kept as the monthly copy");
env.FILES.m.get("backups/monthly/2026-12.json").body = "ORIGINAL";
await nightly(env, "2026-12-14", fakeFull);
check(env.FILES.m.get("backups/monthly/2026-12.json").body === "ORIGINAL", "the monthly copy isn't overwritten later in the month");

// 2. retention: 90 days in the main bucket; monthly forever; never removed unless it's in the second bucket
env = Object.assign({ FILES: bucket(), FILES_COPY: bucket() }, base);
const today = "2026-12-13", day0 = Date.parse("2026-12-13T12:00:00Z");
for (let i = 0; i < 130; i++) { const d = new Date(day0 - i * 86400e3).toISOString().slice(0, 10); await env.FILES.put(`backups/nightly/${d}.json`, "n" + d); if (i !== 120) await env.FILES_COPY.put(`backups/nightly/${d}.json`, "n" + d); }
const r = await retention(env, today, 100);
const left = [...env.FILES.m.keys()].filter((k) => k.startsWith("backups/nightly/"));
check(left.length === KEEP_DAYS + 1 && left.every((k) => k.slice(16, 26) >= "2026-09-15" || k.includes(new Date(day0 - 120 * 86400e3).toISOString().slice(0, 10))), `keeps the last ${KEEP_DAYS} days (plus one not yet in the second bucket): ${left.length} left`);
check(r.kept_not_yet_safe === 1, "an old copy missing from the second bucket is NOT removed");
check(["2026-08", "2026-09"].every((m) => env.FILES.m.has(`backups/monthly/${m}.json`)), "older months got their monthly copy before anything was removed");
check(env.FILES_COPY.m.size === 129, "the second bucket keeps every nightly copy (nothing removed there)");
check([...env.FILES.m.keys()].some((k) => k.startsWith("backups/retention-log/")), "every removal is written to a retention log");

// 3. second bucket
env = Object.assign({ FILES: bucket(), FILES_COPY: bucket() }, base);
for (let i = 0; i < 12; i++) await env.FILES.put(`P1/photo-${i}.jpg`, "x".repeat(100 + i));
await env.FILES.put("reminders/labor-2026-12-13.json", "{}");
await env.FILES_COPY.put("P1/photo-3.jpg", "stale");
let m1 = await mirror(env, { maxCopies: 5 });
check(m1.copied === 5 && !m1.full_sweep_done, "copies in batches (5 now, the rest next hour)");
let m2 = await mirror(env, { maxCopies: 50 });
check(m2.full_sweep_done && [...Array(12).keys()].every((i) => env.FILES_COPY.m.get(`P1/photo-${i}.jpg`)?.body === "x".repeat(100 + i)), "next run finishes: all 12 photos copied, the stale one replaced");
check(!env.FILES_COPY.m.has("reminders/labor-2026-12-13.json"), "skips little reminder markers");
check(JSON.parse(env.FILES.m.get("backups/status/mirror.json").body).last_full_sweep_at, "records when the last full check finished");
const nob = Object.assign({ FILES: bucket() }, base);
check((await mirror(nob)).reason === "second_bucket_not_connected", "without the second bucket it says so (and doesn't crash)");

// 4. morning check
env = Object.assign({ FILES: bucket(), FILES_COPY: bucket() }, base);
await env.FILES.put("backups/status/nightly-2026-12-13.json", JSON.stringify({ ok: true, attempt: 1 }));
await env.FILES.put("backups/status/mirror.json", JSON.stringify({ last_full_sweep_at: new Date().toISOString(), failures_in_a_row: 0 }));
check(await morningCheck(env, "2026-12-13") === "all_good" && !emails.length, "all good: no email");
check(await morningCheck(env, "2026-12-13") === "already_checked", "checks once per morning");
check(await morningCheck(env, "2026-12-14") === "emailed" && emails.length === 1 && /didn't run/.test(emails[0].text) && JSON.stringify(emails[0].to).includes("marc@x.com"), "no backup last night: emails the owner");
await env.FILES.put("backups/status/nightly-2026-12-15.json", JSON.stringify({ ok: false, attempt: 4, errors: { backup: "database timed out" } }));
check(await morningCheck(env, "2026-12-15") === "emailed" && /failed after 4 tries/.test(emails[1].text), "failed backup: email says what failed");
const e2 = Object.assign({ FILES: bucket() }, base); await e2.FILES.put("backups/status/nightly-2026-12-16.json", JSON.stringify({ ok: true }));
check(await morningCheck(e2, "2026-12-16") === "emailed" && /second backup bucket isn't connected/.test(emails[2].text), "second bucket missing: email says so");
check(!/\$[0-9]|password|key/i.test(emails.map((e) => e.text).join(" ")), "emails contain no money or secrets");
process.exit(fail ? 1 : 0);
