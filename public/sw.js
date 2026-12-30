/* Offline shell. Pages, prices and account data always come from the server. */
const SHELL = "voltra-shell-v3";
const PHOTOS = "voltra-photos-v1";
const PHOTO_LIMIT = 120;
const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>You are offline</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-content:center;padding:2rem;font:16px/1.6 system-ui,sans-serif;background:#f7f7f4;color:#0d1014;color-scheme:light dark}h1{font-size:1.5rem;margin:0 0 .5rem}p{color:#5a6069;max-width:26rem}a{display:inline-block;margin-top:1rem;padding:.6rem 1.1rem;border-radius:8px;background:#1f3cff;color:#fff;text-decoration:none;font-weight:600}@media (prefers-color-scheme: dark){body{background:#0a0d12;color:#e8edf6}p{color:#a7b0bf}}</style></head>
<body><div><h1>You are offline</h1><p>Prices and stock change, so the shop needs a connection. Your cart is saved.</p><a href="">Try again</a></div></body></html>`;

self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== SHELL && name !== PHOTOS) await caches.delete(name);
    await self.clients.claim();
  })());
});

async function trim(name, limit) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)));
}

async function fromCache(request, name, limit) {
  const cache = await caches.open(name);
  const stored = await cache.match(request);
  if (stored) return stored;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
    await trim(name, limit);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => new Response(OFFLINE, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } })));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(fromCache(request, SHELL, 200));
  } else if (url.pathname.startsWith("/media/")) {
    event.respondWith(fromCache(request, PHOTOS, PHOTO_LIMIT));
  }
});
