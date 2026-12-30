/**
 * ゴミ箱画面（明細・カテゴリ・定型の復元・完全削除・30日自動削除）
 */

import {
  SYSTEM_CATEGORY_IDS,
  emptyTrashAll,
  isQuotaExceededError,
  permanentlyDeleteCategory,
  purgeExpiredTrashItems,
  removeTemplate,
  removeTransaction,
  restoreCategoryFromTrash,
  restoreTemplateFromTrash,
  restoreTransactionFromTrash,
} from '../db.js';
import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import {
  escapeHtml,
  formatCurrency,
  formatDateTimeLabel,
  formatTransactionDisplayTitle,
  hasAmountValue,
  hexToRgba,
  renderTransactionTitleHtml,
} from '../utils.js';
import { TRASH_RETENTION_DAYS, TRASH_RETENTION_MS } from '../core/constants.js';
import { navigateTo, renderCurrentRoute } from '../core/router.js';
import { dom, reloadMemoryState, state } from '../core/state.js';
import { showConfirmDialog, showQuotaErrorToast, showToast } from '../core/ui-feedback.js';

let trashPurgeInFlight = false;
let trashActionBusy = false;

function formatSafeDeletedAtLabel(deletedAt) {
  if (typeof deletedAt !== 'number' || !Number.isFinite(deletedAt)) {
    return '不明';
  }
  const d = new Date(deletedAt);
  if (Number.isNaN(d.getTime())) return '不明';
  return formatDateTimeLabel(d.toISOString());
}

function formatTrashRemainingMeta(deletedAt) {
  if (typeof deletedAt !== 'number' || !Number.isFinite(deletedAt)) {
    return { text: `${TRASH_RETENTION_DAYS}日後に自動削除`, soon: false };
  }
  const remainingMs = deletedAt + TRASH_RETENTION_MS - Date.now();
  if (remainingMs <= 0) {
    return { text: 'まもなく自動削除', soon: true };
  }
  const dayMs = 24 * 60 * 60 * 1000;
  const remainingDays = Math.ceil(remainingMs / dayMs);
  if (remainingDays <= 1) {
    return { text: '残り1日未満で自動削除', soon: true };
  }
  return {
    text: `あと${remainingDays}日で自動削除`,
    soon: remainingDays <= 3,
  };
}

export async function purgeExpiredTrashIfNeeded() {
  if (trashPurgeInFlight) return 0;
  trashPurgeInFlight = true;
  try {
    const res = await purgeExpiredTrashItems(TRASH_RETENTION_MS);
    if (res.totalPurged > 0) {
      await reloadMemoryState();
      if (state.route && (state.route.view === 'trash' || state.route.view === 'settings' || state.route.view === 'backup')) {
        renderCurrentRoute('none');
      }
    }
    return res.totalPurged;
  } catch (err) {
    console.warn('[TrashAutoPurge]', err);
    return 0;
  } finally {
    trashPurgeInFlight = false;
  }
}

