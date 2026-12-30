// Crew emails: "please confirm" once per waiting person (in their language), "canceled" for removed days, reminders.
import { crewSweep, crewReminders } from "../functions/api/crew-notify.js";
let fails = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) fails++; };
const td = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const add = (n) => { const x = new Date(td + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const T = {
  shifts: [{ id: "s1", project_id: "p1", activity_id: "a1", day: add(1), start_time: "07:00", end_time: "15:30", status: "open", archived_at: null, cancel_notified_at: null, note: "Gate 2468" },
           { id: "s2", project_id: "p1", activity_id: "a1", day: add(2), start_time: "08:00", end_time: "12:00", status: "open", archived_at: null, cancel_notified_at: null },
           { id: "s3", project_id: "p1", activity_id: "a1", day: add(3), start_time: "07:00", end_time: null, status: "canceled", archived_at: null, cancel_notified_at: null }],
  shift_people: [{ id: "sp1", shift_id: "s1", worker_id: "w1", status: "offered", notified_at: null, reminded_at: null }, { id: "sp2", shift_id: "s2", worker_id: "w1", status: "offered", notified_at: null, reminded_at: null },
                 { id: "sp3", shift_id: "s1", worker_id: "w2", status: "accepted", notified_at: "x", reminded_at: null }, { id: "sp4", shift_id: "s3", worker_id: "w2", status: "accepted", notified_at: "x", reminded_at: null }],
  workers: [{ id: "w1", email: "luis@x.com", name: "Luis Perez", language: "es-MX-SON", status: "active" }, { id: "w2", email: "eddie@x.com", name: "Eddie Ruiz", language: "en", status: "active" }],
  projects: [{ id: "p1", name: "Adams Airbnb", address: "3736 Louisiana St" }],
  activities: [{ id: "a1", title: "Demo back yard", tr: { en: "Demo back yard", es: "Demolición del patio", of: "Demo back yard" } }],
};
const sent = [];
const match = (row, k, v) => { const [op, ...rest] = v.split("."); const val = rest.join("."); const r = row[k];
  if (op === "eq") return String(r) === val; if (op === "gte") return String(r) >= val; if (op === "is") return val === "null" ? r == null : true;
  if (op === "in") return val.replace(/^\(|\)$/g, "").split(",").map(decodeURIComponent).includes(String(r)); return true; };
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.includes("resend.com")) { sent.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); }
  const u = new URL(url); const table = u.pathname.split("/").pop();
  const rows = (T[table] || []).filter((r) => [...u.searchParams].every(([k, v]) => k === "select" || match(r, k, v)));
  if ((init.method || "GET") === "PATCH") { const body = JSON.parse(init.body); rows.forEach((r) => Object.assign(r, body)); return new Response("[]", { status: 200, headers: { "content-type": "application/json" } }); }
  return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
};
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "k", SUPABASE_ANON_KEY: "a", RESEND_API_KEY: "r", MAIL_FROM: "app@x.com", APP_URL: "https://remodel.masonpacificconstruction.com" };
const r1 = await crewSweep(env);
const luis = sent.filter((m) => m.to[0] === "luis@x.com"), eddie = sent.filter((m) => m.to[0] === "eddie@x.com");
ok(r1.asked === 2 && luis.length === 1, "one email for Luis with both days");
ok(/Confirma: Adams Airbnb · 2 días/.test(luis[0].subject), "Spanish subject: " + luis[0].subject);
ok(/Demolición del patio/.test(luis[0].text) && /3736 Louisiana St/.test(luis[0].text) && !/\$/.test(luis[0].text), "work title in Spanish, address, no money");
ok(eddie.length === 1 && /Canceled: 1 day/.test(eddie[0].subject), "Eddie told the removed day was canceled");
ok(T.shift_people.filter((p) => p.worker_id === "w1").every((p) => p.notified_at), "stamped so it's sent once");
ok(T.shifts.find((s) => s.id === "s3").cancel_notified_at, "cancel stamped");
sent.length = 0;
const r2 = await crewSweep(env);
ok(sent.length === 0 && r2.asked === 0, "second run sends nothing");
const r3 = await crewReminders(env);
const rem = sent.filter((m) => /Mañana|Tomorrow/.test(m.subject));
ok(rem.length === 2 && rem.some((m) => m.to[0] === "luis@x.com" && /Todavía no confirmas/.test(m.text) && /Gate 2468/.test(m.text)), "evening-before reminder: tomorrow's crew, still-waiting asked to confirm, with the note");
sent.length = 0; await crewReminders(env);
ok(sent.length === 0, "reminder sent once");
console.log(fails ? `${fails} failed` : "all passed"); process.exit(fails ? 1 : 0);
