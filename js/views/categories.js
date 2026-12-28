/**
 * カテゴリ管理画面（一覧・長押しドラッグ並び替え・お気に入り・削除）
 */

import {
  SYSTEM_CATEGORY_IDS,
  moveCategoryToTrash,
  putCategoriesBatch,
  restoreCategoryFromTrash,
  setCategoryFavorite,
} from '../db.js';
import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import { escapeHtml, hexToRgba } from '../utils.js';
import { UNDO_TOAST_DURATION_MS } from '../core/constants.js';
import { prefersReducedMotion } from '../core/page-transition.js';
import { navigateTo, renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getCategoriesByType,
  reloadMemoryState,
  sortCategories,
  state,
  syncDerivedLists,
} from '../core/state.js';
import { closeOpenSwipeRow, swipeRowState } from '../core/swipe-row.js';
import { showToast } from '../core/ui-feedback.js';
import { openCategorySheet } from '../sheets/category-sheet.js';
import { sheetPagerState } from '../sheets/tx-form-helpers.js';
import { handleReorderDayTransactions } from './month.js';
import { handleReorderTemplates } from './recurring.js';

const CATEGORY_REORDER_HOLD_MS = 260;

const TX_EDIT_REORDER_HOLD_MS = 60;

const CATEGORY_REORDER_MOVE_TOLERANCE_PX = 10;

export const categoryReorderState = {
  pending: null,
  dragging: null,
  dropTimer: null,
  suppressClickTarget: null,
  suppressClickUntil: 0,
  lastTouchTime: 0,
};

export function cancelCategoryReorderPending() {
  const p = categoryReorderState.pending;
  if (!p) return;
  clearTimeout(p.timer);
  categoryReorderState.pending = null;
}

export function abortCategoryReorder() {
  cancelCategoryReorderPending();
  if (categoryReorderState.dropTimer) {
    clearTimeout(categoryReorderState.dropTimer);
    categoryReorderState.dropTimer = null;
  }
  const d = categoryReorderState.dragging;
  if (!d) return;
  categoryReorderState.dragging = null;
  if (d.autoScrollRaf) cancelAnimationFrame(d.autoScrollRaf);
  document.body.classList.remove('is-cat-reordering');
  if (d.listEl) d.listEl.classList.remove('is-reordering');
  d.items.forEach((item) => {
    item.el.classList.remove('is-reordering-item', 'is-dropping');
    item.el.style.transform = '';
  });
}

