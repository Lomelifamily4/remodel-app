// POST /api/notify {project_id, event, ref, eta?}
// Called by the app after something happens. The server decides who hears about it,
// in their own language, by email (push comes later). Emails never include door codes,
// amounts or the address: they say what happened and link to the record.
// Quiet hours: non-urgent emails after 9 PM wait until 7 AM. Chat emails are grouped (one per 30 minutes per person).
// Each call also sends any held emails that are now due.
import { json, bearer, caller, db, sendEmail, emailHtml, isUuid, configured } from "../../lib/server.js";
import { sendPush } from "../../lib/push.js";

const TEAM = ["owner", "admin", "lead"];
const T = {
  en: {
    visit_changed: (x) => [`Your ${x.what} visit on ${x.date} changed.`, `Please confirm the new time.`],
    visit_canceled: (x) => [`The ${x.what} visit on ${x.date} was canceled.`],
    schedule_new: (x) => [`New work was added to the schedule: ${x.what}.`],
    access_confirmed: (x) => [`${x.by} confirmed access for ${x.what} on ${x.date}.`],
    access_suggested: (x) => [`${x.by} suggested another time for ${x.what} on ${x.date}.`],
    conflict_flagged: (x) => [`${x.by} marked time as unavailable (${x.what}).`, `Check the schedule for conflicts.`],
    crew_late: (x) => [`The crew is running late.${x.eta ? " New arrival around " + x.eta + "." : ""}`],
    message: (x) => [`${x.count > 1 ? x.count + " new messages" : "New message from " + x.by} in the ${x.project}.`],
    needs_answer: (x) => [`${x.by} needs an answer from you.`],
    task_assigned: (x) => [`${x.by} assigned you a task: ${x.what}.`],
    task_done: (x) => [`${x.by} finished: ${x.what}.`],
    task_clarify: (x) => [`${x.by} needs clarification on: ${x.what}.`],
    change_needs_approval: (x) => [`Change #${x.n} is ready for your approval.`],
    change_approved: (x) => [`${x.by} approved change #${x.n}.`],
    agreement_sent: (x) => [`Agreement A-${x.n} is ready for you: ${x.what}.`],
    agreement_signed: (x) => [`${x.by} signed agreement A-${x.n}: ${x.what}.`],
    payment_requested: (x) => [`Payment ${x.n} has been requested. Details are in the app.`],
    payment_sent: (x) => [`${x.by} marked payment ${x.n} as sent.`],
    payment_received: (x) => [`Payment received. Thank you!`, `The project lead confirmed your payment${x.label ? " for " + x.label : " " + x.n} arrived. It shows as Paid in your Binder.`],
    schedule_approved: (x) => [`${x.by} approved the payment schedule.`],
    document_published: () => [`A new document was added to Files.`],
    selection_ready: (x) => [`A finish decision is ready for you: ${x.what}.`],
    selection_chosen: (x) => [`${x.by} chose a finish for ${x.what}.`],
    prefs_done: (x) => [`${x.by} shared their preferences for ${x.project}.`, `See the summary in Office > Client preferences.`],
    punch_reopened: (x) => [`${x.by} reopened a punch item: ${x.what}.`],
    room_item_added: (x) => [`${x.by} added to ${x.room}: ${x.what}.`],
    update_posted: (x) => [`${x.by} posted an update on ${x.room}. Open the app to see what the crew did and what's next.`],
    room_item_answered: (x) => [`${x.by} answered "${x.what}" in ${x.room}: ${x.answer}.`],
  },
  "es-MX-SON": {
    visit_changed: (x) => [`Cambió la visita de ${x.what} del ${x.date}.`, `Confirma la nueva hora.`],
    visit_canceled: (x) => [`Se canceló la visita de ${x.what} del ${x.date}.`],
    schedule_new: (x) => [`Se agregó trabajo a la agenda: ${x.what}.`],
    access_confirmed: (x) => [`${x.by} confirmó el acceso para ${x.what} el ${x.date}.`],
    access_suggested: (x) => [`${x.by} sugirió otra hora para ${x.what} el ${x.date}.`],
    conflict_flagged: (x) => [`${x.by} marcó tiempo no disponible (${x.what}).`, `Revisa la agenda.`],
    crew_late: (x) => [`El equipo va tarde.${x.eta ? " Llega como a las " + x.eta + "." : ""}`],
    message: (x) => [`${x.count > 1 ? x.count + " mensajes nuevos" : "Mensaje nuevo de " + x.by} en ${x.project}.`],
    needs_answer: (x) => [`${x.by} necesita tu respuesta.`],
    task_assigned: (x) => [`${x.by} te asignó una tarea: ${x.what}.`],
    task_done: (x) => [`${x.by} terminó: ${x.what}.`],
    task_clarify: (x) => [`${x.by} necesita aclaración: ${x.what}.`],
    change_needs_approval: (x) => [`El cambio #${x.n} está listo para aprobar.`],
    change_approved: (x) => [`${x.by} aprobó el cambio #${x.n}.`],
    agreement_sent: (x) => [`El acuerdo A-${x.n} está listo: ${x.what}.`],
    agreement_signed: (x) => [`${x.by} firmó el acuerdo A-${x.n}: ${x.what}.`],
    payment_requested: (x) => [`Se pidió el pago ${x.n}.`],
    payment_sent: (x) => [`${x.by} marcó el pago ${x.n} como enviado.`],
    payment_received: (x) => [`Pago recibido. ¡Gracias!`, `El encargado confirmó que llegó tu pago${x.label ? " de " + x.label : " " + x.n}. Aparece como Pagado en tu Carpeta.`],
    schedule_approved: (x) => [`${x.by} aprobó el plan de pagos.`],
    document_published: () => [`Se agregó un documento nuevo.`],
    selection_ready: (x) => [`Hay una decisión de acabados lista: ${x.what}.`],
    selection_chosen: (x) => [`${x.by} eligió un acabado para ${x.what}.`],
    prefs_done: (x) => [`${x.by} compartió sus preferencias para ${x.project}.`, `Ve el resumen en Oficina > Preferencias del cliente.`],
    punch_reopened: (x) => [`${x.by} reabrió un pendiente: ${x.what}.`],
    room_item_added: (x) => [`${x.by} agregó en ${x.room}: ${x.what}.`],
    update_posted: (x) => [`${x.by} publicó una actualización en ${x.room}.`],
    room_item_answered: (x) => [`${x.by} respondió "${x.what}" en ${x.room}: ${x.answer}.`],
  },
};
const URGENT = new Set(["crew_late", "visit_canceled", "conflict_flagged"]);
// Always delivered, even if someone switched email or phone alerts off.
const ALWAYS = new Set([...URGENT, "payment_requested", "payment_sent", "payment_received", "change_needs_approval", "needs_answer", "agreement_sent", "agreement_signed"]);

