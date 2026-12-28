// Shared helpers for the Cloudflare Pages Functions. Runs only on the server.
//
// Environment: plain settings and bindings are in wrangler.toml; secrets are set in Cloudflare > remodel-app > Settings > Variables and secrets:
//   SUPABASE_URL           text    e.g. https://abcd1234.supabase.co
//   SUPABASE_ANON_KEY      text    the publishable key (same one as config.js)
//   SUPABASE_SERVICE_KEY   secret  the secret key (never in the browser, never in chat)
//   RESEND_API_KEY         secret  Resend key with sending access
//   MAIL_FROM              text    e.g. Jamison Remodel <remodel@masonpacificconstruction.com>
//   APP_URL                text    e.g. https://remodel.masonpacificconstruction.com
//   ANTHROPIC_API_KEY      secret  for translation
//   TRANSLATE_MODEL        text    optional, defaults to claude-haiku-5-5
//   FILES                  R2 bucket binding -> remodel-app-files
//   AI                     Workers AI binding (voice note transcription)

export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const bearer = (req) => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
export const escHtml = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ""));

export function configured(env) {
  return !!(env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_KEY);
}

function svcHeaders(env, extra) {
  const k = env.SUPABASE_SERVICE_KEY;
  const h = { apikey: k, "content-type": "application/json", Prefer: "return=representation" };
  if (/^eyJ/.test(k)) h.Authorization = `Bearer ${k}`;
  return Object.assign(h, extra || {});
}
// Server-key database call (bypasses row rules: only after the caller's access is checked).
export async function db(env, method, path, body, extra) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers: svcHeaders(env, extra), body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`db ${method} ${path.split("?")[0]} ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
// Database call as the signed-in person, so the row rules decide what they can see.
export async function asUser(env, token, method, path, body) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method, headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "content-type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) return null;
  return t ? JSON.parse(t) : null;
}
export async function rpcAsUser(env, token, fn, args) {
  return asUser(env, token, "POST", `rpc/${fn}`, args || {});
}

// Who is calling, and their role on this project (null if not a member).
export async function caller(env, token, projectId) {
  if (!token) return null;
  const u = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` } });
  if (!u.ok) return null;
  const user = await u.json();
  const email = String(user.email || "").toLowerCase();
  if (!projectId) return { email, role: null };
  if (!isUuid(projectId)) return null;
  const role = await rpcAsUser(env, token, "my_role", { p: projectId });
  if (!role) return null;
  return { email, role };
}
export const isTeamRole = (r) => ["owner", "admin", "lead"].includes(r);

