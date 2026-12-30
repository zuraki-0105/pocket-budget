/**
 * iOSメール風 個別行左スワイプ操作および明細・履歴・定型のスワイプアクション
 */

import {
  SYSTEM_CATEGORY_IDS,
  isQuotaExceededError,
  moveTemplateToTrash,
  moveTransactionToTrash,
  putTemplate,
  restoreTemplateFromTrash,
  restoreTransactionFromTrash,
  setTransactionCustomTag,
  setTransactionFlagged,
  setTransactionHistoryDeleted,
} from '../db.js';
import { generateId, isTransactionFixedCost } from '../utils.js';
import { UNDO_TOAST_DURATION_MS } from './constants.js';
import { SWIPE_EDGE_GUARD_PX, prefersReducedMotion, rubberBand } from './page-transition.js';
import { renderCurrentRoute } from './router.js';
import {
  dom,
  getCustomTagConfig,
  getFlagTagConfig,
  getNextTemplateTopOrder,
  reloadMemoryState,
  state,
  syncDerivedLists,
} from './state.js';
import { showQuotaErrorToast, showToast } from './ui-feedback.js';
import { openRecurringSheet, openTemplateSheet } from '../sheets/recurring-sheet.js';
import { openTemplateFormInSheet, renderTransactionSheetContent } from '../sheets/tx-add-sheet.js';
import {
  cancelCategoryReorderPending,
  categoryReorderState,
  handleSwipeDeleteCategory,
  handleToggleCategoryFavorite,
} from '../views/categories.js';
import { handleSwipeDeleteRecurringRule, renderRecurringView } from '../views/recurring.js';
import { renderTrashView } from '../views/trash.js';

const SWIPE_ROW_ACTION_W = 76;

const SWIPE_ROW_ACTION_W_3 = 72;

const SWIPE_ROW_LOCK_PX = 8;

export const swipeRowState = {
  openRow: null,
  active: null,
  deleteTimers: new Set(),
  pendingTrashOps: new Map(),
  suppressClickTarget: null,
  suppressClickUntil: 0,
  suppressAnyClickUntil: 0,
  lastTouchTime: 0,
};

export function cancelPendingSwipeRowDeletes() {
  for (const timerId of swipeRowState.deleteTimers) {
    clearTimeout(timerId);
  }
  swipeRowState.deleteTimers.clear();
}

function setSwipeActionsInteractive(parts, interactive) {
  if (!parts.actions) return;
  parts.actions.setAttribute('aria-hidden', interactive ? 'false' : 'true');
  const tabIdx = interactive ? '0' : '-1';
  for (const btn of parts.actionBtns) {
    btn.setAttribute('tabindex', tabIdx);
  }
}

function getSwipeRowParts(row) {
  const tertiaryBtn = row.querySelector('[data-swipe-action="tertiary"]');
  const secondaryBtn = row.querySelector('[data-swipe-action="secondary"]');
  const primaryBtn = row.querySelector('[data-swipe-action="primary"]');
  const actionBtns = [tertiaryBtn, secondaryBtn, primaryBtn].filter(Boolean);
  return {
    content: row.querySelector('.swipe-row__content'),
    actions: row.querySelector('.swipe-row__actions'),
    tertiaryBtn,
    secondaryBtn,
    primaryBtn,
    actionBtns,
    dragHandle: row.querySelector('.cat-drag-handle, .drag-handle'),
  };
}

function getSwipeRevealWidth(parts) {
  const count = parts.actionBtns.length;
  if (count >= 3) return SWIPE_ROW_ACTION_W_3 * count;
  return SWIPE_ROW_ACTION_W * Math.max(1, count);
}

