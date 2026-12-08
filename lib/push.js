// Web push (RFC 8291 message encryption + RFC 8292 VAPID), using only the built-in WebCrypto.
// The signing keys are created once by the server and kept in the private R2 bucket (config/vapid.json),
// so nobody has to copy a private key by hand.

const enc = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64u = (s) => { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); s += "===".slice((s.length + 3) % 4); return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const concat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0); const o = new Uint8Array(n); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

async function hkdf(salt, ikm, info, bytes) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

export async function vapidKeys(env) {
  const got = await env.FILES.get("config/vapid.json");
  if (got) return JSON.parse(await got.text());
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
  const v = { publicKey: pub, privateJwk: jwk, created: new Date().toISOString() };
  await env.FILES.put("config/vapid.json", JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });
  const again = await env.FILES.get("config/vapid.json");
  return again ? JSON.parse(await again.text()) : v;
}

async function vapidHeader(endpoint, keys, subject) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey("jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.publicKey}`;
}

// Encrypt one message for one subscription (aes128gcm, single record).
export async function encryptPayload(sub, payloadText) {
  const uaPublic = unb64u(sub.keys.p256dh), authSecret = unb64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(enc.encode(payloadText), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

// Returns "sent", "gone" (subscription expired: archive it) or "failed".
export async function sendPush(env, sub, message, opts) {
  try {
    const keys = await vapidKeys(env);
    const body = await encryptPayload(sub, JSON.stringify(message));
    const r = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        TTL: String((opts && opts.ttl) || 86400), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        Urgency: (opts && opts.urgent) ? "high" : "normal", Authorization: await vapidHeader(sub.endpoint, keys, env.PUSH_SUBJECT || "mailto:marc@masonpacificconstruction.com"),
      },
      body,
    });
    if (r.status === 404 || r.status === 410) return "gone";
    return r.ok ? "sent" : "failed";
  } catch (e) { return "failed"; }
}