export function setupCategoryDragReorder() {
  const getScrollOffset = (scrollEl) => (scrollEl ? scrollEl.scrollTop : window.scrollY);
  const scrollByOffset = (scrollEl, delta) => {
    if (scrollEl) {
      const before = scrollEl.scrollTop;
      scrollEl.scrollTop += delta;
      return scrollEl.scrollTop !== before;
    }
    const before = window.scrollY;
    window.scrollBy(0, delta);
    return window.scrollY !== before;
  };

  const applyShiftForTarget = (d, nextTargetIdx) => {
    d.targetIdx = nextTargetIdx;
    const shiftPx = d.draggedHeight;
    d.items.forEach((item, idx) => {
      if (idx === d.draggedIdx) return;
      let shift = 0;
      if (d.draggedIdx < nextTargetIdx && idx > d.draggedIdx && idx <= nextTargetIdx) {
        shift = -shiftPx;
      } else if (d.draggedIdx > nextTargetIdx && idx >= nextTargetIdx && idx < d.draggedIdx) {
        shift = shiftPx;
      }
      item.el.style.transform = shift === 0 ? '' : `translate3d(0, ${shift}px, 0)`;
    });
  };

  const updateDragPosition = (clientY) => {
    const d = categoryReorderState.dragging;
    if (!d) return;
    d.currentClientY = clientY;
    const rawDy = (clientY - d.startY) + (getScrollOffset(d.scrollEl) - d.startScrollY);
    const draggedItem = d.items[d.draggedIdx];
    const firstItem = d.items[0];
    const lastItem = d.items[d.items.length - 1];
    const minDy = firstItem.topDoc - draggedItem.topDoc - 14;
    const maxDy = lastItem.bottomDoc - draggedItem.bottomDoc + 14;
    const dy = Math.max(minDy, Math.min(maxDy, rawDy));
    d.lastDy = dy;

    draggedItem.el.style.transform = `translate3d(0, ${dy}px, 0) scale(1.02)`;

    const currentMidDoc = draggedItem.midDoc + dy;
    let nextTargetIdx = d.draggedIdx;
    if (dy < 0) {
      for (let i = d.draggedIdx - 1; i >= 0; i -= 1) {
        if (currentMidDoc < d.items[i].midDoc) nextTargetIdx = i;
      }
    } else if (dy > 0) {
      for (let i = d.draggedIdx + 1; i < d.items.length; i += 1) {
        if (currentMidDoc > d.items[i].midDoc) nextTargetIdx = i;
      }
    }

    if (nextTargetIdx !== d.targetIdx) {
      applyShiftForTarget(d, nextTargetIdx);
      if (typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(6); } catch { /* ignore */ }
      }
    }
  };

  const tickAutoScroll = () => {
    const d = categoryReorderState.dragging;
    if (!d) return;
    let topEdge = 96;
    let bottomEdge = window.innerHeight - 104;
    if (d.scrollEl) {
      const sr = d.scrollEl.getBoundingClientRect();
      topEdge = sr.top + 56;
      bottomEdge = sr.bottom - 56;
    }
    let delta = 0;
    if (d.currentClientY < topEdge) {
      delta = -Math.ceil(((topEdge - d.currentClientY) / 56) * 10);
    } else if (d.currentClientY > bottomEdge) {
      delta = Math.ceil(((d.currentClientY - bottomEdge) / 56) * 10);
    }
    if (delta !== 0 && scrollByOffset(d.scrollEl, delta)) {
      updateDragPosition(d.currentClientY);
    }
    d.autoScrollRaf = requestAnimationFrame(tickAutoScroll);
  };

  const beginDrag = (pending) => {
    categoryReorderState.pending = null;
    if (!pending.row.isConnected || !pending.listEl.isConnected) return;
    if (pending.row.classList.contains('is-open') || pending.row.classList.contains('is-full-swipe')) return;

    // 進行中のスワイプ・ページャー待機を解除し、ドラッグ並び替えを優先
    swipeRowState.active = null;
    sheetPagerState.active = null;
    closeOpenSwipeRow({ immediate: true });

    const scope = pending.scope;
    const rowEls = Array.from(
      pending.listEl.querySelectorAll(`.swipe-row[data-swipe-scope="${scope}"]`)
    );
    const draggedIdx = rowEls.indexOf(pending.row);
    if (draggedIdx < 0 || rowEls.length < 2) return;

    const scrollEl = pending.listEl.closest('.sheet-pager__pane') || null;
    const scrollY = getScrollOffset(scrollEl);
    const items = rowEls.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-swipe-id'),
        el,
        height: r.height,
        topDoc: r.top + scrollY,
        bottomDoc: r.bottom + scrollY,
        midDoc: r.top + r.height / 2 + scrollY,
      };
    });

    const d = {
      scope,
      categoryType: scope === 'category' ? state.categoryManageType : null,
      listEl: pending.listEl,
      scrollEl,
      items,
      draggedIdx,
      targetIdx: draggedIdx,
      draggedHeight: items[draggedIdx].height,
      startY: pending.currentY,
      startScrollY: scrollY,
      currentClientY: pending.currentY,
      lastDy: 0,
      autoScrollRaf: null,
      isMouse: pending.isMouse,
    };

    categoryReorderState.dragging = d;
    document.body.classList.add('is-cat-reordering');
    d.listEl.classList.add('is-reordering');
    items[draggedIdx].el.classList.add('is-reordering-item');
    items[draggedIdx].el.style.transform = 'translate3d(0, 0, 0) scale(1.02)';

    if (typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(14); } catch { /* ignore */ }
    }

    d.autoScrollRaf = requestAnimationFrame(tickAutoScroll);
  };

  const finishDrag = ({ cancelled = false } = {}) => {
    const d = categoryReorderState.dragging;
    if (!d) return;
    categoryReorderState.dragging = null;
    if (d.autoScrollRaf) cancelAnimationFrame(d.autoScrollRaf);
    document.body.classList.remove('is-cat-reordering');
    categoryReorderState.suppressClickTarget = d.items[d.draggedIdx].el;
    categoryReorderState.suppressClickUntil = performance.now() + 450;

    const draggedItem = d.items[d.draggedIdx];
    const targetItem = d.items[d.targetIdx];
    const moved = !cancelled && d.targetIdx !== d.draggedIdx;

    let finalOffsetY = 0;
    if (moved) {
      finalOffsetY =
        d.targetIdx > d.draggedIdx
          ? targetItem.bottomDoc - draggedItem.bottomDoc
          : targetItem.topDoc - draggedItem.topDoc;
    }

    draggedItem.el.classList.add('is-dropping');
    draggedItem.el.style.transform = `translate3d(0, ${finalOffsetY}px, 0) scale(1)`;

    const delay = prefersReducedMotion() ? 0 : 165;
    if (categoryReorderState.dropTimer) {
      clearTimeout(categoryReorderState.dropTimer);
    }
    categoryReorderState.dropTimer = window.setTimeout(() => {
      categoryReorderState.dropTimer = null;
      const stillConnected = d.listEl.isConnected;
      if (stillConnected) d.listEl.classList.remove('is-reordering');
      d.items.forEach((item) => {
        if (!item.el.isConnected) return;
        item.el.classList.remove('is-reordering-item', 'is-dropping');
        item.el.style.transform = '';
      });

      if (moved && stillConnected) {
        const orderedIds = d.items.map((it) => it.id);
        const [movedId] = orderedIds.splice(d.draggedIdx, 1);
        orderedIds.splice(d.targetIdx, 0, movedId);
        if (d.scope === 'category') {
          handleReorderCategories(orderedIds, d.categoryType);
        } else if (d.scope === 'template') {
          handleReorderTemplates(orderedIds);
        } else if (d.scope === 'tx') {
          const reorderDate = d.listEl.getAttribute('data-reorder-date');
          if (reorderDate) {
            handleReorderDayTransactions(reorderDate, orderedIds);
          }
        }
      }
    }, delay);
  };

  const startHold = (target, clientX, clientY, isMouse) => {
    const handle = target.closest('[data-cat-drag-handle], [data-drag-handle]');
    if (!handle) return;
    const row = handle.closest('.swipe-row');
    const listEl = row?.closest('.reorderable-list');
    if (!row || !listEl) return;
    const scope = listEl.getAttribute('data-reorder-scope');
    if (!scope || row.getAttribute('data-swipe-scope') !== scope) return;
    if (row.classList.contains('is-open') || row.classList.contains('is-full-swipe')) return;

    cancelCategoryReorderPending();
    const pending = {
      scope,
      handle,
      row,
      listEl,
      startX: clientX,
      startY: clientY,
      currentY: clientY,
      isMouse,
      timer: null,
    };
    const holdMs = scope === 'tx' ? TX_EDIT_REORDER_HOLD_MS : CATEGORY_REORDER_HOLD_MS;
    pending.timer = window.setTimeout(() => beginDrag(pending), holdMs);
    categoryReorderState.pending = pending;
  };

  const handleMove = (clientX, clientY, ev, isMouse) => {
    const d = categoryReorderState.dragging;
    if (d && d.isMouse === isMouse) {
      if (ev && ev.cancelable) ev.preventDefault();
      updateDragPosition(clientY);
      return;
    }
    const p = categoryReorderState.pending;
    if (p && p.isMouse === isMouse) {
      p.currentY = clientY;
      if (
        Math.hypot(clientX - p.startX, clientY - p.startY) >
        CATEGORY_REORDER_MOVE_TOLERANCE_PX
      ) {
        cancelCategoryReorderPending();
      }
    }
  };

  const handleEnd = (isMouse, cancelled) => {
    if (categoryReorderState.pending?.isMouse === isMouse) {
      cancelCategoryReorderPending();
    }
    if (categoryReorderState.dragging?.isMouse === isMouse) {
      finishDrag({ cancelled });
    }
  };

  const bindReorderContainer = (container) => {
    container.addEventListener(
      'touchstart',
      (e) => {
        categoryReorderState.lastTouchTime = Date.now();
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        startHold(e.target, t.clientX, t.clientY, false);
      },
      { passive: true }
    );

    container.addEventListener(
      'touchmove',
      (e) => {
        if (!categoryReorderState.pending && !categoryReorderState.dragging) return;
        if (e.touches.length !== 1) {
          handleEnd(false, true);
          return;
        }
        const t = e.touches[0];
        handleMove(t.clientX, t.clientY, e, false);
      },
      { passive: false }
    );

    container.addEventListener(
      'touchend',
      () => {
        categoryReorderState.lastTouchTime = Date.now();
        handleEnd(false, false);
      },
      { passive: true }
    );

    container.addEventListener(
      'touchcancel',
      () => {
        handleEnd(false, true);
      },
      { passive: true }
    );

    container.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (Date.now() - categoryReorderState.lastTouchTime < 600) return;
      startHold(e.target, e.clientX, e.clientY, true);
    });

    container.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[data-cat-drag-handle], [data-drag-handle]')) {
        e.preventDefault();
      }
    });
  };

  bindReorderContainer(dom.main);
  bindReorderContainer(dom.sheetContent);

  window.addEventListener('mousemove', (e) => {
    if (!categoryReorderState.pending && !categoryReorderState.dragging) return;
    handleMove(e.clientX, e.clientY, e, true);
  });

  window.addEventListener('mouseup', () => {
    handleEnd(true, false);
  });

  document.addEventListener(
    'click',
    (e) => {
      const target = categoryReorderState.suppressClickTarget;
      if (
        target &&
        performance.now() < categoryReorderState.suppressClickUntil &&
        (e.target === target || target.contains(e.target))
      ) {
        categoryReorderState.suppressClickTarget = null;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      categoryReorderState.suppressClickTarget = null;
    },
    true
  );
}