function applySwipeRowVisual(parts, offset, isFullSwipe) {
  const reveal = Math.max(0, -offset);
  parts.content.style.transform = offset === 0 ? '' : `translate3d(${offset}px, 0, 0)`;
  if (parts.dragHandle) {
    if (reveal > 0) {
      const handleOpacity = Math.max(0, 1 - reveal / 32);
      parts.dragHandle.style.opacity = String(handleOpacity);
      parts.dragHandle.style.visibility = handleOpacity <= 0 ? 'hidden' : '';
      parts.dragHandle.style.pointerEvents = 'none';
    } else {
      parts.dragHandle.style.opacity = '';
      parts.dragHandle.style.visibility = '';
      parts.dragHandle.style.pointerEvents = '';
    }
  }
  const btns = parts.actionBtns;
  if (btns.length === 0) return;
  if (btns.length === 1) {
    btns[0].style.width = reveal > 0 ? `${reveal}px` : '';
    return;
  }
  if (isFullSwipe && parts.primaryBtn) {
    for (const btn of btns) {
      btn.style.width = btn === parts.primaryBtn ? `${reveal}px` : '0px';
    }
  } else if (reveal > 0) {
    const each = reveal / btns.length;
    for (const btn of btns) {
      btn.style.width = `${each}px`;
    }
  } else {
    for (const btn of btns) {
      btn.style.width = '';
    }
  }
}

function closeSwipeRow(row, { immediate = false } = {}) {
  if (!row || !row.isConnected) {
    if (swipeRowState.openRow === row) swipeRowState.openRow = null;
    return;
  }
  const parts = getSwipeRowParts(row);
  if (immediate) row.classList.add('is-dragging');
  else row.classList.remove('is-dragging');
  row.classList.remove('is-open', 'is-full-swipe');
  setSwipeActionsInteractive(parts, false);
  if (parts.content && parts.actionBtns.length > 0) {
    applySwipeRowVisual(parts, 0, false);
  }
  if (immediate) {
    void row.offsetWidth;
    row.classList.remove('is-dragging');
  }
  if (swipeRowState.openRow === row) {
    swipeRowState.openRow = null;
  }
}

export function closeOpenSwipeRow(options) {
  if (swipeRowState.openRow) {
    closeSwipeRow(swipeRowState.openRow, options);
  }
}

function openSwipeRowSnap(row) {
  if (swipeRowState.openRow && swipeRowState.openRow !== row) {
    closeSwipeRow(swipeRowState.openRow);
  }
  const parts = getSwipeRowParts(row);
  const revealWidth = getSwipeRevealWidth(parts);
  row.classList.remove('is-dragging', 'is-full-swipe');
  row.classList.add('is-open');
  setSwipeActionsInteractive(parts, true);
  applySwipeRowVisual(parts, -revealWidth, false);
  swipeRowState.openRow = row;
}

function triggerSwipeRowDeleteAnimation(row, scope, id) {
  if (!row || row.classList.contains('is-deleting')) return;
  const parts = getSwipeRowParts(row);
  const rowWidth = row.offsetWidth || 360;
  row.classList.remove('is-dragging', 'is-open');
  row.classList.add('is-full-swipe', 'is-deleting');
  setSwipeActionsInteractive(parts, false);
  if (swipeRowState.openRow === row) swipeRowState.openRow = null;

  const h = row.offsetHeight;
  row.style.maxHeight = `${h}px`;
  void row.offsetHeight;

  applySwipeRowVisual(parts, -rowWidth, true);
  row.style.maxHeight = '0px';
  row.style.opacity = '0';

  const delay = prefersReducedMotion() ? 0 : 190;
  const timerId = window.setTimeout(() => {
    swipeRowState.deleteTimers.delete(timerId);
    if (!row.isConnected) return;
    handleSwipeRowAction(scope, id, 'primary');
  }, delay);
  swipeRowState.deleteTimers.add(timerId);
}

