const CACHE_NAME = 'kakeibo-shell-v40';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/db/connection.js',
  './js/db/records.js',
  './js/db/receipts.js',
  './js/db/trash.js',
  './js/icons.js',
  './js/charts.js',
  './js/export.js',
  './js/github-sync.js',
  './js/receipt-scanner.js',
  './js/utils.js',
  './js/core/constants.js',
  './js/core/state.js',
  './js/core/ui-feedback.js',
  './js/core/pwa.js',
  './js/core/github-sync-controller.js',
  './js/core/recurring-engine.js',
  './js/core/page-transition.js',
  './js/core/router.js',
  './js/core/swipe-row.js',
  './js/core/bottom-sheet.js',
  './js/views/month.js',
  './js/views/folders.js',
  './js/views/annual.js',
  './js/views/settings.js',
  './js/views/backup.js',
  './js/views/guide.js',
  './js/views/changelog.js',
  './js/views/trash.js',
  './js/views/categories.js',
  './js/views/tags.js',
  './js/views/recurring.js',
  './js/sheets/tx-form-helpers.js',
  './js/sheets/tx-add-panes.js',
  './js/sheets/tx-add-sheet.js',
  './js/sheets/tx-edit-sheet.js',
  './js/sheets/tx-filter-sheet.js',
  './js/sheets/receipt-modal.js',
  './js/sheets/category-sheet.js',
  './js/sheets/tag-sheet.js',
  './js/sheets/recurring-sheet.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './guide/step-add.png',
  './guide/step-receipt.png',
  './guide/step-filter.png',
  './guide/step-edit.png',
  './guide/step-month.png',
  './guide/step-annual.png',
  './guide/step-category.png',
];

/**
 * GitHub Pages 等の HTTP キャッシュ（max-age）を回避してネットワークから最新を取得しキャッシュへ保存する
 * 全件取得に成功してから一括で cache.put することで、途中失敗による新旧ファイル混在を防止する
 */
async function cacheFreshAppShell(cache) {
  const fetchedEntries = await Promise.all(
    APP_SHELL_ASSETS.map(async (asset) => {
      const req = new Request(asset, { cache: 'reload' });
      const res = await fetch(req);
      if (!res || !res.ok) {
        throw new Error(`Failed to fetch fresh asset: ${asset}`);
      }
      return [asset, res];
    })
  );
  await Promise.all(
    fetchedEntries.map(([asset, res]) => cache.put(asset, res.clone()))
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
            cache.put('./index.html', networkResponse.clone()).catch(() => {});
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
          cache.put(request, networkResponse.clone()).catch(() => {});
        }
        return networkResponse;
      } catch {
        return new Response('', { status: 504 });
      }
    })()
  );
});
