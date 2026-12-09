// Store links: name, store and item number come from the link itself.
import { createRequire } from "module"; const require = createRequire(import.meta.url);
const { parseStoreLink } = require("../public/storelink.js");
const cases = [
  ["https://www.homedepot.com/p/BEHR-ULTRA-5-gal-Exterior-Satin-Paint-985005/202950367", { store: "Home Depot", item_no: "202950367", name: "BEHR ULTRA 5 gal Exterior Satin Paint 985005" }],
  ["Check this https://www.homedepot.com/p/312345678?MERCH=REC", { store: "Home Depot", item_no: "312345678", name: null }],
  ["https://www.lowes.com/pd/Kichler-Lara-3-Light-Black-Vanity-Light/5013345017", { store: "Lowe's", item_no: "5013345017", name: "Kichler Lara 3 Light Black Vanity Light" }],
  ["https://www.flooranddecor.com/vinyl-plank/nucore-oak-driftwood-rigid-core-luxury-vinyl-plank-101138299.html", { store: "Floor & Decor", item_no: "101138299", name: "nucore oak driftwood rigid core luxury vinyl plank" }],
  ["https://www.sherwin-williams.com/en-us/color/color-family/white-paint-colors/sw7006-extra-white", { store: "Sherwin Williams", item_no: null, name: null }],
  ["javascript:alert(1)", null],
  ["not a link", null],
];
let ok = true;
for (const [inp, want] of cases) {
  const got = parseStoreLink(inp);
  const pass = want === null ? got === null : got && Object.entries(want).every(([k, v]) => got[k] === v) && got.url.startsWith("https://");
  if (!pass) { ok = false; console.log("FAIL", inp, JSON.stringify(got)); }
}
console.log(ok ? "STORE LINKS OK" : "FAIL"); process.exit(ok ? 0 : 1);
