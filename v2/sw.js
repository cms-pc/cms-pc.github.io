/* CMS 평촌 V2 초고속 정적 캐시 서비스 워커 (Build 20261210081326) */
const CACHE_NAME = "cms-v2-sw-20261210081326";
const CACHE_PREFIX = "cms-v2-sw-";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event && event.data && event.data.type === "CMS_PURGE_SW_CACHES") {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)))
      )
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/v2/")) return;
  if (url.pathname.endsWith("/sw.js") || url.pathname.endsWith("/version.json")) return;

  // ★ HTML 문서는 Network-First (2.5초 초과/오프라인 시에만 캐시 폴백) -> Cmd+R 1회로 최신 UI 즉시 반영!
  const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
  if (isHtml) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        const net = fetch(req, { cache: "no-cache" })
          .then((resp) => {
            if (resp && resp.ok && resp.status === 200) {
              cache.put(req, resp.clone()).catch(() => {});
              return resp;
            }
            return null;
          })
          .catch(() => null);
        return cache.match(req, { ignoreSearch: false }).then((cached) => {
          if (!cached) {
            return net.then((r) => r || new Response("Offline", { status: 503 }));
          }
          const fastFallback = new Promise((resolve) => setTimeout(() => resolve(null), 2500));
          return Promise.race([net, fastFallback]).then((fresh) => {
            if (fresh) return fresh;
            event.waitUntil(net);
            return cached;
          });
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req, { ignoreSearch: false }).then((cached) => {
        const netPromise = fetch(req)
          .then((resp) => {
            if (resp && resp.ok && resp.status === 200) {
              cache.put(req, resp.clone()).catch(() => {});
            }
            return resp;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(netPromise);
          return cached;
        }
        return netPromise.then((resp) => resp || new Response("Offline", { status: 503 }));
      })
    )
  );
});
