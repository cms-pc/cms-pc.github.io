/* CMS 평촌 V2 초고속 정적 캐시 서비스 워커 (Build 20261212134136) */
const CACHE_NAME = "cms-v2-sw-20261212134136";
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

  // 1) 콘텐츠 해시·버전 고정 자산(/v2/assets/*, /v2/partials/*, ?v=...) -> Cache-First (0ms 즉시 응답, 중복 통신 0!)
  const isImmutableAsset =
    url.pathname.startsWith("/v2/assets/") ||
    url.pathname.startsWith("/v2/partials/") ||
    ((url.pathname.endsWith("/cms-gas-shim.js") || url.pathname.endsWith("/cms-ext-shim.js")) && url.searchParams.has("v"));
  if (isImmutableAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req, { ignoreSearch: false }).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((resp) => {
            if (resp && resp.ok && resp.status === 200) {
              cache.put(req, resp.clone()).catch(() => {});
            }
            return resp;
          }).catch(() => new Response("Offline", { status: 503 }));
        })
      )
    );
    return;
  }

  // 2) HTML 문서:
  //    - 강제 새로고침(Cmd+R/F5) 또는 자동업데이터(?_v=) -> Network-First (1.8초 초과 시 캐시 폴백)
  //    - 일반 재방문·PWA 실행·iframe 진입 -> Stale-While-Revalidate (0.005초 즉시 페인트 + 백그라운드 최신화 + version.json 감지)
  const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
  if (isHtml) {
    const forceNet = url.searchParams.has("_v") || req.cache === "reload";
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        const net = fetch(req, { cache: forceNet ? "no-store" : "no-cache" })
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
          if (!forceNet) {
            event.waitUntil(net);
            return cached;
          }
          const fastFallback = new Promise((resolve) => setTimeout(() => resolve(null), 1800));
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

/* ===== 로그인 교사 전용 Web Push 알림 수신 · 클릭 이동 ===== */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    try { data = { body: event.data ? event.data.text() : "" }; } catch (__) { data = {}; }
  }
  const title = String(data.title || "CMS 평촌 교사 포털 알림");
  const body = String(data.body || "새로운 교사 알림이 도착했습니다.");
  const tag = String(data.tag || "cms-portal-push");
  const url = String(data.url || "/v2/#open=push_notice");
  const options = {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag,
    renotify: true,
    requireInteraction: Boolean(data.urgent),
    data: {
      url,
      open: String(data.open || "push_notice"),
      roomId: String(data.roomId || ""),
      noticeId: String(data.noticeId || ""),
      type: String(data.type || "notice")
    }
  };
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        clients.forEach((c) => {
          try { c.postMessage({ type: "CMS_PUSH_RECEIVED", payload: data }); } catch (_) {}
        });
      }).catch(() => {})
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const nd = (event.notification && event.notification.data) || {};
  const targetUrl = new URL(String(nd.url || "/v2/#open=push_notice"), self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        try {
          const u = new URL(c.url);
          if (u.origin === self.location.origin && u.pathname.startsWith("/v2/")) {
            if (typeof c.focus === "function") c.focus();
            c.postMessage({ type: "CMS_PUSH_OPEN", payload: nd });
            return;
          }
        } catch (_) {}
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      clients.forEach((c) => {
        try { c.postMessage({ type: "CMS_PUSH_SUB_CHANGED" }); } catch (_) {}
      });
    }).catch(() => {})
  );
});
