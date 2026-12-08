// GET /api/version  Which version of the app is live (set by Cloudflare on each deploy).
export async function onRequestGet({ env }) {
  const v = env.CF_VERSION || {};
  return new Response(JSON.stringify({ id: v.id || null, tag: v.tag || null, timestamp: v.timestamp || null }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
