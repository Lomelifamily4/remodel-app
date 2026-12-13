// POST /api/estimate-read  {project_id, attachment_id}  People with full money rights only (owner, job admin, lead with lead_full_money).
// Reads a proposal or bid PDF (or photo) that was just uploaded, with Claude, and returns estimate lines to pre-fill.
// Nothing is saved here: the person checks every line and taps Save.
import { json, bearer, caller, db, isUuid, configured, claudeJSON, rpcAsUser } from "../../lib/server.js";

const UNITS = ["day", "load", "each", "hour", "sqft", "lump", "at_cost", "included"];
const SYSTEM = `You read a contractor's proposal, bid or estimate for a home remodel job and return its priced line items.
Rules:
- One line per priced item in the proposal, in the order printed. Skip legal terms, notices, signatures and contact details.
- unit: "day" for per-day pricing, "load" for per-load, "hour", "sqft" (per square foot), "each", "lump" for a fixed price for the whole item,
  "at_cost" for items billed at cost with receipts, "included" for items included in another price at no extra charge.
- unit_price: the price per unit in US dollars as a number (1500 for "$1,500 per day"). 0 for at_cost and included.
- est_qty: the estimated quantity if the proposal states one; otherwise 1. For lump, 1.
- section: "base" for the work being proposed now; "addon" only for optional items, alternates or upgrades the proposal offers separately.
- details: one short plain sentence of what's included, from the proposal's own words.
- not_included: short list of what the proposal says is excluded.
- est_days: total working days if the proposal states or clearly implies it, else null.
- Never invent prices or quantities. If something can't be read, leave it out and say so in note.`;

function b64(bytes) {
  let s = ""; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

export async function onRequestPost({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, code: "no_ai", message: "Proposal reading isn't connected (Claude key missing). Add the lines by hand." }, 503);
  let body; try { body = await request.json(); } catch (e) { body = {}; }
  if (!isUuid(body.project_id) || !isUuid(body.attachment_id)) return json({ ok: false, code: "bad_request" }, 400);
  const token = bearer(request);
  const who = await caller(env, token, body.project_id);
  if (!who) return json({ ok: false, code: "not_allowed" }, 403);
  // Same rule as writing the estimate: the database's full_money() for this job, asked as this person.
  const full = await rpcAsUser(env, token, "full_money", { p: body.project_id }).catch(() => false);
  if (full !== true) return json({ ok: false, code: "not_allowed", message: "Only people who see the job's money can read a proposal into the estimate." }, 403);

  const a = (await db(env, "GET", `attachments?id=eq.${body.attachment_id}&project_id=eq.${body.project_id}&select=storage_key,mime,uploader`))[0];
  if (!a) return json({ ok: false, code: "not_found" }, 404);
  const isPdf = a.mime === "application/pdf";
  if (!isPdf && !/^image\/(jpeg|png|webp|gif)$/.test(a.mime)) return json({ ok: false, code: "unsupported", message: "Send a PDF or a photo of the proposal." }, 415);
  const obj = await env.FILES.get(a.storage_key);
  if (!obj) return json({ ok: false, code: "not_found" }, 404);
  const bytes = new Uint8Array(await obj.arrayBuffer());
  if (bytes.length > 25 * 1024 * 1024) return json({ ok: false, code: "too_large", message: "Too large to read. Add the lines by hand." }, 413);

  const source = { type: "base64", media_type: a.mime, data: b64(bytes) };
  const block = isPdf ? { type: "document", source } : { type: "image", source };
  const N = { type: ["number", "null"] }, S = { type: ["string", "null"] };
  const out = await claudeJSON(env, { model: env.RECEIPT_MODEL || "claude-sonnet-5-5", max_tokens: 3000, system: SYSTEM,
    schema: { type: "object", properties: {
      lines: { type: "array", items: { type: "object", properties: { title: { type: "string" }, details: S, unit: { type: "string", enum: UNITS }, unit_price: N, est_qty: N, section: { type: "string", enum: ["base", "addon"] } }, required: ["title", "unit", "section"] } },
      not_included: { type: "array", items: { type: "string" } }, est_days: N, note: S }, required: ["lines"] },
    content: [block, { type: "text", text: "Read the priced line items from this proposal." }] });
  if (!out) return json({ ok: false, code: "ai_error", message: "Couldn't read the proposal. Add the lines by hand.", detail: String(claudeJSON.lastError || "").slice(0, 200) }, 502);
  const num = (x, max) => (typeof x === "number" && isFinite(x) && x >= 0 && x < max ? Math.round(x * 100) / 100 : null);
  const lines = (Array.isArray(out.lines) ? out.lines : []).slice(0, 40).map((l) => {
    const unit = UNITS.includes(l.unit) ? l.unit : "each";
    const free = unit === "at_cost" || unit === "included";
    return { title: String(l.title || "").slice(0, 120), details: l.details ? String(l.details).slice(0, 300) : "", unit, section: l.section === "addon" ? "addon" : "base",
      unit_price: free ? 0 : num(l.unit_price, 1e7), est_qty: unit === "lump" ? 1 : (num(l.est_qty, 1e5) || 1) };
  }).filter((l) => l.title);
  return json({ ok: true, lines, not_included: (out.not_included || []).slice(0, 12).map((x) => String(x).slice(0, 160)), est_days: num(out.est_days, 1000), note: out.note ? String(out.note).slice(0, 300) : null });
}
