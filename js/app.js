/**
 * 個人用PWA家計簿アプリ メインコントローラ
 * - ハッシュルーティング・画面遷移アニメーション
 * - 月別ページ / フォルダ / 年度まとめ / 設定 / カテゴリ管理
 * - ボトムシート（下スワイプ閉じ）・月別横スワイプ（iOSエッジ回避）
 * - 楽観的更新＋ロールバック・Service Worker安全更新・永続化リクエスト
 */

import { renderAnnualBarChart, renderDonutChart } from './charts.js';
import {
  DbUnavailableError,
  SYSTEM_CATEGORY_IDS,
  countTransactionsByCategory,
  emptyTrashAll,
  getAllCategories,
  getAllTransactions,
  initDatabase,
  isQuotaExceededError,
  moveCategoryToTrash,
  moveFiscalYearTransactionsToTrash,
  moveTransactionToTrash,
  permanentlyDeleteCategory,
  putCategoriesBatch,
  putCategory,
  putTransaction,
  removeTransaction,
  resetAllData,
  restoreAllData,
  restoreCategoryFromTrash,
  restoreTransactionFromTrash,
} from './db.js';
import {
  clearLastBackupAt,
  downloadBackupJson,
  downloadCsv,
  getLastBackupAt,
  validateBackupJson,
} from './export.js';
import {
  CATEGORY_ICONS,
  ICON_GROUPS,
  ICON_MAP,
  renderCategoryIcon,
  renderUiIcon,
} from './icons.js';
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_MEMO_LENGTH,
  daysSinceIso,
  escapeHtml,
  formatCurrency,
  formatDateString,
  formatDateTimeLabel,
  formatMonthDateLabel,
  formatPercent,
  generateId,
  getAnnualAverageMeta,
  getContrastIconColor,
  getFiscalMonths,
  getFiscalYear,
  getNextYearMonth,
  getPrevYearMonth,
  getTodayParts,
  getTodayString,
  hexToRgba,
  isValidHexColor,
  normalizeAmountInput,
  normalizeHexColor,
  parseDateString,
  parseYearMonth,
  validateAmount,
  validateCategoryName,
  validateMemo,
} from './utils.js';

/**
 * アプリバージョン・バージョン履歴（新しいバージョンを先頭に追加）
 */
const APP_VERSION = '1.5.0';

const CHANGELOG_ENTRIES = [
  {
    version: '1.5.0',
    date: '2026-12-23',
    tag: '最新',
    title: '左右スライドを滑らかに改良・年度まとめのスワイプ切替に対応',
    items: [
      '年度まとめ画面で左右スワイプによる年度の切り替えに対応',
      '月別・年度まとめのスワイプが指に追従し、前の画面を保持したまま滑らかにスライドするよう改良',
      '月・年度の切替ボタンやフォルダ・設定の画面遷移も、前後の画面が連続してスライドするアニメーションに変更',
    ],
  },
  {
    version: '1.4.1',
    date: '2026-12-22',
    tag: '',
    title: 'フォルダの任意年度追加・削除と更新処理を改善',
    items: [
      'フォルダ画面で任意の年度を追加・削除できるよう変更',
      '初期化確認ダイアログの「キャンセル」と「次へ」ボタンをステップごとに交互配置',
      'スマホブラウザ・PWA環境でのバージョン更新検知と手動リロード処理を改善',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-22',
    tag: '',
    title: 'ゴミ箱機能を追加',
    items: [
      '設定の「管理・データ」にゴミ箱を追加',
      '削除した明細・カテゴリをゴミ箱へ移動し、タブ別に復元・完全削除に対応',
    ],
  },
  {
    version: '1.3.1',
    date: '2026-12-22',
    tag: '',
    title: 'ガイド固定表示・履歴タブ化・設定に更新ボタンを追加',
    items: [
      '使い方ガイド上部のもくじチップをスクロール時も上部に薄く固定表示',
      'バージョン履歴をメジャーバージョン別タブ構成に変更（現在はv1のみ）',
      '設定画面の右上にアプリ再読み込み用の更新ボタンを追加',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-22',
    tag: '',
    title: '家計簿の初期化機能を追加',
    items: [
      '設定画面の最下部に家計簿の全データを初期化する機能を追加',
      '誤操作防止のため赤文字による3段階確認とランダム文字列入力（コピーボタン付き）を実装',
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-22',
    tag: '',
    title: '使い方ガイドの刷新・バージョン履歴へ改称',
    items: [
      '実画面スクリーンショットと図解を用いた使い方ガイドへ刷新',
      'ガイド内のもくじチップによるジャンプ移動に対応',
      '「更新履歴」の名称を「バージョン履歴」へ変更',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-22',
    tag: '',
    title: 'カテゴリアイコンを全100種へ拡充',
    items: [
      '70種の新規SVGアイコンを追加（全100種）',
      'アイコン選択にジャンル別フィルタと名称ラベルを追加',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-21',
    tag: '',
    title: '設定画面の整理・ガイドとバージョン履歴を追加',
    items: [
      '設定画面をメニュー形式に再構成し、バックアップ・出力を分離',
      '「使い方ガイド」および「バージョン履歴」画面を追加',
      '入力シート連続開閉時の表示競合とフッター余白を修正',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-21',
    tag: '初回リリース',
    title: '初回リリース',
    items: [
      '端末内IndexedDB保存・完全オフライン対応のPWA家計簿を実装',
      '月別収支サマリー・円グラフ・明細管理・横スワイプ切替に対応',
      '4月始まり年度フォルダおよび年度まとめ（棒グラフ・月平均）を実装',
      'カテゴリ管理（色・アイコン編集、削除時の未分類自動移行）を実装',
      'JSONバックアップ/復元・BOM付きCSV出力・SW安全更新に対応',
    ],
  },
];

/**
 * PowerPoint風カラーパレット（10色相 × 5明度バリエーション = 50色）
 */
const COLOR_PALETTE_ROWS = [
  ['#FCA5A5', '#FDBA74', '#FDE047', '#86EFAC', '#5EEAD4', '#7DD3FC', '#93C5FD', '#A5B4FC', '#D8B4FE', '#F9A8D4'],
  ['#F87171', '#FB923C', '#FACC15', '#4ADE80', '#2DD4BF', '#38BDF8', '#60A5FA', '#818CF8', '#C084FC', '#F472B6'],
  ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#14B8A6', '#0EA5E9', '#3B82F6', '#6366F1', '#A855F7', '#EC4899'],
  ['#DC2626', '#EA580C', '#CA8A04', '#16A34A', '#0D9488', '#0284C7', '#2563EB', '#4F46E5', '#9333EA', '#DB2777'],
  ['#991B1B', '#9A3412', '#854D0E', '#166534', '#115E59', '#075985', '#1E40AF', '#3730A3', '#6B21A8', '#64748B'],
];

const CUSTOM_FOLDER_YEARS_KEY = 'kakeibo_custom_folder_years';

function loadCustomFolderYears() {
  try {
    const raw = localStorage.getItem(CUSTOM_FOLDER_YEARS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (y) => Number.isInteger(y) && y >= 1900 && y <= 2199
      )
    );
  } catch {
    return new Set();
  }
}

function saveCustomFolderYears(yearSet) {
  try {
    localStorage.setItem(
      CUSTOM_FOLDER_YEARS_KEY,
      JSON.stringify(Array.from(yearSet).sort((a, b) => b - a))
    );
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

const state = {
  allCategories: [],
  allTransactions: [],
  categories: [],
  transactions: [],
  trashedCategories: [],
  trashedTransactions: [],
  route: null,
  prevRoute: null,
  monthChartType: 'expense',
  monthSelectedCategoryId: null,
  annualBarMode: 'both',
  annualSelectedMonth: null,
  annualChartType: 'expense',
  annualSelectedCategoryId: null,
  categoryManageType: 'expense',
  trashTab: 'transactions',
  extraFolderYears: loadCustomFolderYears(),
  lastViewedAnnualFY: getTodayParts().fiscalYear,
  csvExportRange: 'all',
  changelogMajorTab: null,
  swRegistration: null,
  waitingWorker: null,
  swReloading: false,
  storagePersisted: null,
  sheet: null,
  sheetCloseTimer: null,
  dialogResolve: null,
  dialogCloseTimer: null,
  toastTimer: null,
};

const dom = {};

function cacheDom() {
  dom.app = document.getElementById('app');
  dom.updateBanner = document.getElementById('update-banner');
  dom.updateApplyBtn = document.getElementById('update-apply-btn');
  dom.updateDismissBtn = document.getElementById('update-dismiss-btn');
  dom.header = document.getElementById('app-header');
  dom.main = document.getElementById('app-main');
  dom.fab = document.getElementById('fab-add');
  dom.bottomNav = document.getElementById('bottom-nav');
  dom.sheetOverlay = document.getElementById('sheet-overlay');
  dom.sheetPanel = document.getElementById('sheet-panel');
  dom.sheetHandleArea = document.getElementById('sheet-handle-area');
  dom.sheetContent = document.getElementById('sheet-content');
  dom.dialogOverlay = document.getElementById('dialog-overlay');
  dom.dialogPanel = document.getElementById('dialog-panel');
  dom.dialogTitle = document.getElementById('dialog-title');
  dom.dialogMessage = document.getElementById('dialog-message');
  dom.dialogExtra = document.getElementById('dialog-extra');
  dom.dialogActions = document.getElementById('dialog-actions');
  dom.toastRegion = document.getElementById('toast-region');
}

/* ============================================================================
 * 初期化・エラー境界・PWA永続化 / Service Worker 更新制御
 * ========================================================================== */

async function bootstrap() {
  cacheDom();
  setupGlobalErrorBoundary();
  setupStaticInteractions();
  setupBottomSheetGestures();
  setupPageSwipeGesture();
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

  renderBottomNav();

  window.addEventListener('hashchange', handleHashChange);

  // 初回ハッシュが空または不正なら今月の月別ページへ遷移
  if (!window.location.hash || !parseHashRoute(window.location.hash)) {
    const today = getTodayParts();
    navigateTo(`#/month/${today.yearMonth}`, { replace: true });
  } else {
    handleHashChange();
  }
}

async function reloadMemoryState() {
  const [categories, transactions] = await Promise.all([
    getAllCategories(),
    getAllTransactions(),
  ]);
  state.allCategories = sortCategories(categories);
  state.allTransactions = transactions;
  syncDerivedLists();
}

function syncDerivedLists() {
  state.categories = sortCategories(
    state.allCategories.filter((c) => !c.deletedAt)
  );
  state.trashedCategories = state.allCategories
    .filter((c) => Boolean(c.deletedAt))
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));

  state.transactions = state.allTransactions.filter((t) => !t.deletedAt);
  state.trashedTransactions = state.allTransactions
    .filter((t) => Boolean(t.deletedAt))
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
}

function sortCategories(categories) {
  return [...categories].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja')
  );
}

function getCategoryMap() {
  return new Map(state.categories.map((c) => [c.id, c]));
}

function getCategoriesByType(type) {
  return state.categories
    .filter((c) => c.type === type)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja'));
}

function setupGlobalErrorBoundary() {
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

function showQuotaErrorToast() {
  showToast(
    '端末の保存容量が不足しています。設定からJSONバックアップを保存し空き容量を確保してください。',
    'error',
    5500
  );
}

async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const persisted = await navigator.storage.persist();
      state.storagePersisted = persisted;
    }
  } catch {
    // 非対応環境では無音スキップ
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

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
    if (state.swReloading) return;
    state.swReloading = true;
    window.location.reload();
  });
}

function showUpdateBanner(worker) {
  state.waitingWorker = worker;
  dom.updateBanner.hidden = false;
}

function setupStaticInteractions() {
  dom.updateApplyBtn.addEventListener('click', () => {
    if (state.waitingWorker) {
      state.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      dom.updateApplyBtn.disabled = true;
      dom.updateApplyBtn.textContent = '更新中...';
    }
  });

  dom.updateDismissBtn.addEventListener('click', () => {
    dom.updateBanner.hidden = true;
  });

  dom.fab.innerHTML = renderUiIcon('plus', 'fab__icon');
  dom.fab.addEventListener('click', () => {
    openTransactionSheet(null);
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

function renderDbUnavailableScreen(message) {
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

/* ============================================================================
 * ルーティング & 画面遷移アニメーション
 * ========================================================================== */

function parseHashRoute(hashStr) {
  const clean = String(hashStr || '').replace(/^#/, '');

  const monthMatch = /^\/month\/(\d{4}-\d{2})$/.exec(clean);
  if (monthMatch) {
    const parsed = parseYearMonth(monthMatch[1]);
    if (parsed) {
      return {
        view: 'month',
        year: parsed.year,
        month: parsed.month,
        yearMonth: monthMatch[1],
        fiscalYear: getFiscalYear(parsed.year, parsed.month),
      };
    }
  }

  if (clean === '/folders' || clean === '/folders/') {
    return { view: 'folders' };
  }

  const folderYearMatch = /^\/folders\/(\d{4})$/.exec(clean);
  if (folderYearMatch) {
    const fy = Number(folderYearMatch[1]);
    if (fy >= 1900 && fy <= 2199) {
      return { view: 'folderYear', fiscalYear: fy };
    }
  }

  const annualMatch = /^\/annual\/(\d{4})$/.exec(clean);
  if (annualMatch) {
    const fy = Number(annualMatch[1]);
    if (fy >= 1900 && fy <= 2199) {
      return { view: 'annual', fiscalYear: fy };
    }
  }

  if (clean === '/settings' || clean === '/settings/') {
    return { view: 'settings' };
  }

  if (clean === '/settings/categories' || clean === '/settings/categories/') {
    return { view: 'categories' };
  }

  if (clean === '/settings/backup' || clean === '/settings/backup/') {
    return { view: 'backup' };
  }

  if (clean === '/settings/guide' || clean === '/settings/guide/') {
    return { view: 'guide' };
  }

  if (clean === '/settings/changelog' || clean === '/settings/changelog/') {
    return { view: 'changelog' };
  }

  if (clean === '/settings/trash' || clean === '/settings/trash/') {
    return { view: 'trash' };
  }

  return null;
}

function navigateTo(hash, { replace = false } = {}) {
  if (replace) {
    const url = `${window.location.pathname}${window.location.search}${hash}`;
    window.history.replaceState(null, '', url);
    handleHashChange();
  } else {
    if (window.location.hash === hash) {
      renderCurrentRoute('none');
    } else {
      window.location.hash = hash;
    }
  }
}

function getTransitionKind(prev, next) {
  if (!prev || !next) return 'fade';
  if (prev.view === 'month' && next.view === 'month') {
    if (prev.yearMonth === next.yearMonth) return 'none';
    return next.yearMonth > prev.yearMonth ? 'slide-next' : 'slide-prev';
  }
  if (prev.view === 'folders' && next.view === 'folderYear') return 'slide-forward';
  if (prev.view === 'folderYear' && next.view === 'folders') return 'slide-back';
  if (prev.view === 'folderYear' && next.view === 'month') return 'slide-forward';
  const settingsSubViews = new Set([
    'categories',
    'backup',
    'trash',
    'guide',
    'changelog',
  ]);
  if (prev.view === 'settings' && settingsSubViews.has(next.view)) {
    return 'slide-forward';
  }
  if (settingsSubViews.has(prev.view) && next.view === 'settings') {
    return 'slide-back';
  }
  if (prev.view === 'annual' && next.view === 'annual') {
    if (prev.fiscalYear === next.fiscalYear) return 'none';
    return next.fiscalYear > prev.fiscalYear ? 'slide-next' : 'slide-prev';
  }
  return 'fade';
}

function handleHashChange() {
  const parsed = parseHashRoute(window.location.hash);
  if (!parsed) {
    consumePendingSwipe(null);
    const today = getTodayParts();
    navigateTo(`#/month/${today.yearMonth}`, { replace: true });
    return;
  }

  const pendingSwipe = consumePendingSwipe(window.location.hash);
  if (!pendingSwipe) {
    finishActiveTransition();
    if (swipeGesture.mode === 'dragging') abortSwipeDrag();
  }

  const prev = state.route;
  let transition = pendingSwipe ? 'swipe' : getTransitionKind(prev, parsed);
  if (SLIDE_KINDS.has(transition) && !canAnimatePageSlides()) transition = 'fade';
  // 旧画面は描画前に保持（スクロール位置そのままの見た目）
  const oldSnapshot = SLIDE_KINDS.has(transition) ? captureCurrentPageSnapshot() : null;

  state.prevRoute = prev;
  state.route = parsed;

  // 画面切替時にグラフの一時選択をクリア
  if (!prev || prev.view !== parsed.view || prev.yearMonth !== parsed.yearMonth) {
    state.monthSelectedCategoryId = null;
  }
  if (!prev || prev.view !== parsed.view || prev.fiscalYear !== parsed.fiscalYear) {
    state.annualSelectedMonth = null;
    state.annualSelectedCategoryId = null;
  }
  if (parsed.view === 'annual') {
    state.lastViewedAnnualFY = parsed.fiscalYear;
  }
  if (parsed.view === 'folderYear') {
    if (!state.extraFolderYears.has(parsed.fiscalYear)) {
      state.extraFolderYears.add(parsed.fiscalYear);
      saveCustomFolderYears(state.extraFolderYears);
    }
  }

  // 開いているシートがあれば閉じる
  if (!dom.sheetOverlay.hidden) {
    closeBottomSheet({ immediate: true });
  }

  renderCurrentRoute(transition);
  dom.main.scrollTop = 0;
  window.scrollTo(0, 0);

  if (pendingSwipe) completeSwipeTransition(pendingSwipe);
  else if (oldSnapshot) playPageSlide(transition, oldSnapshot);
}

function renderRouteContent(route) {
  switch (route.view) {
    case 'month':
      renderMonthView(route);
      break;
    case 'folders':
      renderFoldersView();
      break;
    case 'folderYear':
      renderFolderYearView(route.fiscalYear);
      break;
    case 'annual':
      renderAnnualView(route.fiscalYear);
      break;
    case 'settings':
      renderSettingsView();
      break;
    case 'categories':
      renderCategoriesView();
      break;
    case 'backup':
      renderBackupView();
      break;
    case 'guide':
      renderGuideView();
      break;
    case 'changelog':
      renderChangelogView();
      break;
    case 'trash':
      renderTrashView();
      break;
  }
}

function renderCurrentRoute(transition = 'none') {
  if (!state.route) return;

  renderBottomNav();
  dom.fab.hidden = state.route.view !== 'month';
  document.body.classList.toggle('is-swipe-view', isSwipeableView());
  renderRouteContent(state.route);
  applyViewTransition(transition);
}

// 左右スライドはスナップショットレイヤーで行うため、ここではタブ切替のフェードのみ扱う
function applyViewTransition(transition) {
  dom.main.classList.remove('anim-fade');
  if (transition !== 'fade') return;
  void dom.main.offsetWidth;
  dom.main.classList.add('anim-fade');
}

/* ============================================================================
 * ボトムナビゲーション
 * ========================================================================== */

function renderBottomNav() {
  const today = getTodayParts();
  const activeView = state.route?.view || 'month';

  const tabs = [
    {
      id: 'month',
      label: '今月',
      icon: 'calendar',
      hash: `#/month/${today.yearMonth}`,
      active: activeView === 'month',
    },
    {
      id: 'folders',
      label: 'フォルダ',
      icon: 'folder',
      hash: '#/folders',
      active: activeView === 'folders' || activeView === 'folderYear',
    },
    {
      id: 'annual',
      label: '年度まとめ',
      icon: 'barChart',
      hash: `#/annual/${state.lastViewedAnnualFY || today.fiscalYear}`,
      active: activeView === 'annual',
    },
    {
      id: 'settings',
      label: '設定',
      icon: 'settings',
      hash: '#/settings',
      active:
        activeView === 'settings' ||
        activeView === 'categories' ||
        activeView === 'backup' ||
        activeView === 'trash' ||
        activeView === 'guide' ||
        activeView === 'changelog',
    },
  ];

  dom.bottomNav.innerHTML = tabs
    .map(
      (tab) => `
      <a
        href="${tab.hash}"
        class="bottom-nav__item ${tab.active ? 'is-active' : ''}"
        aria-current="${tab.active ? 'page' : 'false'}"
        data-tab-id="${tab.id}"
      >
        <span class="bottom-nav__icon">${renderUiIcon(tab.icon, 'bottom-nav__svg')}</span>
        <span class="bottom-nav__label">${tab.label}</span>
      </a>
    `
    )
    .join('');
}

/* ============================================================================
 * 集計ヘルパー
 * ========================================================================== */

function summarizeTransactions(list) {
  let income = 0;
  let expense = 0;
  for (const tx of list) {
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;
  }
  return { income, expense, balance: income - expense };
}

/**
 * カテゴリ別集計（金額降順・同額時はカテゴリの order 昇順）
 */
function aggregateByCategory(list, type) {
  const catMap = getCategoryMap();
  const totals = new Map();
  let totalAmount = 0;

  for (const tx of list) {
    if (tx.type !== type) continue;
    totalAmount += tx.amount;
    totals.set(tx.categoryId, (totals.get(tx.categoryId) || 0) + tx.amount);
  }

  const fallbackId = SYSTEM_CATEGORY_IDS[type];
  const items = [];
  for (const [categoryId, amount] of totals.entries()) {
    const cat = catMap.get(categoryId) || catMap.get(fallbackId);
    items.push({
      categoryId,
      name: cat ? cat.name : '未分類',
      color: cat ? cat.color : '#64748B',
      iconId: cat ? cat.iconId : 'tag',
      order: cat ? cat.order : 9999,
      amount,
      percent: formatPercent(amount, totalAmount),
    });
  }

  items.sort((a, b) => b.amount - a.amount || a.order - b.order);
  return { items, totalAmount };
}

/* ============================================================================
 * 1. 月別ページ（メイン画面）
 * ========================================================================== */

function renderMonthView(route) {
  const { year, month, yearMonth, fiscalYear } = route;
  const today = getTodayParts();
  const isCurrentMonth = yearMonth === today.yearMonth;
  const prev = getPrevYearMonth(year, month);
  const next = getNextYearMonth(year, month);

  // ヘッダー
  dom.header.innerHTML = `
    <div class="header-bar header-bar--month">
      <button type="button" class="icon-btn" id="month-prev-btn" aria-label="前の月（${prev.year}年${prev.month}月）">
        ${renderUiIcon('chevronLeft', 'icon-btn__svg')}
      </button>
      <div class="header-title-group">
        <h1 class="header-title">${fiscalYear}年度 ${month}月</h1>
        ${
          !isCurrentMonth
            ? `<button type="button" class="today-pill" id="month-today-btn">今月へ戻る</button>`
            : `<span class="header-sub">${year}年</span>`
        }
      </div>
      <button type="button" class="icon-btn" id="month-next-btn" aria-label="次の月（${next.year}年${next.month}月）">
        ${renderUiIcon('chevronRight', 'icon-btn__svg')}
      </button>
    </div>
  `;

  document.getElementById('month-prev-btn').addEventListener('click', () => {
    navigateTo(`#/month/${prev.yearMonth}`);
  });
  document.getElementById('month-next-btn').addEventListener('click', () => {
    navigateTo(`#/month/${next.yearMonth}`);
  });
  const todayBtn = document.getElementById('month-today-btn');
  if (todayBtn) {
    todayBtn.addEventListener('click', () => {
      navigateTo(`#/month/${today.yearMonth}`);
    });
  }

  // 当月トランザクション抽出（日付降順・同日内 createdAt 降順）
  const monthTxs = state.transactions
    .filter((tx) => tx.yearMonth === yearMonth)
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.createdAt - a.createdAt;
    });

  const summary = summarizeTransactions(monthTxs);
  const chartType = state.monthChartType;
  const agg = aggregateByCategory(monthTxs, chartType);
  const catMap = getCategoryMap();

  // 日付グループ化
  const groupedDays = [];
  let currentGroup = null;
  for (const tx of monthTxs) {
    if (!currentGroup || currentGroup.date !== tx.date) {
      currentGroup = { date: tx.date, items: [] };
      groupedDays.push(currentGroup);
    }
    currentGroup.items.push(tx);
  }

  const categoryBreakdownHtml = agg.items.length
    ? `
      <ul class="breakdown-list">
        ${agg.items
          .map((item) => {
            const isSelected = state.monthSelectedCategoryId === item.categoryId;
            return `
              <li>
                <button
                  type="button"
                  class="breakdown-row ${isSelected ? 'is-selected' : ''}"
                  data-breakdown-cat="${escapeHtml(item.categoryId)}"
                >
                  <span
                    class="cat-badge"
                    style="background:${hexToRgba(item.color, 0.14)}; color:${escapeHtml(item.color)}"
                  >
                    ${renderCategoryIcon(item.iconId, 'cat-badge__svg')}
                  </span>
                  <span class="breakdown-row__info">
                    <span class="breakdown-row__top">
                      <span class="breakdown-row__name">${escapeHtml(item.name)}</span>
                      <span class="breakdown-row__amount tabular-nums">${formatCurrency(item.amount)}</span>
                    </span>
                    <span class="breakdown-row__bar-wrap">
                      <span class="breakdown-row__bar" style="width:${item.percent}; background:${escapeHtml(item.color)}"></span>
                    </span>
                  </span>
                  <span class="breakdown-row__pct tabular-nums">${item.percent}</span>
                </button>
              </li>
            `;
          })
          .join('')}
      </ul>
    `
    : `<p class="subtle-empty-note">${chartType === 'expense' ? '支出' : '収入'}の記録はありません</p>`;

  const txListHtml = groupedDays.length
    ? groupedDays
        .map(
          (group) => `
          <div class="tx-day-group">
            <h3 class="tx-day-header">${escapeHtml(formatMonthDateLabel(group.date))}</h3>
            <div class="card card--list">
              ${group.items
                .map((tx) => {
                  const cat =
                    catMap.get(tx.categoryId) ||
                    catMap.get(SYSTEM_CATEGORY_IDS[tx.type]);
                  const color = cat ? cat.color : '#64748B';
                  const iconId = cat ? cat.iconId : 'tag';
                  const catName = cat ? cat.name : '未分類';
                  const amountClass =
                    tx.type === 'income' ? 'is-income' : 'is-expense';
                  const amountPrefix = tx.type === 'income' ? '+' : '-';

                  return `
                    <button
                      type="button"
                      class="tx-row"
                      data-tx-id="${escapeHtml(tx.id)}"
                    >
                      <span
                        class="cat-badge"
                        style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                      >
                        ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                      </span>
                      <span class="tx-row__body">
                        <span class="tx-row__cat">${escapeHtml(catName)}</span>
                        ${
                          tx.memo
                            ? `<span class="tx-row__memo">${escapeHtml(tx.memo)}</span>`
                            : ''
                        }
                      </span>
                      <span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tx.amount)}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        )
        .join('')
    : `
      <div class="card empty-state-card">
        <p class="empty-state-card__text">この月の記録はまだありません。<br>右下の＋ボタンから追加できます。</p>
      </div>
    `;

  dom.main.innerHTML = `
    <div class="page-container page-container--with-fab">
      <!-- トップサマリーカード -->
      <section class="card summary-card" aria-label="月別収支サマリー">
        <div class="summary-card__balance-row">
          <span class="summary-card__label">収支差</span>
          <span class="summary-card__balance ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">
            ${formatCurrency(summary.balance)}
          </span>
        </div>
        <div class="summary-card__split">
          <div class="summary-card__col">
            <span class="summary-card__sublabel">総収入</span>
            <span class="summary-card__val is-income tabular-nums">${formatCurrency(summary.income)}</span>
          </div>
          <div class="summary-card__divider" aria-hidden="true"></div>
          <div class="summary-card__col">
            <span class="summary-card__sublabel">総支出</span>
            <span class="summary-card__val is-expense tabular-nums">${formatCurrency(summary.expense)}</span>
          </div>
        </div>
      </section>

      <!-- 円グラフ＆カテゴリ内訳 -->
      <section class="card chart-card" aria-label="カテゴリ別内訳">
        <div class="card-head-row">
          <h2 class="section-title-inline">カテゴリ別内訳</h2>
          <div class="segmented segmented--sm" role="tablist" aria-label="グラフ種別切替">
            <button
              type="button"
              role="tab"
              aria-selected="${chartType === 'expense'}"
              class="segmented__btn ${chartType === 'expense' ? 'is-active' : ''}"
              data-month-chart-type="expense"
            >支出</button>
            <button
              type="button"
              role="tab"
              aria-selected="${chartType === 'income'}"
              class="segmented__btn ${chartType === 'income' ? 'is-active' : ''}"
              data-month-chart-type="income"
            >収入</button>
          </div>
        </div>
        <div id="month-donut-slot" class="donut-slot"></div>
        ${categoryBreakdownHtml}
      </section>

      <!-- 明細一覧 -->
      <section class="tx-section" aria-label="明細一覧">
        <div class="section-header-row">
          <h2 class="section-heading">明細一覧</h2>
          <span class="section-count tabular-nums">${monthTxs.length}件</span>
        </div>
        ${txListHtml}
      </section>
    </div>
  `;

  // 円グラフ描画（選択時はグラフと内訳ハイライトのみ部分更新）
  const donutSlot = document.getElementById('month-donut-slot');
  const syncMonthDonut = () => {
    renderDonutChart(donutSlot, {
      items: agg.items,
      totalAmount: agg.totalAmount,
      type: chartType,
      selectedCategoryId: state.monthSelectedCategoryId,
      onSelect: (catId) => {
        state.monthSelectedCategoryId = catId;
        syncMonthDonut();
      },
    });
    dom.main.querySelectorAll('[data-breakdown-cat]').forEach((el) => {
      el.classList.toggle(
        'is-selected',
        el.getAttribute('data-breakdown-cat') === state.monthSelectedCategoryId
      );
    });
  };
  syncMonthDonut();

  // 支出 / 収入 切替タブ
  dom.main.querySelectorAll('[data-month-chart-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-month-chart-type');
      if (nextType !== state.monthChartType) {
        state.monthChartType = nextType;
        state.monthSelectedCategoryId = null;
        renderMonthView(route);
      }
    });
  });

  // カテゴリ集計リストタップで円グラフと連動ハイライト
  dom.main.querySelectorAll('[data-breakdown-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.getAttribute('data-breakdown-cat');
      state.monthSelectedCategoryId =
        state.monthSelectedCategoryId === catId ? null : catId;
      syncMonthDonut();
    });
  });

  // 明細タップで編集シートを開く
  dom.main.querySelectorAll('[data-tx-id]').forEach((row) => {
    row.addEventListener('click', () => {
      const id = row.getAttribute('data-tx-id');
      const target = state.transactions.find((t) => t.id === id);
      if (target) openTransactionSheet(target);
    });
  });
}