export function setupSwipeRowGestures() {
  const startRowTracking = (row, clientX, clientY, isMouse) => {
    if (categoryReorderState.dragging) return;
    if (swipeRowState.openRow && swipeRowState.openRow !== row) {
      closeSwipeRow(swipeRowState.openRow);
      // 行Aを開いた状態で別行Bをタップした際に、行Bの編集画面へ貫通するのを防止
      swipeRowState.suppressAnyClickUntil = performance.now() + 400;
    }
    const parts = getSwipeRowParts(row);
    if (!parts.content || parts.actionBtns.length === 0) return;
    const hasPrimary = Boolean(parts.primaryBtn);
    const isQuickDelete =
      row.getAttribute('data-swipe-mode') === 'quick-delete' &&
      parts.actionBtns.length === 1 &&
      hasPrimary;
    const revealWidth = getSwipeRevealWidth(parts);
    const isOpen = row.classList.contains('is-open');
    const rowWidth = row.offsetWidth || 360;
    const fullThreshold = isQuickDelete
      ? Math.max(68, Math.min(108, Math.round(rowWidth * 0.24)))
      : parts.actionBtns.length >= 3
        ? Math.max(245, Math.min(285, Math.round(rowWidth * 0.72)))
        : Math.max(185, Math.min(240, Math.round(rowWidth * 0.56)));
    swipeRowState.active = {
      row,
      parts,
      scope: row.getAttribute('data-swipe-scope'),
      id: row.getAttribute('data-swipe-id'),
      hasPrimary,
      isQuickDelete,
      revealWidth,
      startX: clientX,
      startY: clientY,
      baseOffset: isOpen ? -revealWidth : 0,
      offset: isOpen ? -revealWidth : 0,
      rowWidth,
      fullThreshold,
      mode: 'pending',
      isFullSwipe: false,
      samples: [{ x: clientX, t: performance.now() }],
      isMouse,
    };
  };

  const moveRowTracking = (clientX, clientY, ev) => {
    if (categoryReorderState.dragging) {
      swipeRowState.active = null;
      return;
    }
    const a = swipeRowState.active;
    if (!a || a.mode === 'ignored') return;
    const dx = clientX - a.startX;
    const dy = clientY - a.startY;

    if (a.mode === 'pending') {
      if (Math.abs(dx) < SWIPE_ROW_LOCK_PX && Math.abs(dy) < SWIPE_ROW_LOCK_PX) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.15) {
        a.mode = 'ignored';
        return;
      }
      // 閉じている行を右方向へスワイプする場合は月別ページスワイプへ譲る
      if (a.baseOffset === 0 && dx > 0) {
        a.mode = 'ignored';
        return;
      }
      cancelCategoryReorderPending();
      a.mode = 'dragging';
      a.row.classList.add('is-dragging');
      setSwipeActionsInteractive(a.parts, true);
    }

    if (ev && ev.cancelable) ev.preventDefault();

    const now = performance.now();
    a.samples.push({ x: clientX, t: now });
    while (a.samples.length > 2 && now - a.samples[0].t > 100) a.samples.shift();

    const raw = a.baseOffset + dx;
    let offset;
    if (a.hasPrimary) {
      offset = Math.max(-a.rowWidth, Math.min(0, raw));
    } else if (raw >= 0) {
      offset = 0;
    } else if (-raw <= a.revealWidth) {
      offset = raw;
    } else {
      offset = -(a.revealWidth + rubberBand(-raw - a.revealWidth, a.rowWidth) * 0.35);
    }
    a.offset = offset;
    const reveal = -offset;

    if (a.hasPrimary) {
      if (!a.isFullSwipe && reveal >= a.fullThreshold) {
        a.isFullSwipe = true;
        a.row.classList.add('is-full-swipe');
        if (a.isQuickDelete && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(10); } catch { /* ignore */ }
        }
      } else if (a.isFullSwipe && reveal < a.fullThreshold - 18) {
        a.isFullSwipe = false;
        a.row.classList.remove('is-full-swipe');
      }
    }

    applySwipeRowVisual(a.parts, offset, a.isFullSwipe);
  };

  const finishRowTracking = ({ cancelled = false } = {}) => {
    const a = swipeRowState.active;
    swipeRowState.active = null;
    if (!a || a.mode !== 'dragging') return;

    swipeRowState.suppressClickTarget = a.parts.content;
    swipeRowState.suppressClickUntil = performance.now() + 450;
    const s = a.samples;
    let velocity = 0;
    if (s.length >= 2 && performance.now() - s[s.length - 1].t <= 100) {
      const dt = s[s.length - 1].t - s[0].t;
      if (dt > 0) velocity = (s[s.length - 1].x - s[0].x) / dt;
    }

    const reveal = -a.offset;
    if (a.isQuickDelete) {
      if (!cancelled && (a.isFullSwipe || (velocity < -0.35 && reveal > 32))) {
        triggerSwipeRowDeleteAnimation(a.row, a.scope, a.id);
      } else {
        closeSwipeRow(a.row);
      }
      return;
    }

    if (!cancelled && a.hasPrimary && a.isFullSwipe) {
      triggerSwipeRowDeleteAnimation(a.row, a.scope, a.id);
      return;
    }

    if (
      !cancelled &&
      (reveal >= a.revealWidth * 0.45 ||
        (velocity < -0.35 && reveal > 24))
    ) {
      openSwipeRowSnap(a.row);
    } else {
      closeSwipeRow(a.row);
    }
  };

  const bindContainer = (container) => {
    container.addEventListener(
      'touchstart',
      (e) => {
        swipeRowState.lastTouchTime = Date.now();
        if (categoryReorderState.dragging) return;
        if (e.touches.length !== 1) return;
        const row = e.target.closest('.swipe-row');
        if (!row) {
          closeOpenSwipeRow();
          return;
        }
        if (e.target.closest('.swipe-row__actions, [data-drag-handle], [data-cat-drag-handle]')) return;
        const t = e.touches[0];
        const scope = row.getAttribute('data-swipe-scope');
        const rightEdgeGuard =
          scope === 'category' || scope === 'template' ? 4 : SWIPE_EDGE_GUARD_PX;
        if (
          container === dom.main &&
          (t.clientX <= SWIPE_EDGE_GUARD_PX ||
            t.clientX >= window.innerWidth - rightEdgeGuard)
        ) {
          return;
        }
        startRowTracking(row, t.clientX, t.clientY, false);
      },
      { passive: true }
    );

    container.addEventListener(
      'touchmove',
      (e) => {
        if (!swipeRowState.active || swipeRowState.active.isMouse) return;
        if (e.touches.length !== 1) {
          finishRowTracking({ cancelled: true });
          return;
        }
        const t = e.touches[0];
        moveRowTracking(t.clientX, t.clientY, e);
      },
      { passive: false }
    );

    container.addEventListener(
      'touchend',
      () => {
        swipeRowState.lastTouchTime = Date.now();
        if (swipeRowState.active && !swipeRowState.active.isMouse) {
          finishRowTracking({ cancelled: false });
        }
      },
      { passive: true }
    );

    container.addEventListener(
      'touchcancel',
      () => {
        if (swipeRowState.active && !swipeRowState.active.isMouse) {
          finishRowTracking({ cancelled: true });
        }
      },
      { passive: true }
    );

    // PCブラウザでもドラッグ検証・操作ができるようマウス操作にも対応
    container.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (Date.now() - swipeRowState.lastTouchTime < 600) return;
      const row = e.target.closest('.swipe-row');
      if (!row) {
        closeOpenSwipeRow();
        return;
      }
      if (e.target.closest('.swipe-row__actions, [data-drag-handle], [data-cat-drag-handle]')) return;
      startRowTracking(row, e.clientX, e.clientY, true);
    });

    // スワイプで露出したアクションボタンのクリック処理
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-swipe-action]');
      if (!btn) return;
      const row = btn.closest('.swipe-row');
      if (!row || row.classList.contains('is-deleting')) return;
      e.preventDefault();
      e.stopPropagation();
      const scope = row.getAttribute('data-swipe-scope');
      const id = row.getAttribute('data-swipe-id');
      const action = btn.getAttribute('data-swipe-action');
      if (action === 'primary') {
        triggerSwipeRowDeleteAnimation(row, scope, id);
      } else {
        closeSwipeRow(row);
        handleSwipeRowAction(scope, id, action);
      }
    });
  };

  bindContainer(dom.main);
  bindContainer(dom.sheetContent);

  window.addEventListener('mousemove', (e) => {
    if (!swipeRowState.active || !swipeRowState.active.isMouse) return;
    moveRowTracking(e.clientX, e.clientY, e);
  });
  window.addEventListener('mouseup', () => {
    if (swipeRowState.active && swipeRowState.active.isMouse) {
      finishRowTracking({ cancelled: false });
    }
  });

  // ドラッグ直後の誤タップ防止（ドラッグした行本文のみ対象）＆ 開いている行のタップ閉じ
  document.addEventListener(
    'click',
    (e) => {
      const suppressTarget = swipeRowState.suppressClickTarget;
      if (
        suppressTarget &&
        performance.now() < swipeRowState.suppressClickUntil &&
        (e.target === suppressTarget || suppressTarget.contains(e.target))
      ) {
        swipeRowState.suppressClickTarget = null;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      swipeRowState.suppressClickTarget = null;

      if (performance.now() < swipeRowState.suppressAnyClickUntil) {
        swipeRowState.suppressAnyClickUntil = 0;
        if (!e.target.closest('.swipe-row__actions')) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      const openRow = swipeRowState.openRow;
      if (openRow && !e.target.closest('.swipe-row__actions')) {
        const tappedOpenContent = openRow.contains(e.target);
        closeSwipeRow(openRow);
        if (tappedOpenContent) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    },
    true
  );
}

async function handleSwipeRowAction(scope, id, action) {
  if (scope === 'tx') {
    if (action === 'tertiary') {
      await handleToggleTransactionCustomTag(id);
    } else if (action === 'secondary') {
      await handleToggleTransactionFlag(id);
    } else if (action === 'primary') {
      await handleSwipeDeleteTransaction(id);
    }
    return;
  }

  if (scope === 'history') {
    if (action === 'secondary') {
      await handleRegisterTemplateFromHistory(id);
    } else if (action === 'primary') {
      await handleDeleteHistoryItem(id);
    }
    return;
  }

  if (scope === 'template') {
    if (action === 'secondary') {
      const tpl = state.templates.find((t) => t.id === id);
      if (tpl) {
        if (state.sheet?.mode === 'transaction') {
          openTemplateFormInSheet(tpl);
        } else {
          openTemplateSheet(tpl);
        }
      }
    } else if (action === 'primary') {
      await handleSwipeDeleteTemplate(id);
    }
    return;
  }

  if (scope === 'category') {
    if (action === 'secondary') {
      await handleToggleCategoryFavorite(id);
    } else if (action === 'primary') {
      await handleSwipeDeleteCategory(id);
    }
    return;
  }

  if (scope === 'recurring') {
    if (action === 'secondary') {
      const rule = state.recurringRules.find((r) => r.id === id);
      if (rule) openRecurringSheet(rule);
    } else if (action === 'primary') {
      await handleSwipeDeleteRecurringRule(id);
    }
  }
}

async function handleToggleTransactionFlag(txId) {
  const target = state.transactions.find((t) => t.id === txId);
  if (!target) return;
  const flagCfg = getFlagTagConfig();
  const nextFlagged = !target.flagged;
  const snapshot = state.allTransactions;
  const scrollY = window.scrollY;
  const now = Date.now();

  state.allTransactions = state.allTransactions.map((t) => {
    if (t.id !== txId) return t;
    const updated = { ...t, updatedAt: now };
    if (nextFlagged) updated.flagged = true;
    else delete updated.flagged;
    return updated;
  });
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);
  showToast(
    nextFlagged ? `${flagCfg.name}を付けました` : `${flagCfg.name}を解除しました`,
    'info',
    1800
  );

  try {
    await setTransactionFlagged(txId, nextFlagged);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast(`${flagCfg.name}の更新に失敗しました。`, 'error');
  }
}

async function handleToggleTransactionCustomTag(txId) {
  const customCfg = getCustomTagConfig();
  if (!customCfg) return;
  const target = state.transactions.find((t) => t.id === txId);
  if (!target) return;
  const nextVal = !target.customTag;
  const snapshot = state.allTransactions;
  const scrollY = window.scrollY;
  const now = Date.now();

  state.allTransactions = state.allTransactions.map((t) => {
    if (t.id !== txId) return t;
    const updated = { ...t, updatedAt: now };
    if (nextVal) updated.customTag = true;
    else delete updated.customTag;
    return updated;
  });
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);
  showToast(
    nextVal ? `${customCfg.name}を付けました` : `${customCfg.name}を解除しました`,
    'info',
    1800
  );

  try {
    await setTransactionCustomTag(txId, nextVal);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast(`${customCfg.name}の更新に失敗しました。`, 'error');
  }
}

