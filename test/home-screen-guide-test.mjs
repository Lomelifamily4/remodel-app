// Every invite email carries the one-page home-screen guide in the person's language; if the guide can't be read, the invite still goes.
import { readFileSync } from "node:fs";
import { onRequestPost } from "../functions/api/people.js";
const P = "11111111-1111-4111-8111-111111111111";
let emails = [], members = [{ email: "marc@x.com", role: "owner", status: "active", name: "Marc" }];
const pdf = (n) => readFileSync(new URL("../public/guides/" + n, import.meta.url));
const ASSETS = { fetch: async (req) => { const n = new URL(req.url).pathname.split("/").pop(); try { return new Response(pdf(n)); } catch (e) { return new Response("no", { status: 404 }); } } };
const base = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "pub", SUPABASE_SERVICE_KEY: "sb_secret_t", RESEND_API_KEY: "r", MAIL_FROM: "a@b.c", APP_URL: "https://remodel.masonpacificconstruction.com" };
globalThis.fetch = async (url, init = {}) => {
  url = decodeURIComponent(String(url)); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.endsWith("/auth/v1/user")) return J({ email: "marc@x.com" });
  if (url.includes("/rpc/my_role")) return J("owner");
  if (url.includes("/auth/v1/admin/users")) return J({}, 200);
  if (url.includes("api.resend.com")) { emails.push(JSON.parse(init.body)); return J({ id: "e" }); }
  if (url.includes("/rest/v1/projects")) return J([{ id: P, name: "Adam Backyard", settings: {} }]);
  if (url.includes("/rest/v1/members")) {
    if (init.method === "POST") { members.push(JSON.parse(init.body)[0]); return J([], 201); }
    if (init.method === "PATCH") return J([]);
    const m = url.match(/email=eq\.([^&]+)/); return J(m ? members.filter((x) => x.email === m[1]) : members);
  }
  return J([]);
};
const call = async (env, b) => { const r = await onRequestPost({ request: new Request("https://a/api/people", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(Object.assign({ project_id: P }, b)) }), env }); return [r.status, await r.json()]; };
let fail = 0; const check = (ok, msg) => { console.log((ok ? "OK   " : "FAIL ") + msg); if (!ok) fail++; };
const env = Object.assign({ ASSETS }, base);
let [st, j] = await call(env, { action: "invite", name: "Adam", email: "adam@x.com", role: "decision", language: "en" });
let e = emails.pop();
check(st === 200 && j.emailed === true, "invite sent");
check(e.attachments && e.attachments.length === 1 && e.attachments[0].filename === "Add the app to your home screen.pdf", "English guide attached");
check(Buffer.from(e.attachments[0].content, "base64").equals(pdf("add-to-home-screen-en.pdf")), "attachment is the real PDF");
check(/attached one-page guide/.test(e.text), "email mentions the guide");
[st] = await call(env, { action: "invite", name: "Omar", email: "omar@x.com", role: "sub", language: "es-MX-SON" });
e = emails.pop();
check(e.attachments && /pantalla de inicio/.test(e.attachments[0].filename) && Buffer.from(e.attachments[0].content, "base64").equals(pdf("add-to-home-screen-es.pdf")), "Spanish guide for a Spanish speaker");
[st] = await call(env, { action: "resend", email: "adam@x.com" });
check(emails.length && emails.pop().attachments.length === 1, "resend also carries the guide");
[st, j] = await call(base, { action: "invite", name: "Josh", email: "josh@x.com", role: "decision", language: "en" });
e = emails.pop();
check(st === 200 && j.emailed === true && !e.attachments, "no guide available: invite still goes out");
check(/remodel\.masonpacificconstruction\.com/.test(readFileSync(new URL("../tools/home-screen-guide/template.html", import.meta.url), "utf8")), "guide template carries the app address");
if (fail) { console.log(fail + " failed"); process.exit(1); } console.log("all passed");
