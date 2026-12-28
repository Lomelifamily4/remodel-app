// POST /api/people  The owner (Marc) manages everyone. A project can also let its lead add and manage subcontractors only (setting lead_manages_subs, off by default);
// the owner gets an email each time he does.
//   {action:"invite", project_id, name, email, role, language, sees_money}
//   {action:"resend", project_id, email}
//   {action:"update", project_id, email, role, sees_money}
//   {action:"remove", project_id, email}
//   {action:"change_email", project_id, email, new_email}   fix a typo before they sign in
//   {action:"company_invite", email, name, role: "owner"|"office", language}   company owners only (checked by the database)
//   {action:"company_remove", email}
//   {action:"worker_invite", email, name, phone, language}   crew portal: company owners and the office team (checked by the database)
//   {action:"worker_remove", email}
// Nothing is deleted: removing sets status "removed", which cuts access at once. Their messages and approvals stay.
// The owner row can't be changed here, and nobody can be made owner here.
import { json, bearer, caller, db, sendEmail, emailHtml, isUuid, configured, rpcAsUser, homeScreenGuide } from "../../lib/server.js";

const ROLES = ["admin", "lead", "decision", "sub", "viewer"];
const okEmail = (e) => /^[^@\s<>"(),;:]+@[^@\s<>"(),;:]+\.[a-z]{2,}$/i.test(e || "");

function svc(env) { const k = env.SUPABASE_SERVICE_KEY; const h = { apikey: k, "content-type": "application/json" }; if (/^eyJ/.test(k)) h.Authorization = `Bearer ${k}`; return h; }
async function ensureAuthUser(env, email) {
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users`, { method: "POST", headers: svc(env), body: JSON.stringify({ email, email_confirm: true }) });
  return r.ok || r.status === 422;
}

const ROLE_LABEL = {
  en: { admin: "an admin", lead: "the project lead", decision: "a decision-maker", viewer: "a viewer", sub: "a subcontractor" },
  "es-MX-SON": { admin: "administrador", lead: "encargado del proyecto", decision: "responsable", viewer: "solo para ver", sub: "subcontratista" },
};

async function sendInvite(env, project, m, inviterName, appUrl) {
  const es = m.language === "es-MX-SON";
  const first = String(m.name || "").trim().split(/\s+/)[0] || (es ? "Hola" : "there");
  const subLines = m.role === "sub" ? (es ? `Aquí verás solo tu trabajo en esta obra: fechas, horario de llegada, el cuarto y el acabado elegido. Toca En camino, Ya llegamos y Terminamos por hoy, sube fotos y habla con el equipo en tu chat.` : `You'll see only your work on this job: dates, arrival window, the room and the finish chosen. Tap On the way, Arrived and Done for today, add photos, and chat with the team.`) : null;
  const lines = es ? [
    `Hola ${first},`,
    `${inviterName} te agregó a la app de la ${project.name === "Jamison Remodel" ? "Remodelación Jamison" : project.name} como ${ROLE_LABEL["es-MX-SON"][m.role] || m.role}. ${subLines || "Aquí verás la agenda, el chat con la familia y los cambios y pagos."}`,
    `1. Toca Iniciar sesión. 2. Escribe este correo (${m.email}). 3. Escribe el código de 6 dígitos que te mandamos. No necesitas contraseña.`,
    `Agrégala a tu pantalla de inicio para recibir avisos. En iPhone: abre el enlace en Safari, toca Compartir y luego Agregar a inicio. En Android: ábrelo en Chrome, toca el menú y luego Instalar app. La guía de una página que va adjunta muestra cada paso.`,
    `Esta invitación vence en 7 días.`,
  ] : [
    `Hi ${first},`,
    `${inviterName} added you to the ${project.name} app as ${ROLE_LABEL.en[m.role] || m.role}. ${subLines || "It's where you'll see the schedule, confirm when the crew can come in, chat with the team, and approve changes and payments."}`,
    `1. Tap Sign in. 2. Enter this email address (${m.email}). 3. Type the 6-digit code we email you. No password needed.`,
    `Add it to your home screen to get alerts. On iPhone, open the link in Safari, tap Share, then Add to Home Screen. On Android, open it in Chrome, tap the menu, then Install app. The attached one-page guide shows each step.`,
    `This invite expires in 7 days.`,
  ];
  const subject = es ? `Te invitaron a la app de la ${project.name === "Jamison Remodel" ? "Remodelación Jamison" : project.name}` : `You're invited to the ${project.name} app`;
  return sendEmail(env, { to: m.email, subject, text: lines.join("\n\n") + `\n\n${appUrl}`, html: emailHtml(lines, { url: appUrl, label: es ? "Iniciar sesión" : "Sign in" }), attachments: await homeScreenGuide(env, es ? "es" : "en") });
}

