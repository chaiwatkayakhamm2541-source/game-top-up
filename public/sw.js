/*
 * RTS SPACE TOPUP service worker (owner 2026-12-07: install to home screen).
 * Deliberately tiny: it stores ONE file, the offline page, and nothing else.
 * Every page, API, payment, slip and order request goes to the network as usual;
 * the offline page is only shown when a page load fails with no connection.
 * Rule mirrored in src/lib/pwa.ts (SW_NEVER_TOUCH, tested).
 */
const CACHE = "rts-offline-v1";
const OFFLINE_URL = "/offline.html";
const NEVER_TOUCH = ["/api/", "/_serverFn/", "/auth/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  const path = new URL(req.url).pathname;
  if (NEVER_TOUCH.some((p) => path.startsWith(p))) return;
  event.respondWith(
    fetch(req).catch(() => caches.match(OFFLINE_URL).then((res) => res || Response.error())),
  );
});
