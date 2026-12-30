/**
 * 定型明細シートおよび固定費・定期収支ルール作成/編集シート
 */

import {
  SYSTEM_CATEGORY_IDS,
  isQuotaExceededError,
  putRecurringRule,
} from '../db.js';
import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import {
  MAX_MEMO_LENGTH,
  MAX_TRANSACTION_NAME_LENGTH,
  escapeHtml,
  generateId,
  getNextYearMonth,
  getTodayParts,
  hasAmountValue,
  isRecurringRuleFixedCost,
  resolveRecurringDateInMonth,
  validateAmount,
  validateMemo,
  validateTransactionName,
} from '../utils.js';
import { closeBottomSheet, openBottomSheet } from '../core/bottom-sheet.js';
import { processDueRecurringRules } from '../core/recurring-engine.js';
import { renderCurrentRoute } from '../core/router.js';
import { dom, getCustomTagConfig, state, syncDerivedLists } from '../core/state.js';
import { closeOpenSwipeRow, handleSwipeDeleteTemplate } from '../core/swipe-row.js';
import {
  focusWithoutScroll,
  renderClearableInputHtml,
  showChoiceDialog,
  showConfirmDialog,
  showQuotaErrorToast,
  showToast,
} from '../core/ui-feedback.js';
import { handleSaveTemplate } from './tx-add-sheet.js';
import {
  bindAmountFieldWithCalc,
  bindCategoryPickerSection,
  bindTagPickerField,
  getDisplayCategoriesForPicker,
  renderAmountFieldWithCalcHtml,
  renderCategoryPickerSectionHtml,
  renderTagPickerFieldHtml,
} from './tx-form-helpers.js';
import {
  handleSwipeDeleteRecurringRule,
  resolveRecurringResumeChoice,
} from '../views/recurring.js';

/* --- 定型明細の新規追加・編集ボトムシート（設定の固定費・定型管理から起動） --- */
export function openTemplateSheet(existingTemplate = null) {
  closeOpenSwipeRow({ immediate: true });
  const isEdit = Boolean(existingTemplate);
  const type = isEdit ? existingTemplate.type : 'expense';
  const defaultCats = getDisplayCategoriesForPicker(type);
  const validCat =
    isEdit &&
    state.categories.some((c) => c.id === existingTemplate.categoryId && c.type === type)
      ? existingTemplate.categoryId
      : defaultCats[0]?.id || SYSTEM_CATEGORY_IDS[type];

  const form = {
    isEdit,
    id: isEdit ? existingTemplate.id : null,
    createdAt: isEdit ? existingTemplate.createdAt : null,
    order: isEdit ? existingTemplate.order : undefined,
    previousCategoryId: isEdit ? existingTemplate.previousCategoryId : undefined,
    type,
    amountRaw:
      isEdit && hasAmountValue(existingTemplate.amount)
        ? String(existingTemplate.amount)
        : '',
    calcOpen: !isEdit,
    categoryId: validCat,
    name: isEdit ? existingTemplate.name || '' : '',
    memo: isEdit ? existingTemplate.memo || '' : '',
    flagged: isEdit ? Boolean(existingTemplate.flagged) : false,
    fixedCost: isEdit ? Boolean(existingTemplate.fixedCost) : false,
    customTag: isEdit ? Boolean(existingTemplate.customTag) : false,
  };

  state.sheet = { mode: 'template', form };
  renderTemplateSheetContent();
  openBottomSheet();

  if (!isEdit) {
    requestAnimationFrame(() => {
      const amountEl = document.getElementById('tx-amount-input-tplsheet');
      focusWithoutScroll(amountEl);
    });
  }
}

