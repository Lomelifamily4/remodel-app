// GET /api/file?id=<attachment id>&t=<sign-in token>
// Streams a private file after checking, as the signed-in person, that they're allowed to see it.
// The database rules decide: team-only files never reach customers. Never cached by shared caches.
import { json, asUser, isUuid, configured, heicToJpeg, isHeic } from "../../lib/server.js";

export async function onRequestGet({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const token = url.searchParams.get("t") || (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const say = (status, msg) => new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  if (!isUuid(id)) return say(404, "Not found.");
  if (!token) return say(401, "Not signed in. Close the app, open it again and tap the photo.");
  const rows = await asUser(env, token, "GET", `attachments?id=eq.${id}&select=storage_key,mime,kind`);
  if (rows === null) return say(401, "Sign-in pass expired. Go back to the app and tap the photo again.");
  if (!rows[0]) return say(404, "This photo isn't available to you, or it's still uploading.");
  const a = rows[0];
  // Older HEIC photos: serve a JPEG copy (made once, saved next to the original, original never changed).
  if (isHeic(a.mime)) {
    const jkey = a.storage_key + ".jpg";
    let j = await env.FILES.get(jkey);
    let bytes = j ? new Uint8Array(await j.arrayBuffer()) : null;
    if (!bytes) {
      const orig = await env.FILES.get(a.storage_key);
      if (orig) {
        bytes = await heicToJpeg(env, new Uint8Array(await orig.arrayBuffer()));
        if (bytes) await env.FILES.put(jkey, bytes, { httpMetadata: { contentType: "image/jpeg" }, customMetadata: { role: "jpeg-copy", of: a.storage_key } });
      }
    }
    if (bytes) return new Response(bytes, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-disposition": "inline", "referrer-policy": "no-referrer" } });
  }
  let obj = await env.FILES.get(a.storage_key);
  let body = obj && obj.body;
  if (!obj) {
    // Fall back to the Supabase copy.
    const k = env.SUPABASE_SERVICE_KEY; const h = { apikey: k }; if (/^eyJ/.test(k)) h.Authorization = `Bearer ${k}`;
    const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/authenticated/files/${a.storage_key}`, { headers: h });
    if (!r.ok) return say(404, "The photo file is missing from both storage copies (R2 and backup).");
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