/* ============================================================================
 * ページスライド遷移（iOSホーム画面風：前の画面を保持したまま滑らかにスライド）
 * - 遷移中は旧画面・新画面のスナップショット（DOMクローン）を固定レイヤー上で動かす
 * - 月別・年度まとめは指に追従するインタラクティブスワイプ（左右端24pxはiOS戻る操作のため無視）
 * ========================================================================== */

const SLIDE_KINDS = new Set(['slide-next', 'slide-prev', 'slide-forward', 'slide-back']);
const SLIDE_DURATION_MS = 300;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const PUSH_PARALLAX_RATIO = 0.3;
const SWIPE_EDGE_GUARD_PX = 24;
const SWIPE_LOCK_SLOP_PX = 8;
const SWIPE_COMMIT_RATIO = 0.3;
const SWIPE_FLICK_VELOCITY = 0.35; // px/ms

const pageTransition = {
  layer: null,
  animations: [],
  cleanup: null,
  token: 0,
  pendingSwipe: null,
  pendingSwipeTimer: null,
};

const swipeGesture = {
  mode: 'idle', // idle | pending | dragging | ignored
  startX: 0,
  startY: 0,
  offset: 0,
  samples: [],
  target: null,
  current: null,
  neighbors: { prev: undefined, next: undefined }, // undefined=未生成, null=隣なし
  neighborHashes: { prev: null, next: null },
  suppressClickTarget: null,
  suppressClickUntil: 0,
};

function prefersReducedMotion() {
  return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function canAnimatePageSlides() {
  return typeof Element.prototype.animate === 'function' && !prefersReducedMotion();
}
function getViewportWidth() {
  return document.documentElement.clientWidth || window.innerWidth;
}
function isSwipeableView() {
  const view = state.route?.view;
  return view === 'month' || view === 'annual';
}

function ensureTransitionLayer() {
  if (!pageTransition.layer) {
    const layer = document.createElement('div');
    layer.className = 'page-transition-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
    dom.app.appendChild(layer);
    pageTransition.layer = layer;
  }
  return pageTransition.layer;
}
function clearTransitionLayer() {
  const layer = pageTransition.layer;
  if (!layer) return;
  layer.replaceChildren();
  layer.hidden = true;
}

function sanitizeSnapshotClone(clone) {
  clone.removeAttribute('id');
  clone.removeAttribute('tabindex');
  clone.classList.remove('anim-fade');
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  // radio のグループ共有などで本物のフォームに影響しないよう name も除去
  clone.querySelectorAll('[name]').forEach((el) => el.removeAttribute('name'));
}
function copyFormState(source, clone) {
  const src = source.querySelectorAll('input, select, textarea');
  const dst = clone.querySelectorAll('input, select, textarea');
  src.forEach((field, i) => {
    const target = dst[i];
    if (!target) return;
    if (field.type === 'checkbox' || field.type === 'radio') target.checked = field.checked;
    else if (field.type !== 'file') target.value = field.value;
  });
}
function buildPageSnapshot({ headerTop, mainTop }) {
  const page = document.createElement('div');
  page.className = 'page-snapshot';
  page.inert = true;

  const mainClone = dom.main.cloneNode(true);
  sanitizeSnapshotClone(mainClone);
  copyFormState(dom.main, mainClone);
  mainClone.classList.add('page-snapshot__main');
  mainClone.style.minHeight = '';
  mainClone.style.top = `${mainTop}px`;

  const headerClone = dom.header.cloneNode(true);
  sanitizeSnapshotClone(headerClone);
  headerClone.classList.add('page-snapshot__header');
  headerClone.style.top = `${headerTop}px`;

  const shade = document.createElement('div');
  shade.className = 'page-snapshot__shade';

  page.append(mainClone, headerClone, shade);
  return page;
}
// 現在のスクロール位置どおりの見た目
function captureCurrentPageSnapshot() {
  return buildPageSnapshot({
    headerTop: dom.header.getBoundingClientRect().top,
    mainTop: dom.main.getBoundingClientRect().top,
  });
}
// スクロール0の見た目（遷移後の新画面は常に先頭表示）。sticky ヘッダーの offsetTop は使わない
function getTopLayoutPositions() {
  const mainTop = dom.main.offsetTop;
  return { headerTop: Math.max(0, mainTop - dom.header.offsetHeight), mainTop };
}
// 隣の月/年度を、表示中の画面を壊さずに描画してクローンを得る
function captureRoutePreviewSnapshot(route) {
  const savedRoute = state.route;
  const savedSelection = {
    monthSelectedCategoryId: state.monthSelectedCategoryId,
    annualSelectedMonth: state.annualSelectedMonth,
    annualSelectedCategoryId: state.annualSelectedCategoryId,
  };
  const scrollY = window.scrollY;
  const headerFrag = document.createDocumentFragment();
  const mainFrag = document.createDocumentFragment();
  dom.main.style.minHeight = `${dom.main.offsetHeight}px`; // 文書高さ縮小によるスクロール位置クランプ防止
  headerFrag.append(...dom.header.childNodes);
  mainFrag.append(...dom.main.childNodes);
  try {
    state.route = route;
    state.monthSelectedCategoryId = null;
    state.annualSelectedMonth = null;
    state.annualSelectedCategoryId = null;
    renderRouteContent(route);
    return buildPageSnapshot(getTopLayoutPositions());
  } finally {
    dom.header.replaceChildren(headerFrag);
    dom.main.replaceChildren(mainFrag);
    dom.main.style.minHeight = '';
    Object.assign(state, savedSelection);
    state.route = savedRoute;
    if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
  }
}

function setSnapshotX(el, x) {
  el.style.transform = `translate3d(${x}px, 0, 0)`;
}

function finishActiveTransition() {
  const anims = pageTransition.animations;
  pageTransition.animations = [];
  anims.forEach((anim) => {
    try { anim.finish(); } catch (_) { /* noop */ }
  });
  const cleanup = pageTransition.cleanup;
  pageTransition.cleanup = null;
  if (cleanup) cleanup();
}

// specs: [{ el, from, to, shadeFrom?, shadeTo? }]
function runSnapshotAnimations(specs, durationMs, onDone) {
  const token = ++pageTransition.token;
  const duration = canAnimatePageSlides() ? durationMs : 0;
  const anims = [];
  specs.forEach(({ el, from, to, shadeFrom, shadeTo }) => {
    setSnapshotX(el, to);
    if (duration > 0) {
      anims.push(el.animate(
        [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }],
        { duration, easing: SLIDE_EASING }
      ));
    }
    const shade = el.querySelector('.page-snapshot__shade');
    if (shade && shadeTo != null) {
      shade.style.opacity = String(shadeTo);
      if (duration > 0 && shadeFrom != null) {
        anims.push(shade.animate([{ opacity: shadeFrom }, { opacity: shadeTo }], { duration, easing: SLIDE_EASING }));
      }
    }
  });
  pageTransition.animations = anims;
  pageTransition.cleanup = onDone;
  if (!anims.length) {
    finishActiveTransition();
    return;
  }
  Promise.all(anims.map((a) => a.finished)).then(
    () => { if (token === pageTransition.token) finishActiveTransition(); },
    () => {}
  );
}