export function renderTemplateSheetContent() {
  if (!state.sheet || state.sheet.mode !== 'template') return;
  const { form } = state.sheet;
  const av = validateAmount(form.amountRaw, { allowEmpty: true });
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  const canSave = av.valid && nv.valid && mv.valid;

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">${form.isEdit ? '定型を編集' : '定型を追加'}</h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="tpl-sheet-form" class="sheet-form" novalidate>
      <div class="segmented segmented--full" role="tablist" aria-label="定型の収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${form.type === 'expense' ? 'is-active' : ''}"
          data-tpl-sheet-type="expense"
        >${renderCategoryIcon('expense', 'segmented__icon')}<span>支出</span></button>
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'income'}"
          class="segmented__btn segmented__btn--income ${form.type === 'income' ? 'is-active' : ''}"
          data-tpl-sheet-type="income"
        >${renderCategoryIcon('income', 'segmented__icon')}<span>収入</span></button>
      </div>

      ${renderAmountFieldWithCalcHtml({
        key: 'tplsheet',
        type: form.type,
        amountRaw: form.amountRaw,
        calcOpen: Boolean(form.calcOpen),
        showInitialError: Boolean(form.amountRaw),
        allowEmpty: true,
      })}

      ${renderCategoryPickerSectionHtml({
        key: 'tplsheet',
        type: form.type,
        selectedCategoryId: form.categoryId,
        attrName: 'data-tpl-sheet-cat',
        preserveSelected: form.isEdit,
      })}

      <div class="sheet-row-fields">
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tpl-sheet-name-input">名前</label>
            <span id="tpl-sheet-name-count" class="char-count tabular-nums">${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tpl-sheet-name-input',
            `<input
              type="text"
              id="tpl-sheet-name-input"
              class="text-input"
              maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
              placeholder="例：くら寿司、ランチ、定期代など"
              value="${escapeHtml(form.name)}"
            >`,
            Boolean(form.name)
          )}
          <p id="tpl-sheet-name-error" class="field-error">${escapeHtml(nv.error)}</p>
        </div>

        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tpl-sheet-memo-input">メモ</label>
            <span id="tpl-sheet-memo-count" class="char-count tabular-nums">${form.memo.length}/${MAX_MEMO_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tpl-sheet-memo-input',
            `<input
              type="text"
              id="tpl-sheet-memo-input"
              class="text-input"
              maxlength="${MAX_MEMO_LENGTH}"
              placeholder="例：外食、スーパーなど"
              value="${escapeHtml(form.memo)}"
            >`,
            Boolean(form.memo)
          )}
          <p id="tpl-sheet-memo-error" class="field-error">${escapeHtml(mv.error)}</p>
        </div>

        ${renderTagPickerFieldHtml({
          key: 'tplsheet',
          flagged: form.flagged,
          fixedCost: form.fixedCost,
          customTag: form.customTag,
        })}
      </div>

      <div class="sheet-footer">
        ${
          form.isEdit
            ? '<button type="button" class="btn btn--danger-outline" id="tpl-sheet-delete-btn">削除</button>'
            : ''
        }
        <button type="submit" class="btn btn--primary btn--grow" id="tpl-sheet-save-btn" ${canSave ? '' : 'disabled'}>
          ${form.isEdit ? '更新する' : '定型を登録'}
        </button>
      </div>
    </form>
  `;

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const saveBtn = document.getElementById('tpl-sheet-save-btn');
  const syncValidation = () => {
    const curAv = validateAmount(form.amountRaw, { allowEmpty: true });
    const curNv = validateTransactionName(form.name);
    const curMv = validateMemo(form.memo);
    const nameErrEl = document.getElementById('tpl-sheet-name-error');
    if (nameErrEl) nameErrEl.textContent = curNv.error;
    const memoErrEl = document.getElementById('tpl-sheet-memo-error');
    if (memoErrEl) memoErrEl.textContent = curMv.error;
    saveBtn.disabled = !(curAv.valid && curNv.valid && curMv.valid);
  };

  dom.sheetContent.querySelectorAll('[data-tpl-sheet-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-tpl-sheet-type');
      if (nextType === form.type) return;
      form.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      form.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      renderTemplateSheetContent();
    });
  });

  bindAmountFieldWithCalc(dom.sheetContent, {
    key: 'tplsheet',
    getValue: () => form.amountRaw,
    setValue: (val) => {
      form.amountRaw = val;
    },
    getCalcOpen: () => Boolean(form.calcOpen),
    setCalcOpen: (open) => {
      form.calcOpen = open;
    },
    onChange: syncValidation,
    allowEmpty: true,
  });

  bindCategoryPickerSection(dom.sheetContent, {
    key: 'tplsheet',
    type: form.type,
    attrName: 'data-tpl-sheet-cat',
    preserveSelected: form.isEdit,
    getSelectedId: () => form.categoryId,
    onSelectId: (nextCatId) => {
      form.categoryId = nextCatId;
    },
    onRerender: () => renderTemplateSheetContent(),
  });

  const nameInput = document.getElementById('tpl-sheet-name-input');
  const nameCount = document.getElementById('tpl-sheet-name-count');
  nameInput.addEventListener('input', () => {
    form.name = nameInput.value;
    nameCount.textContent = `${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
    syncValidation();
  });

  const memoInput = document.getElementById('tpl-sheet-memo-input');
  const memoCount = document.getElementById('tpl-sheet-memo-count');
  memoInput.addEventListener('input', () => {
    form.memo = memoInput.value;
    memoCount.textContent = `${form.memo.length}/${MAX_MEMO_LENGTH}`;
    syncValidation();
  });

  bindTagPickerField(dom.sheetContent, {
    key: 'tplsheet',
    getFlagged: () => Boolean(form.flagged),
    setFlagged: (v) => {
      form.flagged = v;
    },
    getFixedCost: () => Boolean(form.fixedCost),
    setFixedCost: (v) => {
      form.fixedCost = v;
    },
    getCustomTag: () => Boolean(form.customTag),
    setCustomTag: (v) => {
      form.customTag = v;
    },
  });

  const deleteBtn = document.getElementById('tpl-sheet-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: 'ゴミ箱へ移動',
        message: 'この定型明細をゴミ箱へ移動しますか？\n設定の「ゴミ箱」からいつでも復元できます。',
        confirmLabel: 'ゴミ箱へ移動',
        destructive: true,
      });
      if (!confirmed) return;
      closeBottomSheet();
      await handleSwipeDeleteTemplate(form.id);
    });
  }

  document.getElementById('tpl-sheet-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveTemplate(form);
  });
}

