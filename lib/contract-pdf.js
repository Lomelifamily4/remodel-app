// California home improvement contract PDF, made from a contract agreement's locked content (agreement.body.contract).
// Same layout and wording as tools/contract/build_contract.py (checked against CSLB's 2025 sample contract,
// B&P Code 7159 and Civil Code 1689.5–1689.14). Signatures are stamped where they belong; a signing record is the last page.
import { PDFDocument, StandardFonts, rgb, degrees } from "./vendor/pdf-lib.esm.min.js";

const NAVY = rgb(0.043, 0.122, 0.227), INK = rgb(0.1, 0.1, 0.1), INK2 = rgb(0.275, 0.345, 0.42), LINE = rgb(0.725, 0.765, 0.804), SOFT = rgb(0.957, 0.965, 0.973), ORANGE = rgb(0.91, 0.38, 0.1);
export const clean = (s) => String(s == null ? "" : s).replace(/[✓✔]/g, "+").replace(/[−–]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ—·•€]/g, "");
export const money = (c) => (c < 0 ? "-" : "") + "$" + (Math.abs(Number(c || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const longDay = (d) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const when = (t) => (t ? new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }) : "");
const laDay = (t) => (t ? new Date(t).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" }) : "");
const initials = (name) => clean(name).split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join("").slice(0, 4);
const UNIT = { day: ["day", "days"], load: ["load", "loads"], hour: ["hour", "hours"], sqft: ["sq ft", "sq ft"], each: ["each", "each"] };

export function lineTotal(l) {
  if (l.unit === "at_cost" || l.unit === "included") return 0;
  if (l.unit === "lump") return Number(l.price_cents || 0);
  return Math.round(Number(l.price_cents || 0) * Number(l.est_qty == null ? 1 : l.est_qty));
}

// The fixed statutory wording.
export const MECH_LIEN = [
  "Anyone who helps improve your property, but who is not paid, may record what is called a mechanics lien on your property. A mechanics lien is a claim, like a mortgage or home equity loan, made against your property and recorded with the county recorder.",
  "Even if you pay your contractor in full, unpaid subcontractors, suppliers, and laborers who helped to improve your property may record mechanics liens and sue you in court to foreclose the lien. If a court finds the lien is valid, you could be forced to pay twice or have a court officer sell your home to pay the lien. Liens can also affect your credit.",
  "To preserve their right to record a lien, each subcontractor and material supplier must provide you with a document called a 'Preliminary Notice.' This notice is not a lien. The purpose of the notice is to let you know that the person who sends you the notice has the right to record a lien on your property if he or she is not paid.",
  "**BE CAREFUL.** The Preliminary Notice can be sent up to 20 days after the subcontractor starts work or the supplier provides material. This can be a big problem if you pay your contractor before you have received the Preliminary Notices.",
  "You will not get Preliminary Notices from your prime contractor or from laborers who work on your project. The law assumes that you already know they are improving your property.",
  "**PROTECT YOURSELF FROM LIENS.** You can protect yourself from liens by getting a list from your contractor of all the subcontractors and material suppliers that work on your project. Find out from your contractor when these subcontractors started work and when these suppliers delivered goods or materials. Then wait 20 days, paying attention to the Preliminary Notices you receive.",
  "**PAY WITH JOINT CHECKS.** One way to protect yourself is to pay with a joint check. When your contractor tells you it is time to pay for the work of a subcontractor or supplier who has provided you with a Preliminary Notice, write a joint check payable to both the contractor and the subcontractor or material supplier.",
  "For other ways to prevent liens, visit CSLB's Internet Web site at www.cslb.ca.gov or call CSLB at 800-321-CSLB (2752).",
  "**REMEMBER, IF YOU DO NOTHING, YOU RISK HAVING A LIEN PLACED ON YOUR HOME.** This can mean that you may have to pay twice, or face the forced sale of your home to pay what you owe.",
];
export const CSLB_INFO = [
  "CSLB is the state consumer protection agency that licenses and regulates construction contractors.",
  "Contact CSLB for information about the licensed contractor you are considering, including information about disclosable complaints, disciplinary actions, and civil judgments that are reported to CSLB.",
  "Use only licensed contractors. If you file a complaint against a licensed contractor within the legal deadline (usually four years), CSLB has authority to investigate the complaint. If you use an unlicensed contractor, CSLB may not be able to help you resolve your complaint. Your only remedy may be in civil court, and you may be liable for damages arising out of any injuries to the unlicensed contractor or the unlicensed contractor's employees.",
  "For more information: Visit CSLB's Internet Web site at www.cslb.ca.gov · Call CSLB at 800-321-CSLB (2752) · Write CSLB at P.O. Box 26000, Sacramento, CA 95826.",
];

// a: the agreement row (status, number, content_hash, signed_on, cancel_by, earliest_start, cancelled_at, body.contract)
// sigs: agreement_signatures rows with .image (Uint8Array png/jpg or null) and .email/.device
// extra: { logoPng, consents: [{email, created_at}], cancellation }
export async function buildContractPdf(a, sigs, extra = {}) {
  const C = (a.body && a.body.contract) || {}, co = C.company || {}, days = C.cancel_days === 5 ? 5 : 3, word = days === 5 ? "five" : "three", nth = days === 5 ? "fifth" : "third";
  const draft = a.status === "draft", signed = a.status === "complete" && a.signed_on;
  const doc = await PDFDocument.create();
  doc.setTitle(clean(`Proposal and Home Improvement Contract: ${C.title || a.title}`)); doc.setAuthor(clean(co.legal_name || "")); doc.setProducer("Mason Pacific app");
  doc.setCreationDate(new Date(a.completed_at || a.sent_at || a.created_at || Date.now()));
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = extra.logoPng ? await doc.embedPng(extra.logoPng).catch(() => null) : null;
  const imgs = new Map();
  for (const s of sigs) if (s.image) { try { imgs.set(s.id || s.created_at, /^\x89PNG/.test(String.fromCharCode(...s.image.slice(0, 4))) ? await doc.embedPng(s.image) : await doc.embedJpg(s.image)); } catch (e) {} }

  const W = 612, H = 792, M = 54, CW = W - 2 * M, TOP = H - 76, BOT = 64;
  let page, y;
  const newPage = () => { page = doc.addPage([W, H]); y = TOP; };
  newPage();
  const need = (h) => { if (y - h < BOT) newPage(); };

  // Rich text: "**bold**" runs. Returns wrapped lines of [{t, f}] pieces.
  const runs = (s, bold) => { const out = []; String(s).split(/(\*\*[^*]+\*\*)/).forEach((p) => { if (!p) return; const b = /^\*\*/.test(p); out.push({ t: clean(b ? p.slice(2, -2) : p), f: b || bold ? FB : F }); }); return out; };
  const wrapRuns = (rs, size, width) => {
    const lines = [[]]; let w = 0;
    for (const r of rs) for (const tok of r.t.split(/(\s+)/)) {
      if (!tok) continue;
      if (/\n/.test(tok)) { lines.push([]); w = 0; continue; }
      const sp = /^\s+$/.test(tok), tw = r.f.widthOfTextAtSize(sp ? " " : tok, size);
      if (sp) { if (w > 0) { lines[lines.length - 1].push({ t: " ", f: r.f }); w += tw; } continue; }
      if (w + tw > width && w > 0) { const L = lines[lines.length - 1]; while (L.length && L[L.length - 1].t === " ") L.pop(); lines.push([]); w = 0; }
      lines[lines.length - 1].push({ t: tok, f: r.f }); w += tw;
    }
    return lines;
  };
  // Same-font pieces are drawn as one string, so spaces are real characters (copy-paste and screen readers get whole words).
  const drawLine = (L, x, yy, size, color) => { let xx = x; const segs = [];
    for (const p of L) { const last = segs[segs.length - 1]; if (last && last.f === p.f) last.t += p.t; else segs.push({ t: p.t, f: p.f }); }
    for (const p of segs) { page.drawText(p.t, { x: xx, y: yy, size, font: p.f, color }); xx += p.f.widthOfTextAtSize(p.t, size); } };
  const para = (s, o = {}) => {
    const size = o.size || 10, lead = o.lead || size * 1.34, x = M + (o.indent || 0), width = (o.width || CW) - (o.indent || 0);
    for (const L of wrapRuns(runs(s, o.bold), size, width)) { need(lead); drawLine(L, x, y - size, size, o.color || INK); y -= lead; }
    y -= o.after == null ? 4 : o.after;
  };
  const h1 = (s) => { need(40); y -= 10; para(s, { size: 12, bold: true, color: NAVY, after: 3 }); };
  const h2 = (s) => { need(34); y -= 6; para(s, { size: 10.5, bold: true, color: NAVY, after: 2 }); };
  const center = (s, size) => { need(size * 1.6); const t = clean(s); page.drawText(t, { x: (W - FB.widthOfTextAtSize(t, size)) / 2, y: y - size, size, font: FB, color: NAVY }); y -= size * 1.6; };
  // A filled-in line: label, rule, value.
  const field = (label, value, o = {}) => {
    const size = 10, lw = label ? F.widthOfTextAtSize(clean(label), size) + 6 : 0, x = M + (o.x || 0), w = o.w || 250;
    need(20); if (label) page.drawText(clean(label), { x, y: y - 12, size, font: F, color: INK });
    page.drawLine({ start: { x: x + lw, y: y - 14 }, end: { x: x + lw + w, y: y - 14 }, thickness: 0.6, color: LINE });
    if (value) page.drawText(clean(value), { x: x + lw + 3, y: y - 12, size, font: F, color: INK });
    if (!o.keep) y -= 22;
  };
  // Two-column box: shaded labels on the left.
  const box = (rows, lw = 112) => {
    const size = 9.5, lead = 12.2, pad = 5, rw = CW - lw - 2 * pad;
    for (const [k, v] of rows) {
      const kl = wrapRuns(runs(k, true), size, lw - 2 * pad), vl = wrapRuns(runs(v), size, rw), h = Math.max(kl.length, vl.length) * lead + 2 * pad;
      need(h);
      page.drawRectangle({ x: M, y: y - h, width: lw, height: h, color: SOFT });
      page.drawRectangle({ x: M, y: y - h, width: CW, height: h, borderColor: LINE, borderWidth: 0.5 });
      page.drawLine({ start: { x: M + lw, y }, end: { x: M + lw, y: y - h }, thickness: 0.5, color: LINE });
      kl.forEach((L, i) => drawLine(L, M + pad, y - pad - size - i * lead + 1, size, INK));
      vl.forEach((L, i) => drawLine(L, M + lw + pad, y - pad - size - i * lead + 1, size, INK));
      y -= h;
    }
    y -= 8;
  };
  const sigImg = (s, x, yy, maxW, maxH) => { const im = s && imgs.get(s.id || s.created_at); if (!im) return false; const sc = Math.min(maxW / im.width, maxH / im.height); page.drawImage(im, { x, y: yy, width: im.width * sc, height: im.height * sc }); return true; };
  // A signature block: stamped signature (or SIGN HERE), date, printed name.
  const sigBlock = (title, s, o = {}) => {
    need(96); h2(title);
    const lineY = y - 34;
    page.drawLine({ start: { x: M + 62, y: lineY }, end: { x: M + 300, y: lineY }, thickness: 1, color: NAVY });
    page.drawText("Signature:", { x: M, y: lineY + 3, size: 10, font: FB, color: INK });
    if (s) { if (!sigImg(s, M + 66, lineY + 2, 200, 30)) page.drawText(clean(s.method === "paper" ? "Signed on paper" : "Signed electronically"), { x: M + 66, y: lineY + 4, size: 11, font: FB, color: INK }); }
    else page.drawText("SIGN HERE", { x: M + 64, y: lineY + 24, size: 7, font: FB, color: ORANGE });
    page.drawText("Date:", { x: M + 330, y: lineY + 3, size: 10, font: F, color: INK });
    page.drawLine({ start: { x: M + 360, y: lineY }, end: { x: M + 480, y: lineY }, thickness: 0.6, color: LINE });
    if (s) page.drawText(laDay(s.created_at), { x: M + 363, y: lineY + 3, size: 10, font: F, color: INK });
    y = lineY - 8;
    field("Printed name:", s ? s.name : o.name || "");
    if (o.title !== undefined) field("Title:", o.title, { w: 160 });
  };

  const lines = (C.lines || []).filter((l) => (l.section || "base") === "base");
  const est = C.est_total_cents != null ? C.est_total_cents : lines.reduce((t, l) => t + lineTotal(l), 0);
  const atCost = lines.some((l) => l.unit === "at_cost");
  const needed = lines.filter((l) => UNIT[l.unit] && !(Number(l.est_qty) > 0));
  const plus = needed.map((l) => ` plus ${money(l.price_cents)} per ${UNIT[l.unit][0]} (${String(l.title).toLowerCase()}), as needed`).join("") + (atCost ? " plus materials at cost" : "");
  const dpCap = Math.min(100000, Math.floor(est / 10));
  const dp = C.downpayment_cents == null ? "None" : money(C.downpayment_cents);
  const ownerSigs = sigs.filter((s) => s.party === "owner"), conSig = sigs.find((s) => s.party === "contractor");

  // ---------- page 1
  para("PROPOSAL AND HOME IMPROVEMENT CONTRACT", { size: 17, bold: true, color: NAVY, lead: 21, after: 0 });
  para(C.title || a.title, { size: 11, color: INK2, after: 8 });
  box([["Contractor", `${co.legal_name}\n${co.address}\n${co.phone} · ${co.email}\nCSLB License #${co.license}`],
       ["Notice of Cancellation", `May be mailed or e-mailed to the Contractor at the address or e-mail above. For help completing it, call ${co.phone}.`]]);
  para("This agreement is between the Contractor and the Owner below, for work at the project address below.");
  field("Owner name(s):", C.owner_names, { w: 330 });
  field("Project address:", C.project_address, { w: 330 });
  field("Owner e-mail:", C.owner_email || "", { w: 250 });
  field("Date of this proposal:", longDay(C.proposal_date), { w: 220 });
  y -= 2;
  const startTxt = `${C.approx_start ? longDay(C.approx_start) : "To be scheduled with the Owner"}. **Work will not start before the first business day after the Owner's ${word}-business-day cancellation period ends**${a.earliest_start ? ` (${longDay(a.earliest_start)})` : ""}.`;
  box([["Contract price", `**${money(est)}**${plus}${C.price_note ? "\n" + C.price_note : ""}`],
       ["Finance charge", "None"],
       ["Downpayment", `${dp} (may not exceed ${money(dpCap)} for this contract: $1,000 or 10% of the contract price, whichever is less)`],
       ["Approximate start", startTxt],
       ["What starts the work", C.substantial_commencement || "Delivery of equipment or materials to the site and the start of work."],
       ["Approximate completion", C.approx_finish || "To be scheduled"],
       ["Subcontractors", C.subcontractors ? "Yes. A list (names, contact information, license numbers and classifications) is available on request." : "No subcontractors are planned. If any are used, the Owner will be told and a list provided on request."]]);
  para(`**The Owner has the right to cancel this contract within ${word} business days** after receiving a signed and dated copy of it. See "${word[0].toUpperCase() + word.slice(1)}-Day Right to Cancel" and the attached Notice of Cancellation.`);

  // ---------- scope and prices
  h1("Scope of work"); para(C.scope || a.summary);
  h1("Itemized pricing");
  const cols = [20, 104, 176, 92, CW - 392], size = 9.5, lead = 12;
  const tr = (cells, bold, top) => {
    const wr = cells.map((c, i) => wrapRuns(runs(c, bold), size, cols[i] - 6)), h = Math.max(...wr.map((x) => x.length)) * lead + 8;
    need(h); let x = M;
    wr.forEach((L, i) => { L.forEach((ln, j) => drawLine(ln, x, y - 4 - size - j * lead + 1, size, INK)); x += cols[i]; });
    page.drawLine({ start: { x: M, y: y - h }, end: { x: M + CW, y: y - h }, thickness: top ? 0.8 : 0.4, color: top ? NAVY : LINE });
    y -= h;
  };
  tr(["#", "Item", "Scope", "Price", "Estimate"], true, true);
  lines.forEach((l, i) => {
    const u = UNIT[l.unit] || ["", ""], q = Number(l.est_qty == null ? 1 : l.est_qty);
    const price = l.unit === "at_cost" ? "At cost, with receipts" : l.unit === "included" ? "Included" + (l.included_in ? " in " + l.included_in : "") : l.unit === "lump" ? money(l.price_cents) : `${money(l.price_cents)} per ${u[0]}`;
    const e = l.unit === "lump" ? money(l.price_cents) : ["at_cost", "included"].includes(l.unit) ? "" : !(q > 0) ? `As needed, ${money(l.price_cents)} per ${u[0]}` : `${q} ${q === 1 ? u[0] : u[1]} = ${money(lineTotal(l))}`;
    tr([String(i + 1), `**${l.title}**`, l.details || "", price, e], false, false);
  });
  tr(["", "**Estimated total**", "", "", `**${money(est)}**${needed.map((l) => `\n+ ${String(l.title).toLowerCase()} as needed`).join("")}${atCost ? "\n+ materials at cost" : ""}`], false, true);
  y -= 6;
  for (const n of C.pricing_notes || []) para("• " + n, { after: 2 });
  if ((C.not_included || []).length) { h2("Not included"); for (const n of C.not_included) para("• " + n, { after: 2 }); }

  // ---------- pictures (two per row; AI concepts carry the illustration note)
  const pics = [];
  for (const ph of extra.photos || []) { try { pics.push({ ...ph, img: /png/.test(ph.mime || "") ? await doc.embedPng(ph.bytes) : await doc.embedJpg(ph.bytes) }); } catch (e) {} }
  if (pics.length) {
    const cw = (CW - 14) / 2;
    need(40); h1(pics.length === 1 ? "Site photo" : "Site photos");
    for (let i = 0; i < pics.length; i += 2) {
      const pair = pics.slice(i, i + 2);
      const dims = pair.map((p) => { const sc = Math.min(cw / p.img.width, 190 / p.img.height); return [p.img.width * sc, p.img.height * sc]; });
      const caps = pair.map((p) => wrapRuns(runs((p.caption ? p.caption : "") + (p.concept ? `${p.caption ? ": " : ""}AI-generated concept for illustration only; actual conditions may vary.` : "")), 8.5, cw));
      const imgH = Math.max(...dims.map((d) => d[1])), capH = Math.max(...caps.map((c) => c.length)) * 10.5, h = imgH + capH + 14;
      need(h);
      pair.forEach((p, j) => { const x = M + j * (cw + 14); page.drawImage(p.img, { x, y: y - dims[j][1], width: dims[j][0], height: dims[j][1] });
        caps[j].forEach((L, k) => drawLine(L, x, y - imgH - 10 - k * 10.5, 8.5, INK2)); });
      y -= h;
    }
  }

  // ---------- terms
  h1("Terms and conditions");
  (C.terms || []).forEach((t, i) => para(`**${i + 1}. ${t[0]}** ${t[1]}`));

  // ---------- state notices
  h1("State-required notices");
  h2("Downpayment"); para(`Downpayment amount: ${dp}`);
  para("THE DOWNPAYMENT MAY NOT EXCEED $1,000 OR 10 PERCENT OF THE CONTRACT PRICE, WHICHEVER IS LESS.", { bold: true });
  h2("Schedule of Progress Payments"); para(C.progress_payments || "Each payment is due on invoice for work completed and materials delivered.");
  para("IT IS AGAINST THE LAW FOR A CONTRACTOR TO COLLECT PAYMENT FOR WORK NOT YET COMPLETED, OR FOR MATERIALS NOT YET DELIVERED. HOWEVER, A CONTRACTOR MAY REQUIRE A DOWNPAYMENT.", { bold: true });
  h2("Note About Extra Work and Change Orders");
  para("Extra Work and Change Orders become part of the contract once the order is prepared in writing and signed by the parties prior to the commencement of work covered by the new change order. The order must describe the scope of the extra work or change, the cost to be added or subtracted from the contract, and the effect the order will have on the schedule of progress payments.");
  h2("Lien Releases");
  para("Upon satisfactory payment being made for any portion of the work performed, the Contractor, prior to any further payment being made, shall furnish to the person contracting for the home improvement a full and unconditional release from any potential lien claimant claim or mechanics lien for that portion of the work for which payment has been made.");
  h2("Performance and Payment Bond"); para("The Owner has the right to require the Contractor to have a performance and payment bond.");
  h2("Commercial General Liability Insurance (CGL)");
  para(`This contractor carries commercial general liability insurance written by ${co.cgl_carrier}. You may call the insurance company at the number below to check the contractor's insurance coverage.`);
  field("Insurance company phone:", co.cgl_phone || "", { w: 160 });
  h2("Workers' Compensation Insurance"); para(co.workers_comp || "This contractor carries workers' compensation insurance for all employees.");
  h2("Mechanics Lien Warning"); MECH_LIEN.forEach((p) => para(p));
  h2("Information about the Contractors State License Board (CSLB)"); CSLB_INFO.forEach((p) => para(p));
  h2("Documents incorporated into this contract");
  para(`${word[0].toUpperCase() + word.slice(1)}-Day Right to Cancel; Notice of Cancellation (two copies); the Commercial General Liability and Workers' Compensation insurance notices above.`);

  // ---------- signatures
  newPage();
  h1("Acceptance and signatures");
  para("You are entitled to a completely filled in copy of this agreement, signed and dated by both you and the contractor, before any work may be started.", { bold: true });
  para("By signing below, the Owner accepts this proposal and contract, including the scope, pricing and terms above. The Contractor signs to agree to perform it.");
  h2("Right to cancel that applies");
  const ck = (on, label) => { need(20); page.drawRectangle({ x: M, y: y - 13, width: 11, height: 11, borderColor: NAVY, borderWidth: 0.8 }); if (on) page.drawText("X", { x: M + 2.2, y: y - 11.5, size: 10, font: FB, color: NAVY });
    page.drawText(clean(label), { x: M + 18, y: y - 11, size: 10, font: F, color: INK });
    page.drawText("Owner initials:", { x: M + 330, y: y - 11, size: 10, font: F, color: INK }); page.drawLine({ start: { x: M + 400, y: y - 13 }, end: { x: M + 470, y: y - 13 }, thickness: 0.6, color: LINE });
    if (on && ownerSigs.length) page.drawText(clean(ownerSigs.map((s) => initials(s.name)).join(" / ")), { x: M + 404, y: y - 11, size: 10, font: FB, color: INK });
    y -= 20; };
  ck(days === 3, "Owner is under 65: Three-Day Right to Cancel given");
  ck(days === 5, "Owner is 65 or older: Five-Day Right to Cancel given");
  para("The Owner's receipt of a signed copy of this contract starts the cancellation period (Civil Code sections 1689.5 to 1689.14).", { size: 9, color: INK2 });
  sigBlock("Owner", ownerSigs[0]);
  if ((a.owner_signers || 1) > 1 || ownerSigs[1]) sigBlock("Second owner", ownerSigs[1]);
  else sigBlock("Second owner (if any)", null);
  sigBlock(`Contractor: ${co.legal_name}`, conSig, { title: co.signer_title || "" });

  // ---------- right to cancel (12-point bold)
  newPage();
  center(`${word[0].toUpperCase() + word.slice(1)}-Day Right to Cancel`, 14);
  para(`You, the buyer, have the right to cancel this contract within ${word} business days. You may cancel by e-mailing, mailing, faxing, or delivering a written notice to the contractor at the contractor's place of business by midnight of the ${nth} business day after you received a signed and dated copy of the contract that includes this notice. Include your name, your address, and the date you received the signed copy of the contract and this notice.`, { size: 12, bold: true, after: 8 });
  para("If you cancel, the contractor must return to you anything you paid within 10 days of receiving the notice of cancellation. For your part, you must make available to the contractor at your residence, in substantially as good condition as you received them, goods delivered to you under this contract or sale. Or, you may, if you wish, comply with the contractor's instructions on how to return the goods at the contractor's expense and risk. If you do make the goods available to the contractor and the contractor does not pick them up within 20 days of the date of your notice of cancellation, you may keep them without any further obligation. If you fail to make the goods available to the contractor, or if you agree to return the goods to the contractor and fail to do so, then you remain liable for performance of all obligations under the contract.", { size: 12, bold: true, after: 10 });
  para("Buyer's acknowledgment: I received this notice and two copies of the Notice of Cancellation.", { bold: true });
  (ownerSigs.length ? ownerSigs : [null]).forEach((s) => {
    need(50); const lineY = y - 30;
    page.drawText("Owner signature:", { x: M, y: lineY + 3, size: 10, font: FB, color: INK });
    page.drawLine({ start: { x: M + 92, y: lineY }, end: { x: M + 300, y: lineY }, thickness: 1, color: NAVY });
    if (s) { if (!sigImg(s, M + 96, lineY + 2, 180, 26)) page.drawText("Signed electronically", { x: M + 96, y: lineY + 4, size: 11, font: FB, color: INK }); }
    else page.drawText("SIGN HERE", { x: M + 94, y: lineY + 20, size: 7, font: FB, color: ORANGE });
    page.drawText("Date:", { x: M + 330, y: lineY + 3, size: 10, font: F, color: INK }); page.drawLine({ start: { x: M + 360, y: lineY }, end: { x: M + 480, y: lineY }, thickness: 0.6, color: LINE });
    if (s) page.drawText(laDay(s.created_at), { x: M + 363, y: lineY + 3, size: 10, font: F, color: INK });
    y = lineY - 14;
  });

  // ---------- notice of cancellation x2 (the owner signs these only to cancel)
  for (const copy of [1, 2]) {
    newPage(); center("NOTICE OF CANCELLATION", 14);
    para(`Copy ${copy} of 2 · ${copy === 1 ? "Send this copy only if you decide to cancel" : "Keep this copy"}`, { size: 9, color: INK2, after: 6 });
    field("Date of transaction:", signed ? longDay(a.signed_on) : "", { w: 240 });
    para(`You may cancel this transaction, without any penalty or obligation, within ${word} business days from the above date.`);
    para("If you cancel, any property traded in, any payments made by you under the contract or sale, and any negotiable instrument executed by you will be returned within 10 days following receipt by the Contractor of your cancellation notice, and any security interest arising out of the transaction will be canceled.");
    para("If you cancel, you must make available to the Contractor at your residence, in substantially as good condition as when received, any goods delivered to you under this contract or sale, or you may, if you wish, comply with the instructions of the Contractor regarding the return shipment of the goods at the Contractor's expense and risk.");
    para("If you do make the goods available to the Contractor and the Contractor does not pick them up within 20 days of the date of your notice of cancellation, you may retain or dispose of the goods without any further obligation. If you fail to make the goods available to the Contractor, or if you agree to return the goods to the Contractor and fail to do so, then you remain liable for performance of all obligations under the contract.");
    para(`To cancel this transaction, mail or deliver a signed and dated copy of this cancellation notice, or any other written notice, or send a fax or e-mail, to **${co.legal_name}**, at **${co.address}**, e-mail **${co.email}**, NOT LATER THAN MIDNIGHT OF`);
    field("", signed ? longDay(a.cancel_by) : "", { w: 260 });
    para(`For help completing this notice, call ${co.phone}.`, { size: 9, color: INK2, after: 12 });
    para("I hereby cancel this transaction.", { bold: true });
    field("Date:", "", { w: 120 });
    field("Buyer's signature:", "", { w: 230 });
  }

  // ---------- signing record
  if (!draft) {
    newPage(); h1("Signing record");
    para("This contract was signed electronically in the Mason Pacific app. Each person agreed to sign and receive documents electronically before signing, and could ask for a paper copy. The fingerprint below changes if anything in the contract changes after it was sent; every signature below was made on that exact content.", { size: 9.5, color: INK2 });
    box([["Contract", `A-${a.number} · ${C.title || a.title}`], ["Fingerprint (SHA-256)", String(a.content_hash || "")], ["Sent", when(a.sent_at)],
      ["Status", a.cancelled_at ? `Cancelled ${when(a.cancelled_at)}` : a.status === "complete" ? `Signed by all parties ${when(a.completed_at)}` : "Waiting for the owner's signature"],
      ...(a.cancel_by ? [["Right to cancel", `Copy received ${longDay(a.signed_on)}. The owner may cancel until midnight of ${longDay(a.cancel_by)}. Earliest start: ${longDay(a.earliest_start)}.`]] : [])], 130);
    h2("Signatures");
    box(sigs.map((s) => [s.party === "contractor" ? "Contractor" : "Owner", `**${s.name}**${s.email ? " · " + s.email : ""}\n${s.method === "paper" ? "Signed on paper" : "Signed electronically"} ${when(s.created_at)}${s.device ? "\nDevice: " + String(s.device).slice(0, 110) : ""}`]), 130);
    if ((extra.consents || []).length) { h2("Agreed to sign electronically"); box(extra.consents.map((c) => [c.email, when(c.created_at)]), 200); }
    if (extra.cancellation) { const x = extra.cancellation; h2("Cancellation");
      box([["How", x.method === "app" ? "Cancelled by the owner in the app" : `Notice received by ${x.method}`], ["Sent on", longDay(x.sent_on) + (x.on_time ? " (within the cancellation period)" : " (after the cancellation period)")], ["Recorded", `${when(x.created_at)} by ${x.recorded_by}`], ...(x.note ? [["Note", x.note]] : [])], 130); }
  }

  // ---------- header, footer, draft mark on every page
  const pages = doc.getPages(), n = pages.length;
  pages.forEach((p, i) => {
    if (logo) { const w = 44, h = (logo.height / logo.width) * w; p.drawImage(logo, { x: M, y: H - 40 - h / 2 - 4, width: w, height: h }); }
    const nm = clean(String(co.legal_name || "").toUpperCase()); p.drawText(nm, { x: W - M - FB.widthOfTextAtSize(nm, 10), y: H - 40, size: 10, font: FB, color: NAVY });
    const lic = clean(`CSLB License #${co.license}`); p.drawText(lic, { x: W - M - F.widthOfTextAtSize(lic, 8), y: H - 51, size: 8, font: F, color: INK2 });
    p.drawLine({ start: { x: M, y: H - 62 }, end: { x: W - M, y: H - 62 }, thickness: 0.5, color: LINE });
    const f1 = clean(`${co.legal_name} · ${co.address} · ${co.phone} · ${co.email}`), f2 = clean(`CSLB Lic. #${co.license} · Contract A-${a.number}${a.content_hash ? " · record " + String(a.content_hash).slice(0, 12) : ""} · Page ${i + 1} of ${n}`);
    p.drawText(f1, { x: (W - F.widthOfTextAtSize(f1, 7.5)) / 2, y: 40, size: 7.5, font: F, color: INK2 });
    p.drawText(f2, { x: (W - F.widthOfTextAtSize(f2, 7.5)) / 2, y: 29, size: 7.5, font: F, color: INK2 });
    if (draft) p.drawText("DRAFT · NOT FOR SIGNING", { x: 150, y: 300, size: 40, font: FB, color: rgb(0.85, 0.3, 0.2), opacity: 0.14, rotate: degrees(35) });
    if (a.cancelled_at) p.drawText("CANCELLED", { x: 190, y: 330, size: 54, font: FB, color: rgb(0.6, 0.2, 0.2), opacity: 0.16, rotate: degrees(35) });
  });
  return await doc.save();
}
