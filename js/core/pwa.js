/**
 * エラー境界・永続ストレージ・Service Worker 登録およびアプリ更新制御
 */

import { isQuotaExceededError } from '../db.js';
import { renderUiIcon } from '../icons.js';
import { escapeHtml } from '../utils.js';
import { renderBottomNav, renderCurrentRoute } from './router.js';
import { dom, state } from './state.js';
import { showQuotaErrorToast, showToast } from './ui-feedback.js';

export function setupGlobalErrorBoundary() {
  window.addEventListener('error', (event) => {
    if (event.error) {
      console.error('[GlobalError]', event.error);
      showToast('予期しないエラーが発生しました。操作をやり直してください。', 'error');
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    console.error('[UnhandledRejection]', event.reason);
    if (isQuotaExceededError(event.reason)) {
      showQuotaErrorToast();
    } else {
      showToast('処理中にエラーが発生しました。', 'error');
    }
  });
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const persisted = await navigator.storage.persist();
      state.storagePersisted = persisted;
    }
  } catch {
    // 非対応環境では無音スキップ
  }
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  // 初回インストール時の clients.claim() による不要な自動リロードを防ぐため、起動時の既存 controller 有無を記録
  const hadControllerOnBoot = Boolean(navigator.serviceWorker.controller);

  const watchInstallingWorker = (worker) => {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (
        worker.state === 'installed' &&
        navigator.serviceWorker.controller
      ) {
        showUpdateBanner(worker);
      }
    });
  };

  const initRegistration = async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', {
        scope: './',
        updateViaCache: 'none',
      });
      state.swRegistration = reg;

      if (reg.waiting && navigator.serviceWorker.controller) {
        showUpdateBanner(reg.waiting);
      }
      if (reg.installing) {
        watchInstallingWorker(reg.installing);
      }

      reg.addEventListener('updatefound', () => {
        watchInstallingWorker(reg.installing);
      });

      // 起動直後に最新バージョンの有無をネットワーク確認
      reg.update().catch(() => {});

      // ホーム画面PWAのフォアグラウンド復帰時にも自動チェック
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          reg.update().catch(() => {});
        }
      });
    } catch (err) {
      console.warn('Service Worker registration skipped:', err);
    }
  };

  // キャッシュ起動で既に load 完了済みでも確実に登録・更新監視を開始する
  if (document.readyState === 'complete') {
    initRegistration();
  } else {
    window.addEventListener('load', initRegistration, { once: true });
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadControllerOnBoot && !state.swUpdateRequested) return;
    if (state.swReloading) return;
    state.swReloading = true;
    window.location.reload();
  });
}

function requestSkipWaitingWithFallback(worker) {
  if (!worker || worker.state === 'redundant') {
    window.location.reload();
    return;
  }
  state.swUpdateRequested = true;
  try {
    worker.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    window.location.reload();
    return;
  }
  // 万一 controllerchange が発火せずハングするのを防ぐタイムアウトフォールバック
  window.setTimeout(() => {
    if (!state.swReloading) {
      state.swReloading = true;
      window.location.reload();
    }
  }, 4000);
}

export function applyWaitingAppUpdate() {
  if (!state.waitingWorker) return false;
  if (dom.updateApplyBtn) {
    dom.updateApplyBtn.disabled = true;
    dom.updateApplyBtn.textContent = '更新中...';
  }
  requestSkipWaitingWithFallback(state.waitingWorker);
  return true;
}

function showUpdateBanner(worker) {
  state.waitingWorker = worker;
  dom.updateBanner.hidden = false;
  renderBottomNav();
  if (state.route?.view === 'settings' || state.route?.view === 'changelog') {
    renderCurrentRoute('none');
  }
}

export function renderDbUnavailableScreen(message) {
  dom.header.innerHTML = `<div class="header-bar"><h1 class="header-title">家計簿</h1></div>`;
  dom.fab.hidden = true;
  dom.bottomNav.hidden = true;
  dom.main.innerHTML = `
    <section class="error-screen">
      <div class="error-screen__icon">${renderUiIcon('alert', 'error-screen__svg')}</div>
      <h2 class="error-screen__title">データを保存できません</h2>
      <p class="error-screen__text">${escapeHtml(message)}</p>
      <ul class="error-screen__tips">
        <li>プライベートブラウジング / シークレットモードを解除して通常のタブで開いてください。</li>
        <li>ブラウザのサイトデータ・ストレージ許可が有効になっているか確認してください。</li>
        <li>端末のストレージ空き容量が十分にあるか確認してください。</li>
      </ul>
      <button type="button" class="btn btn--primary" id="db-retry-btn">再読み込み</button>
    </section>
  `;
  const retryBtn = document.getElementById('db-retry-btn');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => window.location.reload());
  }
}

function waitForWorkerInstalled(worker, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!worker || worker.state === 'installed' || worker.state === 'activated') {
      resolve(true);
      return;
    }
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => done(false), timeoutMs);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' || worker.state === 'activated') {
        done(true);
      } else if (worker.state === 'redundant') {
        done(false);
      }
    });
  });
}

function requestSwForceRefresh(activeWorker, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!activeWorker) {
      resolve(false);
      return;
    }
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(false), timeoutMs);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(Boolean(event.data && event.data.ok));
    };
    try {
      activeWorker.postMessage({ type: 'FORCE_REFRESH' }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

export async function handleManualAppRefresh(btnEl) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.classList.add('is-spinning');
  }

  try {
    if (state.waitingWorker) {
      requestSkipWaitingWithFallback(state.waitingWorker);
      return;
    }

    if ('serviceWorker' in navigator) {
      const reg =
        state.swRegistration ||
        (await navigator.serviceWorker.getRegistration('./'));

      if (reg) {
        if (reg.waiting) {
          requestSkipWaitingWithFallback(reg.waiting);
          return;
        }

        if (navigator.onLine) {
          await reg.update().catch(() => {});

          if (reg.installing) {
            await waitForWorkerInstalled(reg.installing, 8000);
          }

          if (reg.waiting) {
            requestSkipWaitingWithFallback(reg.waiting);
            return;
          }

          // SW更新がなくても、現在キャッシュ中の全アセットをHTTPキャッシュ無視で最新化
          if (reg.active) {
            await requestSwForceRefresh(reg.active, 8000);
          }
        }
      }
    }
  } catch {
    // オフライン等でもそのまま通常リロードへフォールバック
  }

  window.location.reload();
}