async function handleSwipeDeleteTransaction(txId) {
  const target = state.transactions.find((t) => t.id === txId);
  if (!target) return;

  const snapshot = state.allTransactions;
  const scrollY = window.scrollY;
  const now = Date.now();

  state.allTransactions = state.allTransactions.map((t) =>
    t.id === txId ? { ...t, deletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);

  showToast('明細をゴミ箱へ移動しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoTrashTransaction(txId),
  });

  const opKey = `tx:${txId}`;
  const pendingOp = (async () => {
    try {
      await moveTransactionToTrash(txId);
    } catch (err) {
      console.error(err);
      state.allTransactions = snapshot;
      syncDerivedLists();
      renderCurrentRoute('none');
      window.scrollTo(0, scrollY);
      showToast('ゴミ箱への移動に失敗しました。', 'error');
    } finally {
      if (swipeRowState.pendingTrashOps.get(opKey) === pendingOp) {
        swipeRowState.pendingTrashOps.delete(opKey);
      }
    }
  })();
  swipeRowState.pendingTrashOps.set(opKey, pendingOp);
  await pendingOp;
}

export async function handleUndoTrashTransaction(txId) {
  const scrollY = window.scrollY;
  const snapshot = state.allTransactions;
  const target = state.allTransactions.find((t) => t.id === txId);
  if (target) {
    const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
    const validCat = state.categories.find(
      (c) => c.id === target.categoryId && c.type === target.type
    );
    state.allTransactions = state.allTransactions.map((t) => {
      if (t.id !== txId) return t;
      const next = { ...t, updatedAt: Date.now() };
      delete next.deletedAt;
      if (!validCat) next.categoryId = fallbackId;
      return next;
    });
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  }
  showToast('明細を元に戻しました', 'success', 2000);

  const pendingTrash = swipeRowState.pendingTrashOps.get(`tx:${txId}`);
  if (pendingTrash) {
    await pendingTrash.catch(() => {});
  }

  try {
    await restoreTransactionFromTrash(txId);
    await reloadMemoryState();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('元に戻せませんでした。', 'error');
  }
}

