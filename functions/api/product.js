// POST /api/product  {project_id, attachment_id}  Reads a screenshot of a product page (name, brand, store, price, model).
// Used by the family's price requests and the team's shopping list. Nothing is saved here.
import { json, bearer, caller, db, isUuid, configured, claudeJSON } from "../../lib/server.js";

const KINDS = ["flooring", "paint", "tile", "lighting", "faucet", "cabinets", "doors", "appliance", "other"];
const SYSTEM = `You read a screenshot of a product page from a store (Home Depot, Lowe's, Floor & Decor, Sherwin-Williams, Amazon or any other) for a home remodel.
Return what is visible: product name (short, as a shopper would say it), brand, store, price in US dollars as a number, the price unit (each, sq ft, box, gallon), the model or item number, color or finish, and how much one box covers in sq ft if shown.
kind is your best guess of the category. If the screenshot is not a product page, set readable to false and say why in note. Never invent numbers.`;
function b64(bytes) { let s = ""; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }

export async function onRequestPost({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, code: "no_ai", message: "Reading isn't connected." }, 503);
  let body; try { body = await request.json(); } catch (e) { body = {}; }
  if (!isUuid(body.project_id) || !isUuid(body.attachment_id)) return json({ ok: false, code: "bad_request" }, 400);
  const who = await caller(env, bearer(request), body.project_id);
  if (!who || who.role === "sub") return json({ ok: false, code: "not_allowed" }, 403);
  const a = (await db(env, "GET", `attachments?id=eq.${body.attachment_id}&project_id=eq.${body.project_id}&select=storage_key,mime,uploader`))[0];
  if (!a) return json({ ok: false, code: "not_found" }, 404);
  if (!/^image\/(jpeg|png|webp|gif)$/.test(a.mime)) return json({ ok: false, code: "unsupported", message: "Send a screenshot (photo), not a file." }, 415);
  const obj = await env.FILES.get(a.storage_key); if (!obj) return json({ ok: false, code: "not_found" }, 404);
  const bytes = new Uint8Array(await obj.arrayBuffer());
  if (bytes.length > 15 * 1024 * 1024) return json({ ok: false, code: "too_large" }, 413);
  const S = { type: ["string", "null"] }, N = { type: ["number", "null"] };
  const out = await claudeJSON(env, { model: env.RECEIPT_MODEL || "claude-sonnet-5-5", max_tokens: 800, system: SYSTEM,
    schema: { type: "object", properties: { name: S, brand: S, store: S, price: N, unit: S, model: S, color: S, box_sq_ft: N, kind: { type: "string", enum: KINDS }, readable: { type: "boolean" }, note: S }, required: ["readable", "kind"] },
    content: [{ type: "image", source: { type: "base64", media_type: a.mime, data: b64(bytes) } }, { type: "text", text: "Read this product page." }] });
  if (!out) return json({ ok: false, code: "ai_error", message: "Couldn't read the screenshot. Type the name instead.", detail: String(claudeJSON.lastError || "").slice(0, 200) }, 502);
  const str = (x, n) => (x ? String(x).slice(0, n) : null);
  const num = (x) => (typeof x === "number" && isFinite(x) && x >= 0 && x < 1e6 ? Math.round(x * 100) / 100 : null);
  return json({ ok: true, readable: out.readable !== false && !!out.name, name: str(out.name, 120), brand: str(out.brand, 60), store: str(out.store, 60), price: num(out.price), unit: str(out.unit, 20),
    model: str(out.model, 60), color: str(out.color, 60), box_sq_ft: num(out.box_sq_ft), kind: KINDS.includes(out.kind) ? out.kind : "other", note: str(out.note, 200) });
}
