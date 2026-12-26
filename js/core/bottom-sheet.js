/**
 * ボトムシート開閉制御・下スワイプ閉じジェスチャー・確実保存タップ処理
 */

import { prefersReducedMotion } from './page-transition.js';
import { dom, state } from './state.js';
import { closeOpenSwipeRow, swipeRowState } from './swipe-row.js';
import { restoreReturnSheet } from '../sheets/category-sheet.js';
import { sheetPagerState } from '../sheets/tx-form-helpers.js';
import {
  abortCategoryReorder,
  cancelCategoryReorderPending,
  categoryReorderState,
} from '../views/categories.js';

function scheduleSheetSettle() {
  if (state.sheetSettleTimer) {
    clearTimeout(state.sheetSettleTimer);
    state.sheetSettleTimer = null;
  }
  const settle = () => {
    state.sheetSettleTimer = null;
    if (
      dom.sheetOverlay.classList.contains('is-open') &&
      !dom.sheetPanel.classList.contains('is-dragging')
    ) {
      dom.sheetPanel.classList.remove('is-animating');
      dom.sheetPanel.classList.add('is-settled');
    }
  };
  if (prefersReducedMotion()) {
    settle();
    return;
  }
  state.sheetSettleTimer = window.setTimeout(settle, 300);
}

export function openBottomSheet() {
  if (state.sheetCloseTimer) {
    clearTimeout(state.sheetCloseTimer);
    state.sheetCloseTimer = null;
  }
  if (state.sheetSettleTimer) {
    clearTimeout(state.sheetSettleTimer);
    state.sheetSettleTimer = null;
  }
  dom.sheetPanel.classList.toggle(
    'sheet-panel--add',
    Boolean(state.sheet?.mode === 'transaction' && !state.sheet.isEdit)
  );
  dom.sheetPanel.classList.remove('is-settled', 'is-dragging');
  dom.sheetPanel.classList.add('is-animating');
  dom.sheetPanel.style.transform = '';
  dom.sheetPanel.style.transition = '';
  dom.sheetOverlay.hidden = false;
  document.body.classList.add('is-modal-open');
  requestAnimationFrame(() => {
    dom.sheetOverlay.classList.add('is-open');
    scheduleSheetSettle();
  });
}

export function closeBottomSheet({ immediate = false, force = false } = {}) {
  // 明細作成画面等からカテゴリ編集へ遷移していた場合は、シートを閉じず元の入力画面へ戻す
  if (
    !immediate &&
    !force &&
    state.sheet?.mode === 'category' &&
    state.sheet.returnSheet
  ) {
    restoreReturnSheet(state.sheet.returnSheet);
    return;
  }
  closeOpenSwipeRow({ immediate: true });
  abortCategoryReorder();
  sheetPagerState.active = null;
  if (state.sheetCloseTimer) {
    clearTimeout(state.sheetCloseTimer);
    state.sheetCloseTimer = null;
  }
  if (state.sheetSettleTimer) {
    clearTimeout(state.sheetSettleTimer);
    state.sheetSettleTimer = null;
  }
  // シート内の入力欄にフォーカスが残っている場合は閉じてキーボード残像を防止
  if (
    document.activeElement &&
    dom.sheetPanel.contains(document.activeElement) &&
    typeof document.activeElement.blur === 'function'
  ) {
    document.activeElement.blur();
  }
  state.sheet = null;
  if (!immediate && dom.sheetPanel.classList.contains('is-settled')) {
    dom.sheetPanel.classList.remove('is-settled');
    void dom.sheetPanel.offsetWidth;
  } else {
    dom.sheetPanel.classList.remove('is-settled');
  }
  dom.sheetPanel.classList.remove('is-dragging');
  if (!immediate) {
    dom.sheetPanel.classList.add('is-animating');
  } else {
    dom.sheetPanel.classList.remove('is-animating');
  }
  dom.sheetOverlay.classList.remove('is-open');
  document.body.classList.remove('is-modal-open');
  dom.sheetPanel.style.transform = '';
  dom.sheetPanel.style.transition = '';

  if (immediate) {
    dom.sheetPanel.classList.remove('sheet-panel--add');
    dom.sheetOverlay.hidden = true;
    dom.sheetContent.innerHTML = '';
    return;
  }

  state.sheetCloseTimer = window.setTimeout(() => {
    state.sheetCloseTimer = null;
    if (!dom.sheetOverlay.classList.contains('is-open') && !state.sheet) {
      dom.sheetPanel.classList.remove('sheet-panel--add', 'is-animating', 'is-settled');
      dom.sheetOverlay.hidden = true;
      dom.sheetContent.innerHTML = '';
    }
  }, 260);
}