export function openRecurringSheet(existingRule = null) {
  closeOpenSwipeRow({ immediate: true });
  const isEdit = Boolean(existingRule);
  const type = isEdit ? existingRule.type : 'expense';
  const defaultCats = getDisplayCategoriesForPicker(type);
  const validCat =
    isEdit &&
    state.categories.some((c) => c.id === existingRule.categoryId && c.type === type)
      ? existingRule.categoryId
      : defaultCats[0]?.id || SYSTEM_CATEGORY_IDS[type];

  const today = getTodayParts();
  const form = {
    isEdit,
    id: isEdit ? existingRule.id : null,
    createdAt: isEdit ? existingRule.createdAt : null,
    startYearMonth: isEdit ? existingRule.startYearMonth : today.yearMonth,
    lastGeneratedYearMonth: isEdit ? existingRule.lastGeneratedYearMonth ?? null : null,
    previousCategoryId: isEdit ? existingRule.previousCategoryId : undefined,
    type,
    amountRaw: isEdit ? String(existingRule.amount) : '',
    calcOpen: !isEdit,
    categoryId: validCat,
    name: isEdit ? existingRule.name || '' : '',
    memo: isEdit ? existingRule.memo || '' : '',
    flagged: isEdit ? Boolean(existingRule.flagged) : false,
    fixedCost: isEdit ? isRecurringRuleFixedCost(existingRule) : true,
    customTag: isEdit ? Boolean(existingRule.customTag) : false,
    dayOfMonth: isEdit ? existingRule.dayOfMonth : Math.min(today.day, 28),
    enabled: isEdit ? Boolean(existingRule.enabled) : true,
    initialEnabled: isEdit ? Boolean(existingRule.enabled) : false,
  };

  state.sheet = { mode: 'recurring', form };
  renderRecurringSheetContent();
  openBottomSheet();

  if (!isEdit) {
    requestAnimationFrame(() => {
      const amountEl = document.getElementById('tx-amount-input-recurring');
      focusWithoutScroll(amountEl);
    });
  }
}

