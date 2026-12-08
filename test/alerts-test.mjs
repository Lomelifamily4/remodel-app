import { onRequestPost } from "../functions/api/notify.js";
const P = "11111111-1111-4111-8111-111111111111";
const members = [
  { email: "ramon@x.com", name: "Ramon", role: "lead", language: "es-MX-SON" },
  { email: "marc@x.com", name: "Marc", role: "owner", language: "en", email_alerts: false, push_alerts: true, chat_alerts: false, quiet_hours: false },
  { email: "mario@x.com", name: "Mario", role: "admin", language: "en", email_alerts: true, push_alerts: false, quiet_hours: false },
];
let outbox = [], pushes = [];
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", FILES: { get: async () => null, put: async () => {} } };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "ramon@x.com" });
  if (url.includes("/rpc/my_role")) return J("lead");
  if (url.includes("/rest/v1/projects")) return J([{ name: "Jamison Remodel", settings: { tz: "UTC" } }]);
  if (url.includes("/rest/v1/members")) return J(members);
  if (url.includes("/rest/v1/messages")) return J([{ thread_id: "t1" }]);
  if (url.includes("/rest/v1/payments")) return J([{ schedule_id: null }]);
  if (url.includes("/rest/v1/outbox") && init.method === "POST") { outbox.push(JSON.parse(init.body)[0]); return J([], 201); }
  if (url.includes("/rest/v1/outbox")) return J([]);
  if (url.includes("/rest/v1/push_subscriptions")) { const e = decodeURIComponent(url.split("email=eq.")[1].split("&")[0]); pushes.push(e); return J([]); }
  return J([]);
};
const run = async (event) => { outbox = []; pushes = []; const waits = [];
  await onRequestPost({ request: new Request("https://a/api/notify", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify({ project_id: P, event, ref: "33333333-3333-4333-8333-333333333333" }) }), env, waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  return { email: outbox.filter((o) => o.status === "queued").map((o) => o.recipient), muted: outbox.filter((o) => o.status === "skipped").map((o) => o.recipient), push: pushes }; };
const m = await run("message"), p = await run("payment_sent"), c = await run("conflict_flagged");
console.log("chat message   ", JSON.stringify(m)); console.log("payment sent   ", JSON.stringify(p)); console.log("conflict       ", JSON.stringify(c));
const ok = !m.email.includes("marc@x.com") && !m.muted.includes("marc@x.com") && m.email.includes("mario@x.com") && !m.push.includes("mario@x.com")
  && p.email.includes("marc@x.com") && p.push.includes("mario@x.com");
console.log(ok ? "ALERT SWITCHES OK" : "FAIL"); process.exit(ok ? 0 : 1);
