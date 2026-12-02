// 홈 화면 앱으로 설치할 수 있게 하고, 신호가 약할 때도 화면 틀이 열리게 합니다.
// 앱 화면 파일과 지도 라이브러리만 보관합니다. 카카오맵 검색 결과와 지도 그림은 보관하지 않고 항상 새로 받습니다.
const CACHE = 'matjip-shell-v24';
const SHELL = ['./', 'index.html', 'app.js', 'core.js', 'data.js', 'prices.js', 'regions.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin;
  if (!own && url.hostname !== 'cdnjs.cloudflare.com') return;
  // 항상 인터넷에서 먼저 받고, 실패했을 때만 보관해 둔 파일을 씁니다. 새 버전을 올리면 바로 반영됩니다.
  event.respondWith(
    (own ? fetch(req.url, { cache: 'no-cache' }) : fetch(req))
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: own }).then((hit) => {
          if (hit) return hit;
          if (req.mode === 'navigate') return caches.match('index.html');
          return Response.error();
        })
      )
  );
});
