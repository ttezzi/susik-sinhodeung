/* 악마들의 계획 PWA 서비스워커 (오프라인 실행 + 기기 알림 클릭 지원)
   HTML/JS·낱말 자료는 최신 배포본 반영을 위해 네트워크 우선(오프라인 시 캐시 폴백),
   대용량 고정 리소스(아이콘·외부 번들)는 캐시 우선으로 동작한다. */
var SHELL_CACHE = 'ssd-shell-v1';
var ASSET_CACHE = 'ssd-assets-v2';
var CORE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './vendor/mqtt.min.js',
  './icons/icon-192.png',
  './icons/icon.svg',
  './icons/home-devil.svg'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(SHELL_CACHE).then(function (cache) {
      return Promise.all(CORE_URLS.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== SHELL_CACHE && k !== ASSET_CACHE) return caches.delete(k);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isStaticAsset(pathname) {
  return pathname.indexOf('/icons/') >= 0
    || pathname.indexOf('/vendor/') >= 0;
}
function isWords(pathname) { return pathname.indexOf('/words/') >= 0; }
// 새 ?v= 를 넣을 때 같은 파일의 옛 버전을 지운다
function putFresh(cache, req, res) {
  var url = new URL(req.url);
  return cache.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      var u = new URL(k.url);
      if (u.pathname === url.pathname && u.search !== url.search) return cache.delete(k);
    }));
  }).then(function () { return cache.put(req, res); });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  if (isStaticAsset(url.pathname)) {
    e.respondWith(
      caches.open(ASSET_CACHE).then(function (cache) {
        return cache.match(req).then(function (hit) {
          if (hit) return hit;
          return fetch(req).then(function (res) {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          });
        });
      })
    );
    return;
  }

  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        e.waitUntil(caches.open(isWords(url.pathname) ? ASSET_CACHE : SHELL_CACHE)
          .then(function (cache) { return putFresh(cache, req, copy); }).catch(function () {}));
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return undefined;
      });
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  var tag = event.notification && event.notification.tag;
  if (tag !== 'ssd-turn' && tag !== 'ssd-link-turn') return;
  event.notification.close();
  var targetPath = event.notification.data && event.notification.data.url;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
    var page = windows.find(function (w) { return targetPath && new URL(w.url).pathname === targetPath; }) || windows[0];
    return page ? page.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