async function handleRegisterTemplateFromHistory(txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return;

  const validCat = state.categories.find(
    (c) => c.id === tx.categoryId && c.type === tx.type
  );
  const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tx.type];
  const now = Date.now();
  // 日付は保存せず、種別・金額・カテゴリ・名前・メモ・タグを定型として登録
  const template = {
    id: generateId('tpl'),
    type: tx.type,
    amount: tx.amount,
    categoryId,
    name: (tx.name || '').trim(),
    memo: (tx.memo || '').trim(),
    ...(tx.flagged ? { flagged: true } : {}),
    ...(isTransactionFixedCost(tx) ? { fixedCost: true } : {}),
    ...(tx.customTag && getCustomTagConfig() ? { customTag: true } : {}),
    order: getNextTemplateTopOrder(),
    createdAt: now,
    updatedAt: now,
  };

  const snapshot = state.allTemplates;
  state.allTemplates = [template, ...state.allTemplates];
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    const scrollTop = dom.sheetContent.scrollTop;
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = scrollTop;
  }
  showToast('定型に登録しました', 'success', 2200);

  try {
    await putTemplate(template);
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
    }
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('定型への登録に失敗しました。', 'error');
    }
  }
}

async function handleDeleteHistoryItem(txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return;

  const snapshot = state.allTransactions;
  const now = Date.now();
  const sheetScrollTop = dom.sheetContent.scrollTop;

  // 履歴一覧からのみ除外（家計簿の月別・年度集計データ自体は保持）
  state.allTransactions = state.allTransactions.map((t) =>
    t.id === txId ? { ...t, historyDeletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = sheetScrollTop;
  }

  showToast('履歴から削除しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoDeleteHistoryItem(txId),
  });

  try {
    await setTransactionHistoryDeleted(txId, now);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    }
    showToast('履歴からの削除に失敗しました。', 'error');
  }
}

