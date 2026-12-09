/* 离线缓存：没信号时也能打开网站、看行程和看过的地图。
   改 index.html 里的 ?v= 时，把下面的 VERSION 和 SHELL 里的版本号一起改。 */
const VERSION = "v12";
const SHELL_CACHE = "shell-" + VERSION;
const DATA_CACHE = "data";
const TILE_CACHE = "tiles";
const TILE_MAX = 8000;
const SHELL = [
  "./", "index.html", "config.js", "manifest.webmanifest",
  "assets/app.js?v=12", "assets/style.css?v=12",
  "assets/vendor/leaflet/leaflet.js", "assets/vendor/leaflet/leaflet.css",
  "assets/vendor/leaflet/images/layers.png", "assets/vendor/leaflet/images/layers-2x.png",
  "assets/vendor/leaflet/images/marker-icon.png", "assets/vendor/leaflet/images/marker-icon-2x.png", "assets/vendor/leaflet/images/marker-shadow.png",
  "assets/icons/icon-192.png", "assets/icons/apple-touch-icon.png"
];
const TILE_HOSTS = ["server.arcgisonline.com", "tile.openstreetmap.org"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL);
    // 所有行程的数据也一起存下
    try {
      const data = await caches.open(DATA_CACHE);
      const r = await fetch("trips/index.json", { cache: "no-cache" });
      if (r.ok) {
        await data.put("trips/index.json", r.clone());
        const { trips } = await r.json();
        await Promise.all(trips.map((t) => fetch(`trips/${t.id}.json`, { cache: "no-cache" }).then((x) => x.ok && data.put(`trips/${t.id}.json`, x))));
      }
    } catch (err) { /* 没网就下次再存 */ }
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("shell-") && k !== SHELL_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (TILE_HOSTS.includes(url.hostname)) return e.respondWith(tile(req));
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") return e.respondWith(fresh(req, SHELL_CACHE, "index.html"));
  if (url.pathname.endsWith(".json") || url.pathname.endsWith("/config.js")) return e.respondWith(fresh(req, DATA_CACHE));
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) caches.open(SHELL_CACHE).then((c) => c.put(req, r.clone())); return r; })));
});

// 先上网拿最新的（最多等 4 秒），拿不到就用存下的
async function fresh(req, cacheName, fallback) {
  const cache = await caches.open(cacheName);
  const key = new URL(req.url); key.search = "";
  const net = fetch(req).then((r) => { if (r.ok) cache.put(key.href, r.clone()); return r; });
  net.catch(() => {});
  const timeout = new Promise((res) => setTimeout(res, 4000));
  try {
    const r = await Promise.race([net, timeout]);
    if (r) return r;
  } catch (err) { /* 离线 */ }
  const hit = (await cache.match(key.href)) || (fallback && (await caches.match(fallback))) || (await caches.match(req));
  return hit || net;
}

// 地图瓦片：看过的就存下来，离线时直接用
async function tile(req) {
  const cache = await caches.open(TILE_CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  try {
    const r = await fetch(req.url, { mode: "cors", credentials: "omit" });
    if (r.ok) { await cache.put(req.url, r.clone()); trim(cache); }
    return r;
  } catch (err) {
    return fetch(req); // 不支持跨域读取时按原样加载（不缓存）
  }
}
let trimming = false;
async function trim(cache) {
  if (trimming) return; trimming = true;
  try { const keys = await cache.keys(); for (let i = 0; i < keys.length - TILE_MAX; i++) await cache.delete(keys[i]); } finally { trimming = false; }
}

// 网页让我们“把这些瓦片存起来”（一键存离线地图）
self.addEventListener("message", (e) => {
  if (!e.data || e.data.type !== "prefetch") return;
  const urls = e.data.urls || [], port = e.ports[0];
  e.waitUntil((async () => {
    const cache = await caches.open(TILE_CACHE);
    let done = 0, failed = 0;
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i + 6).map(async (u) => {
        try {
          if (!(await cache.match(u))) { const r = await fetch(u, { mode: "cors", credentials: "omit" }); if (r.ok) await cache.put(u, r); else failed++; }
        } catch (err) { failed++; }
        done++;
      }));
      if (port) port.postMessage({ done, total: urls.length, failed });
    }
    if (port) port.postMessage({ done, total: urls.length, failed, end: true });
  })());
});
