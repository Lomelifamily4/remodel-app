// GET /api/health  Quick self-check of the server connections. Shows only ok / not ok, never any key.
export async function onRequestGet({ env }) {
  const out = {};
  const has = (k) => (env[k] ? "set" : "MISSING");
  for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_KEY", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "MAIL_FROM", "APP_URL"]) out[k] = has(k);
  out.service_key_kind = env.SUPABASE_SERVICE_KEY ? (/^sb_secret_/.test(env.SUPABASE_SERVICE_KEY) ? "secret key" : /^eyJ/.test(env.SUPABASE_SERVICE_KEY) ? "legacy service_role key" : /^sb_publishable_/.test(env.SUPABASE_SERVICE_KEY) ? "WRONG: this is the publishable key" : "unrecognized format") : "none";
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) {
    const k = env.SUPABASE_SERVICE_KEY; const h = { apikey: k }; if (/^eyJ/.test(k)) h.Authorization = `Bearer ${k}`;
    try {
      const r = await fetch(`${env.SUPABASE_URL}/rest/v1/members?select=email,role&limit=50`, { headers: h });
      const t = await r.text();
      out.database = r.ok ? `ok (${JSON.parse(t).length} people)` : `FAILED ${r.status}: ${t.slice(0, 200)}`;
    } catch (e) { out.database = "FAILED: " + String(e.message || e).slice(0, 200); }
    try {
      const r = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users?per_page=1`, { headers: h });
      out.sign_in_admin = r.ok ? "ok" : `FAILED ${r.status}: ${(await r.text()).slice(0, 200)}`;
    } catch (e) { out.sign_in_admin = "FAILED: " + String(e.message || e).slice(0, 200); }
  }
  out.files_bucket = env.FILES ? "connected" : "MISSING";
  out.voice_ai = env.AI ? "connected" : "MISSING";
  out.photo_converter = env.IMAGES ? "connected" : "MISSING";
  return new Response(JSON.stringify(out, null, 2), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
