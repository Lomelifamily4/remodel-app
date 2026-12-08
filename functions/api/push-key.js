// GET /api/push-key  -> {ok, publicKey}  The app needs this public key to turn on alerts on a phone.
import { json, bearer, caller, configured } from "../../lib/server.js";
import { vapidKeys } from "../../lib/push.js";

export async function onRequestGet({ request, env }) {
  if (!configured(env) || !env.FILES) return json({ ok: false, code: "not_configured" }, 503);
  const who = await caller(env, bearer(request));
  if (!who) return json({ ok: false, code: "not_allowed" }, 403);
  const k = await vapidKeys(env);
  return json({ ok: true, publicKey: k.publicKey });
}
