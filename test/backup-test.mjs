// Back up now: every table in the database schema is in the backup; only the owner can make or download one; the file lands in R2 with today's date.
import { readFileSync } from "node:fs";
import { ALL_TABLES } from "../functions/api/cron.js";
import { onRequestPost, onRequestGet } from "../functions/api/backup.js";
const P = "11111111-1111-4111-8111-111111111111";
let fail = 0; const check = (ok, msg) => { console.log((ok ? "OK   " : "FAIL ") + msg); if (!ok) fail++; };
import { readdirSync } from "node:fs";
// Every table in schema.sql and in every dated change file.
const changesDir = new URL("../supabase/changes/", import.meta.url);
const schema = [readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"), ...readdirSync(changesDir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(new URL(f, changesDir), "utf8"))].join("\n");
const tables = [...new Set([...schema.matchAll(/create table if not exists public\.([a-z_]+)/g)].map((m) => m[1]))];
const missing = tables.filter((t) => !ALL_TABLES.includes(t));
check(!missing.length, `every table is backed up (${tables.length} tables)${missing.length ? ": missing " + missing.join(", ") : ""}`);
const tool = readFileSync(new URL("../public/tools/restore.html", import.meta.url), "utf8");
const order = (tool.match(/const ORDER = "([^"]+)"/) || [])[1].split(",");
const notInTool = tables.filter((t) => !order.includes(t));
check(!notInTool.length, "the restore tool knows the restore order for every table" + (notInTool.length ? ": missing " + notInTool.join(", ") : ""));
const store = new Map();
const FILES = { put: async (k, v) => store.set(k, String(v)), head: async (k) => (store.has(k) ? { size: store.get(k).length } : null), get: async (k) => (store.has(k) ? { body: store.get(k) } : null) };
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", FILES };
let role = "owner";
globalThis.fetch = async (url) => {
  url = decodeURIComponent(String(url)); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "marc@x.com" });
  if (url.includes("/rpc/my_role")) return J(role);
  const m = url.match(/\/rest\/v1\/([a-z_]+)\?/);
  if (m) { if (/offset=0/.test(url)) return J(m[1] === "messages" ? Array.from({ length: 1000 }, (_, i) => ({ id: i })) : [{ id: 1, t: m[1] }]); if (m[1] === "messages" && /offset=1000/.test(url)) return J([{ id: 1000 }]); return J([]); }
  return J([]);
};
const post = async (b) => { const r = await onRequestPost({ request: new Request("https://a/api/backup", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(b) }), env }); return [r.status, await r.json()]; };
let [st, j] = await post({ project_id: P });
check(st === 200 && j.ok && /^backups\/manual\/\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(j.key), "owner's backup saved as " + j.key);
check(j.tables === ALL_TABLES.length && Object.values(j.counts).every((n) => n >= 1), "row counts for all " + j.tables + " tables");
check(j.counts.messages === 1001, "reads past 1,000 rows (messages: " + j.counts.messages + ")");
const saved = JSON.parse(store.get(j.key));
check(saved.data.agreement_signatures && saved.data.store_finds && saved.data.room_items && saved.data.messages.length === 1001, "the file holds the actual rows, signatures included");
check(j.bytes > 0, "file size reported (" + j.bytes + " bytes)");
const get = async (q) => (await onRequestGet({ request: new Request("https://a/api/backup?" + q, { headers: { authorization: "Bearer t" } }), env }));
let r = await get(`project_id=${P}&key=${encodeURIComponent(j.key)}`);
check(r.status === 200 && /attachment/.test(r.headers.get("content-disposition")), "owner can download it");
r = await get(`project_id=${P}&key=${encodeURIComponent("../secrets.json")}`); check(r.status === 400, "can't download anything outside backups/");
role = "lead";
[st] = await post({ project_id: P }); check(st === 403, "the lead can't make a backup");
r = await get(`project_id=${P}&key=${encodeURIComponent(j.key)}`); check(r.status === 403, "the lead can't download one");
role = "decision"; [st] = await post({ project_id: P }); check(st === 403, "the family can't make a backup");
process.exit(fail ? 1 : 0);
