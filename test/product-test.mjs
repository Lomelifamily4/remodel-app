// Product screenshot reader: family and team can use it, subs can't; numbers are cleaned.
import { onRequestPost } from "../functions/api/product.js";
const P = "11111111-1111-4111-8111-111111111111", A = "22222222-2222-4222-8222-222222222222";
let role = "decision";
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", ANTHROPIC_API_KEY: "k", FILES: { get: async () => ({ arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff, 1]).buffer }) } };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "annabel@x.com" });
  if (url.includes("/rpc/my_role")) return J(role);
  if (url.includes("/rest/v1/attachments")) return J([{ storage_key: "p/x.jpg", mime: "image/jpeg" }]);
  if (url.includes("api.anthropic.com")) return J({ content: [{ type: "tool_use", name: "result", input: { readable: true, name: "Nucore Oak 6 mm LVP", store: "Floor & Decor", price: 2.789, unit: "sq ft", kind: "flooring", box_sq_ft: 23.4 } }] });
  return J({}, 500);
};
const call = async () => { const r = await onRequestPost({ request: new Request("https://a/api/product", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify({ project_id: P, attachment_id: A }) }), env }); return [r.status, await r.json()]; };
let [st, j] = await call(); const ok1 = st === 200 && j.name === "Nucore Oak 6 mm LVP" && j.price === 2.79 && j.kind === "flooring" && j.readable;
role = "sub"; const [st2] = await call();
console.log(ok1 && st2 === 403 ? "PRODUCT READER OK" : "FAIL " + JSON.stringify(j) + " " + st2); process.exit(ok1 && st2 === 403 ? 0 : 1);
