/**
 * 個人用PWA家計簿アプリ エントリーポイント（初期化・イベント結線・起動）
 */

import { DbUnavailableError, initDatabase } from './db.js';
import { renderUiIcon } from './icons.js';
import { getTodayParts } from './utils.js';
import {
  closeBottomSheet,
  setupBottomSheetGestures,
  setupReliableSheetSaveTap,
} from './core/bottom-sheet.js';
import {
  checkGithubRemoteUpdate,
  flushPendingGithubBackupIfNeeded,
  setupGithubSyncLifecycle,
} from './core/github-sync-controller.js';
import { setupPageSwipeGesture } from './core/page-transition.js';
import {
  applyWaitingAppUpdate,
  registerServiceWorker,
  renderDbUnavailableScreen,
  requestPersistentStorage,
  setupGlobalErrorBoundary,
} from './core/pwa.js';
import { processDueRecurringRules } from './core/recurring-engine.js';
import {
  handleHashChange,
  navigateTo,
  parseHashRoute,
  renderBottomNav,
} from './core/router.js';
import { cacheDom, dom, reloadMemoryState } from './core/state.js';
import { setupSwipeRowGestures } from './core/swipe-row.js';
import { resolveDialog, setupInputClearButtons } from './core/ui-feedback.js';
import { openTransactionSheet, setupSheetPagerGestures } from './sheets/tx-add-sheet.js';
import { setupCategoryDragReorder } from './views/categories.js';
import { purgeExpiredTrashIfNeeded } from './views/trash.js';

async function bootstrap() {
  cacheDom();
  setupGlobalErrorBoundary();
  setupStaticInteractions();
  setupInputClearButtons();
  setupBottomSheetGestures();
  setupReliableSheetSaveTap();
  setupSwipeRowGestures();
  setupCategoryDragReorder();
  setupSheetPagerGestures();
  setupPageSwipeGesture();
  setupGithubSyncLifecycle();
  registerServiceWorker();
  requestPersistentStorage();

  try {
    await initDatabase();
    await reloadMemoryState();
  } catch (err) {
    if (err instanceof DbUnavailableError) {
      renderDbUnavailableScreen(err.message);
      return;
    }
    renderDbUnavailableScreen(
      'データの読み込み中にエラーが発生しました。通常ブラウザでのアクセスや空き容量を確認してください。'
    );
    return;
  }

  // ゴミ箱へ移動後30日経過したアイテムを自動完全削除
  await purgeExpiredTrashIfNeeded();

  // 固定費・定期収支の未登録分を自動反映
  await processDueRecurringRules({ showNotification: true });

  // フォアグラウンド復帰時にも日付またぎの固定費自動登録・ゴミ箱期限切れ削除を確認
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      purgeExpiredTrashIfNeeded();
      processDueRecurringRules({ showNotification: true });
    }
  });

  renderBottomNav();

  window.addEventListener('hashchange', handleHashChange);

  // 初回ハッシュが空または不正なら今月の月別ページへ遷移
  if (!window.location.hash || !parseHashRoute(window.location.hash)) {
    const today = getTodayParts();
    navigateTo(`#/month/${today.yearMonth}`, { replace: true });
  } else {
    handleHashChange();
  }

  // 起動時に GitHub 上の未ダウンロード更新を確認し、更新がなければ未送信分を自動同期
  checkGithubRemoteUpdate({ trigger: 'launch', force: true }).then((hasRemoteUpdate) => {
    if (!hasRemoteUpdate) {
      flushPendingGithubBackupIfNeeded();
    }
  });
}

function setupStaticInteractions() {
  dom.updateApplyBtn.addEventListener('click', () => {
    applyWaitingAppUpdate();
  });

  dom.updateDismissBtn.addEventListener('click', () => {
    dom.updateBanner.hidden = true;
  });

  dom.fab.innerHTML = renderUiIcon('plus', 'fab__icon');
  dom.fab.addEventListener('click', () => {
    openTransactionSheet(null);
  });

  // ボトムナビゲーションの遷移も履歴を積まずに replaceState で切り替える（iPhone端スワイプ戻り抑止）
  dom.bottomNav.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#/"]');
    if (!link) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigateTo(link.getAttribute('href'));
  });

  // ボトムシート背景タップで閉じる
  dom.sheetOverlay.addEventListener('click', (e) => {
    if (e.target === dom.sheetOverlay) {
      closeBottomSheet();
    }
  });

  // Escapeキーでモーダル/シートを閉じる
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!dom.dialogOverlay.hidden) {
        resolveDialog(false);
      } else if (!dom.sheetOverlay.hidden) {
        closeBottomSheet();
      }
    }
  });
}

bootstrap();