export function renderTrashView() {
  const txList = state.trashedTransactions;
  const catList = state.trashedCategories;
  const tplList = state.trashedTemplates;
  const totalCount = txList.length + catList.length + tplList.length;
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
              const displayTitle = formatTransactionDisplayTitle(catName, tx.name);
              const amountClass =
                tx.type === 'income' ? 'is-income' : 'is-expense';
              const amountPrefix = tx.type === 'income' ? '+' : '-';
              const deletedLabel = formatSafeDeletedAtLabel(tx.deletedAt);
              const remainMeta = formatTrashRemainingMeta(tx.deletedAt);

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
                        <span class="trash-item__title">${renderTransactionTitleHtml(catName, tx.name, color)}</span>
                        <span class="trash-item__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tx.amount)}</span>
                      </div>
                      <span class="trash-item__sub tabular-nums">
                        ${escapeHtml(tx.date)}${tx.memo ? `・${escapeHtml(tx.memo)}` : ''}
                      </span>
                      <span class="trash-item__meta tabular-nums">
                        削除: ${escapeHtml(deletedLabel)}・<span class="trash-item__expire ${remainMeta.soon ? 'is-soon' : ''}">${escapeHtml(remainMeta.text)}</span>
                      </span>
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
  } else if (activeTab === 'categories') {
    if (catList.length === 0) {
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
              const deletedLabel = formatSafeDeletedAtLabel(cat.deletedAt);
              const remainMeta = formatTrashRemainingMeta(cat.deletedAt);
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
                        ${escapeHtml(cat.color)}・削除: ${escapeHtml(deletedLabel)}・<span class="trash-item__expire ${remainMeta.soon ? 'is-soon' : ''}">${escapeHtml(remainMeta.text)}</span>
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
  } else if (tplList.length === 0) {
    listHtml = `
      <div class="card empty-state-card">
        <p class="empty-state-card__text">ゴミ箱に定型明細はありません。</p>
      </div>
    `;
  } else {
    listHtml = `
      <div class="card card--list">
        ${tplList
          .map((tpl) => {
            const cat =
              allCatMap.get(tpl.categoryId) ||
              allCatMap.get(SYSTEM_CATEGORY_IDS[tpl.type]);
            const color = cat ? cat.color : '#64748B';
            const iconId = cat ? cat.iconId : 'tag';
            const catName = cat ? cat.name : '未分類';
            const displayTitle = formatTransactionDisplayTitle(catName, tpl.name);
            const amountClass = tpl.type === 'income' ? 'is-income' : 'is-expense';
            const amountPrefix = tpl.type === 'income' ? '+' : '-';
            const hasAmt = hasAmountValue(tpl.amount);
            const deletedLabel = formatSafeDeletedAtLabel(tpl.deletedAt);
            const remainMeta = formatTrashRemainingMeta(tpl.deletedAt);

            return `
              <div class="trash-item" data-trash-tpl="${escapeHtml(tpl.id)}">
                <div class="trash-item__top">
                  <span
                    class="cat-badge"
                    style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                  >
                    ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                  </span>
                  <div class="trash-item__body">
                    <div class="trash-item__title-row">
                      <span class="trash-item__title">${renderTransactionTitleHtml(catName, tpl.name, color)}</span>
                      ${
                        hasAmt
                          ? `<span class="trash-item__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tpl.amount)}</span>`
                          : ''
                      }
                    </div>
                    ${
                      tpl.memo
                        ? `<span class="trash-item__sub">${escapeHtml(tpl.memo)}</span>`
                        : ''
                    }
                    <span class="trash-item__meta tabular-nums">
                      削除: ${escapeHtml(deletedLabel)}・<span class="trash-item__expire ${remainMeta.soon ? 'is-soon' : ''}">${escapeHtml(remainMeta.text)}</span>
                    </span>
                  </div>
                </div>
                <div class="trash-item__actions">
                  <button
                    type="button"
                    class="btn btn--secondary trash-action-btn"
                    data-restore-tpl="${escapeHtml(tpl.id)}"
                  >復元</button>
                  <button
                    type="button"
                    class="btn btn--danger-outline trash-action-btn"
                    data-purge-tpl="${escapeHtml(tpl.id)}"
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
        <button
          type="button"
          role="tab"
          aria-selected="${activeTab === 'templates'}"
          class="segmented__btn ${activeTab === 'templates' ? 'is-active' : ''}"
          data-trash-tab="templates"
        >定型 (${tplList.length})</button>
      </div>

      ${listHtml}

      <p class="settings-help settings-help--page">
        ゴミ箱内のアイテムは復元または完全削除できます。ゴミ箱へ移動してから ${TRASH_RETENTION_DAYS} 日が経過したアイテムは自動的に完全削除されます。カテゴリを復元すると、一時的に「未分類」へ移っていた記録も元のカテゴリへ戻ります。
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

  dom.main.querySelectorAll('[data-restore-tpl]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleRestoreTemplate(btn.getAttribute('data-restore-tpl'))
    );
  });

  dom.main.querySelectorAll('[data-purge-tpl]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handlePurgeTemplate(btn.getAttribute('data-purge-tpl'))
    );
  });
}