// ボタン操作・画面階層移動のスライド（旧画面スナップショット + 描画済み新画面のスナップショット）
function playPageSlide(kind, oldSnapshot) {
  const layer = ensureTransitionLayer();
  const W = getViewportWidth();
  const newSnapshot = buildPageSnapshot(getTopLayoutPositions());
  layer.replaceChildren();
  let specs;
  if (kind === 'slide-next') {
    layer.append(oldSnapshot, newSnapshot);
    specs = [{ el: oldSnapshot, from: 0, to: -W }, { el: newSnapshot, from: W, to: 0 }];
  } else if (kind === 'slide-prev') {
    layer.append(oldSnapshot, newSnapshot);
    specs = [{ el: oldSnapshot, from: 0, to: W }, { el: newSnapshot, from: -W, to: 0 }];
  } else if (kind === 'slide-forward') {
    newSnapshot.classList.add('page-snapshot--front');
    layer.append(oldSnapshot, newSnapshot);
    specs = [
      { el: oldSnapshot, from: 0, to: -W * PUSH_PARALLAX_RATIO, shadeFrom: 0, shadeTo: 1 },
      { el: newSnapshot, from: W, to: 0 },
    ];
  } else {
    oldSnapshot.classList.add('page-snapshot--front');
    layer.append(newSnapshot, oldSnapshot);
    specs = [
      { el: newSnapshot, from: -W * PUSH_PARALLAX_RATIO, to: 0, shadeFrom: 1, shadeTo: 0 },
      { el: oldSnapshot, from: 0, to: W },
    ];
  }
  layer.hidden = false;
  runSnapshotAnimations(specs, SLIDE_DURATION_MS, clearTransitionLayer);
}

function computeSettleDuration(distance, velocity) {
  const speed = Math.max(Math.abs(velocity), 0.5);
  return Math.round(Math.min(340, Math.max(180, (distance / speed) * 1.6)));
}
function rubberBand(dx, width) {
  const sign = Math.sign(dx);
  return sign * (1 - 1 / ((Math.abs(dx) * 0.55) / width + 1)) * width;
}
function getSwipeNeighborHash(direction) {
  const route = state.route;
  if (!route) return null;
  if (route.view === 'month') {
    const ym = direction === 'prev'
      ? getPrevYearMonth(route.year, route.month)
      : getNextYearMonth(route.year, route.month);
    return `#/month/${ym.yearMonth}`;
  }
  if (route.view === 'annual') {
    return `#/annual/${route.fiscalYear + (direction === 'prev' ? -1 : 1)}`;
  }
  return null;
}
function ensureSwipeNeighbor(direction) {
  if (swipeGesture.neighbors[direction] !== undefined) return swipeGesture.neighbors[direction];
  const hash = getSwipeNeighborHash(direction);
  const route = hash ? parseHashRoute(hash) : null; // 1900〜2199 年度の範囲外は null → ラバーバンド
  let el = null;
  if (route) {
    el = captureRoutePreviewSnapshot(route);
    el.style.visibility = 'hidden';
    pageTransition.layer.appendChild(el);
  }
  swipeGesture.neighbors[direction] = el;
  swipeGesture.neighborHashes[direction] = route ? hash : null;
  return el;
}

function beginSwipeDrag() {
  finishActiveTransition();
  const layer = ensureTransitionLayer();
  layer.replaceChildren();
  swipeGesture.current = captureCurrentPageSnapshot();
  swipeGesture.neighbors = { prev: undefined, next: undefined };
  swipeGesture.neighborHashes = { prev: null, next: null };
  layer.appendChild(swipeGesture.current);
  layer.hidden = false;
  swipeGesture.mode = 'dragging';
}
function updateSwipeDrag(dx) {
  const W = getViewportWidth();
  const direction = dx < 0 ? 'next' : 'prev';
  const neighbor = dx === 0 ? null : ensureSwipeNeighbor(direction);
  const offset = neighbor ? Math.max(-W, Math.min(W, dx)) : rubberBand(dx, W);
  swipeGesture.offset = offset;
  setSnapshotX(swipeGesture.current, offset);
  ['prev', 'next'].forEach((dir) => {
    const el = swipeGesture.neighbors[dir];
    if (!el) return;
    if (dir === direction && offset !== 0) {
      el.style.visibility = '';
      setSnapshotX(el, dir === 'prev' ? offset - W : offset + W);
    } else {
      el.style.visibility = 'hidden';
    }
  });
}
function recordSwipeSample(x) {
  const t = performance.now();
  swipeGesture.samples.push({ x, t });
  while (swipeGesture.samples.length > 2 && t - swipeGesture.samples[0].t > 100) swipeGesture.samples.shift();
}
function computeSwipeVelocity() {
  const s = swipeGesture.samples;
  if (s.length < 2) return 0;
  const a = s[0];
  const b = s[s.length - 1];
  if (performance.now() - b.t > 100) return 0; // 指を止めてから離した
  const dt = b.t - a.t;
  return dt > 0 ? (b.x - a.x) / dt : 0;
}
function resetSwipeDragRefs() {
  swipeGesture.current = null;
  swipeGesture.neighbors = { prev: undefined, next: undefined };
  swipeGesture.neighborHashes = { prev: null, next: null };
}
function abortSwipeDrag() {
  swipeGesture.mode = 'ignored';
  resetSwipeDragRefs();
  clearTransitionLayer();
}
function endSwipeDrag({ cancelled }) {
  const W = getViewportWidth();
  const offset = swipeGesture.offset;
  const velocity = computeSwipeVelocity();
  const direction = offset < 0 ? 'next' : 'prev';
  const neighbor = offset !== 0 ? swipeGesture.neighbors[direction] : null;
  const hash = neighbor ? swipeGesture.neighborHashes[direction] : null;
  const fast = Math.abs(velocity) >= SWIPE_FLICK_VELOCITY;
  const sameDirFlick = fast && Math.sign(velocity) === Math.sign(offset);
  const oppositeFlick = fast && Math.sign(velocity) === -Math.sign(offset);
  const commit = !cancelled && !!hash && !oppositeFlick
    && (Math.abs(offset) >= W * SWIPE_COMMIT_RATIO || sameDirFlick);

  swipeGesture.mode = 'idle';
  swipeGesture.suppressClickTarget = swipeGesture.target;
  swipeGesture.suppressClickUntil = performance.now() + 500;
  ['prev', 'next'].forEach((dir) => {
    const el = swipeGesture.neighbors[dir];
    if (el && el !== neighbor) el.remove();
  });
  const current = swipeGesture.current;
  resetSwipeDragRefs();

  if (commit) {
    setPendingSwipe({ hash, direction, current, neighbor, offset, velocity });
    navigateTo(hash); // hashchange → handleHashChange → completeSwipeTransition
    return;
  }
  const specs = [{ el: current, from: offset, to: 0 }];
  if (neighbor) {
    specs.push({
      el: neighbor,
      from: direction === 'prev' ? offset - W : offset + W,
      to: direction === 'prev' ? -W : W,
    });
  }
  runSnapshotAnimations(specs, computeSettleDuration(Math.abs(offset), velocity), clearTransitionLayer);
}
function setPendingSwipe(data) {
  pageTransition.pendingSwipe = data;
  clearTimeout(pageTransition.pendingSwipeTimer);
  pageTransition.pendingSwipeTimer = window.setTimeout(() => {
    pageTransition.pendingSwipeTimer = null;
    if (pageTransition.pendingSwipe === data) {
      pageTransition.pendingSwipe = null;
      clearTransitionLayer();
    }
  }, 1000);
}
function consumePendingSwipe(hash) {
  const pending = pageTransition.pendingSwipe;
  pageTransition.pendingSwipe = null;
  clearTimeout(pageTransition.pendingSwipeTimer);
  pageTransition.pendingSwipeTimer = null;
  if (!pending) return null;
  if (pending.hash === hash) return pending;
  clearTransitionLayer();
  return null;
}
function completeSwipeTransition(pending) {
  const W = getViewportWidth();
  const { current, neighbor, offset, velocity, direction } = pending;
  runSnapshotAnimations(
    [
      { el: current, from: offset, to: direction === 'next' ? -W : W },
      { el: neighbor, from: direction === 'next' ? offset + W : offset - W, to: 0 },
    ],
    computeSettleDuration(W - Math.abs(offset), velocity),
    clearTransitionLayer
  );
}

function setupPageSwipeGesture() {
  const onTouchStart = (e) => {
    if (swipeGesture.mode === 'dragging') {
      if (e.touches.length > 1) endSwipeDrag({ cancelled: true });
      return;
    }
    swipeGesture.mode = 'idle';
    if (!isSwipeableView()) return;
    if (!dom.sheetOverlay.hidden || !dom.dialogOverlay.hidden) return;
    if (e.touches.length !== 1 || pageTransition.pendingSwipe) return;
    const touch = e.touches[0];
    if (touch.clientX <= SWIPE_EDGE_GUARD_PX || touch.clientX >= window.innerWidth - SWIPE_EDGE_GUARD_PX) return;
    finishActiveTransition(); // アニメーション中でも次のスワイプを受け付ける
    swipeGesture.mode = 'pending';
    swipeGesture.startX = touch.clientX;
    swipeGesture.startY = touch.clientY;
    swipeGesture.offset = 0;
    swipeGesture.samples = [];
    swipeGesture.target = e.target;
    recordSwipeSample(touch.clientX);
  };
  const onTouchMove = (e) => {
    if (swipeGesture.mode !== 'pending' && swipeGesture.mode !== 'dragging') return;
    if (e.touches.length !== 1) {
      if (swipeGesture.mode === 'dragging') endSwipeDrag({ cancelled: true });
      else swipeGesture.mode = 'ignored';
      return;
    }
    const touch = e.touches[0];
    const dx = touch.clientX - swipeGesture.startX;
    const dy = touch.clientY - swipeGesture.startY;
    if (swipeGesture.mode === 'pending') {
      if (Math.abs(dx) < SWIPE_LOCK_SLOP_PX && Math.abs(dy) < SWIPE_LOCK_SLOP_PX) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.2 || !e.cancelable) {
        swipeGesture.mode = 'ignored'; // 縦スクロールとして扱う
        return;
      }
      beginSwipeDrag();
    }
    e.preventDefault();
    recordSwipeSample(touch.clientX);
    updateSwipeDrag(dx);
  };
  const onTouchEnd = (e) => {
    if (swipeGesture.mode === 'dragging') {
      if (e.touches.length === 0) endSwipeDrag({ cancelled: false });
      return;
    }
    if (e.touches.length === 0) swipeGesture.mode = 'idle';
  };
  const onTouchCancel = () => {
    if (swipeGesture.mode === 'dragging') endSwipeDrag({ cancelled: true });
    swipeGesture.mode = 'idle';
  };
  [dom.main, dom.header].forEach((el) => {
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });
  });
  // ドラッグ直後に指を離した要素へ誤タップが飛ぶのを防止
  document.addEventListener('click', (e) => {
    const t = swipeGesture.suppressClickTarget;
    if (t && performance.now() < swipeGesture.suppressClickUntil && (e.target === t || t.contains?.(e.target))) {
      e.preventDefault();
      e.stopPropagation();
    }
    swipeGesture.suppressClickTarget = null;
  }, true);
}

/* ============================================================================
 * 2. フォルダ画面（年度一覧 → 月一覧）
 * ========================================================================== */

function getAvailableFiscalYears() {
  const today = getTodayParts();
  const years = new Set([today.fiscalYear, ...state.extraFolderYears]);
  for (const tx of state.transactions) {
    years.add(tx.fiscalYear);
  }
  return Array.from(years).sort((a, b) => b - a);
}

function renderFoldersView() {
  const today = getTodayParts();
  const years = getAvailableFiscalYears();

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <span class="header-spacer" aria-hidden="true"></span>
      <h1 class="header-title">フォルダ</h1>
      <button type="button" class="header-text-btn" id="add-fy-btn">＋ 追加</button>
    </div>
  `;

  document.getElementById('add-fy-btn').addEventListener('click', () => {
    openAddFiscalYearDialog();
  });

  const yearCardsHtml = years
    .map((fy) => {
      const fyTxs = state.transactions.filter((t) => t.fiscalYear === fy);
      const summary = summarizeTransactions(fyTxs);
      const isCurrent = fy === today.fiscalYear;

      return `
        <div class="card folder-year-card" data-folder-card="${fy}">
          <div class="folder-year-card__head">
            <button type="button" class="folder-year-card__open" data-folder-fy="${fy}">
              <span class="folder-icon-wrap">${renderUiIcon('folder', 'folder-icon-svg')}</span>
              <span class="folder-year-card__titles">
                <span class="folder-year-card__title">
                  ${fy}年度
                  ${isCurrent ? '<span class="badge-pill">今年度</span>' : ''}
                </span>
                <span class="folder-year-card__period">${fy}年4月〜${fy + 1}年3月・${fyTxs.length}件</span>
              </span>
              <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
            </button>
            ${
              isCurrent
                ? ''
                : `<button
                    type="button"
                    class="mini-icon-btn mini-icon-btn--danger folder-year-card__del"
                    data-delete-fy="${fy}"
                    aria-label="${fy}年度を削除"
                  >${renderUiIcon('trash', 'mini-icon-btn__svg')}</button>`
            }
          </div>
          <button type="button" class="folder-year-card__metrics" data-folder-fy="${fy}">
            <span class="mini-metric">
              <span class="mini-metric__label">収入</span>
              <span class="mini-metric__val is-income tabular-nums">${formatCurrency(summary.income)}</span>
            </span>
            <span class="mini-metric">
              <span class="mini-metric__label">支出</span>
              <span class="mini-metric__val is-expense tabular-nums">${formatCurrency(summary.expense)}</span>
            </span>
            <span class="mini-metric">
              <span class="mini-metric__label">収支差</span>
              <span class="mini-metric__val ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">${formatCurrency(summary.balance)}</span>
            </span>
          </button>
        </div>
      `;
    })
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <div class="stack-list">
        ${yearCardsHtml}
      </div>
      <p class="settings-help settings-help--page">
        右上の「＋ 追加」から任意の年度を追加できます。今年度以外のフォルダはゴミ箱アイコンから削除できます。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-folder-fy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fy = btn.getAttribute('data-folder-fy');
      navigateTo(`#/folders/${fy}`);
    });
  });

  dom.main.querySelectorAll('[data-delete-fy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fy = Number(btn.getAttribute('data-delete-fy'));
      handleDeleteFiscalYear(fy);
    });
  });
}

function openAddFiscalYearDialog() {
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }

  const today = getTodayParts();
  const existingYears = new Set(getAvailableFiscalYears());
  const quickCandidates = [
    today.fiscalYear + 1,
    today.fiscalYear - 1,
    today.fiscalYear - 2,
    today.fiscalYear - 3,
  ].filter((y) => !existingYears.has(y));

  state.dialogResolve = () => {};
  dom.dialogPanel.classList.remove('dialog-panel--danger');
  dom.dialogMessage.classList.remove('dialog-message--danger');
  dom.dialogTitle.textContent = '年度を追加';
  dom.dialogMessage.textContent = '追加したい年度（西暦4桁）を入力してください。';
  dom.dialogExtra.hidden = false;
  dom.dialogExtra.innerHTML = `
    <div class="fy-add-box">
      <div class="fy-add-input-row">
        <label class="sr-only" for="fy-add-input">追加する年度</label>
        <input
          type="text"
          id="fy-add-input"
          class="text-input fy-add-input tabular-nums"
          inputmode="numeric"
          maxlength="4"
          autocomplete="off"
          placeholder="例: ${today.fiscalYear - 1}"
          value="${quickCandidates[0] ?? ''}"
        >
        <span class="fy-add-suffix">年度</span>
      </div>
      <p id="fy-add-error" class="field-error" role="alert"></p>
      ${
        quickCandidates.length
          ? `
            <div class="fy-quick-row" aria-label="候補から選択">
              ${quickCandidates
                .map(
                  (y) =>
                    `<button type="button" class="filter-chip fy-quick-chip" data-quick-fy="${y}">${y}年度</button>`
                )
                .join('')}
            </div>
          `
          : ''
      }
    </div>
  `;
  dom.dialogActions.innerHTML = `
    <button type="button" class="btn btn--secondary" id="fy-cancel-btn">キャンセル</button>
    <button type="button" class="btn btn--primary" id="fy-confirm-btn">追加する</button>
  `;

  dom.dialogOverlay.hidden = false;
  requestAnimationFrame(() => {
    dom.dialogOverlay.classList.add('is-open');
  });

  const inputEl = document.getElementById('fy-add-input');
  const errorEl = document.getElementById('fy-add-error');
  const confirmBtn = document.getElementById('fy-confirm-btn');

  const validateYearInput = () => {
    const cleaned = normalizeAmountInput(inputEl.value).slice(0, 4);
    if (inputEl.value !== cleaned) inputEl.value = cleaned;
    if (!cleaned) {
      errorEl.textContent = '年度を入力してください';
      confirmBtn.disabled = true;
      return null;
    }
    const y = Number(cleaned);
    if (cleaned.length < 4 || y < 1900 || y > 2199) {
      errorEl.textContent = '1900〜2199の4桁で入力してください';
      confirmBtn.disabled = true;
      return null;
    }
    if (existingYears.has(y)) {
      errorEl.textContent = `${y}年度はすでに表示されています`;
      confirmBtn.disabled = true;
      return null;
    }
    errorEl.textContent = '';
    confirmBtn.disabled = false;
    return y;
  };

  validateYearInput();

  inputEl.addEventListener('input', validateYearInput);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!confirmBtn.disabled) confirmBtn.click();
    }
  });

  dom.dialogExtra.querySelectorAll('[data-quick-fy]').forEach((chip) => {
    chip.addEventListener('click', () => {
      inputEl.value = chip.getAttribute('data-quick-fy');
      validateYearInput();
    });
  });

  document.getElementById('fy-cancel-btn').addEventListener('click', () => {
    resolveDialog(false);
  });

  confirmBtn.addEventListener('click', () => {
    const fy = validateYearInput();
    if (!fy) return;
    state.extraFolderYears.add(fy);
    saveCustomFolderYears(state.extraFolderYears);
    resolveDialog(true);
    renderFoldersView();
    showToast(`${fy}年度を追加しました`, 'success');
  });

  requestAnimationFrame(() => {
    inputEl.focus();
    inputEl.select();
  });
}

