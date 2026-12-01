/* CMS 평촌 V2 초고속 정적 캐시 서비스 워커 (Build 20261201082207) */
const CACHE_NAME = "cms-v2-sw-20261201082207";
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

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/v2/")) return;
  if (url.pathname.endsWith("/sw.js")) return;

  // Stale-While-Revalidate: 로컬 SSD 캐시 4ms 즉시 반환 + 백그라운드 최신본 자동 갱신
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
