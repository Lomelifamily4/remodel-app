import { onRequestGet } from "../functions/api/file.js";
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t",
  FILES: { get: async (k) => k === "p/a.jpg" ? { body: new Blob([new Uint8Array([0xff, 0xd8, 0xff])]).stream() } : null } };
let mode = "ok";
globalThis.fetch = async (url) => {
  url = String(url);
  if (url.includes("/rest/v1/attachments")) return mode === "expired" ? new Response('{"message":"JWT expired"}', { status: 401 }) : new Response(JSON.stringify(mode === "none" ? [] : [{ storage_key: "p/a.jpg", mime: "image/jpeg", kind: "photo" }]));
  return new Response("", { status: 404 });
};
const go = async () => { const r = await onRequestGet({ request: new Request("https://a/api/file?id=22222222-2222-4222-8222-222222222222&t=tok"), env }); return [r.status, r.headers.get("content-type"), r.status === 200 ? "" : await r.text()]; };
const a = await go(); mode = "expired"; const b = await go(); mode = "none"; const c = await go();
console.log(a, b, c);
const ok = a[0] === 200 && a[1] === "image/jpeg" && b[0] === 401 && c[0] === 404;
console.log(ok ? "FILE SERVING OK" : "FAIL"); process.exit(ok ? 0 : 1);