export function renderRecurringSheetContent() {
  if (!state.sheet || state.sheet.mode !== 'recurring') return;
  const { form } = state.sheet;
  const av = validateAmount(form.amountRaw);
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  const canSave = av.valid && nv.valid && mv.valid;

  const dayOptionsHtml = [];
  for (let d = 1; d <= 30; d += 1) {
    dayOptionsHtml.push(
      `<option value="${d}" ${form.dayOfMonth === d ? 'selected' : ''}>毎月 ${d}日</option>`
    );
  }
  dayOptionsHtml.push(
    `<option value="31" ${form.dayOfMonth === 31 ? 'selected' : ''}>毎月末日（28〜31日に自動調整）</option>`
  );

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">${form.isEdit ? '固定費を編集' : '固定費を追加'}</h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="rec-form" class="sheet-form" novalidate>
      <div class="segmented segmented--full" role="tablist" aria-label="固定費の収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${form.type === 'expense' ? 'is-active' : ''}"
          data-rec-type="expense"
        >${renderCategoryIcon('expense', 'segmented__icon')}<span>支出</span></button>
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'income'}"
          class="segmented__btn segmented__btn--income ${form.type === 'income' ? 'is-active' : ''}"
          data-rec-type="income"
        >${renderCategoryIcon('income', 'segmented__icon')}<span>収入</span></button>
      </div>

      ${renderAmountFieldWithCalcHtml({
        key: 'recurring',
        type: form.type,
        amountRaw: form.amountRaw,
        calcOpen: Boolean(form.calcOpen),
        showInitialError: Boolean(form.amountRaw),
      })}

      ${renderCategoryPickerSectionHtml({
        key: 'recurring',
        type: form.type,
        selectedCategoryId: form.categoryId,
        attrName: 'data-rec-cat',
        preserveSelected: form.isEdit,
      })}

      <div class="sheet-row-fields">
        <div class="field-group">
          <label class="field-label" for="rec-day-select">毎月の計上日</label>
          <select id="rec-day-select" class="select-input">
            ${dayOptionsHtml.join('')}
          </select>
        </div>

        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="rec-name-input">名前</label>
            <span id="rec-name-count" class="char-count tabular-nums">${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'rec-name-input',
            `<input
              type="text"
              id="rec-name-input"
              class="text-input"
              maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
              placeholder="例：家賃、Netflix、定期代、給与"
              value="${escapeHtml(form.name)}"
            >`,
            Boolean(form.name)
          )}
          <p id="rec-name-error" class="field-error">${escapeHtml(nv.error)}</p>
        </div>

        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="rec-memo-input">メモ</label>
            <span id="rec-memo-count" class="char-count tabular-nums">${form.memo.length}/${MAX_MEMO_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'rec-memo-input',
            `<input
              type="text"
              id="rec-memo-input"
              class="text-input"
              maxlength="${MAX_MEMO_LENGTH}"
              placeholder="例：自動引き落としなど"
              value="${escapeHtml(form.memo)}"
            >`,
            Boolean(form.memo)
          )}
          <p id="rec-memo-error" class="field-error">${escapeHtml(mv.error)}</p>
        </div>

        ${renderTagPickerFieldHtml({
          key: 'recurring',
          flagged: form.flagged,
          fixedCost: form.fixedCost,
          customTag: form.customTag,
        })}
      </div>

      <label class="toggle-row" for="rec-enabled-checkbox">
        <span class="toggle-row__text">
          <span class="toggle-row__label">毎月の自動登録を有効にする</span>
          <span class="toggle-row__sub">OFFにするとルールを残したまま一時停止できます</span>
        </span>
        <span class="ios-switch">
          <input
            type="checkbox"
            id="rec-enabled-checkbox"
            class="ios-switch__input"
            ${form.enabled ? 'checked' : ''}
          >
          <span class="ios-switch__track" aria-hidden="true"></span>
        </span>
      </label>

      <div class="sheet-footer">
        ${
          form.isEdit
            ? '<button type="button" class="btn btn--danger-outline" id="rec-delete-btn">削除</button>'
            : ''
        }
        <button type="submit" class="btn btn--primary btn--grow" id="rec-save-btn" ${canSave ? '' : 'disabled'}>
          ${form.isEdit ? '更新する' : '固定費を登録'}
        </button>
      </div>
    </form>
  `;

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const saveBtn = document.getElementById('rec-save-btn');
  const syncRecValidation = () => {
    const curAv = validateAmount(form.amountRaw);
    const curNv = validateTransactionName(form.name);
    const curMv = validateMemo(form.memo);
    const nameErrEl = document.getElementById('rec-name-error');
    if (nameErrEl) nameErrEl.textContent = curNv.error;
    const memoErrEl = document.getElementById('rec-memo-error');
    if (memoErrEl) memoErrEl.textContent = curMv.error;
    saveBtn.disabled = !(curAv.valid && curNv.valid && curMv.valid);
  };

  dom.sheetContent.querySelectorAll('[data-rec-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-rec-type');
      if (nextType === form.type) return;
      form.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      form.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      renderRecurringSheetContent();
    });
  });

  bindAmountFieldWithCalc(dom.sheetContent, {
    key: 'recurring',
    getValue: () => form.amountRaw,
    setValue: (val) => {
      form.amountRaw = val;
    },
    getCalcOpen: () => Boolean(form.calcOpen),
    setCalcOpen: (open) => {
      form.calcOpen = open;
    },
    onChange: syncRecValidation,
  });

  bindCategoryPickerSection(dom.sheetContent, {
    key: 'recurring',
    type: form.type,
    attrName: 'data-rec-cat',
    preserveSelected: form.isEdit,
    getSelectedId: () => form.categoryId,
    onSelectId: (nextCatId) => {
      form.categoryId = nextCatId;
    },
    onRerender: () => renderRecurringSheetContent(),
  });

  document.getElementById('rec-day-select').addEventListener('change', (e) => {
    form.dayOfMonth = Number(e.target.value) || 1;
  });

  const nameInput = document.getElementById('rec-name-input');
  const nameCount = document.getElementById('rec-name-count');
  nameInput.addEventListener('input', () => {
    form.name = nameInput.value;
    nameCount.textContent = `${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
    syncRecValidation();
  });

  const memoInput = document.getElementById('rec-memo-input');
  const memoCount = document.getElementById('rec-memo-count');
  memoInput.addEventListener('input', () => {
    form.memo = memoInput.value;
    memoCount.textContent = `${form.memo.length}/${MAX_MEMO_LENGTH}`;
    syncRecValidation();
  });

  bindTagPickerField(dom.sheetContent, {
    key: 'recurring',
    getFlagged: () => Boolean(form.flagged),
    setFlagged: (v) => {
      form.flagged = v;
    },
    getFixedCost: () => Boolean(form.fixedCost),
    setFixedCost: (v) => {
      form.fixedCost = v;
    },
    getCustomTag: () => Boolean(form.customTag),
    setCustomTag: (v) => {
      form.customTag = v;
    },
  });

  document.getElementById('rec-enabled-checkbox').addEventListener('change', (e) => {
    form.enabled = e.target.checked;
  });

  const deleteBtn = document.getElementById('rec-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: '固定費を削除',
        message: 'この固定費ルールを削除しますか？\n※これまでに登録済みの明細自体は削除されません。',
        confirmLabel: '削除する',
        destructive: true,
      });
      if (!confirmed) return;
      closeBottomSheet();
      await handleSwipeDeleteRecurringRule(form.id);
    });
  }

  document.getElementById('rec-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveRecurringRule(form);
  });
}