// Company people: owners (all jobs, all money) and the office team (Mason Pacific jobs, no money). The database
// function decides who may do this (company owners only), so this only sends the email once it said ok.
async function companyPeople(request, env, body) {
  const token = bearer(request);
  const who = await caller(env, token, null);
  if (!who) return json({ ok: false, code: "not_granted", message: "Sign in again." }, 401);
  const email = String(body.email || "").trim().toLowerCase();
  if (!okEmail(email)) return json({ ok: false, code: "bad_email", message: "That email address doesn't look right." }, 400);
  if (body.action === "company_remove") {
    const r = await rpcAsUser(env, token, "remove_company_person", { p_email: email });
    if (r !== "ok") return json({ ok: false, code: r || "not_allowed", message: r === "cant_remove_self" ? "You can't remove yourself." : "Only company owners can do this." }, 403);
    return json({ ok: true });
  }
  const role = body.role === "owner" ? "owner" : "office";
  const language = body.language === "es-MX-SON" ? "es-MX-SON" : "en";
  const name = String(body.name || "").trim().slice(0, 80);
  const r = await rpcAsUser(env, token, "set_company_person", { p_email: email, p_name: name, p_role: role, p_language: language });
  if (r !== "ok") return json({ ok: false, code: r || "not_allowed", message: r === "cant_change_self" ? "You can't change your own role." : "Only company owners can add company people." }, 403);
  const me = (await db(env, "GET", `company_people?email=eq.${encodeURIComponent(who.email)}&select=name`))[0];
  const inviter = (me && me.name) || "Marc";
  const appUrl = env.APP_URL || new URL(request.url).origin;
  const account = await ensureAuthUser(env, email);
  const es = language === "es-MX-SON"; const first = name.split(/\s+/)[0] || (es ? "Hola" : "there");
  const what = role === "owner"
    ? (es ? "como dueño: verás todas las obras, el dinero, los totales de la empresa y los respaldos." : "as an owner: you'll see every job, the money, company totals and backups.")
    : (es ? "al equipo de oficina: verás la agenda y el trabajo de todas las obras de Mason Pacific. El dinero y los totales son solo para los dueños." : "to the office team: you'll see the schedule and daily work on every Mason Pacific job. Money and company totals stay with the owners.");
  const lines = es ? [`Hola ${first},`, `${inviter} te agregó a la app de Mason Pacific Remodeling ${what}`, `1. Toca Iniciar sesión. 2. Escribe este correo (${email}). 3. Escribe el código de 6 dígitos que te mandamos. No necesitas contraseña.`, `Agrégala a tu pantalla de inicio: en iPhone ábrela en Safari, toca Compartir y luego Agregar a inicio. La guía adjunta muestra cada paso para iPhone y Android.`]
    : [`Hi ${first},`, `${inviter} added you to the Mason Pacific Remodeling app ${what}`, `1. Tap Sign in. 2. Enter this email address (${email}). 3. Type the 6-digit code we email you. No password needed.`, `Add it to your home screen: on iPhone, open the link in Safari, tap Share, then Add to Home Screen. The attached guide shows each step for iPhone and Android.`];
  const sent = await sendEmail(env, { to: email, subject: es ? "Te invitaron a la app de Mason Pacific Remodeling" : "You're invited to the Mason Pacific Remodeling app", text: lines.join("\n\n") + `\n\n${appUrl}`, html: emailHtml(lines, { url: appUrl, label: es ? "Iniciar sesión" : "Sign in" }), attachments: await homeScreenGuide(env, es ? "es" : "en") });
  return json({ ok: true, account, emailed: sent.ok, message: sent.ok ? undefined : "Saved, but the invite email didn't send: " + sent.error });
}

