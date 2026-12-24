// PotatoKit Service Worker：預先快取所有檔案，離線也能開。
// 每次修改網站內容後，把 VERSION 加 1，手機上的 App 才會抓到新版。
const VERSION = "v39";
const CACHE = `potatokit-${VERSION}`;

// 路徑相對於 sw.js 所在位置（網站根目錄），在 GitHub Pages 子路徑下也能用
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "assets/style.css",
  "assets/home.css",
  "assets/pwa.js",
  "assets/home.js",
  "assets/core.js",
  "assets/potatokit.avif",
  "assets/badge.avif",
  "assets/icons/favicon-64.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon.png",
  "tools/electricity/",
  "tools/electricity/index.html",
  "tools/electricity/electricity.css",
  "tools/electricity/rates.js",
  "tools/electricity/calc.js",
  "tools/electricity/i18n.js",
  "tools/electricity/app.js",
  "tools/speedtest/",
  "tools/speedtest/index.html",
  "tools/speedtest/speedtest.css",
  "tools/speedtest/engine.js",
  "tools/speedtest/i18n.js",
  "tools/speedtest/app.js",
  "tools/image-compress/",
  "tools/image-compress/index.html",
  "tools/image-compress/image.css",
  "tools/image-compress/compress.js",
  "tools/image-compress/zip.js",
  "tools/image-compress/i18n.js",
  "tools/image-compress/app.js",
  "tools/qrcode/",
  "tools/qrcode/index.html",
  "tools/qrcode/qrcode.css",
  "tools/qrcode/qr.js",
  "tools/qrcode/render.js",
  "tools/qrcode/i18n.js",
  "tools/qrcode/app.js",
  "tools/split/",
  "tools/split/index.html",
  "tools/split/split.css",
  "tools/split/split.js",
  "tools/split/i18n.js",
  "tools/split/app.js",
  "tools/pomodoro/",
  "tools/pomodoro/index.html",
  "tools/pomodoro/pomodoro.css",
  "tools/pomodoro/pomodoro.js",
  "tools/pomodoro/i18n.js",
  "tools/pomodoro/app.js",
  "tools/sign/",
  "tools/sign/index.html",
  "tools/sign/sign.css",
  "tools/sign/sign.js",
  "tools/sign/i18n.js",
  "tools/sign/app.js",
  "tools/draw/",
  "tools/draw/index.html",
  "tools/draw/draw.css",
  "tools/draw/draw.js",
  "tools/draw/i18n.js",
  "tools/draw/app.js",
  "tools/todo/",
  "tools/todo/index.html",
  "tools/todo/todo.css",
  "tools/todo/todo.js",
  "tools/todo/potato.js",
  "tools/todo/i18n.js",
  "tools/todo/app.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    // cache: "reload"：略過瀏覽器的 HTTP 快取（GitHub Pages 會暫存 10 分鐘），確保存進新版快取的是新檔案
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 頁面問「現在是哪一版」時回答（頁尾顯示版本號用）
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "version" && event.ports[0]) {
    event.ports[0].postMessage({ version: VERSION });
  }
});

// 點通知：回到發通知的那一頁（通知的 data.url），已經開著就切過去，沒有就打開
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || "./", self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(target)) || list[0];
      return open ? open.focus() : self.clients.openWindow(target);
    })
  );
});

// 先回快取（快），同時在背景向網路抓新版更新快取（stale-while-revalidate）
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      const res = await network;
      // Service Worker 不知道使用者選的語言，兩種都寫
      return res || new Response("離線中，且尚未快取這個頁面。\nYou're offline, and this page hasn't been saved for offline use yet.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    })
  );
});