async function handleDeleteFiscalYear(fiscalYear) {
  const today = getTodayParts();
  if (fiscalYear === today.fiscalYear) return;

  const fyTxs = state.transactions.filter((t) => t.fiscalYear === fiscalYear);
  const message =
    fyTxs.length > 0
      ? `${fiscalYear}年度には ${fyTxs.length} 件の記録があります。削除すると、この年度の記録はすべてゴミ箱へ移動され、フォルダが一覧から削除されます。削除しますか？`
      : `${fiscalYear}年度フォルダを一覧から削除しますか？`;

  const confirmed = await showConfirmDialog({
    title: `${fiscalYear}年度を削除`,
    message,
    confirmLabel: fyTxs.length > 0 ? 'ゴミ箱へ移動して削除' : '削除する',
    destructive: true,
  });

  if (!confirmed) return;

  try {
    let movedCount = 0;
    if (fyTxs.length > 0) {
      movedCount = await moveFiscalYearTransactionsToTrash(fiscalYear);
      await reloadMemoryState();
    }
    state.extraFolderYears.delete(fiscalYear);
    saveCustomFolderYears(state.extraFolderYears);
    renderFoldersView();
    showToast(
      movedCount > 0
        ? `${fiscalYear}年度を削除しました（${movedCount}件をゴミ箱へ移動）`
        : `${fiscalYear}年度を削除しました`,
      'success'
    );
  } catch (err) {
    console.error(err);
    showToast('年度の削除に失敗しました。', 'error');
  }
}

function renderFolderYearView(fiscalYear) {
  const today = getTodayParts();
  const months = getFiscalMonths(fiscalYear);

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="folder-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>フォルダ</span>
      </button>
      <h1 class="header-title">${fiscalYear}年度</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('folder-back-btn').addEventListener('click', () => {
    navigateTo('#/folders');
  });

  const monthsHtml = months
    .map((m) => {
      const mTxs = state.transactions.filter((t) => t.yearMonth === m.yearMonth);
      const summary = summarizeTransactions(mTxs);
      const isEmpty = mTxs.length === 0;
      const isCurrent = m.yearMonth === today.yearMonth;

      return `
        <button
          type="button"
          class="month-folder-row ${isEmpty ? 'is-empty' : ''}"
          data-open-ym="${escapeHtml(m.yearMonth)}"
        >
          <div class="month-folder-row__left">
            <span class="month-folder-row__title">
              ${m.month}月
              ${isCurrent ? '<span class="badge-pill">今月</span>' : ''}
            </span>
            <span class="month-folder-row__sub">${m.year}年・${mTxs.length}件</span>
          </div>
          <div class="month-folder-row__right">
            ${
              isEmpty
                ? '<span class="month-folder-row__empty-text">記録なし</span>'
                : `
                  <div class="month-folder-row__nums">
                    <span class="month-folder-row__line"><span class="dot-tag is-income">収</span><span class="tabular-nums">${formatCurrency(summary.income)}</span></span>
                    <span class="month-folder-row__line"><span class="dot-tag is-expense">支</span><span class="tabular-nums">${formatCurrency(summary.expense)}</span></span>
                    <span class="month-folder-row__balance ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">差 ${formatCurrency(summary.balance)}</span>
                  </div>
                `
            }
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </div>
        </button>
      `;
    })
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <button type="button" class="card annual-cta-card" id="open-annual-from-folder">
        <span class="annual-cta-card__icon">${renderUiIcon('barChart', 'annual-cta-card__svg')}</span>
        <span class="annual-cta-card__text">
          <span class="annual-cta-card__title">${fiscalYear}年度のまとめを見る</span>
          <span class="annual-cta-card__sub">月別推移・年間カテゴリ分析</span>
        </span>
        <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
      </button>

      <div class="card card--list">
        ${monthsHtml}
      </div>
    </div>
  `;

  document.getElementById('open-annual-from-folder').addEventListener('click', () => {
    navigateTo(`#/annual/${fiscalYear}`);
  });

  dom.main.querySelectorAll('[data-open-ym]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(`#/month/${btn.getAttribute('data-open-ym')}`);
    });
  });
}

/* ============================================================================
 * 3. 年度まとめページ
 * ========================================================================== */

function renderAnnualView(fiscalYear) {
  const today = getTodayParts();
  const isCurrentFY = fiscalYear === today.fiscalYear;

  dom.header.innerHTML = `
    <div class="header-bar header-bar--month">
      <button type="button" class="icon-btn" id="annual-prev-btn" aria-label="前の年度（${fiscalYear - 1}年度）">
        ${renderUiIcon('chevronLeft', 'icon-btn__svg')}
      </button>
      <div class="header-title-group">
        <h1 class="header-title">${fiscalYear}年度まとめ</h1>
        ${
          !isCurrentFY
            ? `<button type="button" class="today-pill" id="annual-today-btn">今年度へ戻る</button>`
            : `<span class="header-sub">${fiscalYear}年4月〜${fiscalYear + 1}年3月</span>`
        }
      </div>
      <button type="button" class="icon-btn" id="annual-next-btn" aria-label="次の年度（${fiscalYear + 1}年度）">
        ${renderUiIcon('chevronRight', 'icon-btn__svg')}
      </button>
    </div>
  `;

  document.getElementById('annual-prev-btn').addEventListener('click', () => {
    navigateTo(`#/annual/${fiscalYear - 1}`);
  });
  document.getElementById('annual-next-btn').addEventListener('click', () => {
    navigateTo(`#/annual/${fiscalYear + 1}`);
  });
  const todayFyBtn = document.getElementById('annual-today-btn');
  if (todayFyBtn) {
    todayFyBtn.addEventListener('click', () => {
      navigateTo(`#/annual/${today.fiscalYear}`);
    });
  }

  const fyTxs = state.transactions.filter((t) => t.fiscalYear === fiscalYear);
  const summary = summarizeTransactions(fyTxs);

  // 月別集計（4月〜3月）
  const fiscalMonths = getFiscalMonths(fiscalYear);
  const monthsData = fiscalMonths.map((m) => {
    const mTxs = fyTxs.filter((t) => t.yearMonth === m.yearMonth);
    const s = summarizeTransactions(mTxs);
    return {
      ...m,
      income: s.income,
      expense: s.expense,
      balance: s.balance,
      count: mTxs.length,
    };
  });

  const activeMonthCount = monthsData.filter((m) => m.count > 0).length;
  const avgMeta = getAnnualAverageMeta(fiscalYear, activeMonthCount);

  const chartType = state.annualChartType;
  const agg = aggregateByCategory(fyTxs, chartType);

  const annualCatListHtml = agg.items.length
    ? `
      <ul class="breakdown-list">
        ${agg.items
          .map((item) => {
            const avgAmount =
              avgMeta.divisor > 0 ? Math.round(item.amount / avgMeta.divisor) : 0;
            const isSelected = state.annualSelectedCategoryId === item.categoryId;
            return `
              <li>
                <button
                  type="button"
                  class="breakdown-row breakdown-row--annual ${isSelected ? 'is-selected' : ''}"
                  data-annual-cat="${escapeHtml(item.categoryId)}"
                >
                  <span
                    class="cat-badge"
                    style="background:${hexToRgba(item.color, 0.14)}; color:${escapeHtml(item.color)}"
                  >
                    ${renderCategoryIcon(item.iconId, 'cat-badge__svg')}
                  </span>
                  <span class="breakdown-row__info">
                    <span class="breakdown-row__top">
                      <span class="breakdown-row__name">${escapeHtml(item.name)}</span>
                      <span class="breakdown-row__amount tabular-nums">${formatCurrency(item.amount)}</span>
                    </span>
                    <span class="breakdown-row__meta-row">
                      <span class="breakdown-row__avg tabular-nums">月平均 ${formatCurrency(avgAmount)}</span>
                      <span class="breakdown-row__pct-inline tabular-nums">${item.percent}</span>
                    </span>
                    <span class="breakdown-row__bar-wrap">
                      <span class="breakdown-row__bar" style="width:${item.percent}; background:${escapeHtml(item.color)}"></span>
                    </span>
                  </span>
                </button>
              </li>
            `;
          })
          .join('')}
      </ul>
    `
    : `<p class="subtle-empty-note">${chartType === 'expense' ? '支出' : '収入'}の記録はありません</p>`;

  dom.main.innerHTML = `
    <div class="page-container">
      <!-- 年間サマリー -->
      <section class="card summary-card" aria-label="年間収支サマリー">
        <div class="summary-card__balance-row">
          <span class="summary-card__label">年間収支差</span>
          <span class="summary-card__balance ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">
            ${formatCurrency(summary.balance)}
          </span>
        </div>
        <div class="summary-card__split">
          <div class="summary-card__col">
            <span class="summary-card__sublabel">年間総収入</span>
            <span class="summary-card__val is-income tabular-nums">${formatCurrency(summary.income)}</span>
          </div>
          <div class="summary-card__divider" aria-hidden="true"></div>
          <div class="summary-card__col">
            <span class="summary-card__sublabel">年間総支出</span>
            <span class="summary-card__val is-expense tabular-nums">${formatCurrency(summary.expense)}</span>
          </div>
        </div>
      </section>

      <!-- 月別推移棒グラフ -->
      <section class="card chart-card" aria-label="月別推移グラフ">
        <div class="card-head-col">
          <h2 class="section-title-inline">月別推移（4月〜3月）</h2>
          <div class="segmented segmented--full" role="tablist" aria-label="棒グラフ表示モード">
            <button
              type="button"
              role="tab"
              aria-selected="${state.annualBarMode === 'both'}"
              class="segmented__btn ${state.annualBarMode === 'both' ? 'is-active' : ''}"
              data-bar-mode="both"
            >収入・支出</button>
            <button
              type="button"
              role="tab"
              aria-selected="${state.annualBarMode === 'expense'}"
              class="segmented__btn ${state.annualBarMode === 'expense' ? 'is-active' : ''}"
              data-bar-mode="expense"
            >支出のみ</button>
            <button
              type="button"
              role="tab"
              aria-selected="${state.annualBarMode === 'income'}"
              class="segmented__btn ${state.annualBarMode === 'income' ? 'is-active' : ''}"
              data-bar-mode="income"
            >収入のみ</button>
          </div>
        </div>
        <div id="annual-bar-slot"></div>
      </section>

      <!-- 年間カテゴリ割合＆一覧 -->
      <section class="card chart-card" aria-label="年間カテゴリ分析">
        <div class="card-head-row">
          <div>
            <h2 class="section-title-inline">年間カテゴリ分析</h2>
            <p class="avg-note">${escapeHtml(avgMeta.note)}</p>
          </div>
          <div class="segmented segmented--sm" role="tablist" aria-label="年間カテゴリ種別切替">
            <button
              type="button"
              role="tab"
              aria-selected="${chartType === 'expense'}"
              class="segmented__btn ${chartType === 'expense' ? 'is-active' : ''}"
              data-annual-chart-type="expense"
            >支出</button>
            <button
              type="button"
              role="tab"
              aria-selected="${chartType === 'income'}"
              class="segmented__btn ${chartType === 'income' ? 'is-active' : ''}"
              data-annual-chart-type="income"
            >収入</button>
          </div>
        </div>
        <div id="annual-donut-slot" class="donut-slot"></div>
        ${annualCatListHtml}
      </section>
    </div>
  `;

  // 棒グラフ描画（選択時は棒グラフ領域のみ部分更新）
  const barSlot = document.getElementById('annual-bar-slot');
  const syncAnnualBar = () => {
    renderAnnualBarChart(barSlot, {
      months: monthsData,
      mode: state.annualBarMode,
      selectedYearMonth: state.annualSelectedMonth,
      onSelectMonth: (ym) => {
        state.annualSelectedMonth = ym;
        syncAnnualBar();
      },
      onOpenMonth: (ym) => {
        navigateTo(`#/month/${ym}`);
      },
    });
  };
  syncAnnualBar();

  // 年間円グラフ描画（選択時は円グラフとリストハイライトのみ部分更新）
  const donutSlot = document.getElementById('annual-donut-slot');
  const syncAnnualDonut = () => {
    renderDonutChart(donutSlot, {
      items: agg.items,
      totalAmount: agg.totalAmount,
      type: chartType,
      selectedCategoryId: state.annualSelectedCategoryId,
      onSelect: (catId) => {
        state.annualSelectedCategoryId = catId;
        syncAnnualDonut();
      },
    });
    dom.main.querySelectorAll('[data-annual-cat]').forEach((el) => {
      el.classList.toggle(
        'is-selected',
        el.getAttribute('data-annual-cat') === state.annualSelectedCategoryId
      );
    });
  };
  syncAnnualDonut();

  dom.main.querySelectorAll('[data-bar-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-bar-mode');
      if (mode !== state.annualBarMode) {
        state.annualBarMode = mode;
        renderAnnualView(fiscalYear);
      }
    });
  });

  dom.main.querySelectorAll('[data-annual-chart-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-annual-chart-type');
      if (nextType !== state.annualChartType) {
        state.annualChartType = nextType;
        state.annualSelectedCategoryId = null;
        renderAnnualView(fiscalYear);
      }
    });
  });

  dom.main.querySelectorAll('[data-annual-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.getAttribute('data-annual-cat');
      state.annualSelectedCategoryId =
        state.annualSelectedCategoryId === catId ? null : catId;
      syncAnnualDonut();
    });
  });
}

/* ============================================================================
 * 4. 設定画面（iOS設定風メニューハブ）＆サブ画面（バックアップ / 使い方 / バージョン履歴）
 * ========================================================================== */

