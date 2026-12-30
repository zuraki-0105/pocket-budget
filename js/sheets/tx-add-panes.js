/**
 * 収支追加シートの各タブ（入力／定型／履歴）描画処理
 */

import { SYSTEM_CATEGORY_IDS } from '../db.js';
import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import {
  MAX_MEMO_LENGTH,
  MAX_TRANSACTION_NAME_LENGTH,
  escapeHtml,
  formatCurrency,
  formatTransactionDisplayTitle,
  hasAmountValue,
  hexToRgba,
  renderTransactionTitleHtml,
  validateMemo,
  validateTransactionName,
} from '../utils.js';
import { closeBottomSheet } from '../core/bottom-sheet.js';
import {
  HISTORY_PAGE_SIZE,
  HISTORY_SORT_BY_KEY,
  HISTORY_SORT_DIR_KEY,
} from '../core/constants.js';
import { navigateTo } from '../core/router.js';
import {
  dom,
  getCategoryMap,
  getSortedTemplates,
  saveStringPref,
  state,
} from '../core/state.js';
import { focusWithoutScroll, renderClearableInputHtml } from '../core/ui-feedback.js';
import {
  openTemplateFormInSheet,
  syncAddSheetFooter,
  syncAddSheetSaveButtonState,
} from './tx-add-sheet.js';
import {
  bindAmountFieldWithCalc,
  bindCategoryPickerSection,
  bindInlineTxEditor,
  bindTagPickerField,
  closeAmountKeypadPopup,
  getDisplayCategoriesForPicker,
  renderAmountFieldWithCalcHtml,
  renderCategoryPickerSectionHtml,
  renderInlineTxEditorHtml,
  renderTagPickerFieldHtml,
  revokeDraftReceiptUrls,
} from './tx-form-helpers.js';
import { bindTemplateSortControls, renderTemplateSortControlsHtml } from '../views/recurring.js';