/* --- 旧世代 iOS でのキーボード表示中・保存ボタン 1 回目タップ空振り防止 --- */
export function setupReliableSheetSaveTap() {
  const SAVE_BTN_SELECTOR =
    '#tx-save-btn, #tpl-save-btn, #tpl-sheet-save-btn, #rec-save-btn, #cat-save-btn';
  const MAX_TAP_MOVE_PX = 16;

  let activeTap = null;
  let dispatching = false;
  let lastHandledBtn = null;
  let lastHandledUntil = 0;

  dom.sheetContent.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) {
        activeTap = null;
        return;
      }
      const btn = e.target.closest(SAVE_BTN_SELECTOR);
      if (!btn || btn.disabled) {
        activeTap = null;
        return;
      }
      const t = e.touches[0];
      activeTap = {
        btn,
        startX: t.clientX,
        startY: t.clientY,
      };
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchmove',
    (e) => {
      if (!activeTap) return;
      if (e.touches.length !== 1) {
        activeTap = null;
        return;
      }
      const t = e.touches[0];
      if (Math.hypot(t.clientX - activeTap.startX, t.clientY - activeTap.startY) > MAX_TAP_MOVE_PX) {
        activeTap = null;
      }
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchcancel',
    () => {
      activeTap = null;
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchend',
    (e) => {
      const tap = activeTap;
      activeTap = null;
      if (!tap || e.touches.length > 0 || !e.changedTouches.length) return;
      const { btn, startX, startY } = tap;
      if (!btn.isConnected || btn.disabled) return;
      const t = e.changedTouches[0];
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > MAX_TAP_MOVE_PX) return;

      // iOS でキーボード収納によるレイアウト移動に click が吸われるのを防ぎ、確実に 1 回だけ発火
      if (e.cancelable) e.preventDefault();
      dispatching = true;
      lastHandledBtn = btn;
      lastHandledUntil = performance.now() + 450;
      try {
        btn.click();
      } finally {
        dispatching = false;
      }
    },
    { passive: false }
  );

  // touchend で即時発火した直後にブラウザ由来の重複 click が届いた場合は抑止
  dom.sheetContent.addEventListener(
    'click',
    (e) => {
      if (dispatching) return;
      const btn = e.target.closest(SAVE_BTN_SELECTOR);
      if (
        btn &&
        btn === lastHandledBtn &&
        performance.now() < lastHandledUntil
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
}

export function setupBottomSheetGestures() {
  let startX = 0;
  let startY = 0;
  let currentY = 0;
  let dragging = false;
  let lockedAxis = null;
  let startTime = 0;

  const beginDrag = (clientX, clientY, fromHandle) => {
    if (dom.sheetOverlay.hidden) return;
    // シート内スクロールと競合しないよう、ハンドル領域またはアクティブペインの scrollTop === 0 のみ許可
    const activePane = dom.sheetContent.querySelector('.sheet-pager__pane.is-active');
    const scrollEl = activePane || dom.sheetContent;
    if (!fromHandle && scrollEl.scrollTop > 0) return;
    dragging = true;
    lockedAxis = null;
    startX = clientX;
    startY = clientY;
    currentY = clientY;
    startTime = Date.now();
  };

  dom.sheetPanel.addEventListener(
    'touchstart',
    (e) => {
      if (categoryReorderState.dragging) return;
      if (e.touches.length !== 1) return;
      const fromHandle = Boolean(e.target.closest('#sheet-handle-area'));
      // テキスト入力・カラーピッカー・スワイプ行アクション・並び替えハンドル・下部保存バー操作中の誤爆を防止
      if (
        !fromHandle &&
        e.target.closest(
          'input, textarea, select, .input-clear-btn, .swipe-row__actions, [data-drag-handle], .sheet-dock, .sheet-footer'
        )
      ) {
        return;
      }
      beginDrag(e.touches[0].clientX, e.touches[0].clientY, fromHandle);
    },
    { passive: true }
  );

  dom.sheetPanel.addEventListener(
    'touchmove',
    (e) => {
      if (!dragging) return;
      if (
        categoryReorderState.dragging ||
        swipeRowState.active?.mode === 'dragging' ||
        sheetPagerState.active?.mode === 'dragging'
      ) {
        dragging = false;
        dom.sheetPanel.classList.remove('is-dragging');
        dom.sheetPanel.style.transform = '';
        dom.sheetPanel.style.transition = '';
        return;
      }
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!lockedAxis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dy <= 0 || Math.abs(dx) >= dy) {
          // 上方向スクロールまたは横スワイプ（定型・履歴行のスワイプ等）へ委譲
          dragging = false;
          dom.sheetPanel.style.transform = '';
          dom.sheetPanel.style.transition = '';
          return;
        }
        cancelCategoryReorderPending();
        lockedAxis = 'y';
        if (state.sheetSettleTimer) {
          clearTimeout(state.sheetSettleTimer);
          state.sheetSettleTimer = null;
        }
        dom.sheetPanel.classList.remove('is-settled');
        dom.sheetPanel.classList.add('is-dragging');
        dom.sheetPanel.style.transition = 'none';
      }
      if (dy < 0) {
        dragging = false;
        dom.sheetPanel.classList.remove('is-dragging');
        dom.sheetPanel.style.transform = '';
        dom.sheetPanel.style.transition = '';
        scheduleSheetSettle();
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
    const wasLockedY = lockedAxis === 'y';
    lockedAxis = null;
    if (!wasLockedY) return;
    const dy = currentY - startY;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = dy / elapsed;

    dom.sheetPanel.classList.remove('is-dragging');
    dom.sheetPanel.style.transition = '';
    if (dy > 95 || (dy > 40 && velocity > 0.5)) {
      closeBottomSheet();
    } else {
      dom.sheetPanel.classList.add('is-animating');
      dom.sheetPanel.style.transform = '';
      scheduleSheetSettle();
    }
  };

  dom.sheetPanel.addEventListener('touchend', finishDrag, { passive: true });
  dom.sheetPanel.addEventListener('touchcancel', finishDrag, { passive: true });
}
