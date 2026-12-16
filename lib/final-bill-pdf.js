// Final bill on Mason Pacific letterhead: the phase's budget items with what was actually done, total, paid, balance due,
// how to pay (Zelle suggested) and the lien-release promise. Only what the family should see: no costs, margins or receipts.
import { PDFDocument, StandardFonts, rgb } from "./vendor/pdf-lib.esm.min.js";
import { clean, money } from "./contract-pdf.js";

const NAVY = rgb(0.043, 0.122, 0.227), INK = rgb(0.1, 0.1, 0.1), INK2 = rgb(0.275, 0.345, 0.42), LINE = rgb(0.725, 0.765, 0.804), SOFT = rgb(0.957, 0.965, 0.973), GOLD = rgb(0.788, 0.635, 0.294), WHITE = rgb(1, 1, 1);
const day = (d) => (d ? new Date(String(d).slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const laDay = (t) => (t ? new Date(t).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" }) : "");

// a: the final_signoff agreement (body.final_bill). x: { co, owners:[names], ownerEmail, address, contractRef, logoPng, sigs }
export async function buildFinalBillPdf(a, x) {
  const fb = (a.body || {}).final_bill || {}, co = x.co || {};
  const doc = await PDFDocument.create();
  doc.setTitle(clean(`Final bill: ${fb.name || a.title}`)); doc.setAuthor(clean(co.legal_name || "")); doc.setProducer("Mason Pacific app");
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = x.logoPng ? await doc.embedPng(x.logoPng).catch(() => null) : null;
  const W = 612, H = 792, M = 54, CW = W - 2 * M;
  let page = doc.addPage([W, H]), y;
  const txt = (s, xx, yy, o = {}) => page.drawText(clean(s), { x: xx, y: yy, size: o.size || 10, font: o.bold ? FB : F, color: o.color || INK });
  const right = (s, xx, yy, o = {}) => { const t = clean(s), f = o.bold ? FB : F, sz = o.size || 10; page.drawText(t, { x: xx - f.widthOfTextAtSize(t, sz), y: yy, size: sz, font: f, color: o.color || INK }); };
  const wrap = (s, size, width, font = F) => { const out = []; let cur = ""; for (const w of clean(s).split(/\s+/)) { const t = cur ? cur + " " + w : w; if (font.widthOfTextAtSize(t, size) > width && cur) { out.push(cur); cur = w; } else cur = t; } if (cur) out.push(cur); return out; };
  const header = () => {
    if (logo) { const w = 62, h = (logo.height / logo.width) * w; page.drawImage(logo, { x: M, y: H - 38 - h, width: w, height: h }); }
    right(String(co.legal_name || "").toUpperCase(), W - M, H - 52, { bold: true, color: NAVY });
    [co.address, [co.phone, co.email].filter(Boolean).join(" · "), co.license ? `CSLB License #${co.license}` : ""].filter(Boolean).forEach((t, i) => right(t, W - M, H - 64 - i * 10, { size: 8, color: INK2 }));
    page.drawLine({ start: { x: M, y: H - 98 }, end: { x: W - M, y: H - 98 }, thickness: 0.5, color: LINE });
    y = H - 112;
  };
  const need = (h) => { if (y - h < 70) { page = doc.addPage([W, H]); header(); } };
  header();

  txt("FINAL BILL", M, y - 22, { size: 22, bold: true, color: NAVY }); y -= 40;
  if (fb.name || a.title) { txt(fb.name ? `${fb.name}${(x.jobTitle || fb.job_title) ? ": " + (x.jobTitle || fb.job_title) : ""}` : a.title, M, y, { size: 11, color: INK2 }); y -= 28; }

  // Bill to / details
  txt("BILL TO", M, y, { size: 9, bold: true, color: INK2 }); txt("DETAILS", 330, y, { size: 9, bold: true, color: INK2 });
  const to = [(x.owners || []).join(" and "), ...String(x.address || "").split(/,\s*(?=[^,]*,\s*[A-Z]{2}\b)|\n/).map((s) => s.trim()), x.ownerEmail].filter(Boolean);
  to.forEach((t, i) => txt(t, M, y - 15 - i * 13));
  const det = [["Bill #", `A-${a.number}`], ["Date", day(a.sent_at || new Date().toISOString())], ...(fb.from ? [["Work dates", `${day(fb.from)} - ${day(fb.to)}`]] : []), ...(x.contractRef ? [["Contract", x.contractRef]] : [])];
  det.forEach(([k, v], i) => { txt(k, 330, y - 15 - i * 13, { color: INK2 }); txt(v, 410, y - 15 - i * 13); });
  y -= 15 + Math.max(to.length, det.length) * 13 + 22;

  // Items
  const c1 = M + 6, c2 = M + 196, c3 = M + 296, cR = W - M - 6;
  const head = () => { page.drawRectangle({ x: M, y: y - 6, width: CW, height: 20, color: NAVY }); txt("Item", c1, y, { size: 9.5, bold: true, color: WHITE }); txt("Done", c2, y, { size: 9.5, bold: true, color: WHITE }); txt("Price", c3, y, { size: 9.5, bold: true, color: WHITE }); right("Amount", cR, y, { size: 9.5, bold: true, color: WHITE }); y -= 26; };
  head();
  for (const it of fb.items || []) {
    const parts = !it.qty_txt && !it.price_txt && it.detail ? String(it.detail).split(" × ") : null;
    const q = it.qty_txt != null ? it.qty_txt : parts && parts.length === 2 ? parts[0] : "", p = it.price_txt != null ? it.price_txt : parts && parts.length === 2 ? parts[1] : it.detail || "";
    const tl = wrap(it.title, 10, c2 - c1 - 8), pl = wrap(p, 10, cR - 80 - c3), rows = Math.max(tl.length, pl.length), h = rows * 12 + 10;
    need(h + 4); if (y > H - 130 && page !== doc.getPages()[0]) {}
    tl.forEach((t, i) => txt(t, c1, y - i * 12)); txt(q, c2, y); pl.forEach((t, i) => txt(t, c3, y - i * 12, { color: INK2 })); right(money(it.amount_cents), cR, y);
    page.drawLine({ start: { x: M, y: y - h + 12 }, end: { x: W - M, y: y - h + 12 }, thickness: 0.4, color: LINE });
    y -= h;
  }
  y -= 8; need(110);
  txt(`Total for ${fb.name || "this work"}`, 340, y, { size: 10.5, color: INK2 }); right(money(fb.total_cents), cR, y, { size: 10.5 }); y -= 18;
  txt("Paid so far", 340, y, { size: 10.5, color: INK2 }); right((fb.paid_cents ? "- " : "") + money(fb.paid_cents), cR, y, { size: 10.5 }); y -= 18;
  page.drawRectangle({ x: 330, y: y - 10, width: W - M - 330, height: 28, color: SOFT }); page.drawLine({ start: { x: 330, y: y - 10 }, end: { x: 330, y: y + 18 }, thickness: 2, color: GOLD });
  txt("Balance due", 340, y, { size: 13, bold: true, color: NAVY }); right(money(fb.balance_cents), cR, y, { size: 13, bold: true, color: NAVY }); y -= 46;

  // How to pay, lien release, confirmation
  const block = (title, lines) => { need(24 + lines.length * 13); txt(title, M, y, { bold: true, color: NAVY }); y -= 14; for (const l of lines) for (const w of wrap(l, 9.5, CW)) { txt(w, M, y, { size: 9.5 }); y -= 13; } y -= 8; };
  block("How to pay", [
    (co.zelle || co.phone) ? `Zelle is currently the suggested payment method: send to ${co.zelle || co.phone}${co.legal_name ? ` (${co.legal_name})` : ""}.` : "Zelle is currently the suggested payment method. Call us for the Zelle details.",
    ...((co.venmo || (fb.pay || {}).venmo) ? [`Or Venmo: @${String(co.venmo || fb.pay.venmo).replace(/^@/, "")}.`] : []),
    `Due on receipt. In the app, tap Pay in your Binder after you send it so we can confirm it${co.phone ? `, or call ${co.phone}` : ""}.`,
    "Billed at the contract prices for the work actually done.",
  ]);
  block("Lien release", [`When this balance is paid, ${co.legal_name || "the contractor"} gives you an unconditional lien release for this work, as the contract says.`]);
  const s = (x.sigs || []).find((g) => g.party === "owner");
  if (s) block("Received", [`Confirmed received by ${s.name} on ${laDay(s.created_at)}.`]);

  const pages = doc.getPages(), n = pages.length;
  pages.forEach((p, i) => { const f1 = clean(`${co.legal_name || ""} · ${co.address || ""} · ${co.phone || ""}${co.license ? " · CSLB Lic. #" + co.license : ""} · Page ${i + 1} of ${n}`);
    p.drawText(f1, { x: (W - F.widthOfTextAtSize(f1, 7.5)) / 2, y: 36, size: 7.5, font: F, color: INK2 }); });
  return await doc.save();
}