function renderSettingsView() {
  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <span class="header-spacer header-spacer--sm" aria-hidden="true"></span>
      <h1 class="header-title">設定</h1>
      <button type="button" class="icon-btn" id="settings-refresh-btn" aria-label="アプリを更新して再読み込み">
        ${renderUiIcon('refresh', 'icon-btn__svg')}
      </button>
    </div>
  `;

  document
    .getElementById('settings-refresh-btn')
    .addEventListener('click', (e) => {
      handleManualAppRefresh(e.currentTarget);
    });

  const lastBackupIso = getLastBackupAt();
  const daysElapsed = daysSinceIso(lastBackupIso);
  const shouldRecommendBackup =
    state.transactions.length > 0 && daysElapsed >= 30;

  const backupSubText = lastBackupIso
    ? `最終保存: ${formatDateTimeLabel(lastBackupIso)}`
    : '最終保存: まだありません';

  const trashedTxCount = state.trashedTransactions.length;
  const trashedCatCount = state.trashedCategories.length;
  const trashedTotal = trashedTxCount + trashedCatCount;
  const trashSubText =
    trashedTotal > 0
      ? `明細 ${trashedTxCount}件・カテゴリ ${trashedCatCount}件`
      : 'ゴミ箱は空です';

  dom.main.innerHTML = `
    <div class="page-container">
      ${
        shouldRecommendBackup
          ? `
          <button type="button" class="notice-banner notice-banner--clickable" id="settings-backup-notice">
            <span class="notice-banner__icon">${renderUiIcon('alert', 'notice-banner__svg')}</span>
            <span class="notice-banner__body">
              <span class="notice-banner__text">
                ${
                  lastBackupIso
                    ? '前回のバックアップから30日以上経過しています。'
                    : 'まだバックアップが作成されていません。'
                }JSONバックアップの保存をおすすめします。
              </span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>
        `
          : ''
      }

      <!-- 管理・データ -->
      <section class="settings-section">
        <h2 class="settings-section__title">管理・データ</h2>
        <div class="card card--list">
          <button type="button" class="settings-row" id="open-categories-btn">
            <span class="settings-row__icon settings-row__icon--blue">${renderCategoryIcon('tag', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label">カテゴリ管理</span>
              <span class="settings-row__sub">追加・編集・アイコン・カラー・並び替え（全${state.categories.length}件）</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-backup-btn">
            <span class="settings-row__icon settings-row__icon--green">${renderUiIcon('backup', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">バックアップ・CSV出力</span>
                ${shouldRecommendBackup ? '<span class="badge-pill badge-pill--warn">推奨</span>' : ''}
              </span>
              <span class="settings-row__sub tabular-nums">${escapeHtml(backupSubText)}</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-trash-btn">
            <span class="settings-row__icon settings-row__icon--rose">${renderUiIcon('trash', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">ゴミ箱</span>
                ${trashedTotal > 0 ? `<span class="badge-pill badge-pill--muted tabular-nums">${trashedTotal}件</span>` : ''}
              </span>
              <span class="settings-row__sub tabular-nums">${escapeHtml(trashSubText)}</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>
        </div>
      </section>

      <!-- サポート・情報 -->
      <section class="settings-section">
        <h2 class="settings-section__title">サポート・情報</h2>
        <div class="card card--list">
          <button type="button" class="settings-row" id="open-guide-btn">
            <span class="settings-row__icon settings-row__icon--amber">${renderUiIcon('bookHelp', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label">使い方ガイド</span>
              <span class="settings-row__sub">基本操作・スワイプ・年度集計・ホーム画面追加</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-changelog-btn">
            <span class="settings-row__icon settings-row__icon--purple">${renderUiIcon('history', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">バージョン履歴</span>
                <span class="badge-pill badge-pill--muted tabular-nums">v${APP_VERSION}</span>
              </span>
              <span class="settings-row__sub">機能追加や改善の記録</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>
        </div>
      </section>

      <!-- ローカルデータ情報 -->
      <section class="settings-section">
        <h2 class="settings-section__title">この端末のデータ</h2>
        <div class="card settings-card settings-card--compact">
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">保存済み明細</span>
            <span class="settings-meta-row__val tabular-nums">${state.transactions.length.toLocaleString('ja-JP')}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">保存先</span>
            <span class="settings-meta-row__val">端末内のみ（IndexedDB）</span>
          </div>
        </div>
      </section>

      <!-- 家計簿の初期化（まがまがしいオーラ枠・見出し表記なし） -->
      <section class="settings-section settings-section--danger" aria-label="家計簿の初期化">
        <div class="card danger-card danger-card--ominous">
          <div class="danger-card__body">
            <p class="danger-card__title">家計簿を初期化する</p>
            <p class="danger-card__desc">
              すべての収支記録とカテゴリ設定を削除し、アプリを最初の状態に戻します。この操作は元に戻せません。
            </p>
          </div>
          <button type="button" class="btn btn--danger-outline btn--full danger-card__btn" id="open-reset-btn">
            ${renderUiIcon('trash', 'btn__svg')}
            <span>家計簿を初期化する</span>
          </button>
        </div>
      </section>
    </div>
  `;

  const noticeBtn = document.getElementById('settings-backup-notice');
  if (noticeBtn) {
    noticeBtn.addEventListener('click', () => navigateTo('#/settings/backup'));
  }
  document.getElementById('open-categories-btn').addEventListener('click', () => {
    navigateTo('#/settings/categories');
  });
  document.getElementById('open-backup-btn').addEventListener('click', () => {
    navigateTo('#/settings/backup');
  });
  document.getElementById('open-trash-btn').addEventListener('click', () => {
    navigateTo('#/settings/trash');
  });
  document.getElementById('open-guide-btn').addEventListener('click', () => {
    navigateTo('#/settings/guide');
  });
  document.getElementById('open-changelog-btn').addEventListener('click', () => {
    navigateTo('#/settings/changelog');
  });
  document.getElementById('open-reset-btn').addEventListener('click', () => {
    openResetFlowDialog();
  });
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

async function handleManualAppRefresh(btnEl) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.classList.add('is-spinning');
  }

  try {
    if (state.waitingWorker) {
      state.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      return;
    }

    if ('serviceWorker' in navigator) {
      const reg =
        state.swRegistration ||
        (await navigator.serviceWorker.getRegistration('./'));

      if (reg) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          return;
        }

        if (navigator.onLine) {
          await reg.update().catch(() => {});

          if (reg.installing) {
            await waitForWorkerInstalled(reg.installing, 8000);
          }

          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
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

function renderBackupView() {
  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="backup-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">バックアップ・出力</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('backup-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const lastBackupIso = getLastBackupAt();
  const daysElapsed = daysSinceIso(lastBackupIso);
  const shouldRecommendBackup =
    state.transactions.length > 0 && daysElapsed >= 30;

  const availableYears = getAvailableFiscalYears();
  if (
    state.csvExportRange !== 'all' &&
    !availableYears.includes(Number(state.csvExportRange))
  ) {
    state.csvExportRange = 'all';
  }

  const csvOptionsHtml = [
    `<option value="all" ${state.csvExportRange === 'all' ? 'selected' : ''}>全期間（${state.transactions.length}件）</option>`,
    ...availableYears.map((fy) => {
      const cnt = state.transactions.filter((t) => t.fiscalYear === fy).length;
      const sel = String(state.csvExportRange) === String(fy) ? 'selected' : '';
      return `<option value="${fy}" ${sel}>${fy}年度（4月〜3月・${cnt}件）</option>`;
    }),
  ].join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <!-- JSONバックアップ・復元 -->
      <section class="settings-section">
        <h2 class="settings-section__title">バックアップと復元（JSON）</h2>
        ${
          shouldRecommendBackup
            ? `
            <div class="notice-banner" role="status">
              <span class="notice-banner__icon">${renderUiIcon('alert', 'notice-banner__svg')}</span>
              <p class="notice-banner__text">
                ${
                  lastBackupIso
                    ? '前回のバックアップから30日以上経過しています。'
                    : 'まだバックアップが作成されていません。'
                }端末変更やブラウザ消去に備え、JSONバックアップの保存をおすすめします。
              </p>
            </div>
          `
            : ''
        }
        <div class="card settings-card">
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">最終バックアップ</span>
            <span class="settings-meta-row__val tabular-nums">${escapeHtml(formatDateTimeLabel(lastBackupIso))}</span>
          </div>
          <div class="settings-btn-stack">
            <button type="button" class="btn btn--primary btn--full" id="export-json-btn">
              ${renderUiIcon('download', 'btn__svg')}
              <span>JSONバックアップを保存</span>
            </button>
            <button type="button" class="btn btn--secondary btn--full" id="import-json-btn">
              ${renderUiIcon('upload', 'btn__svg')}
              <span>JSONファイルから復元</span>
            </button>
            <input type="file" id="import-json-input" accept=".json,application/json" hidden>
          </div>
          <p class="settings-help">
            カテゴリ設定と全期間の明細を1つのJSONファイルに保存します。復元時は現在のデータをすべて上書きします。
          </p>
        </div>
      </section>

      <!-- CSVエクスポート -->
      <section class="settings-section">
        <h2 class="settings-section__title">表計算ソフト向け出力（CSV）</h2>
        <div class="card settings-card">
          <label class="field-label" for="csv-range-select">出力範囲</label>
          <select id="csv-range-select" class="select-input">
            ${csvOptionsHtml}
          </select>
          <button type="button" class="btn btn--secondary btn--full" id="export-csv-btn">
            ${renderUiIcon('table', 'btn__svg')}
            <span>CSVをダウンロード（Excel対応）</span>
          </button>
          <p class="settings-help">
            Excel・Googleスプレッドシートで文字化けしない UTF-8（BOM付き）形式で出力します。
          </p>
        </div>
      </section>

      <!-- データ情報 -->
      <section class="settings-section">
        <h2 class="settings-section__title">ローカルデータ情報</h2>
        <div class="card settings-card">
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">保存済み明細</span>
            <span class="settings-meta-row__val tabular-nums">${state.transactions.length.toLocaleString('ja-JP')}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">カテゴリ数</span>
            <span class="settings-meta-row__val tabular-nums">${state.categories.length}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">データ保存先</span>
            <span class="settings-meta-row__val">この端末のみ（IndexedDB）</span>
          </div>
          <p class="settings-help">
            すべての家計簿データはこの端末内だけに保存され、外部サーバーへ送信されることはありません。
          </p>
        </div>
      </section>
    </div>
  `;

  document.getElementById('export-json-btn').addEventListener('click', () => {
    try {
      const { filename } = downloadBackupJson(
        state.allCategories,
        state.allTransactions
      );
      showToast(`${filename} を保存しました`, 'success');
      renderBackupView();
    } catch (err) {
      console.error(err);
      showToast('JSONバックアップの出力に失敗しました。', 'error');
    }
  });

  const fileInput = document.getElementById('import-json-input');
  document.getElementById('import-json-btn').addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    await handleJsonImportFile(file);
  });

  const csvSelect = document.getElementById('csv-range-select');
  csvSelect.addEventListener('change', () => {
    state.csvExportRange = csvSelect.value;
  });

  document.getElementById('export-csv-btn').addEventListener('click', () => {
    try {
      const range =
        state.csvExportRange === 'all' ? 'all' : Number(state.csvExportRange);
      const { filename } = downloadCsv(
        state.transactions,
        state.categories,
        range
      );
      showToast(`${filename} を出力しました`, 'success');
    } catch (err) {
      console.error(err);
      showToast('CSVの出力に失敗しました。', 'error');
    }
  });
}

function renderGuideView() {
  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="guide-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">使い方ガイド</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('guide-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const navItems = [
    { id: 'guide-add', label: '記録する' },
    { id: 'guide-edit', label: '直す・消す' },
    { id: 'guide-month', label: 'グラフ・月移動' },
    { id: 'guide-annual', label: '年間を見る' },
    { id: 'guide-category', label: 'カテゴリ' },
    { id: 'guide-home', label: 'ホーム画面' },
    { id: 'guide-backup', label: 'バックアップ' },
  ];

  dom.main.innerHTML = `
    <!-- スクロール時も上部に薄く固定されるもくじバー -->
    <nav class="guide-toc-sticky" aria-label="使い方のもくじ">
      <div class="guide-toc-sticky__inner">
        <div class="filter-chip-row guide-toc">
          ${navItems
            .map(
              (item, idx) => `
              <button type="button" class="filter-chip guide-toc__chip ${idx === 0 ? 'is-active' : ''}" data-guide-jump="${item.id}">
                ${item.label}
              </button>
            `
            )
            .join('')}
        </div>
      </div>
    </nav>

    <div class="page-container">
      <!-- 1. 記録をつける -->
      <article class="card guide-card" id="guide-add">
        <h2 class="guide-card__title">記録をつける</h2>
        <figure class="guide-figure">
          <img
            src="./guide/step-add.png"
            alt="収支を追加する画面の操作手順"
            class="guide-figure__img"
            width="720"
            height="639"
          >
        </figure>
        <p class="guide-card__text">
          右下の <strong>＋</strong> ボタンから金額とカテゴリを選んで保存します。別の月の日付を選ぶと、その月に自動で入ります。
        </p>
      </article>

      <!-- 2. 記録を直す・消す -->
      <article class="card guide-card" id="guide-edit">
        <h2 class="guide-card__title">記録を直す・消す</h2>
        <figure class="guide-figure">
          <img
            src="./guide/step-edit.png"
            alt="一覧から記録をタップして編集・削除する手順"
            class="guide-figure__img"
            width="720"
            height="460"
            loading="lazy"
          >
        </figure>
        <p class="guide-card__text">
          一覧から記録をタップすると、金額やメモの変更・削除ができます。
        </p>
      </article>

      <!-- 3. グラフと月の切り替え -->
      <article class="card guide-card" id="guide-month">
        <h2 class="guide-card__title">グラフと月の切り替え</h2>
        <figure class="guide-figure">
          <img
            src="./guide/step-month.png"
            alt="月別ページの操作方法"
            class="guide-figure__img"
            width="720"
            height="662"
            loading="lazy"
          >
        </figure>
        <p class="guide-card__text">
          画面を左右にスワイプするか、上の <strong>＜ ＞</strong> で前後の月に移動できます。円グラフをタップすると、そのカテゴリの金額と割合が表示されます。
        </p>
      </article>

      <!-- 4. 過去や年間のまとめを見る -->
      <article class="card guide-card" id="guide-annual">
        <h2 class="guide-card__title">過去・年間のまとめを見る</h2>
        <figure class="guide-figure">
          <img
            src="./guide/step-annual.png"
            alt="年度まとめ画面の見方"
            class="guide-figure__img"
            width="720"
            height="605"
            loading="lazy"
          >
        </figure>
        <p class="guide-card__text">
          「フォルダ」や「年度まとめ」は <strong>4月〜翌年3月</strong> の1年ごとに集計されます。棒グラフをタップすると、その月の収入と支出が確認できます。
        </p>
      </article>

      <!-- 5. カテゴリを自分好みにする -->
      <article class="card guide-card" id="guide-category">
        <h2 class="guide-card__title">カテゴリをカスタマイズする</h2>
        <figure class="guide-figure">
          <img
            src="./guide/step-category.png"
            alt="カテゴリの色やアイコンを変更する画面"
            class="guide-figure__img"
            width="720"
            height="647"
            loading="lazy"
          >
        </figure>
        <p class="guide-card__text">
          「設定 → カテゴリ管理」から追加・編集・並び替えができます。カテゴリを消しても、記録自体は「未分類」に残ります。
        </p>
      </article>

      <!-- 6. ホーム画面に追加する -->
      <article class="card guide-card" id="guide-home">
        <h2 class="guide-card__title">ホーム画面に追加する</h2>
        <div class="guide-diagram" aria-label="iPhoneとAndroidでのホーム画面追加手順">
          <div class="guide-diagram__block">
            <span class="guide-diagram__os">iPhone（Safari）</span>
            <div class="guide-flow">
              <div class="guide-flow__step">
                <span class="guide-flow__icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>
                  </svg>
                </span>
                <span class="guide-flow__label">下の共有ボタン</span>
              </div>
              <span class="guide-flow__arrow" aria-hidden="true">→</span>
              <div class="guide-flow__step">
                <span class="guide-flow__icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7"/><path d="M8.5 12h7"/>
                  </svg>
                </span>
                <span class="guide-flow__label">ホーム画面に追加</span>
              </div>
            </div>
          </div>
          <div class="guide-diagram__divider" aria-hidden="true"></div>
          <div class="guide-diagram__block">
            <span class="guide-diagram__os">Android（Chrome）</span>
            <div class="guide-flow">
              <div class="guide-flow__step">
                <span class="guide-flow__icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                    <circle cx="12" cy="5.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="18.5" r="1.2" fill="currentColor"/>
                  </svg>
                </span>
                <span class="guide-flow__label">右上のメニュー</span>
              </div>
              <span class="guide-flow__arrow" aria-hidden="true">→</span>
              <div class="guide-flow__step">
                <span class="guide-flow__icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 8v5"/><path d="M9.5 11l2.5 2.5L14.5 11"/>
                  </svg>
                </span>
                <span class="guide-flow__label">アプリをインストール</span>
              </div>
            </div>
          </div>
        </div>
        <p class="guide-card__text">
          ホーム画面に置いておくと、ふつうのアプリのようにすぐ開けます。電波がない場所でもそのまま使えます。
        </p>
      </article>

      <!-- 7. バックアップと引き継ぎ -->
      <article class="card guide-card" id="guide-backup">
        <h2 class="guide-card__title">データの保存とバックアップ</h2>
        <div class="guide-diagram" aria-label="データのバックアップと機種変更時の復元イメージ">
          <div class="guide-flow guide-flow--triple">
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                ${renderCategoryIcon('smartphone', 'guide-flow__svg')}
              </span>
              <span class="guide-flow__label">スマホに保存</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">
                ${renderUiIcon('download', 'guide-flow__svg')}
              </span>
              <span class="guide-flow__label">JSONで書き出し</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                ${renderUiIcon('upload', 'guide-flow__svg')}
              </span>
              <span class="guide-flow__label">新端末で復元</span>
            </div>
          </div>
        </div>
        <p class="guide-card__text">
          記録はこのスマホの中にだけ保存されます。機種変更のまえや、ときどき「設定 → バックアップ・CSV出力」から保存しておくと安心です。
        </p>
      </article>
    </div>
  `;

  dom.main.querySelectorAll('[data-guide-jump]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const targetId = chip.getAttribute('data-guide-jump');
      const targetEl = document.getElementById(targetId);
      dom.main.querySelectorAll('[data-guide-jump]').forEach((el) => {
        el.classList.toggle('is-active', el === chip);
      });
      if (targetEl) {
        const y =
          targetEl.getBoundingClientRect().top + window.scrollY - 116;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    });
  });
}

function getMajorVersionKey(versionStr) {
  const major = String(versionStr || '1').split('.')[0];
  return `v${major}`;
}

function renderChangelogView() {
  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="changelog-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">バージョン履歴</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('changelog-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  // メジャーバージョン別（v1, v2 ...）に自動グループ化（現在はv1のみ）
  const majorGroups = [];
  const majorMap = new Map();
  for (const entry of CHANGELOG_ENTRIES) {
    const key = getMajorVersionKey(entry.version);
    if (!majorMap.has(key)) {
      const group = { key, entries: [] };
      majorMap.set(key, group);
      majorGroups.push(group);
    }
    majorMap.get(key).entries.push(entry);
  }

  if (!state.changelogMajorTab || !majorMap.has(state.changelogMajorTab)) {
    state.changelogMajorTab = majorGroups[0]?.key || 'v1';
  }

  const activeEntries = majorMap.get(state.changelogMajorTab)?.entries || [];

  const tabsHtml = majorGroups
    .map((grp) => {
      const active = grp.key === state.changelogMajorTab;
      return `
        <button
          type="button"
          role="tab"
          aria-selected="${active}"
          class="version-tabs__btn ${active ? 'is-active' : ''}"
          data-changelog-major="${escapeHtml(grp.key)}"
        >${escapeHtml(grp.key)}</button>
      `;
    })
    .join('');

  const entriesHtml = activeEntries
    .map(
      (entry) => `
        <article class="card changelog-card">
          <div class="changelog-card__head">
            <div class="changelog-card__ver-wrap">
              <span class="changelog-card__version tabular-nums">v${escapeHtml(entry.version)}</span>
              ${
                entry.tag
                  ? `<span class="badge-pill ${entry.tag === '最新' ? '' : 'badge-pill--muted'}">${escapeHtml(entry.tag)}</span>`
                  : ''
              }
            </div>
            <time class="changelog-card__date tabular-nums" datetime="${escapeHtml(entry.date)}">${escapeHtml(entry.date.replace(/-/g, '/'))}</time>
          </div>
          <h2 class="changelog-card__title">${escapeHtml(entry.title)}</h2>
          <ul class="info-list">
            ${entry.items.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
          </ul>
        </article>
      `
    )
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <div class="version-tabs" role="tablist" aria-label="メジャーバージョン切替">
        ${tabsHtml}
      </div>
      <div class="stack-list">
        ${entriesHtml}
      </div>
      <p class="settings-help settings-help--page">
        バージョンアップ後も端末内の家計簿データ（IndexedDB）はそのまま保持される。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-changelog-major]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMajor = btn.getAttribute('data-changelog-major');
      if (nextMajor !== state.changelogMajorTab) {
        state.changelogMajorTab = nextMajor;
        renderChangelogView();
      }
    });
  });
}

function renderTrashView() {
  const txList = state.trashedTransactions;
  const catList = state.trashedCategories;
  const totalCount = txList.length + catList.length;
  const activeTab = state.trashTab;

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="trash-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">ゴミ箱</h1>
      ${
        totalCount > 0
          ? '<button type="button" class="header-text-btn header-text-btn--danger" id="trash-empty-btn">空にする</button>'
          : '<span class="header-spacer" aria-hidden="true"></span>'
      }
    </div>
  `;

  document.getElementById('trash-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const emptyBtn = document.getElementById('trash-empty-btn');
  if (emptyBtn) {
    emptyBtn.addEventListener('click', handleEmptyTrashAll);
  }

  const allCatMap = new Map(state.allCategories.map((c) => [c.id, c]));

  let listHtml = '';
  if (activeTab === 'transactions') {
    if (txList.length === 0) {
      listHtml = `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">ゴミ箱に明細はありません。</p>
        </div>
      `;
    } else {
      listHtml = `
        <div class="card card--list">
          ${txList
            .map((tx) => {
              const cat =
                allCatMap.get(tx.categoryId) ||
                allCatMap.get(SYSTEM_CATEGORY_IDS[tx.type]);
              const color = cat ? cat.color : '#64748B';
              const iconId = cat ? cat.iconId : 'tag';
              const catName = cat ? cat.name : '未分類';
              const amountClass =
                tx.type === 'income' ? 'is-income' : 'is-expense';
              const amountPrefix = tx.type === 'income' ? '+' : '-';
              const deletedLabel = formatDateTimeLabel(
                new Date(tx.deletedAt).toISOString()
              );

              return `
                <div class="trash-item" data-trash-tx="${escapeHtml(tx.id)}">
                  <div class="trash-item__top">
                    <span
                      class="cat-badge"
                      style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                    >
                      ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                    </span>
                    <div class="trash-item__body">
                      <div class="trash-item__title-row">
                        <span class="trash-item__title">${escapeHtml(catName)}</span>
                        <span class="trash-item__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tx.amount)}</span>
                      </div>
                      <span class="trash-item__sub tabular-nums">
                        ${escapeHtml(tx.date)}${tx.memo ? `・${escapeHtml(tx.memo)}` : ''}
                      </span>
                      <span class="trash-item__meta tabular-nums">削除: ${escapeHtml(deletedLabel)}</span>
                    </div>
                  </div>
                  <div class="trash-item__actions">
                    <button
                      type="button"
                      class="btn btn--secondary trash-action-btn"
                      data-restore-tx="${escapeHtml(tx.id)}"
                    >復元</button>
                    <button
                      type="button"
                      class="btn btn--danger-outline trash-action-btn"
                      data-purge-tx="${escapeHtml(tx.id)}"
                    >完全削除</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }
  } else if (catList.length === 0) {
    listHtml = `
      <div class="card empty-state-card">
        <p class="empty-state-card__text">ゴミ箱にカテゴリはありません。</p>
      </div>
    `;
  } else {
    listHtml = `
      <div class="card card--list">
        ${catList
          .map((cat) => {
            const typeLabel = cat.type === 'expense' ? '支出' : '収入';
            const deletedLabel = formatDateTimeLabel(
              new Date(cat.deletedAt).toISOString()
            );
            return `
              <div class="trash-item" data-trash-cat="${escapeHtml(cat.id)}">
                <div class="trash-item__top">
                  <span
                    class="cat-badge"
                    style="background:${hexToRgba(cat.color, 0.16)}; color:${escapeHtml(cat.color)}"
                  >
                    ${renderCategoryIcon(cat.iconId, 'cat-badge__svg')}
                  </span>
                  <div class="trash-item__body">
                    <div class="trash-item__title-row">
                      <span class="trash-item__title">${escapeHtml(cat.name)}</span>
                      <span class="badge-pill badge-pill--muted">${typeLabel}</span>
                    </div>
                    <span class="trash-item__meta tabular-nums">
                      <span class="color-dot" style="background:${escapeHtml(cat.color)}"></span>
                      ${escapeHtml(cat.color)}・削除: ${escapeHtml(deletedLabel)}
                    </span>
                  </div>
                </div>
                <div class="trash-item__actions">
                  <button
                    type="button"
                    class="btn btn--secondary trash-action-btn"
                    data-restore-cat="${escapeHtml(cat.id)}"
                  >復元</button>
                  <button
                    type="button"
                    class="btn btn--danger-outline trash-action-btn"
                    data-purge-cat="${escapeHtml(cat.id)}"
                  >完全削除</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  dom.main.innerHTML = `
    <div class="page-container">
      <div class="segmented segmented--full" role="tablist" aria-label="ゴミ箱の種別切替">
        <button
          type="button"
          role="tab"
          aria-selected="${activeTab === 'transactions'}"
          class="segmented__btn ${activeTab === 'transactions' ? 'is-active' : ''}"
          data-trash-tab="transactions"
        >明細 (${txList.length})</button>
        <button
          type="button"
          role="tab"
          aria-selected="${activeTab === 'categories'}"
          class="segmented__btn ${activeTab === 'categories' ? 'is-active' : ''}"
          data-trash-tab="categories"
        >カテゴリ (${catList.length})</button>
      </div>

      ${listHtml}

      <p class="settings-help settings-help--page">
        ゴミ箱内のアイテムは復元または完全削除できます。カテゴリを復元すると、一時的に「未分類」へ移っていた記録も元のカテゴリへ戻ります。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-trash-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-trash-tab');
      if (next !== state.trashTab) {
        state.trashTab = next;
        renderTrashView();
      }
    });
  });

  dom.main.querySelectorAll('[data-restore-tx]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleRestoreTransaction(btn.getAttribute('data-restore-tx'))
    );
  });

  dom.main.querySelectorAll('[data-purge-tx]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handlePurgeTransaction(btn.getAttribute('data-purge-tx'))
    );
  });

  dom.main.querySelectorAll('[data-restore-cat]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleRestoreCategory(btn.getAttribute('data-restore-cat'))
    );
  });

  dom.main.querySelectorAll('[data-purge-cat]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handlePurgeCategory(btn.getAttribute('data-purge-cat'))
    );
  });
}

