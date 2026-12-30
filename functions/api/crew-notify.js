// Crew emails (2026-12-30). POST /api/crew-notify {project_id} after the team schedules, changes or removes crew days.
// Sends what's waiting, once: "please confirm" for new or changed days (shift_people.notified_at is empty), "canceled" for
// removed days (shifts.cancel_notified_at is empty). The hourly timer runs the same sweep for every job, so nothing is
// missed if the phone loses signal, and at 5 PM sends the evening-before reminder (shift_people.reminded_at).
// Emails never carry prices, rates or the family's names; only the job name, address, day and hours.
import { json, bearer, db, caller, sendEmail, emailHtml, isUuid } from "../../lib/server.js";

const TZ = "America/Los_Angeles";
const todayPT = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const addDay = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const es = (w) => (w.language || "es-MX-SON") !== "en";
const fDay = (d, w) => new Date(d + "T12:00:00Z").toLocaleDateString(es(w) ? "es-MX" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const fT = (t, w) => { if (!t) return ""; const [h, m] = String(t).split(":").map(Number); const d = new Date(Date.UTC(2000, 0, 1, h, m || 0)); return d.toLocaleTimeString(es(w) ? "es-MX" : "en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }); };
const hrs = (s, w) => (s.end_time ? `${fT(s.start_time, w)} – ${fT(s.end_time, w)}` : fT(s.start_time, w));
const workTitle = (a, w) => { if (!a) return ""; const tr = a.tr || {}; return (tr.of === a.title ? (es(w) ? tr.es : tr.en) : null) || a.title; };
const inList = (ids) => [...new Set(ids)].map(encodeURIComponent).join(",");

async function context(env, shifts) {
  const [projects, acts] = await Promise.all([
    shifts.length ? db(env, "GET", `projects?id=in.(${inList(shifts.map((s) => s.project_id))})&select=id,name,address`) : [],
    shifts.some((s) => s.activity_id) ? db(env, "GET", `activities?id=in.(${inList(shifts.filter((s) => s.activity_id).map((s) => s.activity_id))})&select=id,title,tr`) : [],
  ]);
  return { P: Object.fromEntries((projects || []).map((p) => [p.id, p])), A: Object.fromEntries((acts || []).map((a) => [a.id, a])) };
}
const line = (s, w, ctx) => `${fDay(s.day, w)} · ${hrs(s, w)} · ${(ctx.P[s.project_id] || {}).name || ""}${workTitle(ctx.A[s.activity_id], w) ? " · " + workTitle(ctx.A[s.activity_id], w) : ""}`;

async function mail(env, w, subject, lines, url, label) {
  return sendEmail(env, { to: w.email, subject, text: lines.join("\n\n") + `\n\n${url}`, html: emailHtml(lines, { url, label }) });
}

// "Please confirm" and "canceled" emails that are waiting. projectId limits it to one job.
export async function crewSweep(env, projectId) {
  const td = todayPT(), appUrl = (env.APP_URL || "https://remodel-app.marc-lomeli.workers.dev").replace(/\/$/, "");
  const pf = projectId ? `&project_id=eq.${projectId}` : "";
  let open, gone;
  try {
    open = await db(env, "GET", `shifts?status=eq.open&archived_at=is.null&day=gte.${td}${pf}&select=id,project_id,activity_id,day,start_time,end_time,note`);
    gone = await db(env, "GET", `shifts?status=eq.canceled&cancel_notified_at=is.null&day=gte.${td}${pf}&select=id,project_id,activity_id,day,start_time,end_time`);
  } catch (e) { return "not_set_up"; }
  const out = { asked: 0, canceled: 0 };
  // 1. New or changed days
  const pend = open.length ? await db(env, "GET", `shift_people?shift_id=in.(${inList(open.map((s) => s.id))})&notified_at=is.null&status=in.(assigned,offered)&select=id,shift_id,worker_id,status`) : [];
  // 2. Removed days: tell whoever was on them
  const gonePpl = gone.length ? await db(env, "GET", `shift_people?shift_id=in.(${inList(gone.map((s) => s.id))})&status=in.(assigned,offered,accepted,claimed)&select=shift_id,worker_id`) : [];
  const wids = [...new Set(pend.map((p) => p.worker_id).concat(gonePpl.map((p) => p.worker_id)))];
  if (!wids.length) { if (gone.length) await db(env, "PATCH", `shifts?id=in.(${inList(gone.map((s) => s.id))})`, { cancel_notified_at: new Date().toISOString() }); return out; }
  const workers = Object.fromEntries((await db(env, "GET", `workers?id=in.(${inList(wids)})&status=eq.active&select=id,email,name,language`)).map((w) => [w.id, w]));
  const ctx = await context(env, open.concat(gone));
  const S = Object.fromEntries(open.concat(gone).map((s) => [s.id, s]));
  for (const wid of wids) {
    const w = workers[wid]; if (!w) continue;
    const first = String(w.name || "").split(/\s+/)[0];
    const mine = pend.filter((p) => p.worker_id === wid).map((p) => ({ p, s: S[p.shift_id] })).sort((a, b) => (a.s.day + a.s.start_time).localeCompare(b.s.day + b.s.start_time));
    if (mine.length) {
      const ask = mine.some((x) => x.p.status === "offered"), job = ctx.P[mine[0].s.project_id] || {};
      const lines = es(w)
        ? [`Hola ${first},`, ask ? "Te agendaron en estos días. Confirma en la app o dinos qué días no puedes:" : "Te agendaron en estos días:", ...mine.map((x) => line(x.s, w, ctx)), job.address ? `Dirección: ${job.address}` : "", "Si cambias de idea, entra a la app y cámbialo. Un recordatorio llega la tarde antes de cada día."].filter(Boolean)
        : [`Hi ${first},`, ask ? "You're scheduled on these days. Confirm in the app, or tell us which days you can't work:" : "You're scheduled on these days:", ...mine.map((x) => line(x.s, w, ctx)), job.address ? `Address: ${job.address}` : "", "If something changes, open the app and change your answer. A reminder comes the evening before each day."].filter(Boolean);
      const subj = es(w) ? `${ask ? "Confirma" : "Tu horario"}: ${job.name || "trabajo"} · ${mine.length} ${mine.length === 1 ? "día" : "días"}` : `${ask ? "Please confirm" : "Your schedule"}: ${job.name || "work"} · ${mine.length} ${mine.length === 1 ? "day" : "days"}`;
      const r = await mail(env, w, subj, lines, appUrl, es(w) ? (ask ? "Confirmar o cambiar" : "Abrir la app") : (ask ? "Confirm or change" : "Open the app"));
      if (r && r.ok !== false) { await db(env, "PATCH", `shift_people?id=in.(${inList(mine.map((x) => x.p.id))})`, { notified_at: new Date().toISOString() }); out.asked += mine.length; }
    }
    const lost = gonePpl.filter((p) => p.worker_id === wid).map((p) => S[p.shift_id]).sort((a, b) => a.day.localeCompare(b.day));
    if (lost.length) {
      const lines = es(w) ? [`Hola ${first},`, "Estos días se quitaron de la agenda. Ya no tienes que ir:", ...lost.map((s) => line(s, w, ctx))] : [`Hi ${first},`, "These days came off the schedule. You don't need to go:", ...lost.map((s) => line(s, w, ctx))];
      await mail(env, w, es(w) ? `Cancelado: ${lost.length} ${lost.length === 1 ? "día" : "días"}` : `Canceled: ${lost.length} ${lost.length === 1 ? "day" : "days"}`, lines, appUrl, es(w) ? "Abrir la app" : "Open the app");
      out.canceled += lost.length;
    }
  }
  if (gone.length) await db(env, "PATCH", `shifts?id=in.(${inList(gone.map((s) => s.id))})`, { cancel_notified_at: new Date().toISOString() });
  return out;
}

// 5 PM: tomorrow's crew, one email each (still-waiting days ask them to confirm).
export async function crewReminders(env) {
  const tm = addDay(todayPT(), 1), appUrl = (env.APP_URL || "https://remodel-app.marc-lomeli.workers.dev").replace(/\/$/, "");
  let sh; try { sh = await db(env, "GET", `shifts?status=eq.open&archived_at=is.null&day=eq.${tm}&select=id,project_id,activity_id,day,start_time,end_time,note`); } catch (e) { return "not_set_up"; }
  if (!sh.length) return "no_shifts";
  const ppl = await db(env, "GET", `shift_people?shift_id=in.(${inList(sh.map((s) => s.id))})&reminded_at=is.null&status=in.(assigned,offered,accepted,claimed)&select=id,shift_id,worker_id,status`);
  if (!ppl.length) return "none_due";
  const workers = Object.fromEntries((await db(env, "GET", `workers?id=in.(${inList(ppl.map((p) => p.worker_id))})&status=eq.active&select=id,email,name,language`)).map((w) => [w.id, w]));
  const ctx = await context(env, sh), S = Object.fromEntries(sh.map((s) => [s.id, s]));
  let n = 0;
  for (const wid of [...new Set(ppl.map((p) => p.worker_id))]) {
    const w = workers[wid]; if (!w) continue;
    const mine = ppl.filter((p) => p.worker_id === wid), first = String(w.name || "").split(/\s+/)[0];
    const waiting = mine.some((p) => p.status === "offered");
    const parts = mine.map((p) => { const s = S[p.shift_id], job = ctx.P[s.project_id] || {}; return [line(s, w, ctx), job.address ? (es(w) ? "Dirección: " : "Address: ") + job.address : "", s.note || ""].filter(Boolean).join("\n"); });
    const lines = es(w) ? [`Hola ${first},`, "Mañana trabajas:", ...parts, waiting ? "Todavía no confirmas. Confirma en la app o dinos si no puedes." : ""].filter(Boolean)
      : [`Hi ${first},`, "Tomorrow you're working:", ...parts, waiting ? "You haven't confirmed yet. Confirm in the app, or tell us if you can't." : ""].filter(Boolean);
    const r = await mail(env, w, es(w) ? "Mañana: tu horario" : "Tomorrow: your schedule", lines, appUrl, es(w) ? (waiting ? "Confirmar" : "Abrir la app") : (waiting ? "Confirm" : "Open the app"));
    if (r && r.ok !== false) { await db(env, "PATCH", `shift_people?id=in.(${inList(mine.map((p) => p.id))})`, { reminded_at: new Date().toISOString() }); n++; }
  }
  return { sent: n };
}

export async function onRequestPost({ request, env }) {
  const token = bearer(request);
  let body = {}; try { body = await request.json(); } catch (e) {}
  if (!isUuid(body.project_id)) return json({ ok: false, code: "bad_request" }, 400);
  const who = await caller(env, token, body.project_id);
  if (!who || !["owner", "admin", "lead"].includes(who.role)) return json({ ok: false, code: "not_allowed" }, 403);
  try { return json({ ok: true, sent: await crewSweep(env, body.project_id) }); }
  catch (e) { return json({ ok: false, code: "error", message: String(e.message || e).slice(0, 200) }, 500); }
}