export function renderCategoriesView() {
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

  // 1パスでカテゴリ別件数を集計（O(N)）
  const catTxCountMap = new Map();
  for (const t of state.transactions) {
    catTxCountMap.set(t.categoryId, (catTxCountMap.get(t.categoryId) || 0) + 1);
  }

  const rowsHtml = list
    .map((cat) => {
      const txCount = catTxCountMap.get(cat.id) || 0;
      const isFav = Boolean(cat.favorite);

      return `
        <div
          class="swipe-row swipe-row--category"
          data-swipe-scope="category"
          data-swipe-id="${escapeHtml(cat.id)}"
        >
          <div class="swipe-row__actions" aria-hidden="true">
            <button
              type="button"
              class="swipe-row__btn swipe-row__btn--star"
              data-swipe-action="secondary"
              tabindex="-1"
              aria-label="${isFav ? 'お気に入りを解除' : 'お気に入りに登録'}"
            >
              ${renderUiIcon(isFav ? 'starFilled' : 'star', 'swipe-row__icon')}
              <span class="swipe-row__label">${isFav ? '解除' : 'お気に入り'}</span>
            </button>
            ${
              cat.isSystem
                ? ''
                : `<button
                    type="button"
                    class="swipe-row__btn swipe-row__btn--trash"
                    data-swipe-action="primary"
                    tabindex="-1"
                    aria-label="ゴミ箱へ移動"
                  >
                    ${renderUiIcon('trash', 'swipe-row__icon')}
                    <span class="swipe-row__label">ゴミ箱</span>
                  </button>`
            }
          </div>
          <div class="swipe-row__content">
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
                    ${
                      isFav
                        ? `<span class="cat-star-badge" aria-label="お気に入り">${renderUiIcon('starFilled', 'cat-star-badge__svg')}</span>`
                        : ''
                    }
                    ${cat.isSystem ? '<span class="badge-pill badge-pill--muted">固定</span>' : ''}
                  </span>
                  <span class="cat-manage-row__meta tabular-nums">
                    <span class="color-dot" style="background:${escapeHtml(cat.color)}"></span>
                    ${escapeHtml(cat.color)}・記録 ${txCount}件
                  </span>
                </span>
              </button>
              <button
                type="button"
                class="cat-drag-handle"
                data-cat-drag-handle="${escapeHtml(cat.id)}"
                aria-label="${escapeHtml(cat.name)}を長押しして並び替え"
              >
                ${renderUiIcon('grip', 'cat-drag-handle__svg')}
              </button>
            </div>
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

      <div class="card card--list reorderable-list" id="cat-manage-list" data-reorder-scope="category">
        ${rowsHtml}
      </div>
    </div>
  `;

  dom.main.querySelectorAll('[data-cat-manage-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-cat-manage-type');
      if (next !== state.categoryManageType) {
        closeOpenSwipeRow({ immediate: true });
        abortCategoryReorder();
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
}

async function handleReorderCategories(orderedIds, targetType = state.categoryManageType) {
  const effectiveType = targetType || state.categoryManageType;
  const list = getCategoriesByType(effectiveType);
  const byId = new Map(list.map((c) => [c.id, c]));
  const updatedSameType = [];

  for (const id of orderedIds) {
    const cat = byId.get(id);
    if (cat) {
      updatedSameType.push({ ...cat, order: updatedSameType.length + 1 });
      byId.delete(id);
    }
  }
  for (const rest of byId.values()) {
    updatedSameType.push({ ...rest, order: updatedSameType.length + 1 });
  }

  const snapshot = state.allCategories;
  const scrollY = window.scrollY;
  const updatedMap = new Map(updatedSameType.map((c) => [c.id, c]));
  state.allCategories = sortCategories(
    state.allCategories.map((c) => updatedMap.get(c.id) || c)
  );
  syncDerivedLists();
  renderCategoriesView();
  window.scrollTo(0, scrollY);

  try {
    await putCategoriesBatch(updatedSameType);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    renderCategoriesView();
    window.scrollTo(0, scrollY);
    showToast('並び替えの保存に失敗しました。', 'error');
  }
}

export async function handleToggleCategoryFavorite(categoryId) {
  const target = state.categories.find((c) => c.id === categoryId);
  if (!target) return;
  const nextFav = !target.favorite;
  const snapshot = state.allCategories;
  const scrollY = window.scrollY;

  state.allCategories = sortCategories(
    state.allCategories.map((c) => {
      if (c.id !== categoryId) return c;
      const updated = { ...c };
      if (nextFav) updated.favorite = true;
      else delete updated.favorite;
      return updated;
    })
  );
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);
  showToast(
    nextFav ? 'お気に入りに登録しました' : 'お気に入りを解除しました',
    'info',
    1800
  );

  try {
    await setCategoryFavorite(categoryId, nextFav);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('お気に入りの更新に失敗しました。', 'error');
  }
}

export async function handleSwipeDeleteCategory(categoryId) {
  const target = state.categories.find((c) => c.id === categoryId);
  if (!target || target.isSystem) return;

  const prevAllCategories = state.allCategories;
  const prevAllTransactions = state.allTransactions;
  const prevAllTemplates = state.allTemplates;
  const prevAllRecurring = state.allRecurringRules;
  const scrollY = window.scrollY;
  const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
  const now = Date.now();
  const linkedCount = state.transactions.filter(
    (t) => t.categoryId === categoryId
  ).length;

  // 楽観的更新（ゴミ箱へ移動＋紐付き記録・定型・固定費を一時的に未分類へ）
  state.allCategories = state.allCategories.map((c) =>
    c.id === categoryId ? { ...c, deletedAt: now } : c
  );
  state.allTransactions = state.allTransactions.map((t) =>
    t.categoryId === categoryId
      ? { ...t, categoryId: fallbackId, previousCategoryId: categoryId, updatedAt: now }
      : t
  );
  state.allTemplates = state.allTemplates.map((t) =>
    t.categoryId === categoryId
      ? { ...t, categoryId: fallbackId, previousCategoryId: categoryId, updatedAt: now }
      : t
  );
  state.allRecurringRules = state.allRecurringRules.map((r) =>
    r.categoryId === categoryId
      ? { ...r, categoryId: fallbackId, previousCategoryId: categoryId, updatedAt: now }
      : r
  );
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);

  const toastMsg =
    linkedCount > 0
      ? `カテゴリをゴミ箱へ移動しました（${linkedCount}件を未分類へ移動）`
      : 'カテゴリをゴミ箱へ移動しました';
  showToast(toastMsg, 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoTrashCategory(categoryId),
  });

  try {
    await moveCategoryToTrash(categoryId);
  } catch (err) {
    console.error(err);
    state.allCategories = prevAllCategories;
    state.allTransactions = prevAllTransactions;
    state.allTemplates = prevAllTemplates;
    state.allRecurringRules = prevAllRecurring;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('ゴミ箱への移動に失敗しました。', 'error');
  }
}

