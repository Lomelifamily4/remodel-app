// One-page change order on Mason Pacific letterhead: new work and prices added to a contract the owner already signed.
// Says what the state asks a change order to say: the work, the price added, and the effect on payments. Signatures stamped;
// a short signing record follows.
import { PDFDocument, StandardFonts, rgb, degrees } from "./vendor/pdf-lib.esm.min.js";
import { clean, money, lineTotal } from "./contract-pdf.js";

const NAVY = rgb(0.043, 0.122, 0.227), INK = rgb(0.1, 0.1, 0.1), INK2 = rgb(0.275, 0.345, 0.42), LINE = rgb(0.725, 0.765, 0.804), SOFT = rgb(0.957, 0.965, 0.973), GOLD = rgb(0.788, 0.635, 0.294), WHITE = rgb(1, 1, 1);
const UNIT = { day: ["day", "days"], load: ["load", "loads"], hour: ["hour", "hours"], sqft: ["sq ft", "sq ft"], each: ["each", "each"] };
const day = (d) => (d ? new Date(String(d).slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const laDay = (t) => (t ? new Date(t).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" }) : "");
const when = (t) => (t ? new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : "");

export async function buildChangeOrderPdf(a, sigs, extra = {}) {
  const C = (a.body || {}).contract || {}, CO = (a.body || {}).change_order || {}, co = C.company || {};
  const draft = a.status === "draft";
  const doc = await PDFDocument.create();
  doc.setTitle(clean(`Change order: ${C.title || a.title}`)); doc.setAuthor(clean(co.legal_name || "")); doc.setProducer("Mason Pacific app");
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = extra.logoPng ? await doc.embedPng(extra.logoPng).catch(() => null) : null;
  const imgs = new Map();
  for (const s of sigs) if (s.image) { try { imgs.set(s.id || s.created_at, /^\x89PNG/.test(String.fromCharCode(...s.image.slice(0, 4))) ? await doc.embedPng(s.image) : await doc.embedJpg(s.image)); } catch (e) {} }
  const W = 612, H = 792, M = 54, CW = W - 2 * M;
  let page = doc.addPage([W, H]), y;
  const txt = (s, x, yy, o = {}) => page.drawText(clean(s), { x, y: yy, size: o.size || 10, font: o.bold ? FB : F, color: o.color || INK });
  const right = (s, x, yy, o = {}) => { const t = clean(s), f = o.bold ? FB : F, sz = o.size || 10; page.drawText(t, { x: x - f.widthOfTextAtSize(t, sz), y: yy, size: sz, font: f, color: o.color || INK }); };
  const wrap = (s, size, width, font = F) => { const out = []; let cur = ""; for (const w of clean(s).split(/\s+/)) { const t = cur ? cur + " " + w : w; if (font.widthOfTextAtSize(t, size) > width && cur) { out.push(cur); cur = w; } else cur = t; } if (cur) out.push(cur); return out; };
  const header = () => {
    if (logo) { const w = 62, h = (logo.height / logo.width) * w; page.drawImage(logo, { x: M, y: H - 38 - h, width: w, height: h }); }
    right(String(co.legal_name || "").toUpperCase(), W - M, H - 52, { bold: true, color: NAVY });
    [co.address, [co.phone, co.email].filter(Boolean).join(" · "), co.license ? `CSLB License #${co.license}` : ""].filter(Boolean).forEach((t, i) => right(t, W - M, H - 64 - i * 10, { size: 8, color: INK2 }));
    page.drawLine({ start: { x: M, y: H - 98 }, end: { x: W - M, y: H - 98 }, thickness: 0.5, color: LINE });
    y = H - 112;
  };
  const need = (h) => { if (y - h < 70) { page = doc.addPage([W, H]); header(); } };
  const para = (s, o = {}) => { for (const l of wrap(s, o.size || 10, CW, o.bold ? FB : F)) { need(14); txt(l, M, y, o); y -= (o.size || 10) * 1.35; } y -= 6; };
  header();

  txt("CHANGE ORDER", M, y - 22, { size: 22, bold: true, color: NAVY }); right(draft ? "DRAFT" : `A-${a.number}`, W - M, y - 22, { size: 12, bold: true, color: INK2 }); y -= 42;
  const ref = CO.of_number ? `Home improvement contract A-${CO.of_number}${CO.of_signed ? `, signed ${day(CO.of_signed)}` : ""}` : "The home improvement contract between the Owner and the Contractor";
  [["Owner", C.owner_names], ["Project", C.project_address], ["Adds to", ref], ["Phase", CO.phase_name], ["Date", day(C.proposal_date || (a.created_at || "").slice(0, 10))]].filter((r) => r[1]).forEach(([k, v]) => { txt(k, M, y, { color: INK2 }); wrap(v, 10, CW - 90).forEach((l, i) => txt(l, M + 90, y - i * 13)); y -= 13 * Math.max(1, wrap(v, 10, CW - 90).length) + 3; });
  y -= 8;
  txt("Work added", M, y, { bold: true, color: NAVY, size: 11 }); y -= 15; para(C.title || a.title);
  if (String(C.scope || "").trim()) { need(30); txt("Scope of work", M, y, { bold: true, color: NAVY, size: 11 }); y -= 15;
    for (const pg of String(C.scope).split(/\n+/).map((x) => x.trim()).filter(Boolean)) para(pg, { size: 9.5 }); }

  // prices: every column wraps, so long titles never run into the price; the header always sits with its first row
  const c1 = M + 6, c2 = M + 232, cR = W - M - 6, w1 = c2 - c1 - 14, w3 = 118, w2 = cR - w3 - 10 - c2;
  const head = () => { page.drawRectangle({ x: M, y: y - 6, width: CW, height: 20, color: NAVY });
    txt("Item", c1, y, { size: 9.5, bold: true, color: WHITE }); txt("Price", c2, y, { size: 9.5, bold: true, color: WHITE }); right("Estimate", cR, y, { size: 9.5, bold: true, color: WHITE }); y -= 24; };
  const lines = (C.lines || []).filter((l) => (l.section || "base") === "base");
  const needed = [];
  const rows = lines.map((l) => {
    const u = UNIT[l.unit] || ["", ""], q = Number(l.est_qty == null ? 1 : l.est_qty);
    const price = l.unit === "at_cost" ? "At cost, with receipts" : l.unit === "included" ? "Included" : l.unit === "lump" ? money(l.price_cents) + (Number(l.est_days) > 0 ? ` flat, about ${Number(l.est_days)} ${Number(l.est_days) === 1 ? "day" : "days"}` : " flat") : `${money(l.price_cents)} per ${u[0]}`;
    const est = l.unit === "lump" ? money(l.price_cents) : ["at_cost", "included"].includes(l.unit) ? "" : !(q > 0) ? "As needed" : `${q} ${q === 1 ? u[0] : u[1]} = ${money(lineTotal(l))}`;
    if (UNIT[l.unit] && !(q > 0)) needed.push(l);
    const tl = wrap(l.title, 10, w1, FB), dl = l.details ? wrap(l.details, 8.5, w1) : [], pl = wrap(price, 9.5, w2), el = wrap(est, 10, w3);
    const h = Math.max(tl.length * 12.5 + dl.length * 10.5 + (dl.length ? 2 : 0), pl.length * 12, el.length * 12.5) + 10;
    return { tl, dl, pl, el, h };
  });
  need(24 + (rows[0] ? rows[0].h : 0)); head();
  for (const r of rows) {
    if (y - r.h < 70) { page = doc.addPage([W, H]); header(); head(); }
    r.tl.forEach((ln, i) => txt(ln, c1, y - i * 12.5, { bold: true }));
    r.dl.forEach((ln, i) => txt(ln, c1, y - r.tl.length * 12.5 - 1 - i * 10.5, { size: 8.5, color: INK2 }));
    r.pl.forEach((ln, i) => txt(ln, c2, y - i * 12, { size: 9.5, color: INK2 }));
    r.el.forEach((ln, i) => right(ln, cR, y - i * 12.5));
    page.drawLine({ start: { x: M, y: y - r.h + 5 }, end: { x: W - M, y: y - r.h + 5 }, thickness: 0.4, color: LINE }); y -= r.h + 4;
  }
  const est = C.est_total_cents != null ? C.est_total_cents : lines.reduce((t, l) => t + lineTotal(l), 0);
  y -= 4; need(34);
  page.drawRectangle({ x: 300, y: y - 10, width: W - M - 300, height: 28, color: SOFT }); page.drawLine({ start: { x: 300, y: y - 10 }, end: { x: 300, y: y + 18 }, thickness: 2, color: GOLD });
  txt("Price added (estimate)", 310, y, { bold: true, color: NAVY }); right(money(est), cR, y, { size: 12, bold: true, color: NAVY }); y -= 26;
  if (needed.length || lines.some((l) => l.unit === "at_cost")) { const extra2 = [...needed.map((l) => `${money(l.price_cents)} per ${UNIT[l.unit][0]} (${String(l.title).toLowerCase()}) as needed`), ...(lines.some((l) => l.unit === "at_cost") ? ["materials at cost"] : [])].join(", "); for (const l of wrap(`Plus ${extra2}.`, 9.5, W - M - 300)) { txt(l, 310, y, { size: 9.5, color: INK2 }); y -= 12; } }
  y -= 10;
  txt("Effect on payments and schedule", M, y, { bold: true, color: NAVY, size: 11 }); y -= 15;
  para("Billed for the work actually done at the prices above (days worked, loads hauled), due on invoice. No payment is due for work not yet done. The schedule for the original work does not change; this work is scheduled with the Owner.");
  para(`All other terms of ${CO.of_number ? `contract A-${CO.of_number}` : "the contract"} stay the same and apply to this work.`, { bold: true });

  // pictures: two per row, caption under each; AI concepts are marked
  const pics = [];
  for (const ph of extra.photos || []) { try { pics.push({ ...ph, img: /png/.test(ph.mime || "") ? await doc.embedPng(ph.bytes) : await doc.embedJpg(ph.bytes) }); } catch (e) {} }
  if (pics.length) {
    const gap = 14, cw = (CW - gap) / 2, ch = 150;
    need(ch + 70); txt(pics.length === 1 ? "Site photo" : "Site photos", M, y, { bold: true, color: NAVY, size: 11 }); y -= 12;
    for (let i = 0; i < pics.length; i += 2) {
      const row = pics.slice(i, i + 2), capL = row.map((p2) => wrap(`${p2.caption || ""}${p2.concept ? (p2.caption ? " · " : "") + "AI-generated concept for illustration only; actual conditions may vary." : ""}`, 8.5, cw));
      const capH = Math.max(...capL.map((l) => l.length)) * 11;
      need(ch + capH + 16);
      row.forEach((p2, j) => { const x = M + j * (cw + gap), sc = Math.min(cw / p2.img.width, ch / p2.img.height), w = p2.img.width * sc, h = p2.img.height * sc;
        page.drawRectangle({ x, y: y - ch, width: cw, height: ch, color: SOFT });
        page.drawImage(p2.img, { x: x + (cw - w) / 2, y: y - ch + (ch - h) / 2, width: w, height: h });
        capL[j].forEach((ln, k) => txt(ln, x, y - ch - 11 - k * 11, { size: 8.5, color: INK2 })); });
      y -= ch + capH + 16;
    }
  }
  // signatures
  const sigBlock = (title, s, nameFallback) => {
    need(70); txt(title, M, y, { bold: true, color: NAVY }); y -= 34;
    page.drawLine({ start: { x: M + 62, y }, end: { x: M + 300, y }, thickness: 1, color: NAVY }); txt("Signature:", M, y + 3, { bold: true });
    const im = s && imgs.get(s.id || s.created_at);
    if (im) { const sc = Math.min(200 / im.width, 30 / im.height); page.drawImage(im, { x: M + 66, y: y + 2, width: im.width * sc, height: im.height * sc }); }
    else if (s) txt("Signed electronically", M + 66, y + 4, { bold: true, size: 11 });
    txt("Date:", M + 330, y + 3); page.drawLine({ start: { x: M + 360, y }, end: { x: M + 480, y }, thickness: 0.6, color: LINE }); if (s) txt(laDay(s.created_at), M + 363, y + 3);
    y -= 16; txt(`Printed name: ${s ? s.name : nameFallback || ""}`, M, y, { size: 9.5, color: INK2 }); y -= 18;
  };
  const owners = sigs.filter((s) => s.party === "owner"), con = sigs.find((s) => s.party === "contractor");
  y -= 4; sigBlock("Owner", owners[0], C.owner_names); if (owners[1] || (a.owner_signers || 1) > 1) sigBlock("Second owner", owners[1]);
  sigBlock(`Contractor: ${co.legal_name || ""}`, con);

  if (!draft && sigs.length) {
    need(40 + sigs.length * 26); y -= 6; txt("Signing record", M, y, { bold: true, color: NAVY }); y -= 14;
    para(`Signed electronically in the Mason Pacific app. Fingerprint (SHA-256): ${a.content_hash || ""}`, { size: 8.5, color: INK2 });
    for (const s of sigs) para(`${s.party === "contractor" ? "Contractor" : "Owner"}: ${s.name}${s.email ? " · " + s.email : ""} · ${s.method === "paper" ? "signed on paper" : "signed electronically"} ${when(s.created_at)}${s.device ? " · " + String(s.device).slice(0, 80) : ""}`, { size: 8.5 });
  }

  const pages = doc.getPages(), n = pages.length;
  pages.forEach((p, i) => {
    const f1 = clean(`${co.legal_name || ""} · ${co.address || ""} · ${co.phone || ""}${co.license ? " · CSLB Lic. #" + co.license : ""} · Change order ${draft ? "(draft)" : "A-" + a.number} · Page ${i + 1} of ${n}`);
    p.drawText(f1, { x: (W - F.widthOfTextAtSize(f1, 7.5)) / 2, y: 36, size: 7.5, font: F, color: INK2 });
    if (draft) p.drawText("DRAFT · NOT FOR SIGNING", { x: 150, y: 300, size: 40, font: FB, color: rgb(0.85, 0.3, 0.2), opacity: 0.14, rotate: degrees(35) });
  });
  return await doc.save();
}