/* --- 各タブペインの描画（manual / templates / history） --- */
export function renderAddSheetPane(tabKey, { preserveScroll = false, resetScroll = false } = {}) {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
  const paneEl = dom.sheetContent.querySelector(`[data-pager-pane="${tabKey}"]`);
  if (!paneEl) return;

  const prevScrollTop = preserveScroll ? paneEl.scrollTop : 0;
  const catMap = getCategoryMap();

  if (tabKey === 'manual') {
    paneEl.innerHTML = renderInlineTxEditorHtml(sheet.manualForm, 'manual');
    bindInlineTxEditor(paneEl, sheet.manualForm, 'manual', () => {
      renderAddSheetPane('manual', { preserveScroll: true });
      syncAddSheetFooter();
    });
  } else if (tabKey === 'templates') {
    if (sheet.templateMode === 'create' || sheet.templateMode === 'edit') {
      const tf = sheet.templateForm;
      const nv = validateTransactionName(tf.name);
      const mv = validateMemo(tf.memo);

      paneEl.innerHTML = `
        <div class="sheet-form sheet-form--pane">
          <div class="pane-sub-bar">
            <button type="button" class="pane-back-btn" id="tpl-form-back-btn">
              ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
              <span>定型一覧へ</span>
            </button>
            <span class="badge-pill">${tf.isEdit ? '定型を編集' : '定型を新規登録'}</span>
          </div>

          <div class="segmented segmented--full" role="tablist" aria-label="定型の収支種別">
            <button
              type="button"
              role="tab"
              aria-selected="${tf.type === 'expense'}"
              class="segmented__btn segmented__btn--expense ${tf.type === 'expense' ? 'is-active' : ''}"
              data-tpl-type="expense"
            >${renderCategoryIcon('expense', 'segmented__icon')}<span>支出</span></button>
            <button
              type="button"
              role="tab"
              aria-selected="${tf.type === 'income'}"
              class="segmented__btn segmented__btn--income ${tf.type === 'income' ? 'is-active' : ''}"
              data-tpl-type="income"
            >${renderCategoryIcon('income', 'segmented__icon')}<span>収入</span></button>
          </div>

          ${renderAmountFieldWithCalcHtml({
            key: 'tplform',
            type: tf.type,
            amountRaw: tf.amountRaw,
            calcOpen: Boolean(tf.calcOpen),
            showInitialError: Boolean(tf.amountRaw),
            allowEmpty: true,
          })}

          ${renderCategoryPickerSectionHtml({
            key: 'tplform',
            type: tf.type,
            selectedCategoryId: tf.categoryId,
            attrName: 'data-tpl-cat',
            preserveSelected: tf.isEdit,
          })}

          <div class="field-group">
            <div class="field-label-row">
              <label class="field-label" for="tpl-name-input">名前</label>
              <span id="tpl-name-count" class="char-count tabular-nums">${tf.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
            </div>
            ${renderClearableInputHtml(
              'tpl-name-input',
              `<input
                type="text"
                id="tpl-name-input"
                class="text-input"
                maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
                placeholder="例：家賃、定期代、くら寿司など"
                value="${escapeHtml(tf.name)}"
              >`,
              Boolean(tf.name)
            )}
            <p id="tpl-name-error" class="field-error">${escapeHtml(nv.error)}</p>
          </div>

          <div class="field-group">
            <div class="field-label-row">
              <label class="field-label" for="tpl-memo-input">メモ</label>
              <span id="tpl-memo-count" class="char-count tabular-nums">${tf.memo.length}/${MAX_MEMO_LENGTH}</span>
            </div>
            ${renderClearableInputHtml(
              'tpl-memo-input',
              `<input
                type="text"
                id="tpl-memo-input"
                class="text-input"
                maxlength="${MAX_MEMO_LENGTH}"
                placeholder="例：家賃、定期代、毎月の給与など"
                value="${escapeHtml(tf.memo)}"
              >`,
              Boolean(tf.memo)
            )}
            <p id="tpl-memo-error" class="field-error">${escapeHtml(mv.error)}</p>
          </div>

          ${renderTagPickerFieldHtml({
            key: 'tplform',
            flagged: tf.flagged,
            fixedCost: tf.fixedCost,
          })}
        </div>
      `;

      document.getElementById('tpl-form-back-btn').addEventListener('click', () => {
        closeAmountKeypadPopup();
        sheet.templateMode = 'list';
        sheet.templateForm = null;
        renderAddSheetPane('templates', { resetScroll: true });
        syncAddSheetFooter();
      });

      paneEl.querySelectorAll('[data-tpl-type]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextType = btn.getAttribute('data-tpl-type');
          if (nextType === tf.type) return;
          tf.type = nextType;
          const nextCats = getDisplayCategoriesForPicker(nextType);
          tf.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
          renderAddSheetPane('templates', { preserveScroll: true });
          syncAddSheetFooter();
        });
      });

      bindAmountFieldWithCalc(paneEl, {
        key: 'tplform',
        getValue: () => tf.amountRaw,
        setValue: (val) => {
          tf.amountRaw = val;
        },
        getCalcOpen: () => Boolean(tf.calcOpen),
        setCalcOpen: (open) => {
          tf.calcOpen = open;
        },
        onChange: () => syncAddSheetSaveButtonState(),
        allowEmpty: true,
      });

      bindCategoryPickerSection(paneEl, {
        key: 'tplform',
        type: tf.type,
        attrName: 'data-tpl-cat',
        preserveSelected: tf.isEdit,
        getSelectedId: () => tf.categoryId,
        onSelectId: (nextCatId) => {
          tf.categoryId = nextCatId;
          syncAddSheetSaveButtonState();
        },
        onRerender: () => {
          renderAddSheetPane('templates', { preserveScroll: true });
          syncAddSheetFooter();
        },
      });

      const nameInput = document.getElementById('tpl-name-input');
      const nameCount = document.getElementById('tpl-name-count');
      const nameErrEl = document.getElementById('tpl-name-error');
      const memoInput = document.getElementById('tpl-memo-input');
      const memoCount = document.getElementById('tpl-memo-count');
      const memoErrEl = document.getElementById('tpl-memo-error');

      nameInput.addEventListener('input', () => {
        tf.name = nameInput.value;
        nameCount.textContent = `${tf.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
        const v = validateTransactionName(tf.name);
        nameErrEl.textContent = v.error;
        syncAddSheetSaveButtonState();
      });

      memoInput.addEventListener('input', () => {
        tf.memo = memoInput.value;
        memoCount.textContent = `${tf.memo.length}/${MAX_MEMO_LENGTH}`;
        const v = validateMemo(tf.memo);
        memoErrEl.textContent = v.error;
        syncAddSheetSaveButtonState();
      });

      bindTagPickerField(paneEl, {
        key: 'tplform',
        getFlagged: () => Boolean(tf.flagged),
        setFlagged: (v) => {
          tf.flagged = v;
        },
        getFixedCost: () => Boolean(tf.fixedCost),
        setFixedCost: (v) => {
          tf.fixedCost = v;
        },
      });
    } else if (sheet.templateMode === 'pick' && sheet.templatePick) {
      const bannerHtml = `
        <div class="pane-sub-bar">
          <button type="button" class="pane-back-btn" id="tpl-pick-back-btn">
            ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
            <span>定型一覧へ</span>
          </button>
          <span class="badge-pill badge-pill--muted">定型から入力中</span>
        </div>
      `;
      paneEl.innerHTML = renderInlineTxEditorHtml(sheet.templatePick, 'template', bannerHtml);
      document.getElementById('tpl-pick-back-btn').addEventListener('click', () => {
        closeAmountKeypadPopup();
        revokeDraftReceiptUrls(sheet.templatePick);
        sheet.templateMode = 'list';
        sheet.templatePick = null;
        renderAddSheetPane('templates', { resetScroll: true });
        syncAddSheetFooter();
      });
      bindInlineTxEditor(paneEl, sheet.templatePick, 'template', () => {
        renderAddSheetPane('templates', { preserveScroll: true });
        syncAddSheetFooter();
      });
    } else {
      const sortedTpls = getSortedTemplates();
      const listHtml = sortedTpls.length
        ? `
          <div class="sheet-tpl-sort-bar">
            ${renderTemplateSortControlsHtml()}
          </div>
          <div
            class="card card--list sheet-picker-list reorderable-list"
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
                const hasAmt = hasAmountValue(tpl.amount);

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
                        tabindex="-1"
                        aria-label="定型を編集"
                      >
                        ${renderUiIcon('edit', 'swipe-row__icon')}
                        <span class="swipe-row__label">編集</span>
                      </button>
                      <button
                        type="button"
                        class="swipe-row__btn swipe-row__btn--trash"
                        data-swipe-action="primary"
                        tabindex="-1"
                        aria-label="ゴミ箱へ移動"
                      >
                        ${renderUiIcon('trash', 'swipe-row__icon')}
                        <span class="swipe-row__label">ゴミ箱</span>
                      </button>
                    </div>
                    <div class="swipe-row__content">
                      <div class="tpl-manage-row tpl-manage-row--sheet">
                        <button
                          type="button"
                          class="tpl-manage-row__main sheet-pick-row"
                          data-pick-template="${escapeHtml(tpl.id)}"
                        >
                          <span
                            class="cat-badge"
                            style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                          >
                            ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                          </span>
                          <span class="tx-row__body">
                            <span class="tx-row__title-row">
                              <span class="tx-row__cat">${renderTransactionTitleHtml(catName, tpl.name, color)}</span>
                              ${
                                tpl.flagged
                                  ? `<span class="tx-flag-badge" aria-label="フラグ付き">${renderUiIcon('flagFilled', 'tx-flag-badge__svg')}</span>`
                                  : ''
                              }
                              ${
                                tpl.fixedCost
                                  ? `<span class="tx-fixed-badge" aria-label="固定費">${renderUiIcon('repeat', 'tx-fixed-badge__svg')}</span>`
                                  : ''
                              }
                            </span>
                            ${
                              tpl.memo
                                ? `<span class="tx-row__memo">${escapeHtml(tpl.memo)}</span>`
                                : ''
                            }
                          </span>
                          ${
                            hasAmt
                              ? `<span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tpl.amount)}</span>`
                              : ''
                          }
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
          <div class="card empty-state-card sheet-empty-card">
            <p class="empty-state-card__text">
              よく使う収支を定型として登録できます。<br>タップするとタブ移動せずその場で金額やカテゴリを調整して保存できます。
            </p>
            <button type="button" class="btn btn--primary empty-state-card__btn" id="empty-create-tpl-btn">
              ＋ 定型を新規登録
            </button>
          </div>
        `;

      paneEl.innerHTML = `
        <div class="sheet-tab-panel">
          <div class="sheet-tab-toolbar">
            <span class="sheet-tab-toolbar__title">登録済みの定型（${state.templates.length}件）</span>
            <div class="sheet-tab-toolbar__btns">
              <button type="button" class="sheet-mini-btn" id="open-recurring-from-sheet-btn">
                ${renderUiIcon('repeat', 'sheet-mini-btn__svg')}
                <span>固定費・管理</span>
              </button>
              <button type="button" class="sheet-mini-btn sheet-mini-btn--primary" id="open-template-create-btn">
                ${renderUiIcon('plus', 'sheet-mini-btn__svg')}
                <span>新規登録</span>
              </button>
            </div>
          </div>
          ${listHtml}
        </div>
      `;

      bindTemplateSortControls(paneEl, () => {
        renderAddSheetPane('templates', { resetScroll: true });
      });

      const openRecBtn = paneEl.querySelector('#open-recurring-from-sheet-btn');
      if (openRecBtn) {
        openRecBtn.addEventListener('click', () => {
          closeBottomSheet({ immediate: true });
          state.recurringManageTab = 'recurring';
          navigateTo('#/settings/recurring');
        });
      }
      const createBtn = paneEl.querySelector('#open-template-create-btn');
      if (createBtn) createBtn.addEventListener('click', () => openTemplateFormInSheet(null));
      const emptyCreateBtn = paneEl.querySelector('#empty-create-tpl-btn');
      if (emptyCreateBtn) emptyCreateBtn.addEventListener('click', () => openTemplateFormInSheet(null));

      const tplListEl = paneEl.querySelector('.sheet-picker-list');
      if (tplListEl) {
        tplListEl.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-pick-template]');
          if (!btn) return;
          const id = btn.getAttribute('data-pick-template');
          const tpl = state.templates.find((t) => t.id === id);
          if (!tpl) return;
          const validCat = state.categories.find(
            (c) => c.id === tpl.categoryId && c.type === tpl.type
          );
          // タブは遷移せず、定型タブ内でそのまま編集可能な入力フォームへ切替
          const hasAmt = hasAmountValue(tpl.amount);
          sheet.templateMode = 'pick';
          sheet.flagged = Boolean(tpl.flagged);
          sheet.fixedCost = Boolean(tpl.fixedCost);
          sheet.templatePick = {
            sourceId: tpl.id,
            type: tpl.type,
            amountRaw: hasAmt ? String(tpl.amount) : '',
            calcOpen: !hasAmt,
            categoryId: validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tpl.type],
            name: tpl.name || '',
            memo: tpl.memo || '',
            receiptIds: [],
            pendingReceipts: [],
            removedReceiptIds: [],
            loadedReceiptMap: new Map(),
          };
          renderAddSheetPane('templates', { resetScroll: true });
          syncAddSheetFooter();
          if (!hasAmt) {
            requestAnimationFrame(() => {
              const amountEl = document.getElementById('tx-amount-input-template');
              focusWithoutScroll(amountEl);
            });
          }
        });
      }
    }
  } else {
    // 履歴タブ（history）
    if (sheet.historyPick) {
      const bannerHtml = `
        <div class="pane-sub-bar">
          <button type="button" class="pane-back-btn" id="hist-pick-back-btn">
            ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
            <span>履歴一覧へ</span>
          </button>
          <span class="badge-pill badge-pill--muted tabular-nums">履歴から入力中（元: ${escapeHtml(sheet.historyPick.displayDate)}）</span>
        </div>
      `;
      paneEl.innerHTML = renderInlineTxEditorHtml(sheet.historyPick, 'history', bannerHtml);
      document.getElementById('hist-pick-back-btn').addEventListener('click', () => {
        closeAmountKeypadPopup();
        revokeDraftReceiptUrls(sheet.historyPick);
        sheet.historyPick = null;
        renderAddSheetPane('history', { resetScroll: true });
        syncAddSheetFooter();
      });
      bindInlineTxEditor(paneEl, sheet.historyPick, 'history', () => {
        renderAddSheetPane('history', { preserveScroll: true });
        syncAddSheetFooter();
      });
    } else {
      const fy = sheet.targetFiscalYear;
      const sortBy = state.historySortBy === 'created' ? 'created' : 'date';
      const dir = state.historySortDir === 'asc' ? 'asc' : 'desc';
      const historyItems = state.transactions
        .filter((tx) => !tx.historyDeletedAt && (sortBy === 'created' || tx.fiscalYear === fy))
        .sort((a, b) => {
          if (sortBy === 'created') {
            return dir === 'desc'
              ? (b.createdAt || 0) - (a.createdAt || 0)
              : (a.createdAt || 0) - (b.createdAt || 0);
          }
          const cmp =
            dir === 'desc'
              ? b.date.localeCompare(a.date)
              : a.date.localeCompare(b.date);
          if (cmp !== 0) return cmp;
          return dir === 'desc'
            ? (b.createdAt || 0) - (a.createdAt || 0)
            : (a.createdAt || 0) - (b.createdAt || 0);
        });

      const limit = Math.max(HISTORY_PAGE_SIZE, Number(sheet.historyLimit) || HISTORY_PAGE_SIZE);
      const visibleHistoryItems = historyItems.slice(0, limit);
      const remainingCount = Math.max(0, historyItems.length - visibleHistoryItems.length);

      const listHtml = historyItems.length
        ? `
          <div class="card card--list sheet-picker-list">
            ${visibleHistoryItems
              .map((tx) => {
                const cat =
                  catMap.get(tx.categoryId) ||
                  catMap.get(SYSTEM_CATEGORY_IDS[tx.type]);
                const color = cat ? cat.color : '#64748B';
                const iconId = cat ? cat.iconId : 'tag';
                const catName = cat ? cat.name : '未分類';
                const displayTitle = formatTransactionDisplayTitle(catName, tx.name);
                const amountClass = tx.type === 'income' ? 'is-income' : 'is-expense';
                const amountPrefix = tx.type === 'income' ? '+' : '-';
                const displayDate = tx.date.replace(/-/g, '/');
                let subLine = tx.memo || '';
                if (sortBy === 'created' && tx.createdAt) {
                  const savedAt = new Date(tx.createdAt);
                  if (!Number.isNaN(savedAt.getTime())) {
                    const savedLabel = `記録 ${savedAt.getMonth() + 1}/${savedAt.getDate()} ${String(savedAt.getHours()).padStart(2, '0')}:${String(savedAt.getMinutes()).padStart(2, '0')}`;
                    subLine = subLine ? `${savedLabel}・${subLine}` : savedLabel;
                  }
                }

                return `
                  <div
                    class="swipe-row"
                    data-swipe-scope="history"
                    data-swipe-id="${escapeHtml(tx.id)}"
                  >
                    <div class="swipe-row__actions" aria-hidden="true">
                      <button
                        type="button"
                        class="swipe-row__btn swipe-row__btn--template"
                        data-swipe-action="secondary"
                        tabindex="-1"
                        aria-label="定型に登録"
                      >
                        ${renderUiIcon('bookmarkPlus', 'swipe-row__icon')}
                        <span class="swipe-row__label">定型登録</span>
                      </button>
                      <button
                        type="button"
                        class="swipe-row__btn swipe-row__btn--trash"
                        data-swipe-action="primary"
                        tabindex="-1"
                        aria-label="履歴から削除"
                      >
                        ${renderUiIcon('trash', 'swipe-row__icon')}
                        <span class="swipe-row__label">ゴミ箱</span>
                      </button>
                    </div>
                    <div class="swipe-row__content">
                      <button
                        type="button"
                        class="tx-row sheet-pick-row"
                        data-pick-history="${escapeHtml(tx.id)}"
                      >
                        <span
                          class="cat-badge"
                          style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                        >
                          ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                        </span>
                        <span class="tx-row__body">
                          <span class="tx-row__title-row">
                            <span class="tx-row__cat">${renderTransactionTitleHtml(catName, tx.name, color)}</span>
                            <span class="history-date-tag tabular-nums">${escapeHtml(displayDate)}</span>
                          </span>
                          ${
                            subLine
                              ? `<span class="tx-row__memo">${escapeHtml(subLine)}</span>`
                              : ''
                          }
                        </span>
                        <span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tx.amount)}</span>
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
          ${
            remainingCount > 0
              ? `
                <button type="button" class="btn btn--secondary btn--full list-load-more-btn" id="history-load-more-btn">
                  さらに表示（残り ${remainingCount.toLocaleString('ja-JP')}件）
                </button>
              `
              : ''
          }
        `
        : `
          <div class="card empty-state-card sheet-empty-card">
            <p class="empty-state-card__text">${
              sortBy === 'created'
                ? '記録された履歴はまだありません。'
                : `${fy}年度の履歴はまだありません。`
            }</p>
          </div>
        `;

      const histDirLabel =
        sortBy === 'created'
          ? dir === 'desc'
            ? '記録順：新しい順（降順）'
            : '記録順：古い順（昇順）'
          : dir === 'desc'
            ? '日付順：新しい順（降順）'
            : '日付順：古い順（昇順）';

      paneEl.innerHTML = `
        <div class="sheet-tab-panel">
          <div class="sheet-tab-toolbar">
            <span class="sheet-tab-toolbar__title">${
              sortBy === 'created'
                ? `記録順の履歴（${historyItems.length}件）`
                : `${fy}年度の履歴（${historyItems.length}件）`
            }</span>
            <div class="tx-sort-controls" aria-label="履歴の並び替え">
              <div class="segmented segmented--xs" role="tablist" aria-label="履歴の並び替え基準">
                <button
                  type="button"
                  role="tab"
                  aria-selected="${sortBy === 'date'}"
                  class="segmented__btn ${sortBy === 'date' ? 'is-active' : ''}"
                  data-hist-sort="date"
                >日付</button>
                <button
                  type="button"
                  role="tab"
                  aria-selected="${sortBy === 'created'}"
                  class="segmented__btn ${sortBy === 'created' ? 'is-active' : ''}"
                  data-hist-sort="created"
                >記録</button>
              </div>
              <button
                type="button"
                class="sort-dir-btn"
                id="history-sort-dir-btn"
                aria-label="${escapeHtml(histDirLabel)}（タップで昇順・降順を切替）"
                title="${escapeHtml(histDirLabel)}"
              >
                ${renderUiIcon(dir === 'desc' ? 'arrowDown' : 'arrowUp', 'sort-dir-btn__svg')}
              </button>
            </div>
          </div>
          ${listHtml}
        </div>
      `;

      paneEl.querySelectorAll('[data-hist-sort]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextSort = btn.getAttribute('data-hist-sort');
          if (nextSort === state.historySortBy) {
            state.historySortDir = state.historySortDir === 'desc' ? 'asc' : 'desc';
          } else {
            state.historySortBy = nextSort;
            state.historySortDir = 'desc';
          }
          sheet.historyLimit = HISTORY_PAGE_SIZE;
          saveStringPref(HISTORY_SORT_BY_KEY, state.historySortBy);
          saveStringPref(HISTORY_SORT_DIR_KEY, state.historySortDir);
          renderAddSheetPane('history', { resetScroll: true });
        });
      });

      const sortBtn = paneEl.querySelector('#history-sort-dir-btn');
      if (sortBtn) {
        sortBtn.addEventListener('click', () => {
          state.historySortDir = state.historySortDir === 'desc' ? 'asc' : 'desc';
          sheet.historyLimit = HISTORY_PAGE_SIZE;
          saveStringPref(HISTORY_SORT_DIR_KEY, state.historySortDir);
          renderAddSheetPane('history', { resetScroll: true });
        });
      }

      const loadMoreBtn = paneEl.querySelector('#history-load-more-btn');
      if (loadMoreBtn) {
        loadMoreBtn.addEventListener('click', () => {
          sheet.historyLimit =
            (Number(sheet.historyLimit) || HISTORY_PAGE_SIZE) + HISTORY_PAGE_SIZE;
          renderAddSheetPane('history', { preserveScroll: true });
        });
      }

      const histListEl = paneEl.querySelector('.sheet-picker-list');
      if (histListEl) {
        histListEl.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-pick-history]');
          if (!btn) return;
          const id = btn.getAttribute('data-pick-history');
          const tx = state.transactions.find((t) => t.id === id);
          if (!tx) return;
          const validCat = state.categories.find(
            (c) => c.id === tx.categoryId && c.type === tx.type
          );
          // タブは遷移せず、履歴タブ内でそのまま編集可能フォームへ（日付は引き継がない）
          sheet.historyPick = {
            sourceId: tx.id,
            displayDate: tx.date.replace(/-/g, '/'),
            type: tx.type,
            amountRaw: String(tx.amount),
            calcOpen: false,
            categoryId: validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tx.type],
            name: tx.name || '',
            memo: tx.memo || '',
            saveAsTemplate: false,
            receiptIds: [],
            pendingReceipts: [],
            removedReceiptIds: [],
            loadedReceiptMap: new Map(),
          };
          renderAddSheetPane('history', { resetScroll: true });
          syncAddSheetFooter();
        });
      }
    }
  }

  if (resetScroll) paneEl.scrollTop = 0;
  else if (preserveScroll) paneEl.scrollTop = prevScrollTop;
}