async function handleUndoTrashCategory(categoryId) {
  const scrollY = window.scrollY;
  const prevAllCategories = state.allCategories;
  const prevAllTransactions = state.allTransactions;
  const prevAllTemplates = state.allTemplates;
  const prevAllRecurring = state.allRecurringRules;
  const target = state.allCategories.find((c) => c.id === categoryId);

  if (target) {
    const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
    const now = Date.now();
    state.allCategories = sortCategories(
      state.allCategories.map((c) => {
        if (c.id !== categoryId) return c;
        const restored = { ...c };
        delete restored.deletedAt;
        return restored;
      })
    );
    state.allTransactions = state.allTransactions.map((t) => {
      if (
        t.previousCategoryId === categoryId &&
        t.categoryId === fallbackId &&
        t.type === target.type
      ) {
        const next = { ...t, categoryId, updatedAt: now };
        delete next.previousCategoryId;
        return next;
      }
      return t;
    });
    state.allTemplates = state.allTemplates.map((t) => {
      if (
        t.previousCategoryId === categoryId &&
        t.categoryId === fallbackId &&
        t.type === target.type
      ) {
        const next = { ...t, categoryId, updatedAt: now };
        delete next.previousCategoryId;
        return next;
      }
      return t;
    });
    state.allRecurringRules = state.allRecurringRules.map((r) => {
      if (
        r.previousCategoryId === categoryId &&
        r.categoryId === fallbackId &&
        r.type === target.type
      ) {
        const next = { ...r, categoryId, updatedAt: now };
        delete next.previousCategoryId;
        return next;
      }
      return r;
    });
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  }

  showToast('カテゴリを元に戻しました', 'success', 2000);

  try {
    await restoreCategoryFromTrash(categoryId);
    await reloadMemoryState();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  } catch (err) {
    console.error(err);
    state.allCategories = prevAllCategories;
    state.allTransactions = prevAllTransactions;
    state.allTemplates = prevAllTemplates;
    state.allRecurringRules = prevAllRecurring;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('元に戻せませんでした。', 'error');
  }
}
