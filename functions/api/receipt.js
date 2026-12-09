// POST /api/receipt  {project_id, attachment_id}  Team only.
// Reads a receipt photo or PDF (already saved to R2) with Claude and returns the fields to pre-fill.
// Nothing is saved here: the person checks the numbers and taps Save.
import { json, bearer, caller, db, isUuid, isTeamRole, configured, claudeJSON } from "../../lib/server.js";

const TRADES = ["paint", "flooring", "lighting", "fixtures", "tile", "drywall", "plumbing", "electrical", "demo", "other"];
const PROMPT = `You read a store receipt or invoice for a home remodel job and return ONLY a JSON object, no other text:
{"vendor": string|null, "date": "YYYY-MM-DD"|null, "total": number|null, "tax": number|null,
 "trade": one of ${JSON.stringify(TRADES)}, "items": [{"name": string, "qty": number|null, "amount": number|null}],
 "readable": true|false, "note": string|null}
Rules:
- total is the final amount paid (after tax and discounts), in US dollars, as a number like 184.37.
- vendor is the store or company name as printed (e.g. "Home Depot", "Sherwin-Williams").
- trade is your best guess from the items (paint supplies -> "paint", outlets/wire -> "electrical", etc.); "other" if unclear.
- items: up to 15 main lines, short plain names.
- If you can't read the total with confidence, set total to null and readable to false and say why in note.
- Never invent numbers.`;

function b64(bytes) {
  let s = ""; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

export async function onRequestPost({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, code: "no_ai", message: "Receipt reading isn't connected (Claude key missing)." }, 503);
  let body; try { body = await request.json(); } catch (e) { body = {}; }
  if (!isUuid(body.project_id) || !isUuid(body.attachment_id)) return json({ ok: false, code: "bad_request" }, 400);
  const who = await caller(env, bearer(request), body.project_id);
  if (!who || !isTeamRole(who.role)) return json({ ok: false, code: "not_allowed" }, 403);

  const a = (await db(env, "GET", `attachments?id=eq.${body.attachment_id}&project_id=eq.${body.project_id}&select=storage_key,mime,kind`))[0];
  if (!a) return json({ ok: false, code: "not_found" }, 404);
  const isPdf = a.mime === "application/pdf";
  if (!isPdf && !/^image\/(jpeg|png|webp|gif)$/.test(a.mime)) return json({ ok: false, code: "unsupported", message: "This photo format can't be read. Fill in the numbers by hand." }, 415);
  const obj = await env.FILES.get(a.storage_key);
  if (!obj) return json({ ok: false, code: "not_found" }, 404);
  const bytes = new Uint8Array(await obj.arrayBuffer());
  if (bytes.length > 20 * 1024 * 1024) return json({ ok: false, code: "too_large", message: "Too large to read. Fill in the numbers by hand." }, 413);

  const source = { type: "base64", media_type: a.mime, data: b64(bytes) };
  const block = isPdf ? { type: "document", source } : { type: "image", source };
  const N = { type: ["number", "null"] }, S = { type: ["string", "null"] };
  const out = await claudeJSON(env, { model: env.RECEIPT_MODEL || "claude-sonnet-5-5", max_tokens: 1500, system: PROMPT.replace(/You read[\s\S]*?no other text:/, "You read a store receipt or invoice for a home remodel job. Return the fields with the result tool:"),
    schema: { type: "object", properties: { vendor: S, date: S, total: N, tax: N, trade: { type: "string", enum: TRADES },
      items: { type: "array", items: { type: "object", properties: { name: { type: "string" }, qty: N, amount: N }, required: ["name"] } }, readable: { type: "boolean" }, note: S }, required: ["total", "trade", "readable"] },
    content: [block, { type: "text", text: "Read this receipt." }] });
  if (!out) return json({ ok: false, code: "ai_error", message: "Couldn't read the receipt. Fill in the numbers by hand.", detail: String(claudeJSON.lastError || "").slice(0, 200) }, 502);
  const num = (x) => (typeof x === "number" && isFinite(x) && x >= 0 && x < 1e7 ? Math.round(x * 100) / 100 : null);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(out.date || "") ? out.date : null;
  return json({
    ok: true,
    vendor: out.vendor ? String(out.vendor).slice(0, 80) : null,
    date, total: num(out.total), tax: num(out.tax),
    trade: TRADES.includes(out.trade) ? out.trade : "other",
    items: Array.isArray(out.items) ? out.items.slice(0, 15).map((i) => ({ name: String(i.name || "").slice(0, 80), qty: num(i.qty), amount: num(i.amount) })).filter((i) => i.name) : [],
    readable: out.readable !== false && num(out.total) != null,
    note: out.note ? String(out.note).slice(0, 200) : null,
  });
}
