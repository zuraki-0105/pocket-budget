/**
 * 既存明細の編集シートおよび明細保存・削除処理
 */

import {
  SYSTEM_CATEGORY_IDS,
  isQuotaExceededError,
  moveTransactionToTrash,
  putTemplate,
  putTransaction,
} from '../db.js';
import { renderUiIcon } from '../icons.js';
import {
  MAX_MEMO_LENGTH,
  MAX_TRANSACTION_NAME_LENGTH,
  escapeHtml,
  generateId,
  getFiscalYear,
  parseDateString,
  shiftDateString,
  validateAmount,
  validateMemo,
  validateTransactionName,
} from '../utils.js';
import { closeBottomSheet } from '../core/bottom-sheet.js';
import { UNDO_TOAST_DURATION_MS } from '../core/constants.js';
import { renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getNextTemplateTopOrder,
  state,
  syncDerivedLists,
} from '../core/state.js';
import { handleUndoTrashTransaction } from '../core/swipe-row.js';
import {
  renderClearableInputHtml,
  showConfirmDialog,
  showQuotaErrorToast,
  showToast,
} from '../core/ui-feedback.js';
import { renderTransactionSheetContent } from './tx-add-sheet.js';
import {
  bindAmountFieldWithCalc,
  bindCategoryPickerSection,
  getDisplayCategoriesForPicker,
  renderAmountFieldWithCalcHtml,
  renderCategoryPickerSectionHtml,
} from './tx-form-helpers.js';