async function handleRestoreTemplate(tplId) {
  if (trashActionBusy) return;
  trashActionBusy = true;
  try {
    await restoreTemplateFromTrash(tplId);
    await reloadMemoryState();
    renderTrashView();
    showToast('定型明細を復元しました', 'success');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) showQuotaErrorToast();
    else showToast('定型明細の復元に失敗しました。', 'error');
  } finally {
    trashActionBusy = false;
  }
}

async function handlePurgeTemplate(tplId) {
  if (trashActionBusy) return;
  const confirmed = await showConfirmDialog({
    title: '定型明細を完全に削除',
    message: 'この定型明細を完全に削除しますか？\nこの操作は元に戻せません。',
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  trashActionBusy = true;
  try {
    await removeTemplate(tplId);
    await reloadMemoryState();
    renderTrashView();
    showToast('定型明細を完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) showQuotaErrorToast();
    else showToast('完全削除に失敗しました。', 'error');
  } finally {
    trashActionBusy = false;
  }
}

async function handleRestoreTransaction(txId) {
  if (trashActionBusy) return;
  trashActionBusy = true;
  try {
    await restoreTransactionFromTrash(txId);
    await reloadMemoryState();
    renderTrashView();
    showToast('記録を復元しました', 'success');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) showQuotaErrorToast();
    else showToast('記録の復元に失敗しました。', 'error');
  } finally {
    trashActionBusy = false;
  }
}

async function handlePurgeTransaction(txId) {
  if (trashActionBusy) return;
  const confirmed = await showConfirmDialog({
    title: '記録を完全に削除',
    message: 'この記録を完全に削除しますか？\nこの操作は元に戻せません。',
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  trashActionBusy = true;
  try {
    await removeTransaction(txId);
    await reloadMemoryState();
    renderTrashView();
    showToast('記録を完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) showQuotaErrorToast();
    else showToast('完全削除に失敗しました。', 'error');
  } finally {
    trashActionBusy = false;
  }
}

async function handleRestoreCategory(catId) {
  if (trashActionBusy) return;
  trashActionBusy = true;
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
    if (isQuotaExceededError(err)) showQuotaErrorToast();
    else showToast('カテゴリの復元に失敗しました。', 'error');
  } finally {
    trashActionBusy = false;
  }
}

async function handlePurgeCategory(catId) {
  if (trashActionBusy) return;
  const cat = state.trashedCategories.find((c) => c.id === catId);
  const confirmed = await showConfirmDialog({
    title: 'カテゴリを完全に削除',
    message: `カテゴリ「${cat ? cat.name : ''}」を完全に削除しますか？\nこの操作は元に戻せません。`,
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  trashActionBusy = true;
  try {
    await permanentlyDeleteCategory(catId);
    await reloadMemoryState();
    renderTrashView();
    showToast('カテゴリを完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) showQuotaErrorToast();
    else showToast('完全削除に失敗しました。', 'error');
  } finally {
    trashActionBusy = false;
  }
}

async function handleEmptyTrashAll() {
  if (trashActionBusy) return;
  const total =
    state.trashedTransactions.length +
    state.trashedCategories.length +
    state.trashedTemplates.length;
  const confirmed = await showConfirmDialog({
    title: 'ゴミ箱を空にする',
    message: `ゴミ箱内の ${total} 件をすべて完全に削除しますか？\nこの操作は元に戻せません。`,
    confirmLabel: 'すべて完全削除',
    destructive: true,
  });
  if (!confirmed) return;

  trashActionBusy = true;
  try {
    await emptyTrashAll();
    await reloadMemoryState();
    renderTrashView();
    showToast('ゴミ箱を空にしました', 'success');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) showQuotaErrorToast();
    else showToast('ゴミ箱の削除に失敗しました。', 'error');
  } finally {
    trashActionBusy = false;
  }
}
