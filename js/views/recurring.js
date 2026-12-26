/**
 * 固定費・定型管理画面（定型並び替え・固定費有効切替・削除）
 */

import {
  SYSTEM_CATEGORY_IDS,
  putRecurringRule,
  putTemplatesBatch,
  removeRecurringRule,
} from '../db.js';
import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import {
  escapeHtml,
  formatCurrency,
  formatRecurringDayLabel,
  formatTransactionDisplayTitle,
  getTodayParts,
  hexToRgba,
} from '../utils.js';
import {
  TEMPLATE_SORT_BY_KEY,
  TEMPLATE_SORT_DIR_KEY,
  UNDO_TOAST_DURATION_MS,
} from '../core/constants.js';
import {
  getPendingCurrentMonthRecurringCount,
  hasRecurringTransactionForMonth,
  processDueRecurringRules,
} from '../core/recurring-engine.js';
import { navigateTo, renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getCategoryMap,
  getSortedTemplates,
  saveStringPref,
  state,
  syncDerivedLists,
} from '../core/state.js';
import { closeOpenSwipeRow } from '../core/swipe-row.js';
import { showConfirmDialog, showToast } from '../core/ui-feedback.js';
import { openRecurringSheet, openTemplateSheet } from '../sheets/recurring-sheet.js';
import { renderAddSheetPane } from '../sheets/tx-add-panes.js';
import { abortCategoryReorder } from './categories.js';

export function renderTemplateSortControlsHtml() {
  const sortBy = state.templateSortBy;
  const sortDir = state.templateSortDir;
  const sortDirLabel =
    sortBy === 'custom'
      ? sortDir === 'asc'
        ? '手動順（昇順）'
        : '手動順（逆順）'
      : sortBy === 'date'
        ? sortDir === 'desc'
          ? '登録日：新しい順（降順）'
          : '登録日：古い順（昇順）'
        : sortDir === 'desc'
          ? '金額：支出から順（降順）'
          : '金額：収入から順（昇順）';

  return `
    <div class="tx-sort-controls" aria-label="定型の並び替え">
      <div class="segmented segmented--xs" role="tablist" aria-label="並び替え基準">
        <button
          type="button"
          role="tab"
          aria-selected="${sortBy === 'custom'}"
          class="segmented__btn ${sortBy === 'custom' ? 'is-active' : ''}"
          data-tpl-sort="custom"
        >手動</button>
        <button
          type="button"
          role="tab"
          aria-selected="${sortBy === 'date'}"
          class="segmented__btn ${sortBy === 'date' ? 'is-active' : ''}"
          data-tpl-sort="date"
        >登録</button>
        <button
          type="button"
          role="tab"
          aria-selected="${sortBy === 'amount'}"
          class="segmented__btn ${sortBy === 'amount' ? 'is-active' : ''}"
          data-tpl-sort="amount"
        >金額</button>
      </div>
      <button
        type="button"
        class="sort-dir-btn"
        data-tpl-sort-dir="toggle"
        aria-label="${escapeHtml(sortDirLabel)}（タップで昇順・降順を切替）"
        title="${escapeHtml(sortDirLabel)}"
      >
        ${renderUiIcon(sortDir === 'desc' ? 'arrowDown' : 'arrowUp', 'sort-dir-btn__svg')}
      </button>
    </div>
  `;
}

export function bindTemplateSortControls(scopeEl, onChange) {
  scopeEl.querySelectorAll('[data-tpl-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSort = btn.getAttribute('data-tpl-sort');
      if (nextSort === state.templateSortBy) {
        state.templateSortDir = state.templateSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.templateSortBy = nextSort;
        state.templateSortDir = nextSort === 'custom' ? 'asc' : 'desc';
      }
      saveStringPref(TEMPLATE_SORT_BY_KEY, state.templateSortBy);
      saveStringPref(TEMPLATE_SORT_DIR_KEY, state.templateSortDir);
      onChange();
    });
  });

  const dirBtn = scopeEl.querySelector('[data-tpl-sort-dir="toggle"]');
  if (dirBtn) {
    dirBtn.addEventListener('click', () => {
      state.templateSortDir = state.templateSortDir === 'desc' ? 'asc' : 'desc';
      saveStringPref(TEMPLATE_SORT_DIR_KEY, state.templateSortDir);
      onChange();
    });
  }
}