async function handleRestoreTransaction(txId) {
  try {
    await restoreTransactionFromTrash(txId);
    await reloadMemoryState();
    renderTrashView();
    showToast('記録を復元しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('記録の復元に失敗しました。', 'error');
  }
}

async function handlePurgeTransaction(txId) {
  const confirmed = await showConfirmDialog({
    title: '記録を完全に削除',
    message: 'この記録を完全に削除しますか？\nこの操作は元に戻せません。',
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  try {
    await removeTransaction(txId);
    await reloadMemoryState();
    renderTrashView();
    showToast('記録を完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('完全削除に失敗しました。', 'error');
  }
}

async function handleRestoreCategory(catId) {
  try {
    const res = await restoreCategoryFromTrash(catId);
    await reloadMemoryState();
    renderTrashView();
    showToast(
      res.restoredTxCount > 0
        ? `カテゴリを復元しました（${res.restoredTxCount}件の記録も戻しました）`
        : 'カテゴリを復元しました',
      'success'
    );
  } catch (err) {
    console.error(err);
    showToast('カテゴリの復元に失敗しました。', 'error');
  }
}

async function handlePurgeCategory(catId) {
  const cat = state.trashedCategories.find((c) => c.id === catId);
  const confirmed = await showConfirmDialog({
    title: 'カテゴリを完全に削除',
    message: `カテゴリ「${cat ? cat.name : ''}」を完全に削除しますか？\nこの操作は元に戻せません。`,
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  try {
    await permanentlyDeleteCategory(catId);
    await reloadMemoryState();
    renderTrashView();
    showToast('カテゴリを完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('完全削除に失敗しました。', 'error');
  }
}

async function handleEmptyTrashAll() {
  const total =
    state.trashedTransactions.length + state.trashedCategories.length;
  const confirmed = await showConfirmDialog({
    title: 'ゴミ箱を空にする',
    message: `ゴミ箱内の ${total} 件をすべて完全に削除しますか？\nこの操作は元に戻せません。`,
    confirmLabel: 'すべて完全削除',
    destructive: true,
  });
  if (!confirmed) return;

  try {
    await emptyTrashAll();
    await reloadMemoryState();
    renderTrashView();
    showToast('ゴミ箱を空にしました', 'success');
  } catch (err) {
    console.error(err);
    showToast('ゴミ箱の削除に失敗しました。', 'error');
  }
}

async function handleJsonImportFile(file) {
  let text;
  try {
    text = await file.text();
  } catch {
    await showAlertDialog(
      '読み込みエラー',
      '選択されたファイルを読み込めませんでした。'
    );
    return;
  }

  const result = validateBackupJson(text);
  if (!result.ok) {
    await showAlertDialog(
      'インポートできません',
      `${result.error}\n\n現在のデータは変更されていません。`
    );
    return;
  }

  const confirmed = await showConfirmDialog({
    title: 'バックアップから復元',
    message: `現在のデータはすべて上書きされます（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件を復元）。実行しますか？`,
    confirmLabel: '上書きして復元',
    destructive: true,
  });

  if (!confirmed) return;

  try {
    await restoreAllData(result.categories, result.transactions);
    await reloadMemoryState();
    showToast(
      `復元しました（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件）`,
      'success'
    );
    renderCurrentRoute('none');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      await showAlertDialog(
        '復元に失敗しました',
        'データベースへの書き込み中にエラーが発生しました。既存データはロールバックにより保護されています。'
      );
    }
  }
}

/* ============================================================================
 * 5. カテゴリ管理画面（設定サブ画面）
 * ========================================================================== */

function renderCategoriesView() {
  const activeType = state.categoryManageType;
  const list = getCategoriesByType(activeType);

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="cat-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">カテゴリ管理</h1>
      <button type="button" class="header-text-btn" id="cat-add-btn">＋ 追加</button>
    </div>
  `;

  document.getElementById('cat-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });
  document.getElementById('cat-add-btn').addEventListener('click', () => {
    openCategorySheet(null, activeType);
  });

  const rowsHtml = list
    .map((cat, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === list.length - 1;
      const txCount = state.transactions.filter((t) => t.categoryId === cat.id).length;

      return `
        <div class="cat-manage-row" data-cat-row="${escapeHtml(cat.id)}">
          <button
            type="button"
            class="cat-manage-row__main"
            data-cat-edit="${escapeHtml(cat.id)}"
            aria-label="${escapeHtml(cat.name)}を編集"
          >
            <span
              class="cat-badge"
              style="background:${hexToRgba(cat.color, 0.16)}; color:${escapeHtml(cat.color)}"
            >
              ${renderCategoryIcon(cat.iconId, 'cat-badge__svg')}
            </span>
            <span class="cat-manage-row__info">
              <span class="cat-manage-row__name-row">
                <span class="cat-manage-row__name">${escapeHtml(cat.name)}</span>
                ${cat.isSystem ? '<span class="badge-pill badge-pill--muted">固定</span>' : ''}
              </span>
              <span class="cat-manage-row__meta tabular-nums">
                <span class="color-dot" style="background:${escapeHtml(cat.color)}"></span>
                ${escapeHtml(cat.color)}・記録 ${txCount}件
              </span>
            </span>
          </button>
          <div class="cat-manage-row__actions">
            <button
              type="button"
              class="mini-icon-btn"
              data-cat-move="up"
              data-cat-id="${escapeHtml(cat.id)}"
              aria-label="${escapeHtml(cat.name)}を上に移動"
              ${isFirst ? 'disabled' : ''}
            >${renderUiIcon('arrowUp', 'mini-icon-btn__svg')}</button>
            <button
              type="button"
              class="mini-icon-btn"
              data-cat-move="down"
              data-cat-id="${escapeHtml(cat.id)}"
              aria-label="${escapeHtml(cat.name)}を下に移動"
              ${isLast ? 'disabled' : ''}
            >${renderUiIcon('arrowDown', 'mini-icon-btn__svg')}</button>
            ${
              cat.isSystem
                ? `<span class="mini-icon-btn mini-icon-btn--locked" title="削除不可" aria-label="システム固定カテゴリのため削除不可">${renderUiIcon('lock', 'mini-icon-btn__svg')}</span>`
                : `<button
                    type="button"
                    class="mini-icon-btn mini-icon-btn--danger"
                    data-cat-delete="${escapeHtml(cat.id)}"
                    aria-label="${escapeHtml(cat.name)}を削除"
                  >${renderUiIcon('trash', 'mini-icon-btn__svg')}</button>`
            }
          </div>
        </div>
      `;
    })
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <div class="segmented segmented--full" role="tablist" aria-label="カテゴリ種別切替">
        <button
          type="button"
          role="tab"
          aria-selected="${activeType === 'expense'}"
          class="segmented__btn ${activeType === 'expense' ? 'is-active' : ''}"
          data-cat-manage-type="expense"
        >支出カテゴリ</button>
        <button
          type="button"
          role="tab"
          aria-selected="${activeType === 'income'}"
          class="segmented__btn ${activeType === 'income' ? 'is-active' : ''}"
          data-cat-manage-type="income"
        >収入カテゴリ</button>
      </div>

      <div class="card card--list">
        ${rowsHtml}
      </div>

      <p class="settings-help settings-help--page">
        カテゴリ名・色・アイコンを変更すると、過去の明細や集計画面にも即時反映されます。「未分類」は削除や名称変更ができません（色とアイコンは変更できます）。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-cat-manage-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-cat-manage-type');
      if (next !== state.categoryManageType) {
        state.categoryManageType = next;
        renderCategoriesView();
      }
    });
  });

  dom.main.querySelectorAll('[data-cat-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = state.categories.find(
        (c) => c.id === btn.getAttribute('data-cat-edit')
      );
      if (cat) openCategorySheet(cat, cat.type);
    });
  });

  dom.main.querySelectorAll('[data-cat-move]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dir = btn.getAttribute('data-cat-move');
      const id = btn.getAttribute('data-cat-id');
      handleMoveCategory(id, dir);
    });
  });

  dom.main.querySelectorAll('[data-cat-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-cat-delete');
      handleDeleteCategory(id);
    });
  });
}

async function handleMoveCategory(categoryId, direction) {
  const list = getCategoriesByType(state.categoryManageType);
  const idx = list.findIndex((c) => c.id === categoryId);
  if (idx < 0) return;

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= list.length) return;

  const reordered = [...list];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(swapIdx, 0, moved);

  const updatedSameType = reordered.map((c, i) => ({ ...c, order: i + 1 }));
  const snapshot = state.allCategories;

  // 楽観的更新
  const updatedMap = new Map(updatedSameType.map((c) => [c.id, c]));
  state.allCategories = sortCategories(
    state.allCategories.map((c) => updatedMap.get(c.id) || c)
  );
  syncDerivedLists();
  renderCategoriesView();

  try {
    await putCategoriesBatch(updatedSameType);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    renderCategoriesView();
    showToast('並び替えの保存に失敗しました。', 'error');
  }
}

async function handleDeleteCategory(categoryId) {
  const target = state.categories.find((c) => c.id === categoryId);
  if (!target || target.isSystem) return;

  let linkedCount = 0;
  try {
    linkedCount = await countTransactionsByCategory(categoryId);
  } catch {
    linkedCount = state.transactions.filter((t) => t.categoryId === categoryId).length;
  }

  const message =
    linkedCount > 0
      ? `このカテゴリには ${linkedCount} 件の記録があります。ゴミ箱へ移動すると一時的に『未分類』へ移動されます（復元すると元に戻ります）。ゴミ箱へ移動しますか？`
      : `カテゴリ「${target.name}」をゴミ箱に移動しますか？\n設定の「ゴミ箱」からいつでも復元できます。`;

  const confirmed = await showConfirmDialog({
    title: 'カテゴリをゴミ箱へ移動',
    message,
    confirmLabel: 'ゴミ箱へ移動',
    destructive: true,
  });

  if (!confirmed) return;

  const prevAllCategories = state.allCategories;
  const prevAllTransactions = state.allTransactions;
  const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
  const now = Date.now();

  // 楽観的更新（ゴミ箱へ移動＋紐付き記録を一時的に未分類へ）
  state.allCategories = state.allCategories.map((c) =>
    c.id === categoryId ? { ...c, deletedAt: now } : c
  );
  state.allTransactions = state.allTransactions.map((t) =>
    t.categoryId === categoryId
      ? { ...t, categoryId: fallbackId, previousCategoryId: categoryId, updatedAt: now }
      : t
  );
  syncDerivedLists();
  renderCategoriesView();

  try {
    const res = await moveCategoryToTrash(categoryId);
    await reloadMemoryState();
    renderCategoriesView();
    showToast(
      res.reassignedCount > 0
        ? `ゴミ箱に移動しました（${res.reassignedCount}件を未分類へ移動）`
        : 'カテゴリをゴミ箱に移動しました',
      'success'
    );
  } catch (err) {
    console.error(err);
    state.allCategories = prevAllCategories;
    state.allTransactions = prevAllTransactions;
    syncDerivedLists();
    renderCategoriesView();
    showToast('ゴミ箱への移動に失敗しました。', 'error');
  }
}

/* ============================================================================
 * 収支入力・編集ボトムシート
 * ========================================================================== */

function openTransactionSheet(existingTx) {
  const isEdit = Boolean(existingTx);
  const today = getTodayParts();

  // 新規作成時のデフォルト日付：現在月なら今日、過去・未来月なら表示中月の1日
  let defaultDate = today.dateStr;
  if (isEdit) {
    defaultDate = existingTx.date;
  } else if (state.route?.view === 'month') {
    if (state.route.yearMonth === today.yearMonth) {
      defaultDate = today.dateStr;
    } else {
      defaultDate = formatDateString(state.route.year, state.route.month, 1);
    }
  }

  const initialType = isEdit ? existingTx.type : 'expense';
  const initialCats = getCategoriesByType(initialType);
  const initialCategoryId = isEdit
    ? existingTx.categoryId
    : initialCats[0]?.id || SYSTEM_CATEGORY_IDS[initialType];

  const form = {
    isEdit,
    id: isEdit ? existingTx.id : null,
    createdAt: isEdit ? existingTx.createdAt : null,
    type: initialType,
    amountRaw: isEdit ? String(existingTx.amount) : '',
    categoryId: initialCategoryId,
    date: defaultDate,
    memo: isEdit ? existingTx.memo || '' : '',
  };

  state.sheet = { mode: 'transaction', form };
  renderTransactionSheetContent();
  openBottomSheet();

  // 新規作成時は金額入力へ素早くフォーカス（モバイルのキーボード挙動を妨げない範囲で）
  if (!isEdit) {
    requestAnimationFrame(() => {
      const amountEl = document.getElementById('tx-amount-input');
      if (amountEl) amountEl.focus();
    });
  }
}

function renderTransactionSheetContent() {
  const { form } = state.sheet;
  const cats = getCategoriesByType(form.type);
  const amountValidation = validateAmount(form.amountRaw);
  const memoValidation = validateMemo(form.memo);
  const dateParsed = parseDateString(form.date);
  const canSave =
    amountValidation.valid && memoValidation.valid && Boolean(dateParsed);

  let differentMonthHint = '';
  if (dateParsed && state.route?.view === 'month') {
    const targetYM = form.date.slice(0, 7);
    if (targetYM !== state.route.yearMonth) {
      differentMonthHint = `<p class="field-hint">${dateParsed.year}年${dateParsed.month}月として保存されます</p>`;
    }
  }

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">${form.isEdit ? '記録を編集' : '収支を追加'}</h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="tx-form" class="sheet-form" novalidate>
      <!-- 種別切替 -->
      <div class="segmented segmented--full" role="tablist" aria-label="収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${form.type === 'expense' ? 'is-active' : ''}"
          data-tx-type="expense"
        >支出</button>
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'income'}"
          class="segmented__btn segmented__btn--income ${form.type === 'income' ? 'is-active' : ''}"
          data-tx-type="income"
        >収入</button>
      </div>

      <!-- 金額入力 -->
      <div class="amount-box ${form.type === 'income' ? 'is-income' : 'is-expense'}">
        <label class="sr-only" for="tx-amount-input">金額（円）</label>
        <span class="amount-box__yen" aria-hidden="true">¥</span>
        <input
          type="text"
          id="tx-amount-input"
          class="amount-box__input tabular-nums"
          inputmode="numeric"
          autocomplete="off"
          placeholder="0"
          value="${escapeHtml(form.amountRaw)}"
          aria-invalid="${!amountValidation.valid}"
          aria-describedby="tx-amount-error"
        >
      </div>
      <p id="tx-amount-error" class="field-error" role="alert">${escapeHtml(amountValidation.error)}</p>

      <!-- カテゴリグリッド -->
      <div class="sheet-section">
        <span class="field-label">カテゴリ</span>
        <div class="cat-grid" id="tx-cat-grid" role="radiogroup" aria-label="カテゴリ選択">
          ${cats
            .map((cat) => {
              const selected = cat.id === form.categoryId;
              const iconColor = selected ? getContrastIconColor(cat.color) : cat.color;
              const bgStyle = selected
                ? `background:${escapeHtml(cat.color)}; color:${iconColor}; border-color:${escapeHtml(cat.color)}`
                : `background:${hexToRgba(cat.color, 0.12)}; color:${escapeHtml(cat.color)}; border-color:transparent`;
              return `
                <button
                  type="button"
                  role="radio"
                  aria-checked="${selected}"
                  class="cat-grid__item ${selected ? 'is-selected' : ''}"
                  data-tx-cat="${escapeHtml(cat.id)}"
                >
                  <span class="cat-grid__icon" style="${bgStyle}">
                    ${renderCategoryIcon(cat.iconId, 'cat-grid__svg')}
                  </span>
                  <span class="cat-grid__name">${escapeHtml(cat.name)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- 日付 & メモ -->
      <div class="sheet-row-fields">
        <div class="field-group">
          <label class="field-label" for="tx-date-input">日付</label>
          <input
            type="date"
            id="tx-date-input"
            class="text-input"
            value="${escapeHtml(form.date)}"
            required
          >
          ${!dateParsed ? '<p class="field-error">有効な日付を選択してください</p>' : differentMonthHint}
        </div>
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tx-memo-input">メモ（任意）</label>
            <span id="tx-memo-count" class="char-count tabular-nums">${form.memo.length}/${MAX_MEMO_LENGTH}</span>
          </div>
          <input
            type="text"
            id="tx-memo-input"
            class="text-input"
            maxlength="${MAX_MEMO_LENGTH}"
            placeholder="例：ランチ、スーパーなど"
            value="${escapeHtml(form.memo)}"
          >
          <p id="tx-memo-error" class="field-error">${escapeHtml(memoValidation.error)}</p>
        </div>
      </div>

      <!-- 下部アクションボタン（親指領域） -->
      <div class="sheet-footer">
        ${
          form.isEdit
            ? `<button type="button" class="btn btn--danger-outline" id="tx-delete-btn">削除</button>`
            : ''
        }
        <button type="submit" class="btn btn--primary btn--grow" id="tx-save-btn" ${canSave ? '' : 'disabled'}>
          保存する
        </button>
      </div>
    </form>
  `;

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  // 種別切替 → 新種別の先頭カテゴリへ自動切替
  dom.sheetContent.querySelectorAll('[data-tx-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-tx-type');
      if (nextType === form.type) return;
      form.type = nextType;
      const nextCats = getCategoriesByType(nextType);
      form.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      renderTransactionSheetContent();
    });
  });

  // 金額入力（全角→半角、数字以外除去、インラインバリデーション）
  const amountInput = document.getElementById('tx-amount-input');
  const amountErrorEl = document.getElementById('tx-amount-error');
  const saveBtn = document.getElementById('tx-save-btn');

  const syncValidationState = () => {
    const av = validateAmount(form.amountRaw);
    const mv = validateMemo(form.memo);
    const dp = parseDateString(form.date);
    amountErrorEl.textContent = av.error;
    amountInput.setAttribute('aria-invalid', String(!av.valid));
    const memoErrEl = document.getElementById('tx-memo-error');
    if (memoErrEl) memoErrEl.textContent = mv.error;
    saveBtn.disabled = !(av.valid && mv.valid && Boolean(dp));
  };

  amountInput.addEventListener('input', () => {
    const cleaned = normalizeAmountInput(amountInput.value);
    if (amountInput.value !== cleaned) {
      amountInput.value = cleaned;
    }
    form.amountRaw = cleaned;
    syncValidationState();
  });

  // カテゴリ選択（スクロール位置を保持するため差分更新）
  dom.sheetContent.querySelectorAll('[data-tx-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextCatId = btn.getAttribute('data-tx-cat');
      form.categoryId = nextCatId;
      const catMap = getCategoryMap();
      dom.sheetContent.querySelectorAll('[data-tx-cat]').forEach((el) => {
        const id = el.getAttribute('data-tx-cat');
        const sel = id === nextCatId;
        el.classList.toggle('is-selected', sel);
        el.setAttribute('aria-checked', String(sel));
        const cat = catMap.get(id);
        const iconBox = el.querySelector('.cat-grid__icon');
        if (cat && iconBox) {
          if (sel) {
            iconBox.style.background = cat.color;
            iconBox.style.color = getContrastIconColor(cat.color);
            iconBox.style.borderColor = cat.color;
          } else {
            iconBox.style.background = hexToRgba(cat.color, 0.12);
            iconBox.style.color = cat.color;
            iconBox.style.borderColor = 'transparent';
          }
        }
      });
    });
  });

  // 日付変更
  const dateInput = document.getElementById('tx-date-input');
  dateInput.addEventListener('change', () => {
    form.date = dateInput.value;
    renderTransactionSheetContent();
  });

  // メモ入力
  const memoInput = document.getElementById('tx-memo-input');
  const memoCount = document.getElementById('tx-memo-count');
  memoInput.addEventListener('input', () => {
    form.memo = memoInput.value;
    memoCount.textContent = `${form.memo.length}/${MAX_MEMO_LENGTH}`;
    syncValidationState();
  });

  // 削除（編集時のみ）
  const deleteBtn = document.getElementById('tx-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => handleDeleteTransaction(form.id));
  }

  // 保存
  document.getElementById('tx-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveTransaction(form);
  });
}

async function handleSaveTransaction(form) {
  const av = validateAmount(form.amountRaw);
  const mv = validateMemo(form.memo);
  const parsedDate = parseDateString(form.date);
  if (!av.valid || !mv.valid || !parsedDate) return;

  const now = Date.now();
  const yearMonth = form.date.slice(0, 7);
  const fiscalYear = getFiscalYear(parsedDate.year, parsedDate.month);

  // 念のためカテゴリ存在・種別整合確認
  const validCat = state.categories.find(
    (c) => c.id === form.categoryId && c.type === form.type
  );
  const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[form.type];

  const record = {
    id: form.isEdit ? form.id : generateId('tx'),
    type: form.type,
    amount: av.value,
    categoryId,
    date: form.date,
    yearMonth,
    fiscalYear,
    memo: mv.value,
    createdAt: form.isEdit && form.createdAt ? form.createdAt : now,
    updatedAt: now,
  };

  // 楽観的更新
  const snapshot = state.allTransactions;
  if (form.isEdit) {
    state.allTransactions = state.allTransactions.map((t) =>
      t.id === record.id ? record : t
    );
  } else {
    state.allTransactions = [record, ...state.allTransactions];
  }
  syncDerivedLists();

  const viewingYM = state.route?.view === 'month' ? state.route.yearMonth : null;
  closeBottomSheet();
  renderCurrentRoute('none');

  if (viewingYM && viewingYM !== yearMonth) {
    showToast(`${parsedDate.year}年${parsedDate.month}月に保存しました`, 'success');
  } else {
    showToast(form.isEdit ? '記録を更新しました' : '記録を保存しました', 'success');
  }

  try {
    await putTransaction(record);
  } catch (err) {
    console.error(err);
    // 失敗時はロールバック
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('保存に失敗しました。もう一度お試しください。', 'error');
    }
  }
}

async function handleDeleteTransaction(txId) {
  const confirmed = await showConfirmDialog({
    title: 'ゴミ箱へ移動',
    message: 'この記録をゴミ箱に移動しますか？\n設定の「ゴミ箱」からいつでも復元できます。',
    confirmLabel: 'ゴミ箱へ移動',
    destructive: true,
  });
  if (!confirmed) return;

  const snapshot = state.allTransactions;
  const now = Date.now();
  state.allTransactions = state.allTransactions.map((t) =>
    t.id === txId ? { ...t, deletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();

  closeBottomSheet();
  renderCurrentRoute('none');
  showToast('記録をゴミ箱に移動しました', 'success');

  try {
    await moveTransactionToTrash(txId);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    showToast('ゴミ箱への移動に失敗しました。', 'error');
  }
}

/* ============================================================================
 * カテゴリ作成・編集ボトムシート（PowerPoint風パレット＋ピッカー＋HEX同期）
 * ========================================================================== */

function openCategorySheet(existingCat, type) {
  const isEdit = Boolean(existingCat);
  const form = {
    isEdit,
    id: isEdit ? existingCat.id : null,
    type: isEdit ? existingCat.type : type,
    isSystem: isEdit ? Boolean(existingCat.isSystem) : false,
    order: isEdit ? existingCat.order : null,
    name: isEdit ? existingCat.name : '',
    color: isEdit ? existingCat.color.toUpperCase() : '#3B82F6',
    hexInput: isEdit ? existingCat.color.toUpperCase() : '#3B82F6',
    iconId: isEdit ? existingCat.iconId : 'tag',
    iconGroup: 'all',
  };

  state.sheet = { mode: 'category', form };
  renderCategorySheetContent();
  openBottomSheet();
}

function renderCategorySheetContent() {
  const { form } = state.sheet;
  const nameVal = form.isSystem
    ? { valid: true, value: form.name, error: '' }
    : validateCategoryName(form.name);
  const normalizedHex = normalizeHexColor(form.hexInput);
  const hexValid = isValidHexColor(normalizedHex);
  const previewColor = hexValid ? normalizedHex : form.color;
  const canSave = nameVal.valid && hexValid;

  const paletteHtml = COLOR_PALETTE_ROWS.map(
    (row) => `
      <div class="color-palette__row">
        ${row
          .map((hex) => {
            const active = previewColor.toUpperCase() === hex;
            return `
              <button
                type="button"
                class="color-swatch ${active ? 'is-selected' : ''}"
                style="background:${hex}"
                data-palette-color="${hex}"
                aria-label="色 ${hex}"
                aria-pressed="${active}"
              ></button>
            `;
          })
          .join('')}
      </div>
    `
  ).join('');

  const renderFilteredIconsHtml = () => {
    const filtered =
      form.iconGroup === 'all'
        ? CATEGORY_ICONS
        : CATEGORY_ICONS.filter((ic) => ic.group === form.iconGroup);
    return filtered
      .map((ic) => {
        const selected = ic.id === form.iconId;
        return `
          <button
            type="button"
            class="icon-picker__item ${selected ? 'is-selected' : ''}"
            data-pick-icon="${escapeHtml(ic.id)}"
            aria-label="${escapeHtml(ic.label)}"
            aria-pressed="${selected}"
            title="${escapeHtml(ic.label)}"
          >
            ${renderCategoryIcon(ic.id, 'icon-picker__svg')}
            <span class="icon-picker__label">${escapeHtml(ic.label)}</span>
          </button>
        `;
      })
      .join('');
  };

  const iconGroupsHtml = ICON_GROUPS.map((grp) => {
    const active = grp.id === form.iconGroup;
    return `
      <button
        type="button"
        class="filter-chip ${active ? 'is-active' : ''}"
        data-icon-group="${escapeHtml(grp.id)}"
        aria-pressed="${active}"
      >${escapeHtml(grp.label)}</button>
    `;
  }).join('');

  const selectedIconLabel = ICON_MAP.get(form.iconId)?.label || 'その他';

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">
        ${form.isEdit ? 'カテゴリを編集' : `${form.type === 'expense' ? '支出' : '収入'}カテゴリを追加`}
      </h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="cat-form" class="sheet-form" novalidate>
      <!-- ライブプレビュー -->
      <div class="cat-preview-card">
        <span
          id="cat-preview-badge"
          class="cat-badge cat-badge--lg"
          style="background:${hexToRgba(previewColor, 0.16)}; color:${escapeHtml(previewColor)}"
        >
          ${renderCategoryIcon(form.iconId, 'cat-badge__svg')}
        </span>
        <div class="cat-preview-card__text">
          <span id="cat-preview-name" class="cat-preview-card__name">${escapeHtml(form.name.trim() || 'カテゴリ名')}</span>
          <span class="cat-preview-card__sub">${form.type === 'expense' ? '支出カテゴリ' : '収入カテゴリ'}</span>
        </div>
      </div>

      <!-- カテゴリ名 -->
      <div class="field-group">
        <div class="field-label-row">
          <label class="field-label" for="cat-name-input">カテゴリ名</label>
          <span id="cat-name-count" class="char-count tabular-nums">${form.name.trim().length}/${MAX_CATEGORY_NAME_LENGTH}</span>
        </div>
        <input
          type="text"
          id="cat-name-input"
          class="text-input"
          maxlength="${MAX_CATEGORY_NAME_LENGTH}"
          placeholder="例：食費、カフェ、サブスク"
          value="${escapeHtml(form.name)}"
          ${form.isSystem ? 'disabled' : ''}
        >
        ${
          form.isSystem
            ? '<p class="field-hint">「未分類」は名称・種別を変更できません。色とアイコンのみ変更できます。</p>'
            : `<p id="cat-name-error" class="field-error">${escapeHtml(nameVal.error)}</p>`
        }
      </div>

      <!-- カラー選択（PowerPoint風パレット ＋ ピッカー ＋ HEXコード双方向同期） -->
      <div class="field-group">
        <span class="field-label">カラー</span>
        <div class="color-palette" id="cat-color-palette">
          ${paletteHtml}
        </div>
        <div class="color-custom-row">
          <label class="color-picker-wrap" for="cat-color-picker">
            <input
              type="color"
              id="cat-color-picker"
              class="color-picker-input"
              value="${escapeHtml(previewColor)}"
              aria-label="カラーピッカーで任意の色を選択"
            >
            <span class="color-picker-label">カスタム色</span>
          </label>
          <div class="hex-input-wrap">
            <label class="sr-only" for="cat-hex-input">HEXカラーコード</label>
            <input
              type="text"
              id="cat-hex-input"
              class="text-input hex-input tabular-nums"
              value="${escapeHtml(form.hexInput)}"
              maxlength="7"
              spellcheck="false"
              autocomplete="off"
              placeholder="#3B82F6"
              aria-invalid="${!hexValid}"
            >
          </div>
        </div>
        <p id="cat-color-error" class="field-error">${
          hexValid ? '' : '#RRGGBB形式（例: #FF6B6B）で入力してください'
        }</p>
      </div>

      <!-- SVGアイコン選択（全100種＋ジャンルフィルタ） -->
      <div class="field-group">
        <div class="field-label-row">
          <span class="field-label">アイコン（全${CATEGORY_ICONS.length}種）</span>
          <span id="cat-icon-selected-label" class="char-count">${escapeHtml(selectedIconLabel)}</span>
        </div>
        <div class="filter-chip-row" id="cat-icon-groups" role="group" aria-label="アイコンジャンル絞込">
          ${iconGroupsHtml}
        </div>
        <div class="icon-picker-grid" id="cat-icon-grid">
          ${renderFilteredIconsHtml()}
        </div>
      </div>

      <div class="sheet-footer">
        <button type="submit" class="btn btn--primary btn--grow" id="cat-save-btn" ${canSave ? '' : 'disabled'}>
          保存する
        </button>
      </div>
    </form>
  `;

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const nameInput = document.getElementById('cat-name-input');
  const nameCount = document.getElementById('cat-name-count');
  const nameErrorEl = document.getElementById('cat-name-error');
  const previewName = document.getElementById('cat-preview-name');
  const previewBadge = document.getElementById('cat-preview-badge');
  const colorPicker = document.getElementById('cat-color-picker');
  const hexInput = document.getElementById('cat-hex-input');
  const colorErrorEl = document.getElementById('cat-color-error');
  const saveBtn = document.getElementById('cat-save-btn');

  const syncCategoryUi = () => {
    const nv = form.isSystem
      ? { valid: true, value: form.name, error: '' }
      : validateCategoryName(form.name);
    const normHex = normalizeHexColor(form.hexInput);
    const hv = isValidHexColor(normHex);

    if (nameErrorEl) nameErrorEl.textContent = nv.error;
    nameCount.textContent = `${form.name.trim().length}/${MAX_CATEGORY_NAME_LENGTH}`;
    previewName.textContent = form.name.trim() || 'カテゴリ名';

    if (hv) {
      form.color = normHex;
      colorPicker.value = normHex;
      colorErrorEl.textContent = '';
      hexInput.setAttribute('aria-invalid', 'false');
      previewBadge.style.background = hexToRgba(normHex, 0.16);
      previewBadge.style.color = normHex;
      dom.sheetContent.querySelectorAll('[data-palette-color]').forEach((sw) => {
        const match = sw.getAttribute('data-palette-color') === normHex;
        sw.classList.toggle('is-selected', match);
        sw.setAttribute('aria-pressed', String(match));
      });
    } else {
      colorErrorEl.textContent = '#RRGGBB形式（例: #FF6B6B）で入力してください';
      hexInput.setAttribute('aria-invalid', 'true');
    }

    saveBtn.disabled = !(nv.valid && hv);
  };

  if (!form.isSystem) {
    nameInput.addEventListener('input', () => {
      form.name = nameInput.value;
      syncCategoryUi();
    });
  }

  // パレットクリック → ピッカー & HEX 同期
  dom.sheetContent.querySelectorAll('[data-palette-color]').forEach((sw) => {
    sw.addEventListener('click', () => {
      const hex = sw.getAttribute('data-palette-color');
      form.color = hex;
      form.hexInput = hex;
      hexInput.value = hex;
      syncCategoryUi();
    });
  });

  // ネイティブカラーピッカー → パレット & HEX 同期
  colorPicker.addEventListener('input', () => {
    const hex = colorPicker.value.toUpperCase();
    form.color = hex;
    form.hexInput = hex;
    hexInput.value = hex;
    syncCategoryUi();
  });

  // HEXテキスト入力 → パレット & ピッカー 同期
  hexInput.addEventListener('input', () => {
    form.hexInput = hexInput.value;
    syncCategoryUi();
  });
  hexInput.addEventListener('blur', () => {
    const norm = normalizeHexColor(hexInput.value);
    if (isValidHexColor(norm)) {
      form.hexInput = norm;
      hexInput.value = norm;
      syncCategoryUi();
    }
  });

  // アイコン選択＆ジャンルフィルタ（スクロール位置を保ちつつ部分更新）
  const iconGridEl = document.getElementById('cat-icon-grid');
  const iconSelectedLabelEl = document.getElementById('cat-icon-selected-label');

  const bindIconButtons = () => {
    iconGridEl.querySelectorAll('[data-pick-icon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.iconId = btn.getAttribute('data-pick-icon');
        previewBadge.innerHTML = renderCategoryIcon(form.iconId, 'cat-badge__svg');
        if (iconSelectedLabelEl) {
          iconSelectedLabelEl.textContent = ICON_MAP.get(form.iconId)?.label || '';
        }
        iconGridEl.querySelectorAll('[data-pick-icon]').forEach((el) => {
          const sel = el.getAttribute('data-pick-icon') === form.iconId;
          el.classList.toggle('is-selected', sel);
          el.setAttribute('aria-pressed', String(sel));
        });
      });
    });
  };
  bindIconButtons();

  dom.sheetContent.querySelectorAll('[data-icon-group]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const nextGroup = chip.getAttribute('data-icon-group');
      if (nextGroup === form.iconGroup) return;
      form.iconGroup = nextGroup;
      dom.sheetContent.querySelectorAll('[data-icon-group]').forEach((el) => {
        const active = el.getAttribute('data-icon-group') === nextGroup;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', String(active));
      });
      iconGridEl.innerHTML = renderFilteredIconsHtml();
      iconGridEl.scrollTop = 0;
      bindIconButtons();
    });
  });

  document.getElementById('cat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveCategory(form);
  });
}

