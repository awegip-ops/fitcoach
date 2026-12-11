// 연결되면 최신 파일을 받고, 끊기면 저장해 둔 파일로 실행한다.
const CACHE = 'fitcoach-v18';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.png', 'icon-192.png', 'icon-512.png',
  'js/app.js', 'js/calendar.js', 'js/device.js', 'js/dom.js', 'js/exercises.js', 'js/manage.js', 'js/plan.js',
  'js/repCounter.js', 'js/restTimer.js', 'js/simulator.js', 'js/sound.js', 'js/split.js', 'js/store.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