export async function handleReorderTemplates(orderedIds) {
  const byId = new Map(state.templates.map((t) => [t.id, t]));
  const updatedTemplates = [];
  const now = Date.now();

  for (const id of orderedIds) {
    const tpl = byId.get(id);
    if (tpl) {
      updatedTemplates.push({ ...tpl, order: updatedTemplates.length + 1, updatedAt: now });
      byId.delete(id);
    }
  }
  for (const rest of byId.values()) {
    updatedTemplates.push({ ...rest, order: updatedTemplates.length + 1, updatedAt: now });
  }

  // ドラッグ確定時は手動順（昇順）へ自動切替して見た目の並び順をそのまま保持
  state.templateSortBy = 'custom';
  state.templateSortDir = 'asc';
  saveStringPref(TEMPLATE_SORT_BY_KEY, 'custom');
  saveStringPref(TEMPLATE_SORT_DIR_KEY, 'asc');

  const snapshot = state.allTemplates;
  const pageScrollY = window.scrollY;
  const sheetPane = dom.sheetContent.querySelector('[data-pager-pane="templates"]');
  const paneScrollTop = sheetPane ? sheetPane.scrollTop : 0;

  const updatedMap = new Map(updatedTemplates.map((t) => [t.id, t]));
  state.allTemplates = state.allTemplates.map((t) => updatedMap.get(t.id) || t);
  syncDerivedLists();

  const rerenderTemplateViews = () => {
    if (state.sheet?.mode === 'transaction' && !state.sheet.isEdit) {
      renderAddSheetPane('templates', { preserveScroll: true });
      const p = dom.sheetContent.querySelector('[data-pager-pane="templates"]');
      if (p) p.scrollTop = paneScrollTop;
    } else if (state.route?.view === 'recurring') {
      renderRecurringView();
      window.scrollTo(0, pageScrollY);
    }
  };
  rerenderTemplateViews();

  try {
    await putTemplatesBatch(updatedTemplates);
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    rerenderTemplateViews();
    showToast('定型の並び替え保存に失敗しました。', 'error');
  }
}