async function handleUndoDeleteHistoryItem(txId) {
  const sheetScrollTop = dom.sheetContent.scrollTop;
  const snapshot = state.allTransactions;
  state.allTransactions = state.allTransactions.map((t) => {
    if (t.id !== txId) return t;
    const next = { ...t, updatedAt: Date.now() };
    delete next.historyDeletedAt;
    return next;
  });
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = sheetScrollTop;
  }
  showToast('履歴を元に戻しました', 'success', 2000);

  try {
    await setTransactionHistoryDeleted(txId, null);
    await reloadMemoryState();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    }
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    }
    showToast('元に戻せませんでした。', 'error');
  }
}

export async function handleSwipeDeleteTemplate(tplId) {
  const target = state.templates.find((t) => t.id === tplId);
  if (!target) return;

  const snapshot = state.allTemplates;
  const now = Date.now();
  const sheetScrollTop = dom.sheetContent.scrollTop;
  const pageScrollY = window.scrollY;

  state.allTemplates = state.allTemplates.map((t) =>
    t.id === tplId ? { ...t, deletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = sheetScrollTop;
  } else if (state.route?.view === 'recurring') {
    renderRecurringView();
    window.scrollTo(0, pageScrollY);
  }

  showToast('定型をゴミ箱へ移動しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoTrashTemplate(tplId),
  });

  const opKey = `tpl:${tplId}`;
  const pendingOp = (async () => {
    try {
      await moveTemplateToTrash(tplId);
    } catch (err) {
      console.error(err);
      state.allTemplates = snapshot;
      syncDerivedLists();
      if (state.sheet?.mode === 'transaction') {
        renderTransactionSheetContent();
        dom.sheetContent.scrollTop = sheetScrollTop;
      } else if (state.route?.view === 'recurring') {
        renderRecurringView();
        window.scrollTo(0, pageScrollY);
      }
      showToast('ゴミ箱への移動に失敗しました。', 'error');
    } finally {
      if (swipeRowState.pendingTrashOps.get(opKey) === pendingOp) {
        swipeRowState.pendingTrashOps.delete(opKey);
      }
    }
  })();
  swipeRowState.pendingTrashOps.set(opKey, pendingOp);
  await pendingOp;
}