/* --- 4. 既存明細の編集シート --- */
export function renderEditTransactionSheet(sheet) {
  const { form } = sheet;
  const amountValidation = validateAmount(form.amountRaw);
  const nameValidation = validateTransactionName(form.name);
  const memoValidation = validateMemo(form.memo);
  const dateParsed = parseDateString(form.date);
  const canSave =
    amountValidation.valid &&
    nameValidation.valid &&
    memoValidation.valid &&
    Boolean(dateParsed);

  let differentMonthHint = '';
  if (dateParsed && state.route?.view === 'month') {
    const targetYM = form.date.slice(0, 7);
    if (targetYM !== state.route.yearMonth) {
      differentMonthHint = `<p class="field-hint">${dateParsed.year}年${dateParsed.month}月として保存されます</p>`;
    }
  }

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">記録を編集</h2>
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

      <!-- 金額入力（簡易電卓付き） -->
      ${renderAmountFieldWithCalcHtml({
        key: 'edit',
        type: form.type,
        amountRaw: form.amountRaw,
        calcOpen: Boolean(form.calcOpen),
        showInitialError: Boolean(form.amountRaw),
      })}

      <!-- カテゴリグリッド（お気に入り優先／絞り込み付き） -->
      ${renderCategoryPickerSectionHtml({
        key: 'edit',
        type: form.type,
        selectedCategoryId: form.categoryId,
        attrName: 'data-tx-cat',
        preserveSelected: true,
      })}

      <!-- 名前 & 日付 & メモ -->
      <div class="sheet-row-fields">
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tx-name-input">名前（任意）</label>
            <span id="tx-name-count" class="char-count tabular-nums">${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tx-name-input',
            `<input
              type="text"
              id="tx-name-input"
              class="text-input"
              maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
              placeholder="例：くら寿司、定期代など"
              value="${escapeHtml(form.name)}"
            >`,
            Boolean(form.name)
          )}
          <p id="tx-name-error" class="field-error">${escapeHtml(nameValidation.error)}</p>
        </div>
        <div class="field-group">
          <label class="field-label" for="tx-date-input">日付</label>
          <div class="date-stepper date-stepper--lg">
            <button
              type="button"
              class="date-stepper__btn"
              id="tx-edit-date-prev-btn"
              data-edit-date-step="-1"
              aria-label="前の日"
              title="前の日"
            >${renderUiIcon('chevronLeft', 'date-stepper__svg')}</button>
            <input
              type="date"
              id="tx-date-input"
              class="date-stepper__input tabular-nums"
              value="${escapeHtml(form.date)}"
              required
            >
            <button
              type="button"
              class="date-stepper__btn"
              id="tx-edit-date-next-btn"
              data-edit-date-step="1"
              aria-label="次の日"
              title="次の日"
            >${renderUiIcon('chevronRight', 'date-stepper__svg')}</button>
          </div>
          <p id="tx-edit-date-hint" class="${!dateParsed ? 'field-error' : 'field-hint'}" ${!dateParsed || differentMonthHint ? '' : 'hidden'}>${
            !dateParsed
              ? '有効な日付を選択してください'
              : differentMonthHint
                ? `${dateParsed.year}年${dateParsed.month}月として保存されます`
                : ''
          }</p>
        </div>
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tx-memo-input">メモ（任意）</label>
            <span id="tx-memo-count" class="char-count tabular-nums">${form.memo.length}/${MAX_MEMO_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tx-memo-input',
            `<input
              type="text"
              id="tx-memo-input"
              class="text-input"
              maxlength="${MAX_MEMO_LENGTH}"
              placeholder="例：ランチ、スーパーなど"
              value="${escapeHtml(form.memo)}"
            >`,
            Boolean(form.memo)
          )}
          <p id="tx-memo-error" class="field-error">${escapeHtml(memoValidation.error)}</p>
        </div>
      </div>

      <!-- フラグ設定 -->
      <button
        type="button"
        class="flag-toggle-row ${form.flagged ? 'is-active' : ''}"
        id="tx-flag-toggle-btn"
        aria-pressed="${form.flagged}"
      >
        <span class="flag-toggle-row__icon">
          ${renderUiIcon(form.flagged ? 'flagFilled' : 'flag', 'flag-toggle-row__svg')}
        </span>
        <span class="flag-toggle-row__label">フラグを付ける</span>
        <span class="flag-toggle-row__state">${form.flagged ? 'ON' : 'OFF'}</span>
      </button>

      <!-- 固定費マーク設定 -->
      <button
        type="button"
        class="fixed-toggle-row ${form.fixedCost ? 'is-active' : ''}"
        id="tx-fixed-toggle-btn"
        aria-pressed="${Boolean(form.fixedCost)}"
      >
        <span class="fixed-toggle-row__icon">
          ${renderUiIcon('repeat', 'fixed-toggle-row__svg')}
        </span>
        <span class="fixed-toggle-row__label">固定費マークを付ける</span>
        <span class="fixed-toggle-row__state">${form.fixedCost ? 'ON' : 'OFF'}</span>
      </button>

      <!-- 定型にも追加 -->
      <button
        type="button"
        class="template-toggle-row ${form.saveAsTemplate ? 'is-active' : ''}"
        id="tx-edit-save-tpl-btn"
        aria-pressed="${Boolean(form.saveAsTemplate)}"
      >
        <span class="template-toggle-row__icon">
          ${renderUiIcon('bookmarkPlus', 'template-toggle-row__svg')}
        </span>
        <span class="template-toggle-row__label">この内容を定型にも追加</span>
        <span class="template-toggle-row__state">${form.saveAsTemplate ? 'ON' : 'OFF'}</span>
      </button>

      <!-- 下部アクションボタン（親指領域） -->
      <div class="sheet-footer">
        <button type="button" class="btn btn--danger-outline" id="tx-delete-btn">削除</button>
        <button type="submit" class="btn btn--primary btn--grow" id="tx-save-btn" ${canSave ? '' : 'disabled'}>
          ${form.saveAsTemplate ? '保存して定型にも追加' : '保存する'}
        </button>
      </div>
    </form>
  `;

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  dom.sheetContent.querySelectorAll('[data-tx-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-tx-type');
      if (nextType === form.type) return;
      form.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      form.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      renderTransactionSheetContent();
    });
  });

  const saveBtn = document.getElementById('tx-save-btn');

  const syncValidationState = () => {
    const av = validateAmount(form.amountRaw);
    const nv = validateTransactionName(form.name);
    const mv = validateMemo(form.memo);
    const dp = parseDateString(form.date);
    const nameErrEl = document.getElementById('tx-name-error');
    if (nameErrEl) nameErrEl.textContent = nv.error;
    const memoErrEl = document.getElementById('tx-memo-error');
    if (memoErrEl) memoErrEl.textContent = mv.error;
    saveBtn.disabled = !(av.valid && nv.valid && mv.valid && Boolean(dp));
  };

  bindAmountFieldWithCalc(dom.sheetContent, {
    key: 'edit',
    getValue: () => form.amountRaw,
    setValue: (val) => {
      form.amountRaw = val;
    },
    getCalcOpen: () => Boolean(form.calcOpen),
    setCalcOpen: (open) => {
      form.calcOpen = open;
    },
    onChange: syncValidationState,
  });

  bindCategoryPickerSection(dom.sheetContent, {
    key: 'edit',
    type: form.type,
    attrName: 'data-tx-cat',
    preserveSelected: true,
    getSelectedId: () => form.categoryId,
    onSelectId: (nextCatId) => {
      form.categoryId = nextCatId;
    },
    onRerender: () => renderTransactionSheetContent(),
  });

  const nameInput = document.getElementById('tx-name-input');
  const nameCount = document.getElementById('tx-name-count');
  nameInput.addEventListener('input', () => {
    form.name = nameInput.value;
    nameCount.textContent = `${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
    syncValidationState();
  });

  const dateInput = document.getElementById('tx-date-input');
  const dateHintEl = document.getElementById('tx-edit-date-hint');
  const handleEditDateUpdate = () => {
    form.date = dateInput.value;
    const dp = parseDateString(form.date);
    if (dateHintEl) {
      if (!dp) {
        dateHintEl.hidden = false;
        dateHintEl.className = 'field-error';
        dateHintEl.textContent = '有効な日付を選択してください';
      } else if (
        state.route?.view === 'month' &&
        form.date.slice(0, 7) !== state.route.yearMonth
      ) {
        dateHintEl.hidden = false;
        dateHintEl.className = 'field-hint';
        dateHintEl.textContent = `${dp.year}年${dp.month}月として保存されます`;
      } else {
        dateHintEl.hidden = true;
        dateHintEl.textContent = '';
      }
    }
    syncValidationState();
  };
  dateInput.addEventListener('change', handleEditDateUpdate);
  dateInput.addEventListener('input', handleEditDateUpdate);
  dom.sheetContent.querySelectorAll('[data-edit-date-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = Number(btn.getAttribute('data-edit-date-step')) || 0;
      const nextDate = shiftDateString(form.date, step);
      if (!nextDate) return;
      dateInput.value = nextDate;
      handleEditDateUpdate();
    });
  });

  const memoInput = document.getElementById('tx-memo-input');
  const memoCount = document.getElementById('tx-memo-count');
  memoInput.addEventListener('input', () => {
    form.memo = memoInput.value;
    memoCount.textContent = `${form.memo.length}/${MAX_MEMO_LENGTH}`;
    syncValidationState();
  });

  const flagToggleBtn = document.getElementById('tx-flag-toggle-btn');
  flagToggleBtn.addEventListener('click', () => {
    form.flagged = !form.flagged;
    flagToggleBtn.classList.toggle('is-active', form.flagged);
    flagToggleBtn.setAttribute('aria-pressed', String(form.flagged));
    const iconEl = flagToggleBtn.querySelector('.flag-toggle-row__icon');
    if (iconEl) {
      iconEl.innerHTML = renderUiIcon(
        form.flagged ? 'flagFilled' : 'flag',
        'flag-toggle-row__svg'
      );
    }
    const stateEl = flagToggleBtn.querySelector('.flag-toggle-row__state');
    if (stateEl) stateEl.textContent = form.flagged ? 'ON' : 'OFF';
  });

  const fixedToggleBtn = document.getElementById('tx-fixed-toggle-btn');
  if (fixedToggleBtn) {
    fixedToggleBtn.addEventListener('click', () => {
      form.fixedCost = !form.fixedCost;
      fixedToggleBtn.classList.toggle('is-active', form.fixedCost);
      fixedToggleBtn.setAttribute('aria-pressed', String(form.fixedCost));
      const stateEl = fixedToggleBtn.querySelector('.fixed-toggle-row__state');
      if (stateEl) stateEl.textContent = form.fixedCost ? 'ON' : 'OFF';
    });
  }

  const editSaveTplBtn = document.getElementById('tx-edit-save-tpl-btn');
  if (editSaveTplBtn) {
    editSaveTplBtn.addEventListener('click', () => {
      form.saveAsTemplate = !form.saveAsTemplate;
      editSaveTplBtn.classList.toggle('is-active', form.saveAsTemplate);
      editSaveTplBtn.setAttribute('aria-pressed', String(form.saveAsTemplate));
      const stateEl = editSaveTplBtn.querySelector('.template-toggle-row__state');
      if (stateEl) stateEl.textContent = form.saveAsTemplate ? 'ON' : 'OFF';
      saveBtn.textContent = form.saveAsTemplate ? '保存して定型にも追加' : '保存する';
    });
  }

  const deleteBtn = document.getElementById('tx-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => handleDeleteTransaction(form.id));
  }

  document.getElementById('tx-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveTransaction(form);
  });
}

