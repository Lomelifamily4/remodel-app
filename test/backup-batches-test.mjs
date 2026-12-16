// Backups: 58 tables in about 6 requests (well under Cloudflare's ~50 per run); one per table only if the function is missing.
import { fullBackup, ALL_TABLES } from "../functions/api/cron.js";
let calls = 0, haveFn = true;
globalThis.fetch = async (url, o) => {
  calls++;
  if (String(url).includes("rpc/backup_export")) {
    if (!haveFn) return new Response(JSON.stringify({ code: "PGRST202", message: "Could not find the function public.backup_export" }), { status: 404 });
    const t = JSON.parse(o.body).p_tables, out = {}; t.forEach((x) => (out[x] = x === "job_phases" ? null : [{ id: 1 }, { id: 2 }])); return new Response(JSON.stringify(out));
  }
  return new Response("[]");
};
const store = {}; const FILES = { put: async (k, v) => (store[k] = v), head: async (k) => (store[k] ? { size: store[k].length } : null), get: async () => null };
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "k", FILES };
const r = await fullBackup(env, "backups/test.json", "test");
const bad = [];
if (calls > 8) bad.push(`batched backup used ${calls} requests for ${ALL_TABLES.length} tables`);
if (r.counts.projects !== 2 || r.counts.estimates !== 2) bad.push("rows not saved");
if (r.errors.job_phases !== "table not found" || Object.keys(r.errors).length !== 1) bad.push("errors wrong: " + JSON.stringify(r.errors));
calls = 0; haveFn = false;
const r2 = await fullBackup(env, "backups/test2.json", "test");
if (calls !== ALL_TABLES.length + 1) bad.push(`fallback used ${calls} requests`);
if (Object.keys(r2.errors).length) bad.push("fallback errors: " + JSON.stringify(r2.errors));
console.log(bad.length ? "BACKUP BATCHES FAIL: " + bad.join(" | ") : `BACKUP BATCHES OK (${ALL_TABLES.length} tables in ${Math.ceil(ALL_TABLES.length / 10)} requests)`);
process.exit(bad.length ? 1 : 0);