export function renderRecurringView() {
  const activeTab = state.recurringManageTab === 'templates' ? 'templates' : 'recurring';

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="rec-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">固定費・定型管理</h1>
      <button type="button" class="header-text-btn" id="rec-add-btn">＋ 追加</button>
    </div>
  `;

  document.getElementById('rec-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });
  document.getElementById('rec-add-btn').addEventListener('click', () => {
    if (activeTab === 'templates') openTemplateSheet(null);
    else openRecurringSheet(null);
  });

  const today = getTodayParts();
  const catMap = getCategoryMap();

  const tabsHtml = `
    <div class="segmented segmented--full" role="tablist" aria-label="固定費・定型の切替">
      <button
        type="button"
        role="tab"
        aria-selected="${activeTab === 'recurring'}"
        class="segmented__btn ${activeTab === 'recurring' ? 'is-active' : ''}"
        data-rec-manage-tab="recurring"
      >固定費 (${state.recurringRules.length})</button>
      <button
        type="button"
        role="tab"
        aria-selected="${activeTab === 'templates'}"
        class="segmented__btn ${activeTab === 'templates' ? 'is-active' : ''}"
        data-rec-manage-tab="templates"
      >定型 (${state.templates.length})</button>
    </div>
  `;

  if (activeTab === 'templates') {
    const sortedTpls = getSortedTemplates();
    const tplListHtml = sortedTpls.length
      ? `
        <div class="tpl-sort-row">
          <span class="tpl-sort-row__count tabular-nums">全 ${sortedTpls.length}件</span>
          ${renderTemplateSortControlsHtml()}
        </div>
        <div
          class="card card--list reorderable-list"
          id="tpl-manage-list"
          data-reorder-scope="template"
        >
          ${sortedTpls
            .map((tpl) => {
              const cat =
                catMap.get(tpl.categoryId) ||
                catMap.get(SYSTEM_CATEGORY_IDS[tpl.type]);
              const color = cat ? cat.color : '#64748B';
              const iconId = cat ? cat.iconId : 'tag';
              const catName = cat ? cat.name : '未分類';
              const displayTitle = formatTransactionDisplayTitle(catName, tpl.name);
              const amountClass = tpl.type === 'income' ? 'is-income' : 'is-expense';
              const amountPrefix = tpl.type === 'income' ? '+' : '-';

              return `
                <div
                  class="swipe-row swipe-row--template"
                  data-swipe-scope="template"
                  data-swipe-id="${escapeHtml(tpl.id)}"
                >
                  <div class="swipe-row__actions" aria-hidden="true">
                    <button
                      type="button"
                      class="swipe-row__btn swipe-row__btn--template"
                      data-swipe-action="secondary"
                      aria-label="定型を編集"
                    >
                      ${renderUiIcon('edit', 'swipe-row__icon')}
                      <span class="swipe-row__label">編集</span>
                    </button>
                    <button
                      type="button"
                      class="swipe-row__btn swipe-row__btn--trash"
                      data-swipe-action="primary"
                      aria-label="ゴミ箱へ移動"
                    >
                      ${renderUiIcon('trash', 'swipe-row__icon')}
                      <span class="swipe-row__label">ゴミ箱</span>
                    </button>
                  </div>
                  <div class="swipe-row__content">
                    <div class="tpl-manage-row">
                      <button
                        type="button"
                        class="tpl-manage-row__main"
                        data-tpl-manage-edit="${escapeHtml(tpl.id)}"
                        aria-label="${escapeHtml(displayTitle)}を編集"
                      >
                        <span
                          class="cat-badge"
                          style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                        >
                          ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                        </span>
                        <span class="tx-row__body">
                          <span class="tx-row__cat">${escapeHtml(displayTitle)}</span>
                          ${
                            tpl.memo
                              ? `<span class="tx-row__memo">${escapeHtml(tpl.memo)}</span>`
                              : ''
                          }
                        </span>
                        <span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tpl.amount)}</span>
                      </button>
                      <button
                        type="button"
                        class="drag-handle"
                        data-drag-handle="${escapeHtml(tpl.id)}"
                        aria-label="${escapeHtml(displayTitle)}を長押しして並び替え"
                      >
                        ${renderUiIcon('grip', 'drag-handle__svg')}
                      </button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">
            よく使う収支を定型明細として登録しておくと、収支追加の「定型」タブから素早く入力できます。
          </p>
          <button type="button" class="btn btn--primary empty-state-card__btn" id="empty-add-tpl-manage-btn">
            ＋ 定型を追加する
          </button>
        </div>
      `;

    dom.main.innerHTML = `
      <div class="page-container">
        ${tabsHtml}
        ${tplListHtml}
        <p class="settings-help settings-help--page">
          行をタップで編集、右端の三本線を長押しで並び替えできます（並び順は収支追加画面の「定型」タブにも反映されます）。左スワイプで編集・ゴミ箱移動ができます。
        </p>
      </div>
    `;

    dom.main.querySelectorAll('[data-rec-manage-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-rec-manage-tab');
        if (next !== state.recurringManageTab) {
          closeOpenSwipeRow({ immediate: true });
          abortCategoryReorder();
          state.recurringManageTab = next;
          renderRecurringView();
        }
      });
    });

    bindTemplateSortControls(dom.main, () => renderRecurringView());

    const emptyAddTplBtn = document.getElementById('empty-add-tpl-manage-btn');
    if (emptyAddTplBtn) {
      emptyAddTplBtn.addEventListener('click', () => openTemplateSheet(null));
    }

    dom.main.querySelectorAll('[data-tpl-manage-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = state.templates.find(
          (t) => t.id === btn.getAttribute('data-tpl-manage-edit')
        );
        if (tpl) openTemplateSheet(tpl);
      });
    });
    return;
  }

  const enabledRules = state.recurringRules.filter((r) => r.enabled);
  const monthlyExpense = enabledRules
    .filter((r) => r.type === 'expense')
    .reduce((sum, r) => sum + r.amount, 0);
  const monthlyIncome = enabledRules
    .filter((r) => r.type === 'income')
    .reduce((sum, r) => sum + r.amount, 0);
  const monthlyBalance = monthlyIncome - monthlyExpense;
  const pendingCount = getPendingCurrentMonthRecurringCount();

  const listHtml = state.recurringRules.length
    ? `
      <div class="card card--list">
        ${state.recurringRules
          .map((rule) => {
            const cat =
              catMap.get(rule.categoryId) ||
              catMap.get(SYSTEM_CATEGORY_IDS[rule.type]);
            const color = cat ? cat.color : '#64748B';
            const iconId = cat ? cat.iconId : 'tag';
            const catName = cat ? cat.name : '未分類';
            const displayTitle = formatTransactionDisplayTitle(catName, rule.name);
            const amountClass = rule.type === 'income' ? 'is-income' : 'is-expense';
            const amountPrefix = rule.type === 'income' ? '+' : '-';
            const dayLabel = formatRecurringDayLabel(rule.dayOfMonth);
            const isRegisteredThisMonth =
              (rule.lastGeneratedYearMonth &&
                rule.lastGeneratedYearMonth >= today.yearMonth) ||
              hasRecurringTransactionForMonth(rule.id, today.yearMonth);
            const statusText = !rule.enabled
              ? '一時停止中'
              : isRegisteredThisMonth
                ? `${today.month}月反映済`
                : `${today.month}月未反映`;

            return `
              <div
                class="swipe-row swipe-row--recurring"
                data-swipe-scope="recurring"
                data-swipe-id="${escapeHtml(rule.id)}"
              >
                <div class="swipe-row__actions" aria-hidden="true">
                  <button
                    type="button"
                    class="swipe-row__btn swipe-row__btn--template"
                    data-swipe-action="secondary"
                    aria-label="固定費を編集"
                  >
                    ${renderUiIcon('edit', 'swipe-row__icon')}
                    <span class="swipe-row__label">編集</span>
                  </button>
                  <button
                    type="button"
                    class="swipe-row__btn swipe-row__btn--trash"
                    data-swipe-action="primary"
                    aria-label="固定費を削除"
                  >
                    ${renderUiIcon('trash', 'swipe-row__icon')}
                    <span class="swipe-row__label">削除</span>
                  </button>
                </div>
                <div class="swipe-row__content">
                  <div class="rec-row ${rule.enabled ? '' : 'is-disabled'}">
                    <button
                      type="button"
                      class="rec-row__main"
                      data-rec-edit="${escapeHtml(rule.id)}"
                      aria-label="${escapeHtml(displayTitle)}を編集"
                    >
                      <span
                        class="cat-badge"
                        style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                      >
                        ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                      </span>
                      <span class="rec-row__body">
                        <span class="rec-row__title-row">
                          <span class="rec-row__title">${escapeHtml(displayTitle)}</span>
                        </span>
                        <span class="rec-row__meta">
                          <span class="rec-day-pill">${escapeHtml(dayLabel)}</span>
                          <span class="rec-status-text ${isRegisteredThisMonth && rule.enabled ? 'is-done' : ''}">${escapeHtml(statusText)}</span>
                        </span>
                        ${
                          rule.memo
                            ? `<span class="rec-row__memo">${escapeHtml(rule.memo)}</span>`
                            : ''
                        }
                      </span>
                      <span class="rec-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(rule.amount)}</span>
                    </button>
                    <label class="ios-switch rec-row__switch" aria-label="${escapeHtml(displayTitle)}の自動登録を切り替え">
                      <input
                        type="checkbox"
                        class="ios-switch__input"
                        data-rec-toggle="${escapeHtml(rule.id)}"
                        ${rule.enabled ? 'checked' : ''}
                      >
                      <span class="ios-switch__track" aria-hidden="true"></span>
                    </label>
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `
    : `
      <div class="card empty-state-card">
        <p class="empty-state-card__text">
          家賃・サブスク・通信費・給与などの毎月の固定収支を登録しておくと、指定日を迎えた際に自動で明細へ登録されます。
        </p>
        <button type="button" class="btn btn--primary empty-state-card__btn" id="empty-add-rec-btn">
          ＋ 固定費を追加する
        </button>
      </div>
    `;

  dom.main.innerHTML = `
    <div class="page-container">
      ${tabsHtml}

      <section class="card summary-card" aria-label="毎月の固定収支サマリー">
        <div class="summary-card__balance-row">
          <span class="summary-card__label">毎月の固定収支（有効 ${enabledRules.length}件）</span>
          <span class="summary-card__balance ${monthlyBalance < 0 ? 'is-negative' : ''} tabular-nums">
            ${formatCurrency(monthlyBalance)}
          </span>
        </div>
        <div class="summary-card__split">
          <div class="summary-card__col">
            <span class="summary-card__sublabel">毎月の固定収入</span>
            <span class="summary-card__val is-income tabular-nums">${formatCurrency(monthlyIncome)}</span>
          </div>
          <div class="summary-card__divider" aria-hidden="true"></div>
          <div class="summary-card__col">
            <span class="summary-card__sublabel">毎月の固定支出</span>
            <span class="summary-card__val is-expense tabular-nums">${formatCurrency(monthlyExpense)}</span>
          </div>
        </div>
      </section>

      ${
        pendingCount > 0
          ? `
            <button type="button" class="btn btn--secondary btn--full rec-apply-btn" id="rec-apply-month-btn">
              ${renderUiIcon('repeat', 'btn__svg')}
              <span>${today.month}月分の未反映（${pendingCount}件）を今すぐまとめて登録</span>
            </button>
          `
          : ''
      }

      ${listHtml}

      <p class="settings-help settings-help--page">
        指定日を迎えた起動時に自動で1回だけ明細へ登録されます（「毎月末日」指定時は28〜31日へ自動調整）。行の左スワイプで編集・削除ができ、右のスイッチで一時停止できます。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-rec-manage-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-rec-manage-tab');
      if (next !== state.recurringManageTab) {
        closeOpenSwipeRow({ immediate: true });
        abortCategoryReorder();
        state.recurringManageTab = next;
        renderRecurringView();
      }
    });
  });

  const emptyAddBtn = document.getElementById('empty-add-rec-btn');
  if (emptyAddBtn) {
    emptyAddBtn.addEventListener('click', () => openRecurringSheet(null));
  }

  const applyMonthBtn = document.getElementById('rec-apply-month-btn');
  if (applyMonthBtn) {
    applyMonthBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: `${today.month}月分を一括登録`,
        message: `${today.year}年${today.month}月分の未反映の固定費（${pendingCount}件）を、指定日を待たずに今すぐ明細へ登録しますか？`,
        confirmLabel: '登録する',
      });
      if (!confirmed) return;
      const count = await processDueRecurringRules({
        showNotification: false,
        forceMonth: today.yearMonth,
      });
      if (count > 0) {
        showToast(`${today.month}月分の固定費 ${count}件を登録しました`, 'success');
      } else {
        showToast('未反映の固定費はありませんでした', 'info');
      }
      renderRecurringView();
    });
  }

  dom.main.querySelectorAll('[data-rec-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rule = state.recurringRules.find(
        (r) => r.id === btn.getAttribute('data-rec-edit')
      );
      if (rule) openRecurringSheet(rule);
    });
  });

  dom.main.querySelectorAll('[data-rec-toggle]').forEach((input) => {
    input.addEventListener('change', () => {
      const id = input.getAttribute('data-rec-toggle');
      handleToggleRecurringEnabled(id, input.checked);
    });
  });
}

