// Only the owner adds people. If a project turns on lead_manages_subs, the lead can add/manage subcontractors only; the owner gets an email.
import { onRequestPost } from "../functions/api/people.js";
const P = "11111111-1111-4111-8111-111111111111";
let emails = [], settings = {}, members = [{ email: "annabel@x.com", role: "decision", status: "active", name: "Annabel" }, { email: "marc@x.com", role: "owner", status: "active" }];
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", RESEND_API_KEY: "r", MAIL_FROM: "a@b.c" };
globalThis.fetch = async (url, init = {}) => {
  url = decodeURIComponent(String(url)); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "ramon@x.com" });
  if (url.includes("/rpc/my_role")) return J("lead");
  if (url.includes("/auth/v1/admin/users")) return J({}, 200);
  if (url.includes("api.resend.com")) { emails.push(JSON.parse(init.body)); return J({ id: "e" }); }
  if (url.includes("/rest/v1/projects")) return J([{ id: P, name: "Jamison Remodel", settings }]);
  if (url.includes("/rest/v1/members")) {
    if (init.method === "POST") { members.push(JSON.parse(init.body)[0]); return J([], 201); }
    if (init.method === "PATCH") return J([]);
    if (url.includes("role=eq.owner")) return J([{ email: "marc@x.com" }]);
    const m = url.match(/email=eq\.([^&]+)/); return J(m ? members.filter((x) => x.email === m[1]) : members);
  }
  return J([]);
};
const call = async (b) => { const r = await onRequestPost({ request: new Request("https://a/api/people", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(Object.assign({ project_id: P }, b)) }), env }); return [r.status, await r.json()]; };
let fail = 0; const check = (ok, msg) => { console.log((ok ? "OK   " : "FAIL ") + msg); if (!ok) fail++; };
let [st] = await call({ action: "invite", name: "Omar", email: "omar@x.com", role: "sub", language: "es-MX-SON" });
check(st === 403 && !members.some((m) => m.email === "omar@x.com"), "by default the lead can't add anyone (owner only)");
settings = { lead_manages_subs: true };
[st] = await call({ action: "invite", name: "Omar", email: "omar@x.com", role: "sub", language: "es-MX-SON" });
check(st === 200 && emails.some((e) => e.to === "omar@x.com" || (Array.isArray(e.to) && e.to.includes("omar@x.com"))), "lead invites a subcontractor");
check(emails.some((e) => JSON.stringify(e.to).includes("marc@x.com") && /added/.test(e.subject)), "owner gets an email");
check(members.find((m) => m.email === "omar@x.com").sees_money === false, "sub never sees money");
[st] = await call({ action: "invite", name: "X", email: "x@x.com", role: "decision" }); check(st === 403, "lead can't add a decision-maker");
[st] = await call({ action: "invite", name: "A", email: "annabel@x.com", role: "sub" }); check(st === 403, "lead can't turn Annabel into a sub");
[st] = await call({ action: "remove", email: "annabel@x.com" }); check(st === 403, "lead can't remove the family");
process.exit(fail ? 1 : 0);
