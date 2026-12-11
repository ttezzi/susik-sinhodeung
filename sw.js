/* 악마들의 계획 PWA 최소 서비스워커 (홈 화면 바로가기 / 앱 설치 지원)
   최신 배포본이 즉시 반영되도록 항상 네트워크 우선으로 동작한다. */
self.addEventListener('install', function () {
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', function () {
  /* 네트워크 기본 동작 유지 (오래된 캐시 고착 방지) */
});