// Crew portal workers: they sign in to see their shifts, clock in and out and ask for things. They're never added to a job,
// so they read nothing from it; the database function decides who may add them (company owners and the office team).
async function crewWorkers(request, env, body) {
  const token = bearer(request);
  const who = await caller(env, token, null);
  if (!who) return json({ ok: false, code: "not_granted", message: "Sign in again." }, 401);
  const email = String(body.email || "").trim().toLowerCase();
  if (!okEmail(email)) return json({ ok: false, code: "bad_email", message: "That email address doesn't look right." }, 400);
  if (body.action === "worker_remove") {
    const r = await rpcAsUser(env, token, "remove_worker", { p_email: email });
    if (r !== "ok") return json({ ok: false, code: r || "not_allowed", message: "Only company owners and the office can do this." }, 403);
    return json({ ok: true });
  }
  const language = body.language === "en" ? "en" : "es-MX-SON";
  const name = String(body.name || "").trim().slice(0, 80);
  const phone = String(body.phone || "").trim().slice(0, 30);
  const r = await rpcAsUser(env, token, "set_worker", { p_email: email, p_name: name, p_phone: phone, p_language: language });
  if (r !== "ok") return json({ ok: false, code: r || "not_allowed", message: r === "bad_name" ? "Add their name." : "Only company owners and the office can add crew." }, 403);
  if (body.resend === false) return json({ ok: true });
  const me = (await db(env, "GET", `company_people?email=eq.${encodeURIComponent(who.email)}&select=name`))[0];
  const inviter = (me && me.name) || "Marc";
  const appUrl = env.APP_URL || new URL(request.url).origin;
  const account = await ensureAuthUser(env, email);
  const es = language === "es-MX-SON"; const first = name.split(/\s+/)[0] || (es ? "Hola" : "there");
  const lines = es
    ? [`Hola ${first},`, `${inviter} te agregó al equipo de Mason Pacific. En la app verás tus turnos, la dirección de la obra y el plan del día. Ahí registras tu entrada y tu salida, tomas turnos abiertos y pides lo que necesites.`,
       `1. Toca Iniciar sesión. 2. Escribe este correo (${email}). 3. Escribe el código de 6 dígitos que te mandamos. No necesitas contraseña.`,
       `La app guarda dónde estás solo cuando tocas Registrar entrada o Registrar salida. Agrégala a tu pantalla de inicio: en iPhone ábrela en Safari, toca Compartir y luego Agregar a inicio. La guía adjunta muestra cada paso.`]
    : [`Hi ${first},`, `${inviter} added you to the Mason Pacific crew. In the app you'll see your shifts, the job address and the day's plan. You clock in and out there, take open shifts and ask for what you need.`,
       `1. Tap Sign in. 2. Enter this email address (${email}). 3. Type the 6-digit code we email you. No password needed.`,
       `The app saves where you are only when you tap Clock in or Clock out. Add it to your home screen: on iPhone, open the link in Safari, tap Share, then Add to Home Screen. The attached guide shows each step.`];
  const sent = await sendEmail(env, { to: email, subject: es ? "Te agregaron al equipo de Mason Pacific" : "You're on the Mason Pacific crew app", text: lines.join("\n\n") + `\n\n${appUrl}`, html: emailHtml(lines, { url: appUrl, label: es ? "Iniciar sesión" : "Sign in" }), attachments: await homeScreenGuide(env, es ? "es" : "en") });
  return json({ ok: true, account, emailed: sent.ok, message: sent.ok ? undefined : "Saved, but the invite email didn't send: " + sent.error });
}

