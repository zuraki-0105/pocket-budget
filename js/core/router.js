/**
 * ハッシュルーティング・画面描画ディスパッチ・ボトムナビゲーション
 */

import { renderUiIcon } from '../icons.js';
import { getFiscalYear, getTodayParts, parseYearMonth } from '../utils.js';
import { closeBottomSheet } from './bottom-sheet.js';
import { MONTH_ALL_SCOPE_PAGE_SIZE } from './constants.js';
import {
  SLIDE_KINDS,
  abortSwipeDrag,
  canAnimatePageSlides,
  captureCurrentPageSnapshot,
  completeSwipeTransition,
  consumePendingSwipe,
  finishActiveTransition,
  isSwipeableView,
  playPageSlide,
  swipeGesture,
} from './page-transition.js';
import {
  dom,
  hasVersionNotification,
  saveCustomFolderYears,
  state,
} from './state.js';
import { cancelPendingSwipeRowDeletes, closeOpenSwipeRow } from './swipe-row.js';
import { closeReceiptModal } from '../sheets/receipt-modal.js';
import { renderAnnualView } from '../views/annual.js';
import { renderBackupView } from '../views/backup.js';
import { abortCategoryReorder, renderCategoriesView } from '../views/categories.js';
import { renderChangelogView } from '../views/changelog.js';
import { renderFolderYearView, renderFoldersView } from '../views/folders.js';
import { cleanupGuideScrollSpy, renderGuideView } from '../views/guide.js';
import { renderMonthView } from '../views/month.js';
import { renderRecurringView } from '../views/recurring.js';
import { renderSettingsView } from '../views/settings.js';
import { renderTagsView } from '../views/tags.js';
import { renderTrashView } from '../views/trash.js';

export function parseHashRoute(hashStr) {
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

  if (clean === '/settings/tags' || clean === '/settings/tags/') {
    return { view: 'tags' };
  }

  if (clean === '/settings/recurring' || clean === '/settings/recurring/') {
    return { view: 'recurring' };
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

export function navigateTo(hash, { replace = true } = {}) {
  if (window.location.hash === hash) {
    renderCurrentRoute('none');
    return;
  }
  if (replace) {
    const url = `${window.location.pathname}${window.location.search}${hash}`;
    window.history.replaceState(null, '', url);
    handleHashChange();
  } else {
    window.location.hash = hash;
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
    'tags',
    'recurring',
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

export function handleHashChange() {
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
  closeOpenSwipeRow({ immediate: true });
  cancelPendingSwipeRowDeletes();
  abortCategoryReorder();
  cleanupGuideScrollSpy();
  let transition = pendingSwipe ? 'swipe' : getTransitionKind(prev, parsed);
  if (SLIDE_KINDS.has(transition) && !canAnimatePageSlides()) transition = 'fade';
  // 旧画面は描画前に保持（スクロール位置そのままの見た目）
  const oldSnapshot = SLIDE_KINDS.has(transition) ? captureCurrentPageSnapshot() : null;

  state.prevRoute = prev;
  state.route = parsed;

  // 画面切替時にグラフの一時選択をクリア
  if (!prev || prev.view !== parsed.view) {
    state.githubEditingConfig = false;
    state.githubTokenVisible = false;
    state.githubFormDraft = null;
  }
  if (!prev || prev.view !== parsed.view || prev.yearMonth !== parsed.yearMonth) {
    state.monthSelectedCategoryId = null;
    state.monthSelectedDate = null;
    state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
    state.monthEditMode = false;
    if (state.monthSearchScope === 'all' && !(state.monthSearchQuery || '').trim()) {
      state.monthSearchScope = 'month';
    }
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

  // 開いている写真モーダル・ボトムシートがあれば閉じる
  if (!dom.receiptOverlay.hidden) {
    closeReceiptModal();
  }
  if (!dom.sheetOverlay.hidden) {
    closeBottomSheet({ immediate: true });
  }

  renderCurrentRoute(transition);
  dom.main.scrollTop = 0;
  window.scrollTo(0, 0);

  if (pendingSwipe) completeSwipeTransition(pendingSwipe);
  else if (oldSnapshot) playPageSlide(transition, oldSnapshot);
}

export function renderRouteContent(route) {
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
    case 'tags':
      renderTagsView();
      break;
    case 'recurring':
      renderRecurringView();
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

function getRouteDocumentTitle(route) {
  if (!route) return '家計簿';
  switch (route.view) {
    case 'month':
      return `${route.fiscalYear}年度 ${route.month}月 | 家計簿`;
    case 'folders':
      return 'フォルダ | 家計簿';
    case 'folderYear':
      return `${route.fiscalYear}年度 | 家計簿`;
    case 'annual':
      return `${route.fiscalYear}年度まとめ | 家計簿`;
    case 'settings':
      return '設定 | 家計簿';
    case 'categories':
      return 'カテゴリ | 家計簿';
    case 'tags':
      return 'タグ | 家計簿';
    case 'recurring':
      return '固定費・定型 | 家計簿';
    case 'backup':
      return 'バックアップ・出力 | 家計簿';
    case 'guide':
      return '使い方ガイド | 家計簿';
    case 'changelog':
      return 'バージョン履歴 | 家計簿';
    case 'trash':
      return 'ゴミ箱 | 家計簿';
    default:
      return '家計簿';
  }
}

export function renderCurrentRoute(transition = 'none') {
  if (!state.route) return;

  document.title = getRouteDocumentTitle(state.route);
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

export function renderBottomNav() {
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
        activeView === 'tags' ||
        activeView === 'recurring' ||
        activeView === 'backup' ||
        activeView === 'trash' ||
        activeView === 'guide' ||
        activeView === 'changelog',
    },
  ];

  const hasSettingsDot =
    hasVersionNotification() || Boolean(state.githubPendingRemoteUpdate);

  dom.bottomNav.innerHTML = tabs
    .map(
      (tab) => `
      <a
        href="${tab.hash}"
        class="bottom-nav__item ${tab.active ? 'is-active' : ''}"
        aria-current="${tab.active ? 'page' : 'false'}"
        ${tab.id === 'settings' && hasSettingsDot ? 'aria-label="設定（通知あり）"' : ''}
        data-tab-id="${tab.id}"
      >
        <span class="bottom-nav__icon">
          ${renderUiIcon(tab.icon, 'bottom-nav__svg')}
          ${
            tab.id === 'settings' && hasSettingsDot
              ? '<span class="bottom-nav__dot" aria-hidden="true"></span>'
              : ''
          }
        </span>
        <span class="bottom-nav__label">${tab.label}</span>
      </a>
    `
    )
    .join('');
}