async function handleUndoTrashTemplate(tplId) {
  const sheetScrollTop = dom.sheetContent.scrollTop;
  const pageScrollY = window.scrollY;
  const snapshot = state.allTemplates;
  const target = state.allTemplates.find((t) => t.id === tplId);
  const rerenderAfterTemplateRestore = () => {
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    } else if (state.route?.view === 'trash') {
      renderTrashView();
    } else if (state.route?.view === 'recurring') {
      renderRecurringView();
      window.scrollTo(0, pageScrollY);
    }
  };
  if (target) {
    const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
    const validCat = state.categories.find(
      (c) => c.id === target.categoryId && c.type === target.type
    );
    state.allTemplates = state.allTemplates.map((t) => {
      if (t.id !== tplId) return t;
      const next = { ...t, updatedAt: Date.now() };
      delete next.deletedAt;
      if (!validCat) next.categoryId = fallbackId;
      return next;
    });
    syncDerivedLists();
    rerenderAfterTemplateRestore();
  }
  showToast('定型を元に戻しました', 'success', 2000);

  const pendingTrash = swipeRowState.pendingTrashOps.get(`tpl:${tplId}`);
  if (pendingTrash) {
    await pendingTrash.catch(() => {});
  }

  try {
    await restoreTemplateFromTrash(tplId);
    await reloadMemoryState();
    rerenderAfterTemplateRestore();
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    rerenderAfterTemplateRestore();
    showToast('元に戻せませんでした。', 'error');
  }
}
