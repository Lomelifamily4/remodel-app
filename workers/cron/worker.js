// Remodel app timer. Cloudflare runs this every hour (Triggers -> Cron: "7 * * * *").
// It calls the app's /api/cron, which sends held emails, fixes missing file copies and writes backups to R2.
// Settings on this Worker: APP_URL (text), CRON_TOKEN (secret, same value as on the Pages project).
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(fetch(`${env.APP_URL}/api/cron`, { method: "POST", headers: { "x-cron-token": env.CRON_TOKEN } }));
  },
  async fetch() { return new Response("Remodel app timer. Nothing to see here.", { status: 200 }); },
};