async function handleSaveCategory(form) {
  const nv = form.isSystem
    ? { valid: true, value: form.name }
    : validateCategoryName(form.name);
  const normHex = normalizeHexColor(form.hexInput);
  if (!nv.valid || !isValidHexColor(normHex)) return;

  let order = form.order;
  if (!form.isEdit) {
    // 新規作成時は「未分類」の直前（または既存通常カテゴリの末尾）に配置
    const sameType = getCategoriesByType(form.type);
    const nonSystem = sameType.filter((c) => !c.isSystem);
    const maxNonSysOrder = nonSystem.reduce((m, c) => Math.max(m, c.order), 0);
    order = maxNonSysOrder + 1;
  }

  const category = {
    id: form.isEdit ? form.id : generateId('cat'),
    name: form.isSystem ? form.name : nv.value,
    type: form.type,
    color: normHex,
    iconId: form.iconId,
    order,
    isSystem: form.isSystem,
  };

  const snapshot = state.allCategories;
  if (form.isEdit) {
    state.allCategories = sortCategories(
      state.allCategories.map((c) => (c.id === category.id ? category : c))
    );
  } else {
    state.allCategories = sortCategories([...state.allCategories, category]);
  }
  syncDerivedLists();

  closeBottomSheet();
  renderCategoriesView();
  showToast(
    form.isEdit ? 'カテゴリを更新しました' : 'カテゴリを追加しました',
    'success'
  );

  try {
    await putCategory(category);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    renderCategoriesView();
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('カテゴリの保存に失敗しました。', 'error');
    }
  }
}

