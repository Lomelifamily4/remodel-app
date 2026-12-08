// Checks the push encryption by decrypting it the way a phone would (RFC 8291).
import { encryptPayload, b64u, unb64u } from "../lib/push.js";
const enc = new TextEncoder(), dec = new TextDecoder();
async function hkdf(salt, ikm, info, n) { const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]); return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8)); }
const cat = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
const auth = crypto.getRandomValues(new Uint8Array(16));
const sub = { endpoint: "https://push.example.com/x", keys: { p256dh: b64u(uaPub), auth: b64u(auth) } };
const msg = JSON.stringify({ title: "Jamison Remodel", body: "Your painting visit changed. Please confirm.", url: "/#visit/abc" });
const body = await encryptPayload(sub, msg);
const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
const asKey = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
const ikm = await hkdf(auth, ecdh, cat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, k, ct));
const out = dec.decode(pt.slice(0, pt.lastIndexOf(2)));
console.log(out === msg ? "PUSH ENCRYPTION OK" : "MISMATCH: " + out);
// VAPID signature check
const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const store = { data: null, async get() { return this.data ? { text: async () => this.data } : null; }, async put(_k, v) { this.data = v; } };
const { vapidKeys } = await import("../lib/push.js");
const v = await vapidKeys({ FILES: store });
console.log(unb64u(v.publicKey).length === 65 && v.privateJwk.d ? "VAPID KEYS OK" : "VAPID BAD");
