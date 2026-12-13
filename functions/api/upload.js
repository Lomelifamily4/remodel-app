// POST /api/upload (multipart form): one file from the app.
//   fields: file, project_id, client_id, kind (photo|video|voice|pdf), parent_kind?, parent_id?, caption?, markup?, private_to_team?
// Saves the file twice (Cloudflare R2 and Supabase storage) under the same key, then records it.
// A retry with the same client_id returns the first upload instead of making a duplicate.
import { copyNow } from "../../lib/backups.js";
import { json, bearer, caller, db, asUser, sniff, isUuid, isTeamRole, configured, heicToJpeg, isHeic } from "../../lib/server.js";

const MAX = { photo: 15, pdf: 25, voice: 25, video: 120 }; // MB
const PARENTS = ["message", "visit", "room", "activity", "task", "payment", "document", "cost", "punch", "selection", "room_item"];

export async function onRequestPost({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured", message: "File storage isn't connected yet." }, 503);
  let form; try { form = await request.formData(); } catch (e) { return json({ ok: false, code: "bad_body" }, 400); }
  const projectId = String(form.get("project_id") || "");
  const who = await caller(env, bearer(request), projectId);
  if (!who || who.role === "viewer") return json({ ok: false, code: "not_allowed", message: "Sign in again." }, 403);

  const clientId = String(form.get("client_id") || "").slice(0, 80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(clientId)) return json({ ok: false, code: "bad_client_id" }, 400);
  const existing = await db(env, "GET", `attachments?client_id=eq.${encodeURIComponent(clientId)}&select=*`);
  if (existing && existing[0]) {
    if (existing[0].project_id !== projectId || existing[0].uploader !== who.email) return json({ ok: false, code: "not_allowed" }, 403);
    return json({ ok: true, attachment: existing[0], duplicate: true });
  }

  const file = form.get("file");
  if (!file || typeof file === "string") return json({ ok: false, code: "no_file" }, 400);
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!buf.length) return json({ ok: false, code: "empty" }, 400);
  const t = Object.assign({}, sniff(buf) || {});
  if (!t.mime) t.kind = null;
  if (!t.kind) return json({ ok: false, code: "unsupported_type", message: "That file type isn't supported." }, 415);
  let kind = t.kind;
  const asked = String(form.get("kind") || "");
  if (asked === "voice" && (t.mime === "video/mp4" || t.mime === "audio/webm")) { kind = "voice"; }
  if (asked === "video" && t.mime === "audio/webm") { kind = "video"; t.mime = "video/webm"; } // Android / computer screen recordings
  if (buf.length > (MAX[kind] || 15) * 1024 * 1024) return json({ ok: false, code: "too_large", message: "That file is too large." }, 413);

  const parentKind = PARENTS.includes(String(form.get("parent_kind"))) ? String(form.get("parent_kind")) : null;
  const parentId = isUuid(form.get("parent_id")) ? String(form.get("parent_id")) : null;
  let privateToTeam = form.get("private_to_team") === "1";
  if (privateToTeam && !isTeamRole(who.role)) privateToTeam = false;
  if (parentKind === "cost" && !isTeamRole(who.role)) return json({ ok: false, code: "not_allowed" }, 403);
  if (parentKind === "cost") privateToTeam = true;
  // Subcontractors: only photos on their own visits, crew chat and punch items.
  if (who.role === "sub") {
    const table = { visit: "visits", message: "messages", punch: "punch_items" }[parentKind || "message"];
    if (!table) return json({ ok: false, code: "not_allowed" }, 403);
    if (parentId) { const seen = await asUser(env, bearer(request), "GET", `${table}?id=eq.${parentId}&select=id`); if (!seen || !seen[0]) return json({ ok: false, code: "not_allowed" }, 403); }
  }
  let markup = null; try { markup = form.get("markup") ? JSON.parse(String(form.get("markup"))) : null; } catch (e) {}
  if (markup && JSON.stringify(markup).length > 50000) markup = null;

  let key = `${projectId}/${crypto.randomUUID()}.${t.ext}`;
  // HEIC photos: keep the original untouched in R2, and save a JPEG as the main copy so Android and computers can show it.
  let data = buf;
  if (isHeic(t.mime)) {
    const jpg = await heicToJpeg(env, buf);
    if (jpg) {
      await env.FILES.put(key, buf, { httpMetadata: { contentType: t.mime }, customMetadata: { uploader: who.email, project: projectId, role: "original" } });
      key = key.replace(/\.[a-z0-9]+$/i, "") + ".jpg"; data = jpg; t.mime = "image/jpeg"; t.ext = "jpg";
    }
  }
  // Home 1: Cloudflare R2 (private bucket)
  await env.FILES.put(key, data, { httpMetadata: { contentType: t.mime }, customMetadata: { uploader: who.email, project: projectId } });
  await copyNow(env, key); // second R2 bucket (best effort; the hourly job fills any gaps)
  // Home 2: Supabase storage (private bucket "files"). If it fails, the R2 copy still stands and the nightly job retries.
  let supaOk = false;
  try {
    const k = env.SUPABASE_SERVICE_KEY;
    const h = { apikey: k, "content-type": t.mime, "x-upsert": "false" };
    if (/^eyJ/.test(k)) h.Authorization = `Bearer ${k}`;
    const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/files/${key}`, { method: "POST", headers: h, body: data });
    supaOk = r.ok;
  } catch (e) {}

  const row = {
    project_id: projectId, parent_kind: parentKind, parent_id: parentId, uploader: who.email, kind, mime: kind === "voice" && t.mime === "video/mp4" ? "audio/mp4" : t.mime,
    size_bytes: data.length, storage_key: key, private_to_team: privateToTeam, markup, caption: String(form.get("caption") || "").slice(0, 500) || null,
    captured_at: new Date().toISOString(), client_id: clientId, second_copy_ok: supaOk,
  };
  let saved;
  try { saved = await db(env, "POST", "attachments", [row]); }
  catch (e) {
    const again = await db(env, "GET", `attachments?client_id=eq.${encodeURIComponent(clientId)}&select=*`);
    if (again && again[0]) return json({ ok: true, attachment: again[0], duplicate: true });
    return json({ ok: false, code: "save_failed", message: "Couldn't save the file. Try again." }, 502);
  }
  return json({ ok: true, attachment: saved[0] });
}
