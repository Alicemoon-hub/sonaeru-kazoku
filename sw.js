// 公開し直すたびに番号を上げる。上げないと家族の端末は古い画面のまま
const CACHE_NAME = 'sonaeru-v3';
const APP_FILES = [
  './', './index.html', './manifest.json', './css/style.css', './fonts/rounded.woff2',
  './js/app.js', './js/actions.js', './js/calc.js', './js/db.js', './js/files.js',
  './js/forms.js', './js/furigana.js', './js/store.js', './js/ui.js', './js/views.js', './js/wizard.js',
  './data/template.json',
  './icons/onigiri-180.png', './icons/onigiri-192.png', './icons/onigiri-512.png'
];

self.addEventListener('install', (event) => {
  // cache: 'reload' … ブラウザに残った古いファイルを新しい版に混ぜない
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        // 同じドメインに置いた別のアプリのキャッシュは消さない
        keys.filter((key) => key.startsWith('sonaeru-') && key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      return await fetch(request);
    } catch {
      if (request.mode === 'navigate') return cache.match('./index.html');
      return new Response('', { status: 503 });
    }
  })());
});
