import { onRequestPost } from "../functions/api/translate.js";
let inserted = null;
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", ANTHROPIC_API_KEY: "k" };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes("/rest/v1/change_versions")) return J([{ id: "cv1", project_id: "p", change_id: "c1", scope: "Cambiar la llave del lavabo por una Moen y agregar un contacto GFCI" }]);
  if (url.includes("/rest/v1/changes")) return J([{ title: "Llave y contacto" }]);
  if (url.includes("/rest/v1/record_translations") && init.method === "POST") { inserted = JSON.parse(init.body)[0]; return J([], 201); }
  if (url.includes("/rest/v1/record_translations")) return J([]);
  if (url.includes("/rest/v1/glossary")) return J([]);
  if (url.includes("api.anthropic.com")) return J({ content: [{ type: "tool_use", name: "result", input: {"en":{"title":"Faucet and outlet","scope":"Swap the sink faucet for a Moen and add a GFCI outlet"},"es-MX-SON":{"title":"Llave y contacto","scope":"Cambiar la llave del lavabo por una Moen y agregar un contacto GFCI"}} }] });
  return J({}, 500);
};
const r = await onRequestPost({ request: new Request("https://a/api/translate", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify({ change_version_id: "22222222-2222-4222-8222-222222222222" }) }), env });
const ok = r.status === 200 && inserted && inserted.kind === "change_version" && inserted.en.scope.startsWith("Swap the sink faucet") && inserted.original.scope.startsWith("Cambiar");
console.log(ok ? "CHANGE ORDER TRANSLATION OK" : "FAIL", JSON.stringify(inserted)); process.exit(ok ? 0 : 1);