/* ============================================================================
 * ボトムシート開閉 & 下スワイプ閉じジェスチャー
 * ========================================================================== */

function openBottomSheet() {
  if (state.sheetCloseTimer) {
    clearTimeout(state.sheetCloseTimer);
    state.sheetCloseTimer = null;
  }
  dom.sheetPanel.style.transform = '';
  dom.sheetPanel.style.transition = '';
  dom.sheetOverlay.hidden = false;
  document.body.classList.add('is-modal-open');
  requestAnimationFrame(() => {
    dom.sheetOverlay.classList.add('is-open');
  });
}

function closeBottomSheet({ immediate = false } = {}) {
  if (state.sheetCloseTimer) {
    clearTimeout(state.sheetCloseTimer);
    state.sheetCloseTimer = null;
  }
  state.sheet = null;
  dom.sheetOverlay.classList.remove('is-open');
  document.body.classList.remove('is-modal-open');
  dom.sheetPanel.style.transform = '';
  dom.sheetPanel.style.transition = '';

  if (immediate) {
    dom.sheetOverlay.hidden = true;
    dom.sheetContent.innerHTML = '';
    return;
  }

  state.sheetCloseTimer = window.setTimeout(() => {
    state.sheetCloseTimer = null;
    if (!dom.sheetOverlay.classList.contains('is-open') && !state.sheet) {
      dom.sheetOverlay.hidden = true;
      dom.sheetContent.innerHTML = '';
    }
  }, 260);
}

function setupBottomSheetGestures() {
  let startY = 0;
  let currentY = 0;
  let dragging = false;
  let startTime = 0;

  const beginDrag = (clientY, fromHandle) => {
    if (dom.sheetOverlay.hidden) return;
    // シート内スクロールと競合しないよう、ハンドル領域または scrollTop === 0 のみ許可
    if (!fromHandle && dom.sheetContent.scrollTop > 0) return;
    dragging = true;
    startY = clientY;
    currentY = clientY;
    startTime = Date.now();
    dom.sheetPanel.style.transition = 'none';
  };

  dom.sheetPanel.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      const fromHandle = Boolean(e.target.closest('#sheet-handle-area'));
      // テキスト入力・カラーピッカー操作中の誤爆を防止
      if (
        !fromHandle &&
        e.target.closest('input, textarea, select')
      ) {
        return;
      }
      beginDrag(e.touches[0].clientY, fromHandle);
    },
    { passive: true }
  );

  dom.sheetPanel.addEventListener(
    'touchmove',
    (e) => {
      if (!dragging) return;
      const dy = e.touches[0].clientY - startY;
      if (dy < 0) {
        // 上方向スクロール意図ならドラッグ解除して通常スクロールに委譲
        dragging = false;
        dom.sheetPanel.style.transform = '';
        dom.sheetPanel.style.transition = '';
        return;
      }
      if (dy > 6) {
        currentY = e.touches[0].clientY;
        dom.sheetPanel.style.transform = `translateY(${dy}px)`;
        if (e.cancelable) e.preventDefault();
      }
    },
    { passive: false }
  );

  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    const dy = currentY - startY;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = dy / elapsed;

    dom.sheetPanel.style.transition = '';
    if (dy > 95 || (dy > 40 && velocity > 0.5)) {
      closeBottomSheet();
    } else {
      dom.sheetPanel.style.transform = '';
    }
  };

  dom.sheetPanel.addEventListener('touchend', finishDrag, { passive: true });
  dom.sheetPanel.addEventListener('touchcancel', finishDrag, { passive: true });
}

/* ============================================================================
 * カスタム確認・アラートダイアログ & トースト通知
 * ========================================================================== */

function showConfirmDialog({
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel = 'キャンセル',
  destructive = false,
}) {
  return new Promise((resolve) => {
    if (state.dialogCloseTimer) {
      clearTimeout(state.dialogCloseTimer);
      state.dialogCloseTimer = null;
    }
    state.dialogResolve = resolve;
    dom.dialogPanel.classList.remove('dialog-panel--danger');
    dom.dialogMessage.classList.remove('dialog-message--danger');
    dom.dialogExtra.hidden = true;
    dom.dialogExtra.innerHTML = '';

    dom.dialogTitle.textContent = title;
    dom.dialogMessage.textContent = message;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--secondary" id="dialog-cancel-btn">${escapeHtml(cancelLabel)}</button>
      <button type="button" class="btn ${destructive ? 'btn--danger' : 'btn--primary'}" id="dialog-confirm-btn">${escapeHtml(confirmLabel)}</button>
    `;

    dom.dialogOverlay.hidden = false;
    requestAnimationFrame(() => {
      dom.dialogOverlay.classList.add('is-open');
    });

    document.getElementById('dialog-cancel-btn').addEventListener('click', () => {
      resolveDialog(false);
    });
    document.getElementById('dialog-confirm-btn').addEventListener('click', () => {
      resolveDialog(true);
    });
  });
}

function showAlertDialog(title, message) {
  return new Promise((resolve) => {
    if (state.dialogCloseTimer) {
      clearTimeout(state.dialogCloseTimer);
      state.dialogCloseTimer = null;
    }
    state.dialogResolve = resolve;
    dom.dialogPanel.classList.remove('dialog-panel--danger');
    dom.dialogMessage.classList.remove('dialog-message--danger');
    dom.dialogExtra.hidden = true;
    dom.dialogExtra.innerHTML = '';

    dom.dialogTitle.textContent = title;
    dom.dialogMessage.textContent = message;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--primary btn--full" id="dialog-ok-btn">閉じる</button>
    `;
    dom.dialogOverlay.hidden = false;
    requestAnimationFrame(() => {
      dom.dialogOverlay.classList.add('is-open');
    });
    document.getElementById('dialog-ok-btn').addEventListener('click', () => {
      resolveDialog(true);
    });
  });
}

function resolveDialog(value) {
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }
  const resolver = state.dialogResolve;
  state.dialogResolve = null;
  dom.dialogOverlay.classList.remove('is-open');
  state.dialogCloseTimer = window.setTimeout(() => {
    state.dialogCloseTimer = null;
    if (!dom.dialogOverlay.classList.contains('is-open') && !state.dialogResolve) {
      dom.dialogOverlay.hidden = true;
      dom.dialogPanel.classList.remove('dialog-panel--danger');
      dom.dialogMessage.classList.remove('dialog-message--danger');
      dom.dialogExtra.hidden = true;
      dom.dialogExtra.innerHTML = '';
    }
  }, 180);
  if (resolver) resolver(value);
}

/**
 * 視認しやすいランダムなアルファベット列を生成（紛らわしい I, l, O を除外）
 */
function generateRandomAlphaCode(length = 10) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const chars = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint32Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) {
      chars.push(alphabet[bytes[i] % alphabet.length]);
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      chars.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
    }
  }
  return chars.join('');
}

function copyTextFallbackSync(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.fontSize = '16px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function copyTextToClipboard(text) {
  if (
    window.isSecureContext &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return copyTextFallbackSync(text);
    }
  }
  return copyTextFallbackSync(text);
}

/**
 * 家計簿初期化フロー（GitHubリポジトリ削除風）
 * 赤文字による3回の確認 → 最後にランダムなアルファベット列（コピー可能）の入力で初期化実行
 */
function openResetFlowDialog() {
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }

  let step = 1;
  const confirmCode = generateRandomAlphaCode(10);
  const txCount = state.transactions.length;
  let copyTimer = null;

  const closeFlow = () => {
    if (copyTimer) clearTimeout(copyTimer);
    resolveDialog(false);
  };

  // Escapeキーで閉じられるよう解決ハンドラを登録
  state.dialogResolve = () => {
    if (copyTimer) clearTimeout(copyTimer);
  };

  const renderStepDots = (current) => {
    const labels = ['確認1', '確認2', '確認3', '文字列入力'];
    return `
      <div class="reset-steps" aria-label="初期化確認 ステップ ${current} / 4">
        ${labels
          .map(
            (lbl, idx) => `
            <span class="reset-steps__item ${idx + 1 <= current ? 'is-active' : ''} ${idx + 1 === current ? 'is-current' : ''}">
              <span class="reset-steps__dot"></span>
              <span class="reset-steps__label">${lbl}</span>
            </span>
          `
          )
          .join('')}
      </div>
    `;
  };

  const renderStep = () => {
    dom.dialogPanel.classList.add('dialog-panel--danger');
    dom.dialogMessage.classList.add('dialog-message--danger');
    dom.dialogExtra.hidden = false;

    if (step === 1) {
      dom.dialogTitle.textContent = '家計簿の初期化（確認 1/3）';
      dom.dialogMessage.textContent =
        '本当に家計簿を初期化しますか？\nこれまでのすべての収支記録とカスタマイズしたカテゴリが完全に削除されます。';
      dom.dialogExtra.innerHTML = renderStepDots(1);
      // ステップ1：左=キャンセル / 右=次へ
      dom.dialogActions.innerHTML = `
        <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
        <button type="button" class="btn btn--danger" id="reset-next-btn">次へ（1/3）</button>
      `;
      document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);
      document.getElementById('reset-next-btn').addEventListener('click', () => {
        step = 2;
        renderStep();
      });
      return;
    }

    if (step === 2) {
      dom.dialogTitle.textContent = '家計簿の初期化（確認 2/3）';
      dom.dialogMessage.textContent =
        '削除されたデータは二度と元に戻せません。\n必要な場合は、先に「バックアップ・CSV出力」からJSONバックアップを保存してください。';
      dom.dialogExtra.innerHTML = renderStepDots(2);
      // ステップ2：左右交互（左=次へ / 右=キャンセル）
      dom.dialogActions.innerHTML = `
        <button type="button" class="btn btn--danger" id="reset-next-btn">次へ（2/3）</button>
        <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
      `;
      document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);
      document.getElementById('reset-next-btn').addEventListener('click', () => {
        step = 3;
        renderStep();
      });
      return;
    }

    if (step === 3) {
      dom.dialogTitle.textContent = '家計簿の初期化（確認 3/3）';
      dom.dialogMessage.textContent = `本当に初期化を続行しますか？\n現在保存されている ${txCount.toLocaleString('ja-JP')} 件の記録とカテゴリ設定がすべて消去され、最初の状態に戻ります。`;
      dom.dialogExtra.innerHTML = renderStepDots(3);
      // ステップ3：左右交互（左=キャンセル / 右=次へ）
      dom.dialogActions.innerHTML = `
        <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
        <button type="button" class="btn btn--danger" id="reset-next-btn">次へ（3/3）</button>
      `;
      document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);
      document.getElementById('reset-next-btn').addEventListener('click', () => {
        step = 4;
        renderStep();
      });
      return;
    }

    // ステップ4：左右交互（左=初期化する / 右=キャンセル）＋ ランダムアルファベット列入力
    dom.dialogTitle.textContent = '最終確認：確認用文字列を入力';
    dom.dialogMessage.textContent =
      '初期化を実行するには、以下のアルファベット列をそのまま入力してください。';
    dom.dialogExtra.innerHTML = `
      ${renderStepDots(4)}
      <div class="reset-code-box">
        <code id="reset-target-code" class="reset-code-text">${escapeHtml(confirmCode)}</code>
        <button type="button" class="reset-copy-btn" id="reset-copy-btn" aria-label="確認用文字列をコピー">
          ${renderUiIcon('copy', 'reset-copy-btn__svg')}
          <span id="reset-copy-label">コピー</span>
        </button>
      </div>
      <div class="reset-input-wrap">
        <label class="sr-only" for="reset-confirm-input">確認用アルファベット列</label>
        <input
          type="text"
          id="reset-confirm-input"
          class="text-input reset-confirm-input"
          placeholder="上の文字列を入力"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
        >
        <p id="reset-input-error" class="field-error" role="alert"></p>
      </div>
    `;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--danger" id="reset-execute-btn" disabled>初期化する</button>
      <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
    `;

    const copyBtn = document.getElementById('reset-copy-btn');
    const copyLabel = document.getElementById('reset-copy-label');
    const inputEl = document.getElementById('reset-confirm-input');
    const errorEl = document.getElementById('reset-input-error');
    const execBtn = document.getElementById('reset-execute-btn');

    document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);

    copyBtn.addEventListener('click', async () => {
      const ok = await copyTextToClipboard(confirmCode);
      if (ok) {
        copyBtn.classList.add('is-copied');
        copyLabel.textContent = 'コピー済';
        showToast('確認用文字列をコピーしました', 'info', 2000);
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = window.setTimeout(() => {
          copyBtn.classList.remove('is-copied');
          copyLabel.textContent = 'コピー';
        }, 2000);
      } else {
        showToast('コピーに失敗しました。手動で入力してください。', 'error');
      }
    });

    inputEl.addEventListener('input', () => {
      const val = inputEl.value;
      const matched = val === confirmCode;
      execBtn.disabled = !matched;
      if (!val || matched) {
        errorEl.textContent = '';
      } else {
        errorEl.textContent = '文字列が一致しません（大文字・小文字を区別します）';
      }
    });

    execBtn.addEventListener('click', async () => {
      if (inputEl.value !== confirmCode) return;
      execBtn.disabled = true;
      execBtn.textContent = '初期化中...';
      try {
        await resetAllData();
        clearLastBackupAt();
        await reloadMemoryState();
        state.extraFolderYears.clear();
        saveCustomFolderYears(state.extraFolderYears);
        state.csvExportRange = 'all';
        state.monthSelectedCategoryId = null;
        state.annualSelectedMonth = null;
        state.annualSelectedCategoryId = null;
        closeFlow();
        renderCurrentRoute('none');
        showToast('家計簿を初期化しました', 'success');
      } catch (err) {
        console.error(err);
        execBtn.disabled = false;
        execBtn.textContent = '初期化する';
        showToast('初期化に失敗しました。もう一度お試しください。', 'error');
      }
    });

    requestAnimationFrame(() => {
      inputEl.focus();
    });
  };

  renderStep();
  dom.dialogOverlay.hidden = false;
  requestAnimationFrame(() => {
    dom.dialogOverlay.classList.add('is-open');
  });
}

function showToast(message, variant = 'info', durationMs = 3000) {
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
  }
  dom.toastRegion.innerHTML = `
    <div class="toast toast--${variant}">
      <span class="toast__text">${escapeHtml(message)}</span>
    </div>
  `;
  state.toastTimer = window.setTimeout(() => {
    dom.toastRegion.innerHTML = '';
    state.toastTimer = null;
  }, durationMs);
}

bootstrap();
