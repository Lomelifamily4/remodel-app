// A long multi-line Spanish update (like Ramon's) must translate.
import { onRequestPost } from "../functions/api/translate.js";
let patched = null, sent = null;
const body = "Buenas noches chicos el día de hoy tuvimos un buen avance\ncon las luces de la sala\nGracias por la confianza buenas noches";
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", ANTHROPIC_API_KEY: "k" };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "ramon@x.com" });
  if (url.includes("/rpc/my_role")) return J("lead");
  if (url.includes("/rest/v1/messages") && init.method === "PATCH") { patched = JSON.parse(init.body); return J({}); }
  if (url.includes("/rest/v1/messages")) return J([{ id: "m1", project_id: "11111111-1111-4111-8111-111111111111", kind: "text", body, lang: "es-MX-SON" }]);
  if (url.includes("/rest/v1/glossary")) return J([]);
  if (url.includes("api.anthropic.com")) { sent = JSON.parse(init.body); return J({ content: [{ type: "tool_use", name: "result", input: { source_lang: "es-MX-SON", en: "Good evening everyone, today we made good progress\non the living room lights\nThanks for your trust, good night", "es-MX-SON": body } }] }); }
  return J({}, 500);
};
const r = await onRequestPost({ request: new Request("https://a/api/translate", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify({ message_id: "22222222-2222-4222-8222-222222222222" }) }), env });
const ok = r.status === 200 && patched && patched.translations.en.includes("living room lights") && sent.tool_choice && sent.tool_choice.name === "result";
console.log(ok ? "MULTI-LINE UPDATE TRANSLATION OK" : "FAIL " + r.status); process.exit(ok ? 0 : 1);
