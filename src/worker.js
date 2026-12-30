// Remodel app: Cloudflare Worker entry.
// Serves the app from public/ (static assets) and the server endpoints under /api/.
// The hourly timer (crons in wrangler.toml) runs the backup and held-email job directly.
import * as upload from "../functions/api/upload.js";
import * as file from "../functions/api/file.js";
import * as translate from "../functions/api/translate.js";
import * as people from "../functions/api/people.js";
import * as notify from "../functions/api/notify.js";
import * as cron from "../functions/api/cron.js";
import * as backup from "../functions/api/backup.js";
import * as pushKey from "../functions/api/push-key.js";
import * as health from "../functions/api/health.js";
import * as version from "../functions/api/version.js";
import * as receipt from "../functions/api/receipt.js";
import * as estimateRead from "../functions/api/estimate-read.js";
import * as product from "../functions/api/product.js";
import * as agreementPdf from "../functions/api/agreement-pdf.js";
import * as crewNotify from "../functions/api/crew-notify.js";

const ROUTES = {
  "/api/upload": upload, "/api/file": file, "/api/translate": translate, "/api/people": people,
  "/api/notify": notify, "/api/cron": cron, "/api/backup": backup, "/api/push-key": pushKey, "/api/health": health, "/api/version": version, "/api/receipt": receipt, "/api/estimate-read": estimateRead, "/api/product": product, "/api/agreement-pdf": agreementPdf, "/api/crew-notify": crewNotify,
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      const mod = ROUTES[url.pathname];
      if (!mod) return new Response(JSON.stringify({ ok: false, code: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });
      const name = request.method === "GET" ? "onRequestGet" : request.method === "POST" ? "onRequestPost" : null;
      const handler = name && mod[name];
      if (!handler) return new Response("Method not allowed", { status: 405 });
      try {
        return await handler({ request, env, waitUntil: (p) => ctx.waitUntil(p) });
      } catch (e) {
        console.error("api error", url.pathname, e && e.message);
        return new Response(JSON.stringify({ ok: false, code: "server_error", message: "Something went wrong: " + String((e && e.message) || e).slice(0, 240) }), { status: 500, headers: { "content-type": "application/json" } });
      }
    }
    return env.ASSETS.fetch(request);
  },
  // Hourly: send held emails, repair missing file copies, back up to R2 (full backup at 2 AM Pacific).
  async scheduled(event, env, ctx) {
    const token = env.CRON_TOKEN || "timer";
    const req = new Request("https://timer.internal/api/cron", { method: "POST", headers: { "x-cron-token": token } });
    ctx.waitUntil(cron.onRequestPost({ request: req, env: Object.assign({}, env, { CRON_TOKEN: token }), waitUntil: (p) => ctx.waitUntil(p) }));
  },
};
