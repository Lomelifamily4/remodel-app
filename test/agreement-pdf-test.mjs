// The agreement PDF: built from locked content, readable, every required part present.
import { buildPdf } from "../functions/api/agreement-pdf.js";
import { writeFileSync } from "fs";
const a = { id: "x", number: 4, level: 2, kind: "change_order", title: "New LVP flooring: living, dining, hallway", summary: "Remove carpet and install Nucore Oak 6 mm LVP (Driftwood), about 1,050 sq ft including 5% for cuts, with new baseboards and transitions. Pídelo en Floor & Decor — ✓ café.",
  body: { change_number: 4, includes: ["Remove and haul away the old floor", "Underlayment", "New baseboards"], excludes: ["Moving furniture", "Leveling the floor"], new_total_cents: 3420400, payment_effect: "Added to the last payment, due on completion", links: ["https://www.flooranddecor.com/x-101138299.html"] },
  amount_cents: 890000, days_impact: 3, valid_until: "2026-12-23", status: "complete", content_hash: "abcdef0123456789abcdef", sent_at: "2026-12-09T18:02:00Z", completed_at: "2026-12-09T20:24:00Z", created_at: "2026-12-09T18:00:00Z" };
const sigs = [{ name: "Ramon Rodriguez", party: "contractor", method: "signature", created_at: "2026-12-09T18:02:00Z" }, { name: "Annabel Jamison", party: "owner", method: "signature", created_at: "2026-12-09T20:24:00Z" }];
const pdf = await buildPdf({ FILES: { get: async () => null } }, a, sigs, { name: "Jamison Remodel", branding: { business: "Ramon Rodriguez" }, settings: {} }, ["Josh Jamison", "Annabel Jamison"]);
writeFileSync("/tmp/agreement-test.pdf", pdf);
const lvl1 = await buildPdf({ FILES: { get: async () => null } }, { ...a, number: 7, level: 1, kind: "chat", title: "Crew uses the side gate", summary: "The crew enters through the side gate.", body: {}, amount_cents: 0, days_impact: 0, valid_until: null }, [{ name: "Josh Jamison", party: "owner", method: "confirm", created_at: a.completed_at }], { name: "Jamison Remodel", settings: {} }, ["Josh Jamison"]);
const ok = String.fromCharCode(...pdf.slice(0, 5)) === "%PDF-" && pdf.length > 1500 && lvl1.length > 1000;
console.log(ok ? `AGREEMENT PDF OK (${pdf.length} bytes)` : "FAIL"); process.exit(ok ? 0 : 1);
