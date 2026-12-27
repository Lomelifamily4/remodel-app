// Final bill on Mason Pacific letterhead (2026-12-27 design: black and the logo's orange #FF5A00): the phase's items with what was
// actually done, the receipts billed at cost (numbered, with small photos), total, paid, balance due, how to pay (Zelle suggested),
// the lien-release promise, and full-size copies of the receipts at the end (two per page). Only what the family should see:
// no costs or margins.
import { PDFDocument, StandardFonts, rgb } from "./vendor/pdf-lib.esm.min.js";
import { clean, money } from "./contract-pdf.js";

const BLACK = rgb(0.067, 0.067, 0.067), ORANGE = rgb(1, 0.353, 0), INK = rgb(0.13, 0.13, 0.13), INK2 = rgb(0.38, 0.38, 0.38),
  LINE = rgb(0.86, 0.86, 0.86), ZEBRA = rgb(0.965, 0.965, 0.965), TINT = rgb(1, 0.95, 0.92), WHITE = rgb(1, 1, 1);
const day = (d) => (d ? new Date(String(d).slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const laDay = (t) => (t ? new Date(t).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" }) : "");

// a: the final_signoff agreement (body.final_bill). x: { co, owners:[names], ownerEmail, address, contractRef, logoPng, sigs, receiptPhotos }
export async function buildFinalBillPdf(a, x) {
  const fb = (a.body || {}).final_bill || {}, co = x.co || {};
  const doc = await PDFDocument.create();
  doc.setTitle(clean(`Final bill: ${fb.name || a.title}`)); doc.setAuthor(clean(co.legal_name || "")); doc.setProducer("Mason Pacific app");
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = x.logoPng ? await doc.embedPng(x.logoPng).catch(() => null) : null;
  const W = 612, H = 792, M = 50, CW = W - 2 * M, BOTTOM = 72;
  let page, y;
  // One line of text: line breaks and tabs in store names or notes (AI-read receipts have them) become spaces, so the PDF never fails on them.
  const one = (s) => clean(s).replace(/[\t\r\n]+/g, " ");
  const txt = (s, xx, yy, o = {}) => page.drawText(one(s), { x: xx, y: yy, size: o.size || 10, font: o.bold ? FB : F, color: o.color || INK });
  const right = (s, xx, yy, o = {}) => { const t = one(s), f = o.bold ? FB : F, sz = o.size || 10; page.drawText(t, { x: xx - f.widthOfTextAtSize(t, sz), y: yy, size: sz, font: f, color: o.color || INK }); };
  const width = (s, sz, bold) => (bold ? FB : F).widthOfTextAtSize(one(s), sz);
  const fit = (s, sz, maxW, bold) => { let t = one(s); while (t.length > 3 && width(t, sz, bold) > maxW) t = t.slice(0, -2); return t === one(s) ? t : t.replace(/\s*\S?$/, "") + "..."; };
  const wrap = (s, size, w, font = F) => { const out = []; let cur = ""; for (const wd of one(s).split(/\s+/).filter(Boolean)) { const t = cur ? cur + " " + wd : wd; if (font.widthOfTextAtSize(t, size) > w && cur) { out.push(cur); cur = wd; } else cur = t; } if (cur) out.push(cur); return out; };
  const rect = (xx, yy, w, h, color) => page.drawRectangle({ x: xx, y: yy, width: w, height: h, color });
  const label = (s, xx, yy, color = ORANGE) => txt(String(s).toUpperCase(), xx, yy, { size: 7.5, bold: true, color });
  const newPage = (small) => {
    page = doc.addPage([W, H]);
    rect(0, H - 6, W, 6, ORANGE); // orange bar across the top edge
    if (small) { // continuation pages: compact header
      if (logo) { const w = 38, h = (logo.height / logo.width) * w; page.drawImage(logo, { x: M, y: H - 26 - h, width: w, height: h }); }
      right(String(co.legal_name || "").toUpperCase(), W - M, H - 36, { size: 9, bold: true, color: BLACK });
      right(`Final bill A-${a.number}${fb.name ? " · " + fb.name : ""}`, W - M, H - 48, { size: 8, color: INK2 });
      page.drawLine({ start: { x: M, y: H - 64 }, end: { x: W - M, y: H - 64 }, thickness: 1, color: BLACK });
      y = H - 88; return;
    }
    if (logo) { const w = 84, h = (logo.height / logo.width) * w; page.drawImage(logo, { x: M, y: H - 30 - h, width: w, height: h }); }
    right(String(co.legal_name || "").toUpperCase(), W - M, H - 44, { size: 12, bold: true, color: BLACK });
    [co.address, [co.phone, co.email].filter(Boolean).join("  ·  "), co.license ? `CSLB License #${co.license}` : ""].filter(Boolean).forEach((t, i) => right(t, W - M, H - 58 - i * 11, { size: 8.5, color: INK2 }));
    rect(M, H - 104, CW, 2, BLACK);
    y = H - 128;
  };
  const need = (h) => { if (y - h < BOTTOM) newPage(true); };
  newPage(false);

  // Title
  txt("FINAL BILL", M, y - 20, { size: 26, bold: true, color: BLACK });
  rect(M, y - 30, 44, 3, ORANGE);
  const sub = fb.name ? `${fb.name}${(x.jobTitle || fb.job_title) ? "  ·  " + (x.jobTitle || fb.job_title) : ""}` : a.title || "";
  if (sub) txt(sub, M, y - 48, { size: 11, color: INK2 });
  // Balance due, top right, so it's the first thing they see
  rect(W - M - 170, y - 50, 170, 56, BLACK); rect(W - M - 170, y - 50, 4, 56, ORANGE);
  label("Balance due", W - M - 156, y - 8);
  right(money(fb.balance_cents), W - M - 12, y - 36, { size: 20, bold: true, color: WHITE });
  y -= 78;

  // Bill to / details: two panels with an orange edge
  const to = [(x.owners || []).join(" and "), ...String(x.address || "").split(/,\s*(?=[^,]*,\s*[A-Z]{2}\b)|\n/).map((s) => s.trim()), x.ownerEmail].filter(Boolean);
  const det = [["Bill #", `A-${a.number}`], ["Date", day(a.sent_at || new Date().toISOString())], ...(fb.from ? [["Work dates", `${day(fb.from)} - ${day(fb.to)}`]] : []), ...(x.contractRef ? [["Contract", x.contractRef]] : [])];
  const ph = 26 + Math.max(to.length, det.length) * 13;
  const half = (CW - 14) / 2;
  [[M, "Bill to"], [M + half + 14, "Details"]].forEach(([px, lb]) => { rect(px, y - ph + 10, half, ph, ZEBRA); rect(px, y - ph + 10, 3, ph, ORANGE); label(lb, px + 12, y - 4); });
  to.forEach((t, i) => txt(fit(t, 10, half - 24), M + 12, y - 20 - i * 13, { bold: i === 0 }));
  det.forEach(([k, v], i) => { txt(k, M + half + 26, y - 20 - i * 13, { size: 9.5, color: INK2 }); txt(fit(v, 9.5, half - 96), M + half + 96, y - 20 - i * 13, { size: 9.5 }); });
  y -= ph + 18;

  // Items
  const c1 = M + 10, c2 = M + 238, c3 = M + 318, cR = W - M - 10;
  const head = () => { rect(M, y - 7, CW, 22, BLACK); txt("ITEM", c1, y, { size: 8.5, bold: true, color: WHITE }); txt("DONE", c2, y, { size: 8.5, bold: true, color: WHITE }); txt("PRICE", c3, y, { size: 8.5, bold: true, color: WHITE }); right("AMOUNT", cR, y, { size: 8.5, bold: true, color: WHITE }); y -= 26; };
  need(60); head();
  let zi = 0;
  for (const it of fb.items || []) {
    const parts = !it.qty_txt && !it.price_txt && it.detail ? String(it.detail).split(" × ") : null;
    const q = it.qty_txt != null ? it.qty_txt : parts && parts.length === 2 ? parts[0] : "", p = it.price_txt != null ? it.price_txt : parts && parts.length === 2 ? parts[1] : it.detail || "";
    const tl = wrap(it.title, 10, c2 - c1 - 10), pl = wrap(p, 9.5, cR - 78 - c3), nl = it.note ? wrap(it.note, 8.5, c3 - c1 - 14).slice(0, 8) : [];
    const rows = Math.max(tl.length + (nl.length ? nl.length * 0.9 + 0.2 : 0), pl.length, 1), h = Math.round(rows * 12) + 12;
    if (y - h < BOTTOM) { newPage(true); head(); }
    if (zi++ % 2) rect(M, y - h + 8, CW, h, ZEBRA);
    tl.forEach((t, i) => txt(t, c1, y - i * 12));
    nl.forEach((t, i) => txt(t, c1, y - tl.length * 12 - 2 - i * 10.8, { size: 8.5, color: INK2 })); txt(q, c2, y); pl.forEach((t, i) => txt(t, c3, y - i * 12, { size: 9.5, color: INK2 })); right(money(it.amount_cents), cR, y, { bold: true });
    y -= h;
  }
  page.drawLine({ start: { x: M, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 1, color: BLACK });
  y -= 10;

  // Totals
  const totals = (title, val, o = {}) => { txt(title, W - M - 230, y, { size: 10.5, color: o.color || INK2, bold: o.bold }); right(val, cR, y, { size: 10.5, bold: o.bold, color: o.color }); y -= 18; };
  need(90);
  totals(`Total for ${fb.name || "this work"}`, money(fb.total_cents), { bold: true, color: BLACK });
  totals("Paid so far", (fb.paid_cents ? "- " : "") + money(fb.paid_cents));
  y -= 6;
  rect(W - M - 240, y - 12, 240, 30, BLACK); rect(W - M - 240, y - 12, 4, 30, ORANGE);
  txt("Balance due", W - M - 226, y - 2, { size: 13, bold: true, color: WHITE }); right(money(fb.balance_cents), cR, y - 2, { size: 13, bold: true, color: WHITE });
  y -= 46;

  // Receipts billed at cost: numbered, with a small photo, so the materials amount is easy to check.
  const recs = Array.isArray(fb.receipts) ? fb.receipts : [];
  const phs = x.receiptPhotos || {}, imgs = {};
  for (const r of recs) { const pz = r.attachment_id && phs[r.attachment_id]; if (pz && !imgs[r.attachment_id]) imgs[r.attachment_id] = /png/.test(pz.mime) ? await doc.embedPng(pz.bytes).catch(() => null) : await doc.embedJpg(pz.bytes).catch(() => null); }
  const badge = (n, cx, cy, r = 9) => { page.drawCircle({ x: cx, y: cy, size: r, color: ORANGE }); const t = String(n); txt(t, cx - width(t, 8.5, true) / 2, cy - 3, { size: 8.5, bold: true, color: WHITE }); };
  if (recs.length) {
    need(90);
    txt("Materials at cost", M, y, { size: 13, bold: true, color: BLACK }); right(`${recs.length} receipt${recs.length === 1 ? "" : "s"}`, cR, y, { size: 9.5, color: INK2 }); y -= 8;
    rect(M, y, 44, 3, ORANGE); y -= 12;
    txt(fb.attach_receipts !== false ? "Billed at what we paid. Each receipt is numbered here and copied in full at the end of this bill." : "Billed at what we paid. Each receipt is kept in the app.", M, y, { size: 8.5, color: INK2 }); y -= 18;
    const RH = 44;
    recs.forEach((r, i) => {
      if (y - RH < BOTTOM + 4) { newPage(true); txt("Materials at cost (continued)", M, y, { size: 11, bold: true, color: BLACK }); y -= 20; }
      if (i % 2) rect(M, y - RH + 14, CW, RH, ZEBRA);
      badge(i + 1, M + 16, y - 8);
      const im = r.attachment_id && imgs[r.attachment_id];
      if (im) { const bh = 34, sc = Math.min(26 / im.width, bh / im.height), w = im.width * sc, h = im.height * sc; page.drawRectangle({ x: M + 34, y: y - 26, width: 28, height: 36, borderColor: LINE, borderWidth: 0.6 }); page.drawImage(im, { x: M + 35 + (26 - w) / 2, y: y - 25 + (34 - h) / 2, width: w, height: h }); }
      txt(fit(r.vendor || "Receipt", 10.5, 300, true), M + 74, y - 4, { size: 10.5, bold: true }); txt(day(r.date) + (im ? "" : "  ·  photo kept in the app"), M + 74, y - 18, { size: 8.5, color: INK2 });
      right((r.cents < 0 ? "- " : "") + money(Math.abs(r.cents)), cR, y - 10, { size: 10.5, bold: true });
      y -= RH;
    });
    need(30); rect(M, y + 6, CW, 2, ORANGE);
    txt("Materials total", M + 74, y - 10, { size: 10.5, bold: true, color: BLACK }); right(money(recs.reduce((s2, r) => s2 + Number(r.cents || 0), 0)), cR, y - 10, { size: 10.5, bold: true, color: BLACK }); y -= 36;
  }

  // How to pay, lien release, confirmation
  const block = (title, lines) => { const ls = lines.flatMap((l) => wrap(l, 9.5, CW - 14)); need(26 + ls.length * 13); label(title, M, y, BLACK); rect(M, y - 5, 18, 1.5, ORANGE); y -= 18; for (const w of ls) { txt(w, M, y, { size: 9.5 }); y -= 13; } y -= 10; };
  block("How to pay", [
    (co.zelle || co.phone) ? `Zelle is currently the suggested payment method: send to ${co.zelle || co.phone}${co.legal_name ? ` (${co.legal_name})` : ""}.` : "Zelle is currently the suggested payment method. Call us for the Zelle details.",
    ...((co.venmo || (fb.pay || {}).venmo) ? [`Or Venmo: @${String(co.venmo || fb.pay.venmo).replace(/^@/, "")}.`] : []),
    `Due on receipt. In the app, tap Pay in your Binder after you send it so we can confirm it${co.phone ? `, or call ${co.phone}` : ""}.`,
    "Billed at the contract prices for the work actually done.",
  ]);
  block("Lien release", [`When this balance is paid, ${co.legal_name || "the contractor"} gives you an unconditional lien release for this work, as the contract says.`]);
  const s = (x.sigs || []).find((g) => g.party === "owner");
  if (s) block("Received", [`Confirmed received by ${s.name} on ${laDay(s.created_at)}.`]);

  // Receipt copies: two per page, each in a frame with its number, store, date and amount.
  if (recs.length && fb.attach_receipts !== false) {
    for (let k = 0; k < recs.length; k += 2) {
      newPage(true);
      txt("Receipt copies", M, y, { size: 13, bold: true, color: BLACK }); right(`${k + 1}${recs.length > k + 1 ? "-" + Math.min(k + 2, recs.length) : ""} of ${recs.length}`, cR, y, { size: 9.5, color: INK2 }); y -= 8;
      rect(M, y, 44, 3, ORANGE); y -= 16;
      const slot = (y - BOTTOM - 14) / 2;
      for (let j = k; j < Math.min(k + 2, recs.length); j++) {
        const r = recs[j], im = r.attachment_id && imgs[r.attachment_id], top = y, bh = im ? slot - 12 : 96;
        page.drawRectangle({ x: M, y: top - bh, width: CW, height: bh, borderColor: LINE, borderWidth: 0.8 });
        rect(M, top - 26, CW, 26, BLACK); badge(j + 1, M + 16, top - 13);
        txt(fit(r.vendor || "Receipt", 10.5, 300, true), M + 34, top - 17, { size: 10.5, bold: true, color: WHITE });
        right(`${day(r.date)}   ${(r.cents < 0 ? "- " : "") + money(Math.abs(r.cents))}`, cR, top - 17, { size: 10, bold: true, color: WHITE });
        const ih = bh - 26 - 16, iw = CW - 24;
        if (im) { const sc = Math.min(iw / im.width, ih / im.height), w = im.width * sc, h = im.height * sc; page.drawImage(im, { x: M + 12 + (iw - w) / 2, y: top - 26 - 8 - ih + (ih - h) / 2, width: w, height: h }); }
        else { rect(M + 12, top - 26 - 8 - 44, iw, 44, TINT); txt("No photo of this receipt on file. The receipt is kept in the app.", M + 24, top - 26 - 8 - 27, { size: 9.5, color: INK2 }); }
        y = top - bh - 12;
      }
    }
  }
  // Footer on every page: orange rule, company line, page number
  const pages = doc.getPages(), n = pages.length;
  pages.forEach((p, i) => {
    p.drawRectangle({ x: M, y: 50, width: CW, height: 1, color: ORANGE });
    const f1 = clean(`${co.legal_name || ""}  ·  ${co.phone || ""}${co.license ? "  ·  CSLB Lic. #" + co.license : ""}`).replace(/[\t\r\n]+/g, " "), f2 = clean(`Page ${i + 1} of ${n}`);
    p.drawText(f1, { x: M, y: 36, size: 7.5, font: F, color: INK2 });
    p.drawText(f2, { x: W - M - F.widthOfTextAtSize(f2, 7.5), y: 36, size: 7.5, font: FB, color: BLACK });
  });
  return await doc.save();
}
