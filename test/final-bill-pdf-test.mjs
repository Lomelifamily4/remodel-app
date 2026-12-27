// Final bill on letterhead: items with what was done, totals, Zelle line, lien release; nothing the family shouldn't see.
import { buildFinalBillPdf } from "../lib/final-bill-pdf.js";
import { readFileSync, writeFileSync } from "fs";
import { execSync } from "child_process";
const co = { legal_name: "Mason Pacific Construction, LLC", address: "1140 La Sombra Dr, San Marcos, CA 92078", phone: "(760) 505-7766", email: "bids@masonpacificconstruction.com", license: "1165129" };
const items = [{ title: "Demolition and removal", qty_txt: "2 days", price_txt: "$1,500.00 per day", amount_cents: 300000 }, { title: "Debris haul-off", qty_txt: "6.5 loads", price_txt: "$300.00 per load", amount_cents: 195000 }, { title: "Portable restroom", qty_txt: "1", price_txt: "flat", amount_cents: 15000, note: "Ground was harder than expected, so one extra day." }, { title: "Old style line", detail: "3 loads × $300.00", amount_cents: 90000 }];
const a = { number: 7, title: "Phase 1: final bill", status: "sent", sent_at: "2026-12-15T22:00:00Z", body: { final_bill: { name: "Phase 1", job_title: "Adams Airbnb", items, total_cents: 600000, paid_cents: 90000, balance_cents: 510000, from: "2026-12-14", to: "2026-12-15" } } };
const logo = readFileSync("public/brand/mp-logo-pdf.png");
const pdf = await buildFinalBillPdf(a, { co, owners: ["Adam"], ownerEmail: "adam@x.com", address: "3736 Louisiana Street, San Diego, CA 92104", contractRef: "A-3, signed Dec 14, 2026", logoPng: logo, sigs: [{ party: "owner", name: "Adam", created_at: "2026-12-16T01:00:00Z" }] });
writeFileSync("/tmp/final-bill.pdf", pdf);
const T = execSync("pdftotext -raw /tmp/final-bill.pdf -").toString().replace(/\s+/g, " ");
const must = ["MASON PACIFIC CONSTRUCTION, LLC", "CSLB License #1165129", "FINAL BILL", "Phase 1 · Adams Airbnb", "BILL TO", "Adam", "3736 Louisiana Street", "A-7", "Dec 14, 2026 - Dec 15, 2026", "A-3, signed Dec 14, 2026",
  "Ground was harder than expected, so one extra day.", "Debris haul-off", "6.5 loads", "$300.00 per load", "$1,950.00", "3 loads", "$300.00", "$900.00", "Total for Phase 1", "$6,000.00", "Paid so far", "- $900.00", "Balance due", "$5,100.00",
  "Zelle is currently the suggested payment method: send to (760) 505-7766", "unconditional lien release", "Confirmed received by Adam on Dec 15, 2026"];
const miss = must.filter((m) => !T.includes(m));
const bad = /margin|profit|your cost|receipt total/i.test(T) ? ["shows team-only words"] : [];
const z = await buildFinalBillPdf({ ...a, body: { final_bill: { ...a.body.final_bill } } }, { co: { ...co, zelle: "pay@masonpacific.com", venmo: "@MasonPacific" }, owners: ["Adam"] });
writeFileSync("/tmp/final-bill-z.pdf", z);
if (!execSync("pdftotext -raw /tmp/final-bill-z.pdf -").toString().replace(/\s+/g, " ").includes("send to pay@masonpacific.com")) bad.push("Zelle field not used");
if (!execSync("pdftotext -raw /tmp/final-bill-z.pdf -").toString().replace(/\s+/g, " ").includes("Or Venmo: @MasonPacific")) bad.push("Venmo line missing");
if (T.includes("Venmo")) bad.push("Venmo shown without a handle");
// Receipts billed at cost (2026-12-26): listed with a total, copies at the end (two per page); no photo = a note.
const rx = { ...a, body: { final_bill: { ...a.body.final_bill, items: [...items, { title: "Materials", qty_txt: "", price_txt: "at cost, 3 receipts", amount_cents: 103320 }],
  receipts: [{ vendor: "Dixieline", date: "2026-12-20", cents: 51240, attachment_id: "11111111-1111-4111-8111-111111111111" }, { vendor: "Home\nDepot\t#6676", date: "2026-12-21", cents: 29800, attachment_id: null }, { vendor: "Lowe's", date: "2026-12-22", cents: 22280, attachment_id: "22222222-2222-4222-8222-222222222222" }], attach_receipts: true } } };
const jpg = readFileSync("test/fixtures-receipt.jpg");
const rp = await buildFinalBillPdf(rx, { co, owners: ["Adam"], receiptPhotos: { "11111111-1111-4111-8111-111111111111": { bytes: jpg, mime: "image/jpeg" }, "22222222-2222-4222-8222-222222222222": { bytes: jpg, mime: "image/jpeg" } } });
writeFileSync("/tmp/final-bill-receipts.pdf", rp);
const RT = execSync("pdftotext -raw /tmp/final-bill-receipts.pdf -").toString().replace(/\s+/g, " ");
for (const w of ["Materials at cost", "3 receipts", "Dixieline", "Home Depot", "Lowe's", "$512.40", "Materials total", "$1,033.20", "Receipt copies", "No photo of this receipt on file", "copied in full at the end"]) if (!RT.includes(w)) bad.push("receipts: missing " + w);
const pagesR = Number((execSync("pdfinfo /tmp/final-bill-receipts.pdf").toString().match(/Pages:\s+(\d+)/) || [])[1]);
const imgs = execSync("pdfimages -list /tmp/final-bill-receipts.pdf").toString().split("\n").filter((l) => /jpeg|image/.test(l)).length;
if (imgs < 2) bad.push(`receipt photos not embedded (${imgs})`);
const nope = await buildFinalBillPdf({ ...rx, body: { final_bill: { ...rx.body.final_bill, attach_receipts: false } } }, { co, owners: ["Adam"] });
writeFileSync("/tmp/final-bill-nocopies.pdf", nope);
const NT = execSync("pdftotext -raw /tmp/final-bill-nocopies.pdf -").toString();
if (NT.includes("Receipt copies") || !NT.includes("Dixieline")) bad.push("attach off: copies still added or list missing");
console.log(`receipts bill: ${pagesR} pages`);
if (miss.length || bad.length) { console.log("FINAL BILL PDF FAIL:", miss.join(" | "), bad.join(" | ")); process.exit(1); }
console.log(`FINAL BILL PDF OK (${pdf.length} bytes)`);
