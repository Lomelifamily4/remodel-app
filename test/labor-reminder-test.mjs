// 7 PM reminder: emails the lead (in Spanish) only about today's crew work with no hours; never sub work; only once a day.
import { laborReminder } from "../functions/api/cron.js";
const day = "2026-12-09"; let sent = [], marker = null, logs = [];
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "sb_secret_t", RESEND_API_KEY: "re_t", MAIL_FROM: "app@x.com",
  FILES: { head: async () => marker, put: async (k) => { marker = { k }; } } };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const J = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (url.includes("api.resend.com")) { sent.push(JSON.parse(init.body)); return J({ id: "e1" }); }
  if (url.includes("/crew_logs")) return J(logs);
  if (url.includes("/visit_versions")) return J([{ visit_id: "v1", version: 1 }, { visit_id: "v2", version: 2 }, { visit_id: "v3", version: 1 }]);
  if (url.includes("/visits")) return J([{ id: "v1", activity_id: "a1", project_id: "p", current_version: 1 }, { id: "v2", activity_id: "a2", project_id: "p", current_version: 2 }, { id: "v3", activity_id: "a3", project_id: "p", current_version: 2 }]);
  if (url.includes("/activities")) return J([{ id: "a1", title: "Pintura interior", sub_emails: [] }, { id: "a2", title: "Exterior", sub_emails: ["omar@x.com"] }]);
  if (url.includes("/members")) return J([{ email: "ramon@x.com", name: "Ramon Rodriguez" }]);
  return J([]);
};
const r1 = await laborReminder(env, day);
const body = sent[0] ? (sent[0].text || "") : "";
const r2 = await laborReminder(env, day);
marker = null; sent = []; logs = [{ activity_id: "a1", project_id: "p" }];
const r3 = await laborReminder(env, day);
console.log(r1, r2, r3, JSON.stringify(body.slice(0, 80)));
const ok = r1 === "sent" && /Pintura interior/.test(body) && !/Exterior/.test(body) && /Faltan/.test(body) && r2 === "already_sent" && r3 === "all_logged" && sent.length === 0;
console.log(ok ? "LABOR REMINDER OK" : "FAIL"); process.exit(ok ? 0 : 1);
