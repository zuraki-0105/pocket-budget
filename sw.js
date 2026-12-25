const CACHE_NAME = 'kakeibo-shell-v21';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/icons.js',
  './js/charts.js',
  './js/export.js',
  './js/github-sync.js',
  './js/utils.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './guide/step-add.png',
  './guide/step-edit.png',
  './guide/step-month.png',
  './guide/step-annual.png',
  './guide/step-category.png',
];

/**
 * GitHub Pages 等の HTTP キャッシュ（max-age）を回避してネットワークから最新を取得しキャッシュへ保存する
 */
async function cacheFreshAppShell(cache) {
  await Promise.all(
    APP_SHELL_ASSETS.map(async (asset) => {
      const req = new Request(asset, { cache: 'reload' });
      const res = await fetch(req);
      if (!res || !res.ok) {
        throw new Error(`Failed to fetch fresh asset: ${asset}`);
      }
      await cache.put(asset, res.clone());
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cacheFreshAppShell(cache))
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  // 設定右上の更新ボタンからの強制キャッシュ再取得リクエスト（IndexedDBには一切触れない）
  if (event.data.type === 'FORCE_REFRESH') {
    const port = event.ports && event.ports[0];
    event.waitUntil(
      (async () => {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cacheFreshAppShell(cache);
          if (port) port.postMessage({ ok: true });
        } catch (err) {
          if (port) {
            port.postMessage({ ok: false, error: String(err) });
          }
        }
      })()
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      if (request.mode === 'navigate') {
        const cachedIndex =
          (await cache.match('./index.html')) ||
          (await cache.match('./'));
        if (cachedIndex) {
          return cachedIndex;
        }
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            cache.put('./index.html', networkResponse.clone());
          }
          return networkResponse;
        } catch {
          return new Response('オフラインです。再読み込みをお試しください。', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      }

      const cached = await cache.match(request);
      if (cached) {
        return cached;
      }

      try {
        const networkResponse = await fetch(request);
        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === 'basic'
        ) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        return new Response('', { status: 504 });
      }
    })()
  );
});
