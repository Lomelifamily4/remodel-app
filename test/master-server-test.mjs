// Master layer server checks: backup health is owner-only and read-only; company invites go through the database
// function (which decides who may), and nothing is emailed when the database says no.
let fail = 0; const check = (ok, msg) => { console.log((ok ? "OK   " : "FAIL ") + msg); if (!ok) fail++; };
function bucket(keys) { const m = new Map(Object.entries(keys || {})); return { m,
  get: async (k) => (m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null),
  put: async () => { throw new Error("health must not write"); }, delete: async () => { throw new Error("health must not delete"); },
  list: async ({ prefix = "" } = {}) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((k) => ({ key: k, size: String(m.get(k)).length, uploaded: new Date() })), truncated: false }) }; }
let role = "owner", rpcAnswer = "ok"; const emails = [], rpcs = [];
globalThis.fetch = async (url, init = {}) => { url = String(url); const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes("/auth/v1/user")) return J({ email: "marc@masonpacificconstruction.com" });
  if (url.includes("/rpc/my_role")) return J(role);
  if (url.includes("/rpc/set_company_person") || url.includes("/rpc/remove_company_person")) { rpcs.push([url.split("/rpc/")[1], JSON.parse(init.body)]); return J(rpcAnswer); }
  if (url.includes("/rest/v1/company_people")) return J([{ name: "Marc Lomeli" }]);
  if (url.includes("/auth/v1/admin/users")) return J({}, 200);
  if (url.includes("api.resend.com")) { emails.push(JSON.parse(init.body)); return J({ id: "e" }); }
  return J([]); };
const base = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "a", SUPABASE_SERVICE_KEY: "sb_secret_t", RESEND_API_KEY: "r", MAIL_FROM: "a@b.c", APP_URL: "https://app" };
const P = "11111111-1111-4111-8111-111111111111";
const { onRequestGet } = await import("../functions/api/backup.js");
const day = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(Date.now() - n * 864e5));
const env = Object.assign({ FILES: bucket({ [`backups/status/nightly-${day(1)}.json`]: JSON.stringify({ ok: true, at: "x", tables: 47 }), [`backups/status/nightly-${day(2)}.json`]: JSON.stringify({ ok: false }), "backups/nightly/a.json": "{}", "backups/status/mirror.json": JSON.stringify({ last_run_at: "t", failures_in_a_row: 0 }) }), FILES_COPY: bucket({ "a": "1", "b": "2" }) }, base);
const req = (q) => new Request(`https://app/api/backup?${q}`, { headers: { authorization: "Bearer t" } });
let r = await onRequestGet({ request: req(`status=1&project_id=${P}`), env }); let j = await r.json();
check(r.status === 200 && j.ok && j.nights.length === 14 && j.last_night === "ok", "owner gets 14 nights, last night OK");
check(j.nights[12].state === "failed" && j.nights[0].state === "none", "a failed night and a night with no record show as such");
check(j.copies === 2 && j.second_bucket === true, "counts files in the second bucket");
role = "admin"; r = await onRequestGet({ request: req(`status=1&project_id=${P}`), env });
check(r.status === 403, "office team / job admin can't read backup health");
role = "lead"; r = await onRequestGet({ request: req(`status=1&project_id=${P}`), env });
check(r.status === 403, "lead can't read backup health");

const { onRequestPost } = await import("../functions/api/people.js");
const post = (body) => onRequestPost({ request: new Request("https://app/api/people", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(body) }), env: base });
rpcAnswer = "ok"; r = await post({ action: "company_invite", email: "Donna@X.com", name: "Donna", role: "office" }); j = await r.json();
check(j.ok && rpcs.at(-1)[1].p_email === "donna@x.com" && rpcs.at(-1)[1].p_role === "office", "company invite goes through the database function");
check(emails.length === 1 && /office team/.test(emails[0].text) && /Money and company totals stay with the owners/.test(emails[0].text), "office invite email says no money");
rpcAnswer = "not_allowed"; r = await post({ action: "company_invite", email: "x@y.com", role: "owner" }); j = await r.json();
check(r.status === 403 && emails.length === 1, "when the database says no, nothing is emailed");
rpcAnswer = "ok"; r = await post({ action: "company_remove", email: "donna@x.com" }); j = await r.json();
check(j.ok && rpcs.at(-1)[0] === "remove_company_person", "remove goes through the database (archived, not deleted)");
r = await post({ action: "company_invite", email: "bad-email", role: "office" });
check(r.status === 400, "bad email refused");
if (fail) { console.log(fail + " failed"); process.exit(1); } console.log("all master-layer server checks passed");
