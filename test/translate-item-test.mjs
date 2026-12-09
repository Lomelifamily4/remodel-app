import { onRequestPost } from "../functions/api/translate.js";
let patched = null;
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", ANTHROPIC_API_KEY: "k" };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes("/rest/v1/room_items") && init.method === "PATCH") { patched = JSON.parse(init.body); return J({}); }
  if (url.includes("/rest/v1/room_items")) return J([{ id: "i", project_id: "p", title: "Replace the towel bar", notes: "The old one is loose.", response: "Ya está ordenada" }]);
  if (url.includes("/rest/v1/glossary")) return J([]);
  if (url.includes("api.anthropic.com")) return J({ content: [{ type: "tool_use", name: "result", input: {"en":{"title":"Replace the towel bar","notes":"The old one is loose.","response":"It is already ordered"},"es-MX-SON":{"title":"Cambiar el toallero","notes":"El viejo está flojo.","response":"Ya está ordenada"}} }] });
  return J({}, 500);
};
const r = await onRequestPost({ request: new Request("https://a/api/translate", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify({ room_item_id: "22222222-2222-4222-8222-222222222222" }) }), env });
const ok = r.status === 200 && patched && patched.translations["es-MX-SON"].title === "Cambiar el toallero" && patched.translations.en.response === "It is already ordered" && patched.translations.of.title === "Replace the towel bar";
console.log(ok ? "ROOM ITEM TRANSLATION OK" : "FAIL", JSON.stringify(patched)); process.exit(ok ? 0 : 1);