export async function onRequestPost({ request, env }) {
  if (!configured(env)) return json({ ok: false, code: "not_configured", message: "The server keys aren't set up in Cloudflare yet." }, 503);
  let body; try { body = await request.json(); } catch (e) { body = {}; }
  if (body.action === "worker_invite" || body.action === "worker_remove") {
    try { return await crewWorkers(request, env, body); } catch (e) { return json({ ok: false, code: "error", message: String(e.message || e).slice(0, 300) }, 500); }
  }
  if (body.action === "company_invite" || body.action === "company_remove") {
    try { return await companyPeople(request, env, body); } catch (e) { return json({ ok: false, code: "error", message: String(e.message || e).slice(0, 300) }, 500); }
  }
  if (!isUuid(body.project_id)) return json({ ok: false, code: "bad_request" }, 400);
  const who = await caller(env, bearer(request), body.project_id);
  if (!who) return json({ ok: false, code: "not_granted", message: "Sign in again." }, 401);
  const P = body.project_id;
  // Only the owner adds or changes people. A project can let its lead add subcontractors (setting lead_manages_subs); off by default.
  const settings = ((await db(env, "GET", `projects?id=eq.${P}&select=settings`))[0] || {}).settings || {};
  const isLead = who.role === "lead" && settings.lead_manages_subs === true;
  if (who.role !== "owner" && !isLead) return json({ ok: false, code: "owner_only", message: "Only the owner adds or changes people." }, 403);
  const email = String(body.email || "").trim().toLowerCase();
  if (!okEmail(email)) return json({ ok: false, code: "bad_email", message: "That email address doesn't look right." }, 400);
  const project = (await db(env, "GET", `projects?id=eq.${P}&select=id,name`))[0];
  const existing = (await db(env, "GET", `members?project_id=eq.${P}&email=eq.${encodeURIComponent(email)}&select=*`))[0];
  if (existing && existing.role === "owner") return json({ ok: false, code: "owner_locked", message: "The owner can't be changed here." }, 400);
  // The project lead can only add and manage subcontractors.
  if (isLead) {
    const newRole = body.action === "invite" ? String(body.role || "") : existing ? existing.role : "";
    if ((existing && existing.role !== "sub") || newRole !== "sub" || (body.action === "update" && body.role && body.role !== "sub")) return json({ ok: false, code: "lead_subs_only", message: "As project lead you can add subcontractors only. Ask Marc for anyone else." }, 403);
  }
  const me = (await db(env, "GET", `members?project_id=eq.${P}&email=eq.${encodeURIComponent(who.email)}&select=name`))[0];
  const meCo = me && me.name ? null : (await db(env, "GET", `company_people?email=eq.${encodeURIComponent(who.email)}&select=name`).catch(() => []))[0];
  const inviter = (me && me.name) || (meCo && meCo.name) || "Marc";
  const appUrl = env.APP_URL || new URL(request.url).origin;
  const filt = `members?project_id=eq.${P}&email=eq.${encodeURIComponent(email)}`;

  const tellOwner = async (what) => {
    if (!isLead) return;
    try {
      const owners = await db(env, "GET", `members?project_id=eq.${P}&role=eq.owner&status=neq.removed&select=email`);
      const line = `${inviter} ${what} ${body.name || (existing && existing.name) || email} (${email}) as a subcontractor on ${project.name}. They can only see the work they're linked to. You can remove them any time in Settings, then People.`;
      for (const o of owners || []) await sendEmail(env, { to: o.email, subject: `${inviter} ${what} a subcontractor`, text: line, html: emailHtml([line], { url: appUrl + "/#people", label: "Open People" }) });
    } catch (e) {}
  };
  try {
    if (body.action === "invite") {
      const role = String(body.role || "decision");
      if (!ROLES.includes(role)) return json({ ok: false, code: "bad_role", message: "Pick a role." }, 400);
      const language = body.language === "es-MX-SON" ? "es-MX-SON" : "en";
      const row = { name: String(body.name || "").trim().slice(0, 80), role, language, sees_money: role !== "sub" && body.sees_money !== false, status: "invited", invited_by: who.email,
        invited_at: new Date().toISOString(), invite_expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), removed_at: null };
      if (existing) await db(env, "PATCH", filt, row, { Prefer: "return=minimal" });
      else await db(env, "POST", "members", [Object.assign({ project_id: P, email }, row)], { Prefer: "return=minimal" });
      const account = await ensureAuthUser(env, email);
      const sent = await sendInvite(env, project, Object.assign({ email }, row), inviter, appUrl);
      await tellOwner("added");
      return json({ ok: true, account, emailed: sent.ok, message: sent.ok ? undefined : "Saved, but the invite email didn't send: " + sent.error });
    }
    if (!existing) return json({ ok: false, code: "not_found", message: "That person isn't on this project." }, 404);
    if (body.action === "resend") {
      if (existing.status === "active") return json({ ok: true, already_active: true });
      await db(env, "PATCH", filt, { status: "invited", invite_expires_at: new Date(Date.now() + 7 * 864e5).toISOString() }, { Prefer: "return=minimal" });
      await ensureAuthUser(env, email);
      const sent = await sendInvite(env, project, existing, inviter, appUrl);
      return json({ ok: sent.ok, message: sent.ok ? undefined : sent.error });
    }
    if (body.action === "change_email") {
      // Fix a typo in an invite. Only before they've signed in; the old entry's history stays in the audit log.
      if (existing.status === "active") return json({ ok: false, code: "active", message: "They've already signed in, so their email can't be changed here." }, 400);
      const ne = String(body.new_email || "").trim().toLowerCase();
      if (!okEmail(ne)) return json({ ok: false, code: "bad_email", message: "That email address doesn't look right." }, 400);
      const clash = (await db(env, "GET", `members?project_id=eq.${P}&email=eq.${encodeURIComponent(ne)}&select=email`))[0];
      if (clash) return json({ ok: false, code: "exists", message: "That email is already on the list." }, 400);
      const row = { email: ne, status: "invited", removed_at: null, invited_at: new Date().toISOString(), invite_expires_at: new Date(Date.now() + 7 * 864e5).toISOString() };
      await db(env, "PATCH", filt, row, { Prefer: "return=minimal" });
      const account = await ensureAuthUser(env, ne);
      const sent = await sendInvite(env, project, Object.assign({}, existing, row), inviter, appUrl);
      return json({ ok: true, account, emailed: sent.ok, message: sent.ok ? undefined : "Saved, but the invite email didn't send: " + sent.error });
    }
    if (body.action === "update") {
      const role = String(body.role || existing.role);
      if (!ROLES.includes(role)) return json({ ok: false, code: "bad_role" }, 400);
      await db(env, "PATCH", filt, { role, sees_money: role !== "sub" && body.sees_money !== false }, { Prefer: "return=minimal" });
      return json({ ok: true });
    }
    if (body.action === "remove") {
      if (email === who.email) return json({ ok: false, code: "self", message: "You can't remove yourself." }, 400);
      await db(env, "PATCH", filt, { status: "removed", removed_at: new Date().toISOString() }, { Prefer: "return=minimal" });
      await tellOwner("removed");
      return json({ ok: true });
    }
    return json({ ok: false, code: "bad_action" }, 400);
  } catch (e) {
    return json({ ok: false, code: "error", message: String(e.message || e).slice(0, 300) }, 500);
  }
}
