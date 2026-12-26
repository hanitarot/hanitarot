/* 하니타로 허브 서비스워커 — v4.0
   · HTML · JSON · manifest: 네트워크 우선(업데이트가 바로 반영) + 캐시 폴백
   · 이미지 · 스크립트 등 정적 파일: 캐시 우선 + 백그라운드 갱신
   · 첫 설치 때는 허브 껍데기와 아이콘만 미리 받는다 — 카드·안내 이미지는
     실제로 열어 본 것만 필요할 때 캐시에 쌓여서 첫 로드가 가볍다 */
const VERSION = 'v4-0-14';
const CACHE = 'hanitarot-hub-' + VERSION;
const SCOPE = self.registration.scope;

const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './logo-mark.png',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './assets/hero-mist.png',
  './assets/profile-silhouette.png'
];

function abs(path) {
  return new URL(path, SCOPE).href;
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(CORE.map(function (path) {
        return cache.add(new Request(abs(path), { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('hanitarot-hub-') === 0 && key !== CACHE) {
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

/* 문서·데이터는 네트워크 우선 — 수정한 문구와 카드 데이터가 캐시에 막히지 않는다 */
function isNetworkFirst(request, url) {
  if (request.mode === 'navigate') return true;
  if (url.pathname.slice(-1) === '/') return true;
  return /\.(?:html?|json|webmanifest)$/i.test(url.pathname);
}

function cacheable(response) {
  return !!response && response.status === 200 && response.type !== 'opaque' && response.type !== 'error';
}

function save(request, response) {
  if (!cacheable(response)) return;
  var copy = response.clone();
  caches.open(CACHE).then(function (cache) {
    return cache.put(request, copy);
  }).catch(function () {});
}

function lookup(request) {
  return caches.match(request).then(function (hit) {
    if (hit) return hit;
    return caches.match(request, { ignoreSearch: true });
  });
}

function networkFirst(request) {
  return fetch(request).then(function (response) {
    save(request, response);
    return response;
  }).catch(function () {
    return lookup(request).then(function (hit) {
      if (hit) return hit;
      if (request.mode === 'navigate') {
        return caches.match(abs('./index.html')).then(function (shell) {
          return shell || Response.error();
        });
      }
      return Response.error();
    });
  });
}

function staleWhileRevalidate(event, request) {
  var refresh = fetch(request).then(function (response) {
    save(request, response);
    return response;
  }).catch(function () {
    return null;
  });
  return caches.match(request).then(function (hit) {
    if (hit) {
      event.waitUntil(refresh);
      return hit;
    }
    return refresh.then(function (response) {
      return response || Response.error();
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;          // 외부 CDN · 집계 · MQTT는 손대지 않는다
  if (url.href.indexOf(SCOPE) !== 0) return;               // 허브 범위 밖은 그대로 통과
  if (request.headers.has('range')) return;                // 미디어 부분 요청은 그대로

  if (isNetworkFirst(request, url)) {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});