export async function handleSaveTransaction(form) {
  const av = validateAmount(form.amountRaw);
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  const parsedDate = parseDateString(form.date);
  if (!av.valid || !nv.valid || !mv.valid || !parsedDate) return;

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
    name: nv.value,
    memo: mv.value,
    createdAt: form.isEdit && form.createdAt ? form.createdAt : now,
    updatedAt: now,
  };
  if (form.flagged) {
    record.flagged = true;
  }
  if (form.fixedCost) {
    record.fixedCost = true;
  } else if (form.isEdit && form.recurringId !== undefined) {
    record.fixedCost = false;
  }
  if (form.isEdit && form.historyDeletedAt !== undefined) {
    record.historyDeletedAt = form.historyDeletedAt;
  }
  if (
    form.isEdit &&
    form.previousCategoryId !== undefined &&
    categoryId === SYSTEM_CATEGORY_IDS[form.type]
  ) {
    record.previousCategoryId = form.previousCategoryId;
  }
  if (form.isEdit && form.recurringId !== undefined) {
    record.recurringId = form.recurringId;
  }
  if (form.isEdit && form.recurringYearMonth !== undefined) {
    record.recurringYearMonth = form.recurringYearMonth;
  }

  const shouldAddTemplate = Boolean(form.saveAsTemplate);
  const templateRecord = shouldAddTemplate
    ? {
        id: generateId('tpl'),
        type: form.type,
        amount: av.value,
        categoryId,
        name: nv.value,
        memo: mv.value,
        order: getNextTemplateTopOrder(),
        createdAt: now,
        updatedAt: now,
      }
    : null;

  // 楽観的更新
  const snapshotTxs = state.allTransactions;
  const snapshotTpls = state.allTemplates;
  if (form.isEdit) {
    state.allTransactions = state.allTransactions.map((t) =>
      t.id === record.id ? record : t
    );
  } else {
    state.allTransactions = [record, ...state.allTransactions];
  }
  if (templateRecord) {
    state.allTemplates = [templateRecord, ...state.allTemplates];
  }
  syncDerivedLists();

  const viewingYM = state.route?.view === 'month' ? state.route.yearMonth : null;
  closeBottomSheet();
  renderCurrentRoute('none');

  if (viewingYM && viewingYM !== yearMonth) {
    showToast(
      templateRecord
        ? `${parsedDate.year}年${parsedDate.month}月に保存し、定型にも追加しました`
        : `${parsedDate.year}年${parsedDate.month}月に保存しました`,
      'success'
    );
  } else if (templateRecord) {
    showToast(
      form.isEdit
        ? '記録を更新し、定型にも追加しました'
        : '記録を保存し、定型にも追加しました',
      'success'
    );
  } else {
    showToast(form.isEdit ? '記録を更新しました' : '記録を保存しました', 'success');
  }

  let txSaved = false;
  try {
    await putTransaction(record);
    txSaved = true;
    if (templateRecord) {
      await putTemplate(templateRecord);
    }
  } catch (err) {
    console.error(err);
    // 失敗時はロールバック
    if (!txSaved) {
      state.allTransactions = snapshotTxs;
    }
    if (templateRecord) {
      state.allTemplates = snapshotTpls;
    }
    syncDerivedLists();
    renderCurrentRoute('none');
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else if (txSaved && templateRecord) {
      showToast('記録は保存しましたが、定型への追加に失敗しました。', 'error');
    } else {
      showToast('保存に失敗しました。もう一度お試しください。', 'error');
    }
  }
}

let deletingTxBusy = false;

async function handleDeleteTransaction(txId) {
  if (deletingTxBusy) return;
  deletingTxBusy = true;
  try {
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
    showToast('明細をゴミ箱へ移動しました', 'info', UNDO_TOAST_DURATION_MS, {
      label: '元に戻す',
      onClick: () => handleUndoTrashTransaction(txId),
    });

    try {
      await moveTransactionToTrash(txId);
    } catch (err) {
      console.error(err);
      state.allTransactions = snapshot;
      syncDerivedLists();
      renderCurrentRoute('none');
      showToast('ゴミ箱への移動に失敗しました。', 'error');
    }
  } finally {
    deletingTxBusy = false;
  }
}