let recurringSaving = false;

async function handleSaveRecurringRule(form) {
  if (recurringSaving) return;
  const av = validateAmount(form.amountRaw);
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  if (!av.valid || !nv.valid || !mv.valid) return;

  const saveBtn = document.getElementById('rec-save-btn');
  recurringSaving = true;
  if (saveBtn) saveBtn.disabled = true;

  try {
    const today = getTodayParts();
    const now = Date.now();
    const validCat = state.categories.find(
      (c) => c.id === form.categoryId && c.type === form.type
    );
    const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[form.type];
    const dayOfMonth = Math.max(1, Math.min(31, Number(form.dayOfMonth) || 1));

    let startYearMonth = form.isEdit ? form.startYearMonth : today.yearMonth;
    let lastGeneratedYearMonth = form.isEdit ? form.lastGeneratedYearMonth : null;
    let shouldCheckDueAfterSave = false;

    if (!form.isEdit && form.enabled) {
      const thisMonthDateStr = resolveRecurringDateInMonth(
        today.year,
        today.month,
        dayOfMonth
      );
      const actualDay = Number(thisMonthDateStr.slice(8, 10));
      if (today.day >= actualDay) {
        const choice = await showChoiceDialog({
          title: `${today.month}月分の登録`,
          message: `今月の計上日（${today.month}月${actualDay}日）はすでに到来しています。\n今月分も今すぐ明細に登録しますか？`,
          choices: [
            { value: 'now', label: '今月分も登録する', variant: 'primary' },
            { value: 'next', label: '来月から開始する', variant: 'secondary' },
          ],
          cancelLabel: 'キャンセル',
        });
        if (choice === null) {
          return;
        }
        if (choice === 'now') {
          shouldCheckDueAfterSave = true;
        } else {
          startYearMonth = getNextYearMonth(today.year, today.month).yearMonth;
          lastGeneratedYearMonth = null;
        }
      }
    } else if (form.isEdit && !form.initialEnabled && form.enabled) {
      // 編集画面から一時停止→再開したときも一覧スイッチと同様に停止期間の過去分扱いを確認
      const resume = await resolveRecurringResumeChoice(
        {
          id: form.id,
          dayOfMonth,
          startYearMonth,
          lastGeneratedYearMonth,
        },
        today
      );
      if (resume.cancelled) {
        return;
      }
      lastGeneratedYearMonth = resume.lastGeneratedYearMonth;
      shouldCheckDueAfterSave = resume.shouldRunEngine;
    } else if (form.isEdit && form.enabled) {
      shouldCheckDueAfterSave = true;
    }

    const record = {
      id: form.isEdit ? form.id : generateId('rec'),
      type: form.type,
      amount: av.value,
      categoryId,
      name: nv.value,
      memo: mv.value,
      fixedCost: Boolean(form.fixedCost),
      dayOfMonth,
      enabled: Boolean(form.enabled),
      startYearMonth,
      lastGeneratedYearMonth,
      createdAt: form.isEdit && form.createdAt ? form.createdAt : now,
      updatedAt: now,
    };
    if (form.flagged) {
      record.flagged = true;
    }
    if (form.customTag && getCustomTagConfig()) {
      record.customTag = true;
    }
    if (
      form.isEdit &&
      form.previousCategoryId !== undefined &&
      categoryId === SYSTEM_CATEGORY_IDS[form.type]
    ) {
      record.previousCategoryId = form.previousCategoryId;
    }

    const snapshot = state.allRecurringRules;
    if (form.isEdit) {
      state.allRecurringRules = state.allRecurringRules.map((r) =>
        r.id === record.id ? record : r
      );
    } else {
      state.allRecurringRules = [record, ...state.allRecurringRules];
    }
    syncDerivedLists();

    closeBottomSheet();
    renderCurrentRoute('none');
    showToast(
      form.isEdit ? '固定費を更新しました' : '固定費を登録しました',
      'success'
    );

    try {
      await putRecurringRule(record);
      if (shouldCheckDueAfterSave) {
        await processDueRecurringRules({ showNotification: true });
      }
    } catch (err) {
      console.error(err);
      state.allRecurringRules = snapshot;
      syncDerivedLists();
      renderCurrentRoute('none');
      if (isQuotaExceededError(err)) {
        showQuotaErrorToast();
      } else {
        showToast('固定費の保存に失敗しました。', 'error');
      }
    }
  } finally {
    recurringSaving = false;
    if (saveBtn && saveBtn.isConnected) {
      saveBtn.disabled = false;
    }
  }
}
