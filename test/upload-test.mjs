// Server upload test: every place in the app that uploads must land in R2 (and the Supabase copy), with the right parent.
import { onRequestPost } from "../functions/api/upload.js";
const P = "11111111-1111-4111-8111-111111111111";
const r2 = new Map(), supa = [], rows = [];
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_test",
  FILES: { put: async (k, b, o) => { r2.set(k, { bytes: b.length, type: o.httpMetadata.contentType }); } } };
let role = "lead";
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "ramon@x.com" });
  if (url.includes("/rpc/my_role")) return J(role);
  if (url.includes("/storage/v1/object/files/")) { supa.push(url.split("/files/")[1]); return J({}); }
  if (url.includes("/rest/v1/attachments") && (init.method || "GET") === "GET") return J([]);
  if (url.includes("/rest/v1/attachments") && init.method === "POST") { const r = JSON.parse(init.body)[0]; r.id = crypto.randomUUID(); rows.push(r); return J([r], 201); }
  return J({ unexpected: url }, 500);
};
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
const heic = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]);
const pdf = new TextEncoder().encode("%PDF-1.7 test");
const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const cases = [
  ["chat photo", "message", jpg, "photo"], ["chat video (iPhone)", "message", mp4, "video"], ["chat video (Android/computer webm)", "message", webm, "video"],
  ["room photo", "room", jpg, "photo"], ["room photo from iPhone (HEIC)", "room", heic, "photo"], ["visit photo", "visit", png, "photo"],
  ["punch item photo", "punch", jpg, "photo"], ["finish option photo", "selection", jpg, "photo"], ["Zelle screenshot", "payment", png, "photo"],
  ["receipt photo", "cost", jpg, "photo"], ["receipt PDF", "cost", pdf, "pdf"], ["document PDF", "document", pdf, "pdf"], ["document photo", "document", jpg, "photo"],
];
let fail = 0;
for (const [name, parent, bytes, kind] of cases) {
  const fd = new FormData();
  fd.append("file", new Blob([bytes]), "f"); fd.append("project_id", P); fd.append("client_id", "test" + crypto.randomUUID().slice(0, 12));
  fd.append("kind", kind); fd.append("parent_kind", parent); fd.append("parent_id", crypto.randomUUID());
  const before = r2.size;
  const res = await onRequestPost({ request: new Request("https://a/api/upload", { method: "POST", body: fd, headers: { authorization: "Bearer tok" } }), env });
  const j = await res.json(); const row = rows[rows.length - 1];
  const ok = res.status === 200 && j.ok && r2.size === before + 1 && r2.has(row.storage_key) && supa.includes(row.storage_key) && row.parent_kind === parent && row.kind === kind && row.second_copy_ok;
  console.log((ok ? "OK  " : "FAIL") + "  " + name.padEnd(36) + " → R2 " + (r2.has(row && row.storage_key) ? "saved" : "MISSING") + " · backup " + (row && row.second_copy_ok ? "saved" : "MISSING") + " · " + (row && row.kind) + " · " + (row && row.mime));
  if (!ok) { fail++; console.log("   ", res.status, JSON.stringify(j).slice(0, 200)); }
}
role = "decision";
const fd = new FormData(); fd.append("file", new Blob([jpg]), "f"); fd.append("project_id", P); fd.append("client_id", "testcust" + Date.now()); fd.append("parent_kind", "cost");
const res = await onRequestPost({ request: new Request("https://a/api/upload", { method: "POST", body: fd, headers: { authorization: "Bearer tok" } }), env });
console.log((res.status === 403 ? "OK  " : "FAIL") + "  customers can't add to private job costs");
if (res.status !== 403) fail++;
console.log(fail ? `${fail} FAILED` : "ALL UPLOAD PATHS SAVE TO R2");
process.exit(fail ? 1 : 0);
