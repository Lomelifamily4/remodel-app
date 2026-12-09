// Pass 1: every place an agreement happens gets the right level. Edge cases included.
import { createRequire } from "module"; const require = createRequire(import.meta.url);
const { agreementLevel: L, allowanceOverage: over } = require("../public/agreements.js");
const cases = [
  ["Change order +$8,900", { kind: "change_order", amount_cents: 890000 }, 2],
  ["Credit −$200 (work removed)", { kind: "change_order", amount_cents: -20000 }, 2],
  ["$0 change order (move vanity 6 in)", { kind: "change_order", amount_cents: 0 }, 2],
  ["Payment schedule", { kind: "payment_schedule" }, 2],
  ["Contract", { kind: "contract" }, 2],
  ["Finish choice +$64 over allowance", { kind: "finish_choice", over_allowance_cents: 6400 }, 2],
  ["Finish choice +$64 but still under the allowance", { kind: "finish_choice", over_allowance_cents: over(9000, 2000, 6400) }, 1],
  ["Third choice tips the allowance over by $40", { kind: "finish_choice", over_allowance_cents: over(9000, 8600, 4400) }, 2],
  ["Chat: 'use the side gate, not the front'", { kind: "chat" }, 1],
  ["Chat: 'move the outlet 2 ft, no charge'", { kind: "chat", changes_scope: true }, 2],
  ["Chat: same, light rules (other state)", { kind: "chat", changes_scope: true }, 1, "light"],
  ["Chat: 'add a day for the tile cure'", { kind: "chat", days_impact: 1 }, 2],
  ["Chat answered 'no change' but has a price", { kind: "chat", amount_cents: 15000 }, 2],
  ["Plan approval", { kind: "plan_approval" }, 1],
  ["Final walkthrough sign-off", { kind: "final_signoff" }, 1],
  ["Confirm schedule from paper contract", { kind: "schedule_confirm" }, 1],
  ["Payment receipt", { kind: "receipt" }, 0],
  ["Permit", { kind: "permit" }, 0],
];
let fail = 0;
for (const [name, a, want, rules] of cases) { const got = L(a, rules); if (got !== want) { fail++; console.log("FAIL", name, "got", got, "want", want); } }
console.log(fail ? `${fail} FAILED` : `AGREEMENT LEVELS OK (${cases.length} cases)`); process.exit(fail ? 1 : 0);