async function handleToggleRecurringEnabled(ruleId, enabled) {
  const target = state.allRecurringRules.find((r) => r.id === ruleId);
  if (!target) return;

  const snapshot = state.allRecurringRules;
  const scrollY = window.scrollY;
  const updated = { ...target, enabled: Boolean(enabled), updatedAt: Date.now() };
  state.allRecurringRules = state.allRecurringRules.map((r) =>
    r.id === ruleId ? updated : r
  );
  syncDerivedLists();
  renderRecurringView();
  window.scrollTo(0, scrollY);
  showToast(
    enabled ? '固定費の自動登録を有効にしました' : '固定費の自動登録を一時停止しました',
    'info',
    1800
  );

  try {
    await putRecurringRule(updated);
    if (enabled) {
      await processDueRecurringRules({ showNotification: true });
    }
  } catch (err) {
    console.error(err);
    state.allRecurringRules = snapshot;
    syncDerivedLists();
    renderRecurringView();
    window.scrollTo(0, scrollY);
    showToast('設定の更新に失敗しました。', 'error');
  }
}

export async function handleSwipeDeleteRecurringRule(ruleId) {
  const target = state.allRecurringRules.find((r) => r.id === ruleId);
  if (!target) return;

  const snapshot = state.allRecurringRules;
  const scrollY = window.scrollY;
  state.allRecurringRules = state.allRecurringRules.filter((r) => r.id !== ruleId);
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);

  showToast('固定費ルールを削除しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoDeleteRecurringRule(target),
  });

  try {
    await removeRecurringRule(ruleId);
  } catch (err) {
    console.error(err);
    state.allRecurringRules = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('固定費の削除に失敗しました。', 'error');
  }
}

async function handleUndoDeleteRecurringRule(ruleRecord) {
  const scrollY = window.scrollY;
  const snapshot = state.allRecurringRules;
  if (!state.allRecurringRules.some((r) => r.id === ruleRecord.id)) {
    state.allRecurringRules = [ruleRecord, ...state.allRecurringRules];
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  }
  showToast('固定費ルールを元に戻しました', 'success', 2000);

  try {
    await putRecurringRule(ruleRecord);
  } catch (err) {
    console.error(err);
    state.allRecurringRules = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('元に戻せませんでした。', 'error');
  }
}
