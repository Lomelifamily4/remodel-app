// Change order PDF: one page on letterhead, refers to the signed contract, prices, as-needed loads, effect on payments, signatures.
import { buildChangeOrderPdf } from "../lib/change-order-pdf.js";
import { readFileSync, writeFileSync } from "fs";
import { execSync } from "child_process";
const png = readFileSync("public/brand/mp-logo-pdf.png");
const co = { legal_name: "Mason Pacific Construction, LLC", address: "1140 La Sombra Dr, San Marcos, CA 92078", phone: "(760) 505-7766", email: "bids@masonpacificconstruction.com", license: "1165129" };
const a = { number: 12, status: "complete", owner_signers: 1, content_hash: "abc123def456", created_at: "2026-12-18T04:00:00Z",
  body: { estimate: true, phase: 2, change_order: { of_number: 3, of_signed: "2026-12-14", phase_name: "Phase 2: Front yard demo" },
    contract: { title: "Demolish and haul off the front yard hardscape", company: co, owner_names: "Adam", project_address: "3736 Louisiana Street, San Diego, CA 92104", proposal_date: "2026-12-17",
      lines: [{ title: "Demolition and removal", unit: "day", price_cents: 150000, est_qty: 2 }, { title: "Debris haul-off", unit: "load", price_cents: 30000, est_qty: 0 }], est_total_cents: 300000 } } };
const sigs = [{ id: "s1", party: "contractor", name: "Marc Lomeli", email: "marc@x.com", created_at: "2026-12-18T04:10:00Z", image: png }, { id: "s2", party: "owner", name: "Adam", email: "adam@x.com", created_at: "2026-12-18T05:00:00Z", image: png }];
const pdf = await buildChangeOrderPdf(a, sigs, { logoPng: png });
writeFileSync("/tmp/change-order.pdf", pdf);
const T = execSync("pdftotext -raw /tmp/change-order.pdf -").toString().replace(/\s+/g, " ");
const pages = Number(execSync("pdfinfo /tmp/change-order.pdf | grep Pages | awk '{print $2}'").toString());
const must = ["MASON PACIFIC CONSTRUCTION, LLC", "CHANGE ORDER", "A-12", "Home improvement contract A-3, signed Dec 14, 2026", "Phase 2: Front yard demo", "Demolish and haul off the front yard hardscape",
  "$1,500.00 per day", "2 days = $3,000.00", "$300.00 per load", "As needed", "Price added (estimate)", "$3,000.00", "Plus $300.00 per load (debris haul-off) as needed",
  "Effect on payments and schedule", "All other terms of contract A-3 stay the same", "Marc Lomeli", "Signing record", "abc123def456"];
const miss = must.filter((m) => !T.includes(m));
if (miss.length || pages > 2 || /cancel/i.test(T)) { console.log("CHANGE ORDER PDF FAIL:", miss.join(" | "), pages, /cancel/i.test(T) ? "mentions cancel" : ""); process.exit(1); }
// With a scope and pictures (one an AI concept)
{ const b = JSON.parse(JSON.stringify(a)); b.body.contract.scope = "Front yard. Complete the decking and build the 10 x 12 pergola.\nBackyard. Grade and compact road base for the hot tub pad.";
  const pdf2 = await buildChangeOrderPdf(b, sigs, { logoPng: png, photos: [{ bytes: png, mime: "image/png", caption: "Deck layout" }, { bytes: png, mime: "image/png", caption: "Pergola", concept: true }] });
  writeFileSync("/tmp/change-order-photos.pdf", pdf2);
  const T2 = execSync("pdftotext -raw /tmp/change-order-photos.pdf -").toString().replace(/\s+/g, " ");
  const miss2 = ["Scope of work", "Complete the decking and build the 10 x 12 pergola.", "Grade and compact road base", "Site photos", "Deck layout", "Pergola · AI-generated concept for illustration only", "Signing record"].filter((m2) => !T2.includes(m2));
  if (miss2.length || /cancel/i.test(T2)) { console.log("CHANGE ORDER PHOTOS FAIL:", miss2.join(" | ")); process.exit(1); } }
console.log(`CHANGE ORDER PDF OK (${pages} page${pages > 1 ? "s" : ""})`);