function localHour(tz) {
  try { return Number(new Intl.DateTimeFormat("en-US", { timeZone: tz || "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }).format(new Date())); } catch (e) { return new Date().getUTCHours() - 8; }
}
function nextMorningISO(tz) {
  const h = localHour(tz); const hoursUntil7 = ((7 - h) + 24) % 24 || 24;
  return new Date(Date.now() + hoursUntil7 * 3600e3).toISOString();
}
const fmtDate = (d, lang) => { if (!d) return ""; const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)).toLocaleDateString(lang === "en" ? "en-US" : "es-MX", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }); };

async function details(env, P, event, ref) {
  const x = {};
  if (!isUuid(ref)) return x;
  if (/^visit|^access|^crew/.test(event)) {
    const v = (await db(env, "GET", `visits?id=eq.${ref}&project_id=eq.${P}&select=id,activity_id,current_version`))[0];
    if (v) {
      const vv = (await db(env, "GET", `visit_versions?visit_id=eq.${v.id}&version=eq.${v.current_version}&select=visit_date`))[0];
      const a = v.activity_id ? (await db(env, "GET", `activities?id=eq.${v.activity_id}&select=title,sub_emails`))[0] : null;
      x.what = (a && a.title) || "work"; x.subs = (a && a.sub_emails) || []; x.rawDate = vv && vv.visit_date; x.link = `#visit/${v.id}`;
    }
  } else if (/^agreement/.test(event)) {
    const a = (await db(env, "GET", `agreements?id=eq.${ref}&project_id=eq.${P}&select=number,title`))[0]; x.n = a && a.number; x.what = (a && a.title) || ""; x.link = "#files";
  } else if (event === "schedule_new") {
    const a = (await db(env, "GET", `activities?id=eq.${ref}&project_id=eq.${P}&select=title,sub_emails`))[0]; x.what = a && a.title; x.subs = (a && a.sub_emails) || []; x.link = "#schedule";
  } else if (event === "conflict_flagged") {
    x.link = "#schedule";
  } else if (/^task/.test(event)) {
    const t = (await db(env, "GET", `tasks?id=eq.${ref}&project_id=eq.${P}&select=*`))[0]; if (t) { x.what = t.title; x.owner = t.owner_email; x.owners = t.assignees && t.assignees.length ? t.assignees : [t.owner_email]; x.creator = t.created_by; } x.link = "#project";
  } else if (/^change/.test(event)) {
    const c = (await db(env, "GET", `changes?id=eq.${ref}&project_id=eq.${P}&select=number`))[0]; x.n = c && c.number; x.link = "#chat";
  } else if (/^payment/.test(event)) {
    const p = (await db(env, "GET", `payments?id=eq.${ref}&project_id=eq.${P}&select=schedule_id`))[0];
    const s = p && p.schedule_id ? (await db(env, "GET", `payment_schedule?id=eq.${p.schedule_id}&select=n,label`))[0] : null; x.n = s ? s.n : ""; x.label = s && s.label ? String(s.label).replace(/:.*$/, "").slice(0, 60) : ""; x.link = "#files";
  } else if (event === "message" || event === "needs_answer") {
    const m = (await db(env, "GET", `messages?id=eq.${ref}&project_id=eq.${P}&select=thread_id,needs_answer_from`))[0]; x.link = m ? `#chat/${m.thread_id}` : "#chat"; x.target = m && m.needs_answer_from;
    const th = m && (await db(env, "GET", `threads?id=eq.${m.thread_id}&select=kind,ref_id`))[0];
    if (th && th.kind === "crew") { const a = (await db(env, "GET", `activities?id=eq.${th.ref_id}&select=sub_emails`))[0]; x.crew = true; x.subs = (a && a.sub_emails) || []; }
  } else if (/^selection/.test(event)) {
    const s = (await db(env, "GET", `selections?id=eq.${ref}&project_id=eq.${P}&select=title,room_id`))[0]; if (s) { x.what = s.title; x.link = s.room_id ? `#room/${s.room_id}` : "#rooms"; }
  } else if (event === "update_posted") {
    const msg = (await db(env, "GET", `messages?id=eq.${ref}&project_id=eq.${P}&select=thread_id`))[0];
    const th = msg && (await db(env, "GET", `threads?id=eq.${msg.thread_id}&select=ref_id`))[0];
    const rm = th && th.ref_id && (await db(env, "GET", `rooms?id=eq.${th.ref_id}&select=name`))[0];
    x.room = rm ? rm.name : "the job board"; x.link = th && th.ref_id ? `#room/${th.ref_id}` : "#project";
  } else if (/^room_item/.test(event)) {
    const it = (await db(env, "GET", `room_items?id=eq.${ref}&project_id=eq.${P}&select=*`))[0];
    if (it) { const rm = (await db(env, "GET", `rooms?id=eq.${it.room_id}&select=name`))[0]; x.what = it.title; x.room = rm ? rm.name : "a room"; x.creator = it.created_by;
      x.answer = { scheduled: "added to the schedule", done: "done", not_doing: "not doing" + (it.response ? " (" + it.response + ")" : "") }[it.status] || it.status; x.link = `#room/${it.room_id}`; }
  } else if (event === "prefs_done") {
    x.link = "#prefs";
  } else if (event === "punch_reopened") {
    const s = (await db(env, "GET", `punch_items?id=eq.${ref}&project_id=eq.${P}&select=title`))[0]; x.what = s && s.title; x.link = "#rooms";
  } else x.link = "#files";
  return x;
}

async function flushDue(env, limit) {
  const due = await db(env, "GET", `outbox?status=eq.queued&send_after=lte.${new Date().toISOString()}&order=created_at&limit=${limit || 10}&select=*`);
  for (const o of due || []) {
    const r = await sendEmail(env, o.payload);
    await db(env, "PATCH", `outbox?id=eq.${o.id}`, { status: r.ok ? "sent" : "failed", sent_at: new Date().toISOString(), error: r.ok ? null : r.error }, { Prefer: "return=minimal" });
  }
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!configured(env)) return json({ ok: false, code: "not_configured" }, 503);
  let body; try { body = await request.json(); } catch (e) { return json({ ok: false, code: "bad_body" }, 400); }
  const P = body.project_id, event = String(body.event || "");
  const who = await caller(env, bearer(request), P);
  if (!who) return json({ ok: false, code: "not_allowed" }, 403);
  if (!T.en[event]) { waitUntil(flushDue(env)); return json({ ok: true, skipped: "in_app_only" }); }

  const project = (await db(env, "GET", `projects?id=eq.${P}&select=name,settings`))[0];
  const tz = (project.settings || {}).tz || "America/Los_Angeles";
  const members = (await db(env, "GET", `members?project_id=eq.${P}&status=neq.removed&select=*`)) || [];
  const me = members.find((m) => m.email === who.email) || { name: who.email };
  const x = Object.assign({ by: (me.name || who.email).split(" ")[0], project: project.name, eta: body.eta || "" }, await details(env, P, event, body.ref));
  const team = members.filter((m) => TEAM.includes(m.role));
  const deciders = members.filter((m) => m.role === "decision");
  const money = (list) => list.filter((m) => TEAM.includes(m.role) || m.sees_money);
  let to = [];
  switch (event) {
    case "visit_changed": case "visit_canceled": case "schedule_new": case "crew_late": case "document_published": case "selection_ready": to = deciders; break;
    case "selection_chosen": case "punch_reopened": case "room_item_added": case "prefs_done": to = team; break;
    case "update_posted": to = members; break;
    case "room_item_answered": to = members.filter((m) => m.email === x.creator || m.role === "decision"); break;
    case "access_confirmed": case "access_suggested": case "conflict_flagged": case "change_approved": case "payment_sent": case "schedule_approved": to = team; break;
    case "change_needs_approval": case "payment_requested": case "payment_received": case "agreement_sent": to = money(deciders); break;
    case "agreement_signed": to = team.concat(money(deciders)); break;
    case "message": to = members; break;
    case "needs_answer": to = members.filter((m) => m.email === x.target); break;
    case "task_assigned": to = members.filter((m) => (x.owners || [x.owner]).includes(m.email)); break;
    case "task_done": to = members.filter((m) => m.email === x.creator || (x.owners || []).includes(m.email)); break; // others on it learn it's handled
    case "task_clarify": to = members.filter((m) => m.email === x.creator); break;
  }
  // Subcontractors only hear about their own work and their crew chat; the family never sees crew chat.
  if (x.crew) to = members.filter((m) => TEAM.includes(m.role) || (m.role === "sub" && (x.subs || []).includes(m.email)));
  else {
    to = to.filter((m) => m.role !== "sub");
    if (["visit_changed", "visit_canceled", "schedule_new"].includes(event)) to = to.concat(members.filter((m) => m.role === "sub" && (x.subs || []).includes(m.email)));
  }
  to = to.filter((m) => m.email !== who.email && m.role !== "viewer");
  if (event === "message") to = to.filter((m) => m.chat_alerts !== false); // chat switched off: still in the app, no alert
  const appUrl = (env.APP_URL || new URL(request.url).origin) + "/" + (x.link || "");
  const quietNow = (() => { const h = localHour(tz); return h >= 21 || h < 7; })();
  const bucket = Math.floor(Date.now() / (30 * 60e3));
  let queued = 0; const pushes = [];
  for (const m of to) {
    const lang = m.language === "es-MX-SON" ? "es-MX-SON" : "en";
    const lines = T[lang][event](Object.assign({}, x, { date: fmtDate(x.rawDate, lang), count: 1 }));
    const subject = `${project.name}: ${lines[0]}`.slice(0, 140);
    const payload = { to: m.contact_email || m.email, subject, text: lines.join("\n") + "\n\n" + appUrl, html: emailHtml(lines, { url: appUrl, label: lang === "en" ? "Open in the app" : "Abrir en la app" }) };
    const hold = quietNow && m.quiet_hours !== false && !URGENT.has(event);
    const key = event === "message" ? `msg:${P}:${m.email}:${bucket}` : `${event}:${body.ref}:${m.email}:${x.rawDate || ""}:${Date.now() - (Date.now() % 60000)}`;
    let fresh = false;
    try {
      const emailOff = m.email_alerts === false && !ALWAYS.has(event);
      await db(env, "POST", "outbox", [{ project_id: P, event, recipient: m.email, channel: "email", payload, dedupe_key: key, status: emailOff ? "skipped" : "queued", error: emailOff ? "email alerts off" : null, send_after: hold ? nextMorningISO(tz) : new Date().toISOString() }], { Prefer: "return=minimal" });
      queued++; fresh = true;
    } catch (e) { /* duplicate key: already sent in this window */ }
    const pushOff = m.push_alerts === false && !ALWAYS.has(event);
    if (fresh && !hold && !pushOff && env.FILES) pushes.push({ email: m.email, msg: { title: project.name, body: lines.join(" "), url: "/" + (x.link || "") } });
  }
  if (pushes.length) waitUntil((async () => {
    for (const p of pushes) {
      const subs = await db(env, "GET", `push_subscriptions?email=eq.${encodeURIComponent(p.email)}&archived_at=is.null&select=endpoint,keys`).catch(() => []);
      for (const s of subs || []) {
        const r = await sendPush(env, s, p.msg, { urgent: URGENT.has(event) });
        if (r === "gone") await db(env, "PATCH", `push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { archived_at: new Date().toISOString() }, { Prefer: "return=minimal" }).catch(() => {});
      }
    }
  })());
  waitUntil(flushDue(env, 20));
  return json({ ok: true, queued });
}
