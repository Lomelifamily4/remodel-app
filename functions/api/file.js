// GET /api/file?id=<attachment id>&t=<sign-in token>
// Streams a private file after checking, as the signed-in person, that they're allowed to see it.
// The database rules decide: team-only files never reach customers. Never cached by shared caches.
import { json, asUser, isUuid, configured } from "../../lib/server.js";

export async function onRequestGet({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const token = url.searchParams.get("t") || (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!isUuid(id) || !token) return new Response("Not found", { status: 404 });
  const rows = await asUser(env, token, "GET", `attachments?id=eq.${id}&select=storage_key,mime,kind`);
  if (!rows || !rows[0]) return new Response("Not found", { status: 404 });
  const a = rows[0];
  let obj = await env.FILES.get(a.storage_key);
  let body = obj && obj.body;
  if (!obj) {
    // Fall back to the Supabase copy.
    const k = env.SUPABASE_SERVICE_KEY; const h = { apikey: k }; if (/^eyJ/.test(k)) h.Authorization = `Bearer ${k}`;
    const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/authenticated/files/${a.storage_key}`, { headers: h });
    if (!r.ok) return new Response("Not found", { status: 404 });
    body = r.body;
  }
  return new Response(body, {
    headers: {
      "content-type": a.mime,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-disposition": a.kind === "pdf" ? "inline" : "inline",
      "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
      "referrer-policy": "no-referrer",
    },
  });
}
