/* Remodel app service worker: opens the app offline (network first, so updates show right away) and shows push alerts. */
const APP = "ra-app-v52";
const SHELL = ["/", "/index.html", "/app.js", "/storelink.js", "/agreements.js", "/app.css", "/look-mp.css", "/i18n.js", "/config.js", "/vendor/supabase.js", "/manifest.webmanifest", "/brand/mp-remodeling-reverse.png", "/icons/mp-icon-192.png", "/icons/mp-apple-touch-icon-180.png", "/icons/mp-favicon-32.png", "/favicon.ico", "/brand/logo.png"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(APP).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("ra-app-") && k !== APP).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return; // files and data always come fresh, with access checks
  e.respondWith(fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(APP).then((c) => c.put(req.mode === "navigate" ? "/index.html" : req, copy)); }
    return r;
  }).catch(async () => (await caches.match(req)) || (req.mode === "navigate" ? caches.match("/index.html") : Response.error())));
});
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) { d = { title: "Remodel", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || "Remodel", { body: d.body || "", data: { url: d.url || "/" }, icon: "/icons/jr-icon-192.png", badge: "/icons/jr-icon-192.png" }),
    bumpBadge(),
  ]));
});
// Red number on the Home Screen icon: one more for each alert while the app is closed. The app sets the real count when opened.
const BADGE = "/__badge";
async function bumpBadge() {
  try {
    const c = await caches.open("ra-badge"); const old = await c.match(BADGE); const n = (old ? Number(await old.text()) || 0 : 0) + 1;
    await c.put(BADGE, new Response(String(n)));
    if (self.navigator.setAppBadge) await self.navigator.setAppBadge(n);
  } catch (x) {}
}
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(clients.matchAll({ type: "window" }).then((cs) => { for (const c of cs) { if ("focus" in c) { c.navigate(url); return c.focus(); } } return clients.openWindow(url); }));
});
