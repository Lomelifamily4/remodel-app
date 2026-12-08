// HEIC: new uploads become JPEG (original kept); old HEIC photos are served as JPEG.
import { onRequestPost } from "../functions/api/upload.js";
import { onRequestGet } from "../functions/api/file.js";
const P = "11111111-1111-4111-8111-111111111111";
const r2 = new Map(); const rows = [];
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9, 9]);
const HEIC = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0, 7, 7]);
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t",
  FILES: { put: async (k, b, o) => r2.set(k, { b: new Uint8Array(b), type: o.httpMetadata.contentType }), get: async (k) => r2.has(k) ? { arrayBuffer: async () => r2.get(k).b.buffer, body: new Blob([r2.get(k).b]).stream() } : null },
  IMAGES: { input: () => ({ transform() { return this; }, output: async () => ({ response: () => new Response(JPG) }) }) } };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "josh@x.com" });
  if (url.includes("/rpc/my_role")) return J("decision");
  if (url.includes("/storage/v1/object/files/")) return J({});
  if (url.includes("/rest/v1/attachments") && init.method === "POST") { const r = JSON.parse(init.body)[0]; r.id = "a1"; rows.push(r); return J([r], 201); }
  if (url.includes("/rest/v1/attachments") && url.includes("client_id")) return J([]);
  if (url.includes("/rest/v1/attachments")) return J([{ storage_key: "old/photo.heic", mime: "image/heic", kind: "photo" }]);
  return J({}, 500);
};
const fd = new FormData(); fd.append("file", new Blob([HEIC]), "IMG_1.HEIC"); fd.append("project_id", P); fd.append("client_id", "heictest12345"); fd.append("kind", "photo"); fd.append("parent_kind", "room"); fd.append("parent_id", "22222222-2222-4222-8222-222222222222");
const up = await (await onRequestPost({ request: new Request("https://a/api/upload", { method: "POST", body: fd, headers: { authorization: "Bearer t" } }), env })).json();
const row = rows[0];
const keptOriginal = [...r2.entries()].some(([k, v]) => k.endsWith(".heic") && v.type === "image/heic");
const ok1 = up.ok && row.mime === "image/jpeg" && row.storage_key.endsWith(".jpg") && r2.get(row.storage_key).b[0] === 0xff && keptOriginal;
console.log(ok1 ? "OK   new HEIC upload saved as JPEG, original HEIC kept in R2" : "FAIL upload", row && row.mime, row && row.storage_key);
r2.set("old/photo.heic", { b: HEIC, type: "image/heic" });
const res = await onRequestGet({ request: new Request("https://a/api/file?id=22222222-2222-4222-8222-222222222222&t=tok"), env });
const ok2 = res.status === 200 && res.headers.get("content-type") === "image/jpeg" && r2.has("old/photo.heic.jpg") && r2.get("old/photo.heic").type === "image/heic";
console.log(ok2 ? "OK   old HEIC photo served as JPEG, copy saved, original untouched" : "FAIL serve", res.status, res.headers.get("content-type"));
process.exit(ok1 && ok2 ? 0 : 1);
