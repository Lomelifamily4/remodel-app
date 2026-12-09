import { onRequestPost } from "../functions/api/receipt.js";
const P = "11111111-1111-4111-8111-111111111111", A = "22222222-2222-4222-8222-222222222222";
let sentToAI = null;
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", ANTHROPIC_API_KEY: "k",
  FILES: { get: async () => ({ arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]).buffer }) } };
let role = "lead";
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "ramon@x.com" });
  if (url.includes("/rpc/my_role")) return J(role);
  if (url.includes("/rest/v1/attachments")) return J([{ storage_key: "p/x.jpg", mime: "image/jpeg", kind: "photo" }]);
  if (url.includes("api.anthropic.com")) { sentToAI = JSON.parse(init.body); return J({ content: [{ type: "tool_use", name: "result", input: {"vendor":"Home Depot","date":"2026-12-07","total":184.37,"tax":13.12,"trade":"paint","items":[{"name":"Behr Ultra 5 gal","qty":1,"amount":159.98},{"name":"Roller covers 3pk","qty":2,"amount":11.27}],"readable":true,"note":null} }] }); }
  return J({}, 500);
};
const call = async () => { const r = await onRequestPost({ request: new Request("https://a/api/receipt", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify({ project_id: P, attachment_id: A }) }), env }); return [r.status, await r.json()]; };
let [st, j] = await call();
const ok1 = st === 200 && j.vendor === "Home Depot" && j.total === 184.37 && j.trade === "paint" && j.items.length === 2 && j.readable && sentToAI.messages[0].content[0].type === "image";
console.log(ok1 ? "OK   reads vendor, date, total, trade, items" : "FAIL", JSON.stringify(j));
role = "decision"; [st] = await call();
console.log(st === 403 ? "OK   customers can't use it" : "FAIL customers allowed");
process.exit(ok1 && st === 403 ? 0 : 1);
