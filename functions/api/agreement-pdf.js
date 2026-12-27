// POST /api/agreement-pdf {agreement_id, email?}
// Makes the agreement's PDF from its locked content (so every copy is identical). Only people who can see the agreement get it.
// With email: true and a complete agreement, it emails the PDF to the family and the team.
import { json, bearer, db, asUser, isUuid, configured, sendEmail, emailHtml, rpcAsUser, escHtml, photoForPdf } from "../../lib/server.js";
import { PDFDocument, StandardFonts, rgb } from "../../lib/vendor/pdf-lib.esm.min.js";
import { buildContractPdf } from "../../lib/contract-pdf.js";
import { buildFinalBillPdf } from "../../lib/final-bill-pdf.js";
import { buildChangeOrderPdf } from "../../lib/change-order-pdf.js";

const INK = rgb(0.098, 0.169, 0.22), MUTED = rgb(0.30, 0.37, 0.42), LINE = rgb(0.87, 0.84, 0.78);
// Standard PDF fonts only know Western characters: swap the few we use and drop anything else.
const clean = (s) => String(s == null ? "" : s).replace(/[✓✔]/g, "+").replace(/[−–]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ—·•€]/g, "");
const money = (c) => (c < 0 ? "-" : "") + "$" + (Math.abs(Number(c || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (t) => (t ? new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const day = (d) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
function b64(bytes) { let s = ""; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }

export async function buildPdf(env, a, sigs, project, owners) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Agreement A-${a.number}: ${clean(a.title)}`); doc.setProducer("Remodel app"); doc.setCreationDate(new Date(a.completed_at || a.sent_at || a.created_at));
  const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 612, H = 792, M = 54, CW = W - 2 * M;
  let page = doc.addPage([W, H]), y = H - M;
  const need = (h) => { if (y - h < M + 30) { page = doc.addPage([W, H]); y = H - M; } };
  const wrap = (text, font, size, width) => {
    const out = [];
    for (const para of clean(text).split("\n")) {
      let line = "";
      for (const w of para.split(/\s+/)) { const t2 = line ? line + " " + w : w; if (font.widthOfTextAtSize(t2, size) > width && line) { out.push(line); line = w; } else line = t2; }
      out.push(line);
    }
    return out;
  };
  const text = (s, { size = 10.5, font = f, color = INK, x = M, width = CW, gap = 3 } = {}) => {
    for (const ln of wrap(s, font, size, width)) { need(size + gap); page.drawText(ln, { x, y: y - size, size, font, color }); y -= size + gap; }
  };
  const rule = () => { need(10); page.drawLine({ start: { x: M, y: y - 4 }, end: { x: W - M, y: y - 4 }, thickness: 0.8, color: LINE }); y -= 12; };
  const row = (k, v) => { need(16); page.drawText(clean(k), { x: M, y: y - 10.5, size: 10.5, font: f, color: MUTED }); const vv = clean(v); page.drawText(vv, { x: W - M - fb.widthOfTextAtSize(vv, 10.5), y: y - 10.5, size: 10.5, font: fb, color: INK }); y -= 17; };
  const st = project.settings || {}, b = a.body || {};
  // The job's own contractor details; failing that, the company's contract details (Mason Pacific jobs).
  let c = st.contractor || {};
  if (!c.address && !c.license && !project.is_pilot) { try { const cs = ((await db(env, "GET", "company_settings?key=eq.contract&select=value")) || [])[0]; const v = (cs && cs.value) || {}; if (v.legal_name) c = { name: v.legal_name, address: v.address, license: v.license, phone: v.phone }; } catch (e) {} }

  // Header
  text((st.contractor || {}).name ? (project.branding || {}).business || c.name : c.name || (project.branding || {}).business || "Contractor", { size: 15, font: fb });
  text([c.address || "[Business address]", c.license ? "License #" + c.license : "CSLB License #[number]", c.phone].filter(Boolean).join(" · "), { size: 9, color: MUTED });
  y -= 4; text(`${b.final_bill ? "FINAL BILL" : a.level === 2 ? "SIGNED AGREEMENT" : "RECORDED AGREEMENT"} A-${a.number}${b.change_number ? " · CHANGE ORDER #" + b.change_number : ""}`, { size: 10, font: fb, color: MUTED });
  rule();
  text(`Owner: ${owners.join(" and ") || "[Owner]"}`, { size: 10 });
  text(`Project: ${project.name}${st.address ? " · " + st.address : ""}`, { size: 10 });
  y -= 6;
  text(a.title, { size: 17, font: fb, gap: 5 });
  text(a.summary, { size: 11, gap: 4 });
  for (const u of b.links || []) if (/^https:\/\//.test(u)) text("Product: " + u, { size: 8.5, color: MUTED });
  y -= 6;
  if ((b.includes || []).length) { text("Included", { font: fb, size: 11 }); for (const x of b.includes) text("+ " + x, { size: 10.5, x: M + 8, width: CW - 8 }); y -= 4; }
  if ((b.excludes || []).length) { text("Not included", { font: fb, size: 11 }); for (const x of b.excludes) text("- " + x, { size: 10.5, x: M + 8, width: CW - 8 }); y -= 4; }
  if (a.level === 2 || a.amount_cents || a.days_impact) {
    rule(); text("Price and schedule", { font: fb, size: 11 }); y -= 2;
    if (b.estimate) {
      row("Estimated total (base work)", money(a.amount_cents));
      if (b.est_days) row("Estimated working days", "about " + b.est_days);
    } else {
    row(a.amount_cents < 0 ? "Amount taken off by this change (credit)" : "Amount added by this change", money(a.amount_cents));
    if (b.new_total_cents) row("New contract total", money(b.new_total_cents));
    }
    if (b.estimate) row("Billing", b.payment_effect || "For work done");
    else {
    row("Effect on progress payments", b.payment_effect || "None");
    row("Effect on completion date", a.days_impact ? `${a.days_impact > 0 ? "+" : ""}${a.days_impact} days` : "None");
    }
    if (a.valid_until) row("Price valid until", day(a.valid_until));
  }
  if (a.level === 2 && a.kind === "change_order") {
    rule(); text("Note about extra work and change orders", { font: fb, size: 10 });
    text(st.change_order_notice || "Extra work and change orders become part of the contract once the order is prepared in writing and signed by the parties before the work covered by it begins. [Final wording to be reviewed by the contractor's attorney.]", { size: 9, color: MUTED });
  }
  if (b.final_bill) { rule(); row("Total for this phase", money(b.final_bill.total_cents)); row("Paid so far", money(b.final_bill.paid_cents)); row("Balance due", money(b.final_bill.balance_cents)); }
  if (a.level === 1) { y -= 4; text(b.final_bill ? "Billed at the contract prices for the work actually done. Confirming it records that the owner received this bill; it does not change the contract." : "This is a recorded agreement. It does not change the contract price, schedule or scope.", { size: 9, color: MUTED }); }

  // Signatures
  rule(); text("Signatures", { font: fb, size: 11 }); y -= 4;
  for (const s of sigs) {
    need(70);
    if (s.signature_attachment_id) {
      try {
        const att = (await db(env, "GET", `attachments?id=eq.${s.signature_attachment_id}&select=storage_key,mime`))[0];
        const obj = att && (await env.FILES.get(att.storage_key));
        if (obj) { const bytes = new Uint8Array(await obj.arrayBuffer()); const img = /png/.test(att.mime) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes); const sc = Math.min(160 / img.width, 44 / img.height); page.drawImage(img, { x: M, y: y - 46, width: img.width * sc, height: img.height * sc }); }
      } catch (e) {}
    } else if (s.method === "confirm") page.drawText("Confirmed", { x: M, y: y - 30, size: 13, font: fb, color: INK });
    else if (s.method === "paper") page.drawText("Signed on paper", { x: M, y: y - 30, size: 13, font: fb, color: INK });
    page.drawLine({ start: { x: M, y: y - 50 }, end: { x: M + 240, y: y - 50 }, thickness: 0.6, color: INK });
    page.drawText(clean(`${s.name} · ${s.party === "contractor" ? "Contractor" : "Owner"} · ${s.method === "signature" ? "signed" : s.method === "paper" ? "signed on paper" : "confirmed"} ${when(s.created_at)}`), { x: M, y: y - 62, size: 9, font: f, color: MUTED });
    y -= 74;
  }
  if (!sigs.length) text("Not signed yet.", { size: 10, color: MUTED });

  // Signing record on every page
  const rec = clean(`Signed electronically in the remodel app. Sent ${when(a.sent_at)}${a.completed_at ? " · completed " + when(a.completed_at) : ""} · status ${a.status} · record ${String(a.content_hash || "").slice(0, 16)}`);
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`${rec} · page ${i + 1} of ${pages.length}`, { x: M, y: 30, size: 7, font: f, color: MUTED }));
  // Mason Pacific logo, small, bottom-right of every page (the app it was made in). The contractor named above is unchanged.
  try {
    const r = env.ASSETS ? await env.ASSETS.fetch(new Request("https://assets.local/brand/mp-logo-pdf.png")) : null;
    if (r && r.ok) { const img = await doc.embedPng(new Uint8Array(await r.arrayBuffer())); const w = 46, h = (img.height / img.width) * w;
      pages.forEach((p) => p.drawImage(img, { x: W - M - w, y: 40, width: w, height: h })); }
  } catch (e) {}
  return await doc.save();
}

// The final bill on letterhead (company contract details; the latest signed contract as the reference).
async function finalBillPdf(env, a, sigs, project, members) {
  const cs = ((await db(env, "GET", "company_settings?key=eq.contract&select=value")) || [])[0];
  const co = (cs && cs.value) || {};
  const fam = members.filter((m) => m.role === "decision");
  const ct = ((await db(env, "GET", `agreements?project_id=eq.${a.project_id}&kind=eq.contract&status=eq.complete&select=number,signed_on,completed_at&order=number.desc&limit=1`)) || [])[0];
  const contractRef = ct ? `A-${ct.number}, signed ${new Date((ct.signed_on ? ct.signed_on + "T12:00:00Z" : ct.completed_at)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: ct.signed_on ? "UTC" : "America/Los_Angeles" })}` : "";
  let logoPng = null;
  try { const r = env.ASSETS ? await env.ASSETS.fetch(new Request("https://assets.local/brand/mp-logo-pdf.png")) : null; if (r && r.ok) logoPng = new Uint8Array(await r.arrayBuffer()); } catch (e) {}
  // Copies of the receipts billed at cost (2026-12-26): photos from storage, this job's only, JPEG/PNG, up to 40.
  const fbx = (a.body || {}).final_bill || {}, receiptPhotos = {};
  if (fbx.attach_receipts !== false && Array.isArray(fbx.receipts)) {
    // All at once (not one by one), each made PDF-sized, so a bill with many receipts builds in seconds.
    await Promise.all(fbx.receipts.slice(0, 40).filter((r) => isUuid(r.attachment_id)).map(async (r) => {
      try { const att = (await db(env, "GET", `attachments?id=eq.${r.attachment_id}&project_id=eq.${a.project_id}&select=storage_key,mime`))[0]; const obj = att && (await env.FILES.get(att.storage_key));
        if (!obj || !/^image\//.test(att.mime || "")) return;
        const ph = await photoForPdf(env, new Uint8Array(await obj.arrayBuffer()), att.mime); if (ph) receiptPhotos[r.attachment_id] = ph; } catch (e) {}
    }));
  }
  return buildFinalBillPdf(a, { co, owners: fam.map((m) => m.name || m.email), ownerEmail: (fam[0] || {}).email || "", address: project.address || (project.settings || {}).address || "", jobTitle: (a.body.final_bill || {}).job_title || "", contractRef, logoPng, sigs, receiptPhotos });
}

// The full California contract: signature images from storage, consents, any cancellation, the MP logo.
async function contractPdf(env, a, sigs) {
  const withImg = [];
  for (const s of sigs) {
    let image = null;
    if (s.signature_attachment_id && env.FILES) {
      try { const att = (await db(env, "GET", `attachments?id=eq.${s.signature_attachment_id}&select=storage_key`))[0]; const obj = att && (await env.FILES.get(att.storage_key)); if (obj) image = new Uint8Array(await obj.arrayBuffer()); } catch (e) {}
    }
    withImg.push({ ...s, image });
  }
  const consents = (await db(env, "GET", `esign_consents?project_id=eq.${a.project_id}&select=email,created_at&order=created_at`)) || [];
  const signers = new Set(sigs.map((s) => s.email));
  const cancellation = a.cancelled_at ? ((await db(env, "GET", `contract_cancellations?agreement_id=eq.${a.id}&select=*`)) || [])[0] : null;
  let logoPng = null;
  try { const r = env.ASSETS ? await env.ASSETS.fetch(new Request("https://assets.local/brand/mp-logo-pdf.png")) : null; if (r && r.ok) logoPng = new Uint8Array(await r.arrayBuffer()); } catch (e) {}
  // Contract pictures: only this job's own files, read from storage.
  const photos = [];
  for (const ph of (a.body.contract.photos || []).slice(0, 6)) {
    if (!isUuid(ph.attachment_id) || !env.FILES) continue;
    try { const att = (await db(env, "GET", `attachments?id=eq.${ph.attachment_id}&project_id=eq.${a.project_id}&select=storage_key,mime`))[0]; const obj = att && (await env.FILES.get(att.storage_key));
      if (obj && /jpe?g|png/.test(att.mime || "")) photos.push({ bytes: new Uint8Array(await obj.arrayBuffer()), mime: att.mime, caption: ph.caption, concept: ph.concept }); } catch (e) {}
  }
  if ((a.body || {}).change_order) return buildChangeOrderPdf(a, withImg, { logoPng, photos });
  return buildContractPdf(a, withImg, { logoPng, consents: consents.filter((c) => signers.has(c.email)), cancellation, photos });
}

export async function onRequestPost({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  let body; try { body = await request.json(); } catch (e) { body = {}; }
  const token = bearer(request);
  // Preview a final bill before it's sent: built from what the app would send, stored nowhere; full money only.
  if (body.preview_final_bill && isUuid(body.project_id)) {
    const ok = await rpcAsUser(env, token, "full_money", { p: body.project_id }).catch(() => false);
    if (ok !== true) return json({ ok: false, code: "not_allowed" }, 403);
    const fb = body.preview_final_bill || {};
    const project = (await db(env, "GET", `projects?id=eq.${body.project_id}&select=name,branding,settings,is_pilot,address`))[0] || {};
    const members = (await db(env, "GET", `members?project_id=eq.${body.project_id}&status=eq.active&select=email,name,role,sees_money`)) || [];
    const a = { project_id: body.project_id, number: Number(body.number) || 0, title: String(fb.name || "Final bill").slice(0, 120), status: "draft", sent_at: new Date().toISOString(),
      body: { final_bill: { name: String(fb.name || "").slice(0, 80), job_title: String(fb.job_title || "").slice(0, 120), from: fb.from || null, to: fb.to || null,
        items: (Array.isArray(fb.items) ? fb.items : []).slice(0, 60).map((it) => ({ title: String(it.title || "").slice(0, 120), qty_txt: String(it.qty_txt || "").slice(0, 40), price_txt: String(it.price_txt || "").slice(0, 60), ...(it.note ? { note: String(it.note).slice(0, 400) } : {}), amount_cents: Math.round(Number(it.amount_cents) || 0) })),
        total_cents: Math.round(Number(fb.total_cents) || 0), paid_cents: Math.round(Number(fb.paid_cents) || 0), balance_cents: Math.round(Number(fb.balance_cents) || 0),
        receipts: (Array.isArray(fb.receipts) ? fb.receipts : []).slice(0, 80).map((r) => ({ vendor: String(r.vendor || "").slice(0, 80), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date || "") ? r.date : "", cents: Math.round(Number(r.cents) || 0), attachment_id: isUuid(r.attachment_id) ? r.attachment_id : null })),
        attach_receipts: fb.attach_receipts !== false } } };
    const pdf = await finalBillPdf(env, a, [], project, members);
    return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="Final-bill-preview.pdf"', "cache-control": "no-store" } });
  }
  if (!isUuid(body.agreement_id)) return json({ ok: false, code: "bad_request" }, 400);
  // Read through the person's own access: if they can't see it, they can't get it.
  const seen = await asUser(env, token, "GET", `agreements?id=eq.${body.agreement_id}&select=*`);
  const a = Array.isArray(seen) && seen[0];
  if (!a) return json({ ok: false, code: "not_found" }, 404);
  const isContract = a.kind === "contract" && a.body && a.body.contract;
  // A draft is only ever a preview of a full contract, for the team (the database only shows drafts to the team).
  if (a.status === "draft" && !isContract) return json({ ok: false, code: "not_sent" }, 409);
  const sigs = (await db(env, "GET", `agreement_signatures?agreement_id=eq.${a.id}&order=created_at&select=*`)) || [];
  const project = (await db(env, "GET", `projects?id=eq.${a.project_id}&select=name,branding,settings,is_pilot,address`))[0] || {};
  const members = (await db(env, "GET", `members?project_id=eq.${a.project_id}&status=eq.active&select=email,name,role,sees_money`)) || [];
  const owners = members.filter((m) => m.role === "decision").map((m) => m.name || m.email);
  const isFinal = !!((a.body || {}).final_bill) && !project.is_pilot;
  const pdf = isContract ? await contractPdf(env, a, sigs) : isFinal ? await finalBillPdf(env, a, sigs, project, members) : await buildPdf(env, a, sigs, project, owners);
  const fname = (a.body || {}).final_bill ? `Final-bill-A-${a.number}.pdf` : (a.body || {}).change_order ? `Change-order-A-${a.number}.pdf` : isContract ? `Contract-A-${a.number}${a.cancelled_at ? "-cancelled" : ""}.pdf` : `Agreement-A-${a.number}.pdf`;
  if (body.email === "final_bill") {
    // Right after the team sends a final bill: the family's email with the bill attached and how to pay (Zelle for now).
    const fb = (a.body || {}).final_bill;
    if (!fb || a.status === "draft" || !a.sent_at || Date.now() - new Date(a.sent_at).getTime() > 15 * 60 * 1000) return json({ ok: false, code: "not_sent" }, 409);
    const full = await rpcAsUser(env, token, "full_money", { p: a.project_id }).catch(() => false);
    if (full !== true) return json({ ok: false, code: "not_allowed" }, 403);
    const cs = ((await db(env, "GET", "company_settings?key=eq.contract&select=value")) || [])[0], co = (cs && cs.value) || {};
    const zelle = co.zelle || co.phone || "", venmo = String(co.venmo || "").replace(/^@/, "");
    const memo = `${project.name || ""} ${String(fb.name || "").replace(/:.*$/, "")}`.trim();
    const base = String(env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
    const m$ = (c) => "$" + (Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fam = members.filter((m) => m.role === "decision" && m.sees_money !== false);
    let sent = 0;
    for (const m of fam) {
      const first = String(m.name || "").split(/\s+/)[0];
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0B1F3A">
        <p style="font-size:20px;font-weight:700;margin:0 0 8px">${escHtml(fb.name || "Your phase")} is done</p>
        <p style="margin:0 0 14px;color:#46586B">${first ? "Hi " + escHtml(first) + ", here" : "Here"}'s your final bill for ${escHtml(project.name || "the job")}: the work done at the contract prices. The bill is attached.</p>
        <div style="background:#F4F6F8;border-left:3px solid #C9A24B;border-radius:6px;padding:12px 14px;margin:0 0 14px"><div style="font-size:13px;color:#46586B">Balance due</div><div style="font-size:28px;font-weight:700">${m$(fb.balance_cents)}</div></div>
        <div style="border:1px solid #D9DFE5;border-radius:10px;padding:12px 14px;margin:0 0 16px"><b>Pay with Zelle</b> (suggested)${zelle ? `<br>Send to <b>${escHtml(zelle)}</b>` : ""}<br>${escHtml(co.legal_name || "")}<br><span style="color:#46586B">Memo: ${escHtml(memo)}</span></div>
        ${venmo ? `<a href="${escHtml(`https://venmo.com/${encodeURIComponent(venmo)}?txn=pay&amount=${(Number(fb.balance_cents || 0) / 100).toFixed(2)}&note=${encodeURIComponent(memo)}`)}" style="display:block;text-align:center;border:1px solid #0B1F3A;color:#0B1F3A;border-radius:12px;padding:12px;font-weight:700;text-decoration:none;margin:0 0 10px">Or pay with Venmo (@${escHtml(venmo)})</a>` : ""}
        <a href="${escHtml(base)}/#pay" style="display:block;text-align:center;background:#0B1F3A;color:#fff;border-radius:12px;padding:14px;font-weight:700;text-decoration:none">I sent it</a>
        <p style="font-size:13px;color:#46586B;text-align:center;margin:8px 0 0">Opens the app so we can confirm it. You'll get a receipt and a lien release once it's received.</p></div>`;
      const text = `${fb.name || "Your phase"} is done. Balance due: ${m$(fb.balance_cents)}. Pay with Zelle${zelle ? " to " + zelle : ""} (${co.legal_name || ""}), memo: ${memo}.${venmo ? " Or Venmo @" + venmo + "." : ""} Then tap I sent it: ${base}/#pay`;
      const r = await sendEmail(env, { to: m.email, subject: `Your ${fb.name || "final"} bill: ${m$(fb.balance_cents)} due`, text, html, attachments: [{ filename: fname, content: b64(pdf) }] });
      if (r.ok) sent++;
    }
    return json({ ok: true, emailed: sent });
  }
  if (body.email === "cancel") {
    // Sent once, right after a cancellation: to the family and the team, with the cancelled copy.
    if (!isContract || !a.cancelled_at || Date.now() - new Date(a.cancelled_at).getTime() > 15 * 60 * 1000) return json({ ok: false, code: "not_cancelled" }, 409);
    const x = (await db(env, "GET", `contract_cancellations?agreement_id=eq.${a.id}&select=*`))[0] || {};
    const to = members.filter((m) => ["owner", "admin", "lead"].includes(m.role) || (m.role === "decision" && m.sees_money));
    const line = `Contract A-${a.number} (${a.body.contract.title || a.title}) was cancelled (notice received by ${x.method}) on ${new Date(a.cancelled_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" })}.`;
    const refund = "Any payment made under this contract is returned within 10 days.";
    let sent = 0;
    for (const m of to) { const r = await sendEmail(env, { to: m.email, subject: `Contract cancelled: ${a.body.contract.title || a.title}`, text: `${line} ${refund}`, html: emailHtml([line, refund, "The cancelled copy is attached and kept in the app."]), attachments: [{ filename: fname, content: b64(pdf) }] }); if (r.ok) sent++; }
    return json({ ok: true, emailed: sent });
  }
  if (body.email) {
    if (a.status !== "complete") return json({ ok: false, code: "not_complete" }, 409);
    if (Date.now() - new Date(a.completed_at).getTime() > 15 * 60 * 1000) return json({ ok: false, code: "already_sent" }, 409); // emailed once, right when it completes
    const to = members.filter((m) => ["owner", "admin", "lead"].includes(m.role) || (m.role === "decision" && (a.audience !== "money" || m.sees_money)));
    const att = [{ filename: fname, content: b64(pdf) }];
    let sent = 0;
    for (const m of to) {
      const msg = isContract
        ? [`Your ${a.body.change_order ? "change order" : "contract"} (${a.body.contract.title || a.title}) is signed by everyone. Your signed copy is attached and saved in the app's Binder.`]
        : [`Agreement A-${a.number} (${a.title}) is complete.`, "The PDF is attached and saved in the app under Agreements."];
      const r = await sendEmail(env, { to: m.email, subject: isContract ? `Signed ${a.body.change_order ? "change order" : "contract"}: ${a.body.contract.title || a.title}` : `Agreement A-${a.number}: ${a.title}`, text: msg.join(" "), html: emailHtml(msg), attachments: att });
      if (r.ok) sent++;
    }
    return json({ ok: true, emailed: sent });
  }
  return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${fname}"`, "cache-control": "private, no-store" } });
}