/* ---------------- email (Resend) ---------------- */
export async function sendEmail(env, { to, subject, text, html, attachments }) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return { ok: false, error: "email_not_configured" };
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html: brandEmail(env, html || textToHtml(text)), reply_to: env.REPLY_TO || undefined, attachments: attachments && attachments.length ? attachments : undefined }),
    });
    if (!r.ok) return { ok: false, error: `resend ${r.status}: ${(await r.text()).slice(0, 200)}` };
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
// The one-page "Add the app to your home screen" guide (public/guides, built by tools/home-screen-guide/build.py),
// attached to every invite. If it can't be read, the invite still goes out without it.
export async function homeScreenGuide(env, lang) {
  const name = lang === "es" ? "add-to-home-screen-es.pdf" : "add-to-home-screen-en.pdf";
  try {
    if (!env.ASSETS) return [];
    const r = await env.ASSETS.fetch(new Request("https://assets.local/guides/" + name));
    if (!r.ok) return [];
    const bytes = new Uint8Array(await r.arrayBuffer());
    let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return [{ filename: lang === "es" ? "Agregar la app a tu pantalla de inicio.pdf" : "Add the app to your home screen.pdf", content: btoa(s) }];
  } catch (e) { return []; }
}
// Every email carries the Mason Pacific logo on top and a short footer (the in-app header keeps each project's own logo).
export function brandEmail(env, inner) {
  if (!inner) return undefined;
  const base = String((env && env.APP_URL) || "https://remodel-app.marc-lomeli.workers.dev").replace(/\/$/, "");
  return `<div style="background:#FBFAF6;padding:20px 12px"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #D9DFE5;border-radius:14px;padding:20px">
    <img src="${escHtml(base)}/brand/mp-logo-email.png" alt="Mason Pacific Remodeling" width="120" height="81" style="display:block;width:120px;height:auto;margin:0 0 16px">
    ${inner}
    <div style="border-top:1px solid #D9DFE5;margin-top:18px;padding-top:10px;font-family:Arial,sans-serif;font-size:12px;color:#46586B">Sent by the Mason Pacific Remodeling app</div></div></div>`;
}
function textToHtml(text) {
  if (!text) return "";
  const link = (t) => escHtml(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#0B1F3A">${u}</a>`);
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0B1F3A">${String(text).split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${p.split("\n").map(link).join("<br>")}</p>`).join("")}</div>`;
}
export function emailHtml(lines, button) {
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#0B1F3A;max-width:560px">
    <div style="width:28px;height:3px;background:#C9A24B;border-radius:2px;margin:0 0 14px"></div>
    ${lines.map((l) => `<p style="margin:0 0 12px">${escHtml(l)}</p>`).join("")}
    ${button ? `<p style="margin:18px 0"><a href="${escHtml(button.url)}" style="display:inline-block;background:#0B1F3A;color:#fff;text-decoration:none;padding:13px 22px;border-radius:12px;font-weight:bold">${escHtml(button.label)}</a></p>` : ""}
  </div>`;
}

/* ---------------- files ---------------- */
// Check the real file type from its first bytes, not the name.
export function sniff(b) {
  const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg", kind: "photo" };
  if (b[0] === 0x89 && s(1, 3) === "PNG") return { mime: "image/png", ext: "png", kind: "photo" };
  if (s(0, 4) === "RIFF" && s(8, 4) === "WEBP") return { mime: "image/webp", ext: "webp", kind: "photo" };
  if (s(0, 4) === "%PDF") return { mime: "application/pdf", ext: "pdf", kind: "pdf" };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: "audio/webm", ext: "webm", kind: "voice" };
  if (s(4, 4) === "ftyp") {
    const brand = s(8, 4);
    if (/heic|heix|mif1|msf1|hevc/.test(brand)) return { mime: "image/heic", ext: "heic", kind: "photo" };
    if (/M4A |M4B /.test(brand)) return { mime: "audio/mp4", ext: "m4a", kind: "voice" };
    if (/qt  /.test(brand)) return { mime: "video/quicktime", ext: "mov", kind: "video" };
    return { mime: "video/mp4", ext: "mp4", kind: "video" }; // isom, mp41, mp42, iso5 ... (iPhone voice notes are also mp4: kind decided by the caller)
  }
  return null;
}

// HEIC (iPhone/Samsung) -> JPEG with Cloudflare Images, so every phone can show it. Returns bytes or null.
export async function heicToJpeg(env, bytes) {
  if (!env.IMAGES || !bytes || bytes.length > 20 * 1024 * 1024) return null;
  try {
    const stream = new Blob([bytes]).stream();
    const r = (await env.IMAGES.input(stream).transform({ width: 2400, height: 2400, fit: "scale-down" }).output({ format: "image/jpeg", quality: 85 })).response();
    if (!r.ok) return null;
    const out = new Uint8Array(await r.arrayBuffer());
    return out.length > 3 && out[0] === 0xff && out[1] === 0xd8 ? out : null;
  } catch (e) { console.error("heic convert", e && e.message); return null; }
}
// A receipt photo made small enough for a PDF page (2026-12-27): 1200 px JPEG. PNG, HEIC and big photos go through Cloudflare
// Images; small JPEGs pass as they are. Returns {bytes, mime} or null.
export async function photoForPdf(env, bytes, mime) {
  if (!bytes || !bytes.length) return null;
  const jpg = /jpe?g/.test(mime || "") && bytes[0] === 0xff && bytes[1] === 0xd8;
  if (jpg && bytes.length <= 300 * 1024) return { bytes, mime: "image/jpeg" };
  if (env.IMAGES && bytes.length <= 20 * 1024 * 1024) {
    try {
      const r = (await env.IMAGES.input(new Blob([bytes]).stream()).transform({ width: 1200, height: 1200, fit: "scale-down" }).output({ format: "image/jpeg", quality: 72 })).response();
      if (r.ok) { const out = new Uint8Array(await r.arrayBuffer()); if (out.length > 3 && out[0] === 0xff && out[1] === 0xd8) return { bytes: out, mime: "image/jpeg" }; }
    } catch (e) { console.error("photo for pdf", e && e.message); }
  }
  return jpg || /png/.test(mime || "") ? { bytes, mime: jpg ? "image/jpeg" : "image/png" } : null;
}
export const isHeic = (mime) => /^image\/hei[cf]$/.test(mime || "");

// Ask Claude for structured output through a forced tool call, so line breaks or quotes in the text can't break the reply.
// Ask Claude for a structured answer through a "result" tool. Some newer models refuse a forced tool choice;
// then we ask again letting the model choose, tell it to use the tool, and also accept plain JSON text as a fallback.
export async function claudeJSON(env, { model, system, content, schema, max_tokens }) {
  const call = (forced) => fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: max_tokens || 2000,
      system: forced ? system : `${system || ""}\n\nAnswer only by calling the "result" tool once. No other text.`,
      tools: [{ name: "result", description: "Return the result.", input_schema: schema }], tool_choice: forced ? { type: "tool", name: "result" } : { type: "auto" },
      messages: [{ role: "user", content }] }),
  });
  let r = await call(!claudeJSON.noForce[model]);
  if (!r.ok) {
    const t = (await r.text()).slice(0, 300);
    if (r.status === 400 && /tool_choice/.test(t) && !claudeJSON.noForce[model]) { claudeJSON.noForce[model] = true; r = await call(false); }
    else { console.error("claude", r.status, t); claudeJSON.lastError = `${r.status}: ${t}`; return null; }
    if (!r.ok) { const t2 = (await r.text()).slice(0, 300); console.error("claude", r.status, t2); claudeJSON.lastError = `${r.status}: ${t2}`; return null; }
  }
  const j = await r.json();
  const tu = (j.content || []).find((c) => c.type === "tool_use");
  if (tu) return tu.input;
  const txt = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  const m = txt.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
  claudeJSON.lastError = "no structured answer"; return null;
}
claudeJSON.noForce = {};
