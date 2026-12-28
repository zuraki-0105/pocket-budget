/**
 * 収支フォーム共通パーツ（カテゴリピッカー・簡易電卓・インラインエディタ）
 */

import { SYSTEM_CATEGORY_IDS, getReceiptsByIds } from '../db.js';
import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import {
  MAX_MEMO_LENGTH,
  MAX_TRANSACTION_NAME_LENGTH,
  escapeHtml,
  evaluateAmountExpression,
  formatAmountInputDisplay,
  formatCurrency,
  generateId,
  getContrastIconColor,
  hasAmountOperator,
  hexToRgba,
  normalizeAmountExpression,
  validateAmount,
  validateMemo,
  validateTransactionName,
} from '../utils.js';
import { CAT_FAV_ONLY_KEY, CAT_FAV_PIN_TOP_KEY, CAT_PICKER_HOLD_MS } from '../core/constants.js';
import { ensureReceiptBlobFromGithub } from '../core/github-sync-controller.js';
import {
  getCategoriesByType,
  getCategoryMap,
  saveBoolPref,
  state,
} from '../core/state.js';
import {
  focusWithoutScroll,
  renderClearableInputHtml,
  showToast,
} from '../core/ui-feedback.js';
import { openCategorySheet } from './category-sheet.js';
import { openReceiptCropModal, openReceiptViewerModal } from './receipt-modal.js';
import { syncAddSheetFooter, syncAddSheetSaveButtonState } from './tx-add-sheet.js';

export const ADD_SHEET_TABS = ['manual', 'templates', 'history'];
export const MAX_RECEIPTS_PER_TX = 5;

export const sheetPagerState = {
  active: null,
  suppressClickTarget: null,
  suppressClickUntil: 0,
  lastTouchTime: 0,
};

/**
 * 収支入力・編集のカテゴリ選択向けに表示リストを生成（お気に入り優先／絞り込み対応）
 */
export function getDisplayCategoriesForPicker(type, selectedCategoryId = null, { preserveSelected = false } = {}) {
  const all = getCategoriesByType(type);
  const favs = all.filter((c) => c.favorite);
  if (favs.length === 0) return all;

  if (state.favCatOnly) {
    if (
      preserveSelected &&
      selectedCategoryId &&
      !favs.some((c) => c.id === selectedCategoryId)
    ) {
      const selCat = all.find((c) => c.id === selectedCategoryId);
      return selCat ? [selCat, ...favs] : favs;
    }
    return favs;
  }

  if (state.favCatPinTop) {
    const others = all.filter((c) => !c.favorite);
    return [...favs, ...others];
  }

  return all;
}

export function renderCategoryPickerSectionHtml({
  key,
  type,
  selectedCategoryId,
  attrName,
  preserveSelected = false,
}) {
  const all = getCategoriesByType(type);
  const favCount = all.filter((c) => c.favorite).length;
  const visibleCats = getDisplayCategoriesForPicker(type, selectedCategoryId, {
    preserveSelected,
  });

  const favControlsHtml =
    favCount > 0
      ? `
        <div class="cat-fav-controls" role="group" aria-label="お気に入りカテゴリ表示切替">
          <button
            type="button"
            class="cat-fav-chip ${state.favCatPinTop && !state.favCatOnly ? 'is-active' : ''}"
            data-cat-fav-pin="${escapeHtml(key)}"
            aria-pressed="${state.favCatPinTop && !state.favCatOnly}"
          >${renderUiIcon('starFilled', 'cat-fav-chip__svg')}<span>先頭</span></button>
          <button
            type="button"
            class="cat-fav-chip ${state.favCatOnly ? 'is-active' : ''}"
            data-cat-fav-only="${escapeHtml(key)}"
            aria-pressed="${state.favCatOnly}"
          >${renderUiIcon('starFilled', 'cat-fav-chip__svg')}<span>のみ (${favCount})</span></button>
        </div>
      `
      : '';

  return `
    <div class="sheet-section" data-cat-picker-section="${escapeHtml(key)}">
      <div class="field-label-row cat-picker-head">
        <span class="field-label">カテゴリ</span>
        ${favControlsHtml}
      </div>
      <div class="cat-grid" role="radiogroup" aria-label="カテゴリ選択（長押しで編集）">
        ${renderCategoryGridButtons(visibleCats, selectedCategoryId, attrName)}
      </div>
    </div>
  `;
}

export function bindCategoryPickerSection(
  scopeEl,
  { key, type, attrName, preserveSelected = false, getSelectedId, onSelectId, onRerender }
) {
  const sectionEl =
    scopeEl.querySelector(`[data-cat-picker-section="${key}"]`) || scopeEl;

  bindCategoryGridSelection(sectionEl, attrName, onSelectId);

  const pinBtn = sectionEl.querySelector(`[data-cat-fav-pin="${key}"]`);
  if (pinBtn) {
    pinBtn.addEventListener('click', () => {
      if (state.favCatOnly) {
        state.favCatOnly = false;
        state.favCatPinTop = true;
      } else {
        state.favCatPinTop = !state.favCatPinTop;
      }
      saveBoolPref(CAT_FAV_PIN_TOP_KEY, state.favCatPinTop);
      saveBoolPref(CAT_FAV_ONLY_KEY, state.favCatOnly);
      onRerender();
    });
  }

  const onlyBtn = sectionEl.querySelector(`[data-cat-fav-only="${key}"]`);
  if (onlyBtn) {
    onlyBtn.addEventListener('click', () => {
      state.favCatOnly = !state.favCatOnly;
      saveBoolPref(CAT_FAV_ONLY_KEY, state.favCatOnly);
      if (state.favCatOnly && !preserveSelected) {
        const visible = getDisplayCategoriesForPicker(type, getSelectedId(), {
          preserveSelected: false,
        });
        if (visible.length > 0 && !visible.some((c) => c.id === getSelectedId())) {
          onSelectId(visible[0].id);
        }
      }
      onRerender();
    });
  }
}

/**
 * 簡易電卓付き金額入力フィールド（全フォーム共通コンポーネント）
 */
export function renderAmountFieldWithCalcHtml({
  key,
  type,
  amountRaw,
  calcOpen = false,
  showInitialError = false,
  allowEmpty = false,
}) {
  const av = validateAmount(amountRaw, { allowEmpty });
  const formattedVal = formatAmountInputDisplay(amountRaw);
  const showPreview = av.isExpression && av.valid;
  const inputId = `tx-amount-input-${key}`;
  const errorId = `tx-amount-error-${key}`;
  const previewId = `tx-amount-preview-${key}`;

  return `
    <div class="amount-field-wrap" data-amount-wrap="${escapeHtml(key)}">
      <div class="amount-box ${type === 'income' ? 'is-income' : 'is-expense'}">
        <label class="sr-only" for="${inputId}">金額（円）</label>
        <span class="amount-box__yen" aria-hidden="true">¥</span>
        <input
          type="text"
          id="${inputId}"
          class="amount-box__input tabular-nums"
          inputmode="${calcOpen ? 'decimal' : 'numeric'}"
          autocomplete="off"
          placeholder="0"
          value="${escapeHtml(formattedVal)}"
          aria-invalid="${!av.valid}"
          aria-describedby="${errorId}"
        >
        <button
          type="button"
          class="input-clear-btn amount-clear-btn"
          data-amount-clear="${escapeHtml(key)}"
          aria-label="金額をクリア"
          ${formattedVal ? '' : 'hidden'}
        >${renderUiIcon('close', 'input-clear-btn__svg')}</button>
        <button
          type="button"
          class="amount-calc-toggle ${calcOpen ? 'is-active' : ''}"
          data-calc-toggle="${escapeHtml(key)}"
          aria-expanded="${calcOpen}"
          aria-label="${calcOpen ? '簡易電卓を閉じる' : '簡易電卓を開く'}"
          title="簡易電卓（足し算・引き算・割り勘）"
        >
          ${renderUiIcon('calculator', 'amount-calc-toggle__svg')}
        </button>
      </div>
      <div class="amount-calc-preview tabular-nums" id="${previewId}" ${showPreview ? '' : 'hidden'}>
        ${showPreview ? `= ${formatCurrency(av.value)}` : ''}
      </div>
      <div class="amount-calc-bar" data-calc-bar="${escapeHtml(key)}" ${calcOpen ? '' : 'hidden'}>
        <button type="button" class="calc-key calc-key--op" data-calc-key="+" aria-label="足す">＋</button>
        <button type="button" class="calc-key calc-key--op" data-calc-key="-" aria-label="引く">−</button>
        <button type="button" class="calc-key calc-key--op" data-calc-key="×" aria-label="掛ける">×</button>
        <button type="button" class="calc-key calc-key--op" data-calc-key="÷" aria-label="割る">÷</button>
        <button type="button" class="calc-key calc-key--eq" data-calc-key="=" aria-label="計算を確定">＝</button>
        <button type="button" class="calc-key calc-key--util" data-calc-key="back" aria-label="1文字消す">${renderUiIcon('backspace', 'calc-key__svg')}</button>
        <button type="button" class="calc-key calc-key--util" data-calc-key="clear" aria-label="クリア">C</button>
      </div>
      <p id="${errorId}" class="field-error amount-field-error" role="alert">${escapeHtml(showInitialError ? av.error : '')}</p>
    </div>
  `;
}

export function bindAmountFieldWithCalc(
  scopeEl,
  { key, getValue, setValue, getCalcOpen, setCalcOpen, onChange, allowEmpty = false }
) {
  const wrapEl = scopeEl.querySelector(`[data-amount-wrap="${key}"]`);
  if (!wrapEl) return;

  const inputEl = document.getElementById(`tx-amount-input-${key}`);
  const errorEl = document.getElementById(`tx-amount-error-${key}`);
  const previewEl = document.getElementById(`tx-amount-preview-${key}`);
  const clearBtn = wrapEl.querySelector(`[data-amount-clear="${key}"]`);
  const toggleBtn = wrapEl.querySelector(`[data-calc-toggle="${key}"]`);
  const barEl = wrapEl.querySelector(`[data-calc-bar="${key}"]`);

  const setDisplayValue = (rawExpr, { preserveCaretFrom = null } = {}) => {
    if (!inputEl) return;
    const formatted = formatAmountInputDisplay(rawExpr);
    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
    }
    if (preserveCaretFrom !== null) {
      let count = 0;
      let nextPos = formatted.length;
      if (preserveCaretFrom <= 0) {
        nextPos = 0;
      } else {
        for (let i = 0; i < formatted.length; i += 1) {
          if (formatted[i] !== ',') {
            count += 1;
            if (count === preserveCaretFrom) {
              nextPos = i + 1;
              break;
            }
          }
        }
      }
      try {
        inputEl.setSelectionRange(nextPos, nextPos);
      } catch {
        // 非対応環境は無視
      }
    }
  };

  const syncVisual = (showErrorWhenEmpty = false) => {
    const raw = getValue();
    const av = validateAmount(raw, { allowEmpty });
    if (clearBtn) {
      clearBtn.hidden = !raw;
    }
    if (previewEl) {
      if (av.isExpression && av.valid) {
        previewEl.textContent = `= ${formatCurrency(av.value)}`;
        previewEl.hidden = false;
      } else {
        previewEl.textContent = '';
        previewEl.hidden = true;
      }
    }
    if (errorEl) {
      errorEl.textContent = raw || showErrorWhenEmpty ? av.error : '';
    }
    if (inputEl) {
      inputEl.setAttribute('aria-invalid', String(!av.valid));
    }
    if (onChange) onChange();
  };

  if (inputEl) {
    inputEl.addEventListener('input', () => {
      const prevVal = inputEl.value;
      const selStart =
        typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : prevVal.length;
      const validCharsBeforeCaret = normalizeAmountExpression(
        prevVal.slice(0, selStart)
      ).length;
      const cleaned = normalizeAmountExpression(prevVal);
      setValue(cleaned);
      setDisplayValue(cleaned, { preserveCaretFrom: validCharsBeforeCaret });
      syncVisual(false);
    });

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && hasAmountOperator(getValue())) {
        e.preventDefault();
        const res = evaluateAmountExpression(getValue());
        if (res.ok && res.value > 0) {
          const next = String(res.value);
          setValue(next);
          setDisplayValue(next);
        }
        syncVisual(true);
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      setValue('');
      setDisplayValue('');
      syncVisual(false);
      focusWithoutScroll(inputEl);
    });
  }

  if (toggleBtn && barEl) {
    toggleBtn.addEventListener('click', () => {
      const nextOpen = !getCalcOpen();
      setCalcOpen(nextOpen);
      barEl.hidden = !nextOpen;
      toggleBtn.classList.toggle('is-active', nextOpen);
      toggleBtn.setAttribute('aria-expanded', String(nextOpen));
      toggleBtn.setAttribute(
        'aria-label',
        nextOpen ? '簡易電卓を閉じる' : '簡易電卓を開く'
      );
      if (inputEl) {
        inputEl.setAttribute('inputmode', nextOpen ? 'decimal' : 'numeric');
        focusWithoutScroll(inputEl);
      }
    });
  }

  if (barEl) {
    barEl.querySelectorAll('[data-calc-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-calc-key');
        let cur = normalizeAmountExpression(getValue());

        if (k === 'clear') {
          cur = '';
          setValue(cur);
          setDisplayValue(cur);
          syncVisual(false);
          focusWithoutScroll(inputEl);
          return;
        }

        if (k === 'back') {
          cur = cur.slice(0, -1);
          setValue(cur);
          setDisplayValue(cur);
          syncVisual(false);
          focusWithoutScroll(inputEl);
          return;
        }

        if (k === '=') {
          if (!cur) return;
          const res = evaluateAmountExpression(cur);
          if (res.ok) {
            if (res.value < 1) {
              if (errorEl) errorEl.textContent = '1円以上の金額になるように計算してください';
            } else {
              cur = String(res.value);
              setValue(cur);
              setDisplayValue(cur);
              syncVisual(true);
            }
          } else {
            syncVisual(true);
          }
          focusWithoutScroll(inputEl);
          return;
        }

        // 演算子（+ - × ÷）
        if (!cur) {
          focusWithoutScroll(inputEl);
          return;
        }
        if (/[+\-×÷.]$/.test(cur)) {
          cur = cur.slice(0, -1) + k;
        } else {
          cur += k;
        }
        setValue(cur);
        setDisplayValue(cur);
        if (inputEl) {
          focusWithoutScroll(inputEl);
          const len = inputEl.value.length;
          try {
            inputEl.setSelectionRange(len, len);
          } catch {
            // 非対応環境は無視
          }
        }
        syncVisual(false);
      });
    });
  }
}

export function createEmptyAddDraft(type = 'expense') {
  const cats = getDisplayCategoriesForPicker(type);
  return {
    type,
    amountRaw: '',
    calcOpen: false,
    categoryId: cats[0]?.id || SYSTEM_CATEGORY_IDS[type],
    name: '',
    memo: '',
    saveAsTemplate: false,
    receiptIds: [],
    pendingReceipts: [],
    removedReceiptIds: [],
    loadedReceiptMap: new Map(),
  };
}

export function revokeDraftReceiptUrls(draft) {
  if (!draft) return;
  if (Array.isArray(draft.pendingReceipts)) {
    for (const item of draft.pendingReceipts) {
      if (item && item.url) {
        try {
          URL.revokeObjectURL(item.url);
        } catch {
          // 無視
        }
        item.url = '';
      }
    }
  }
  if (draft.loadedReceiptMap instanceof Map) {
    for (const entry of draft.loadedReceiptMap.values()) {
      if (entry && entry.url) {
        try {
          URL.revokeObjectURL(entry.url);
        } catch {
          // 無視
        }
        entry.url = '';
      }
    }
    draft.loadedReceiptMap.clear();
  }
}

export function revokeSheetReceiptUrls(sheet, visited = new Set()) {
  if (!sheet || visited.has(sheet)) return;
  visited.add(sheet);
  revokeDraftReceiptUrls(sheet.form);
  revokeDraftReceiptUrls(sheet.manualForm);
  revokeDraftReceiptUrls(sheet.templatePick);
  revokeDraftReceiptUrls(sheet.historyPick);
  if (sheet.returnSheet) {
    revokeSheetReceiptUrls(sheet.returnSheet, visited);
  }
}

export function getActiveAddDraft(sheet) {
  if (sheet.tab === 'manual') return sheet.manualForm;
  if (sheet.tab === 'templates') {
    return sheet.templateMode === 'pick' ? sheet.templatePick : null;
  }
  if (sheet.tab === 'history') return sheet.historyPick;
  return null;
}

function renderCategoryGridButtons(cats, selectedCategoryId, attrName) {
  return cats
    .map((cat) => {
      const selected = cat.id === selectedCategoryId;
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
          ${attrName}="${escapeHtml(cat.id)}"
        >
          ${
            cat.favorite
              ? `<span class="cat-grid__star" aria-label="お気に入り">${renderUiIcon('starFilled', 'cat-grid__star-svg')}</span>`
              : ''
          }
          <span class="cat-grid__icon" style="${bgStyle}">
            ${renderCategoryIcon(cat.iconId, 'cat-grid__svg')}
          </span>
          <span class="cat-grid__name">${escapeHtml(cat.name)}</span>
        </button>
      `;
    })
    .join('');
}

function bindCategoryGridSelection(scopeEl, attrName, onSelectId) {
  const gridEl = scopeEl.querySelector(`[${attrName}]`)?.closest('.cat-grid');
  if (!gridEl) return;

  let holdTimer = null;
  let holdBtn = null;
  let holdStartX = 0;
  let holdStartY = 0;
  let holdTriggeredBtn = null;
  let lastTouchAt = 0;

  const clearHold = () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    if (holdBtn) {
      holdBtn.classList.remove('is-holding');
      holdBtn = null;
    }
  };

  const startHold = (btn, x, y) => {
    clearHold();
    holdTriggeredBtn = null;
    holdBtn = btn;
    holdStartX = x;
    holdStartY = y;
    btn.classList.add('is-holding');
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      const activeBtn = holdBtn;
      holdBtn = null;
      if (activeBtn) activeBtn.classList.remove('is-holding');
      if (!activeBtn || !activeBtn.isConnected) return;
      const catId = activeBtn.getAttribute(attrName);
      const cat = state.categories.find((c) => c.id === catId);
      if (!cat || !state.sheet) return;
      holdTriggeredBtn = activeBtn;
      sheetPagerState.active = null;
      if (typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(14); } catch { /* ignore */ }
      }
      openCategorySheet(cat, cat.type, { returnSheet: state.sheet });
    }, CAT_PICKER_HOLD_MS);
  };

  const checkMove = (x, y) => {
    if (!holdTimer) return;
    if (Math.hypot(x - holdStartX, y - holdStartY) > 10) {
      clearHold();
    }
  };

  gridEl.addEventListener(
    'touchstart',
    (e) => {
      lastTouchAt = Date.now();
      if (e.touches.length !== 1) {
        clearHold();
        return;
      }
      const btn = e.target.closest(`[${attrName}]`);
      if (!btn) return;
      startHold(btn, e.touches[0].clientX, e.touches[0].clientY);
    },
    { passive: true }
  );
  gridEl.addEventListener(
    'touchmove',
    (e) => {
      if (!holdTimer || e.touches.length !== 1) return;
      checkMove(e.touches[0].clientX, e.touches[0].clientY);
    },
    { passive: true }
  );
  gridEl.addEventListener('touchend', clearHold, { passive: true });
  gridEl.addEventListener('touchcancel', clearHold, { passive: true });

  gridEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || Date.now() - lastTouchAt < 600) return;
    const btn = e.target.closest(`[${attrName}]`);
    if (!btn) return;
    startHold(btn, e.clientX, e.clientY);
  });
  gridEl.addEventListener('mousemove', (e) => checkMove(e.clientX, e.clientY));
  gridEl.addEventListener('mouseup', clearHold);
  gridEl.addEventListener('mouseleave', clearHold);
  gridEl.addEventListener('contextmenu', (e) => {
    if (e.target.closest(`[${attrName}]`)) {
      e.preventDefault();
    }
  });

  gridEl.addEventListener('click', (e) => {
    const btn = e.target.closest(`[${attrName}]`);
    if (!btn) return;
    if (holdTriggeredBtn === btn) {
      holdTriggeredBtn = null;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const nextCatId = btn.getAttribute(attrName);
    onSelectId(nextCatId);
    const catMap = getCategoryMap();
    gridEl.querySelectorAll(`[${attrName}]`).forEach((el) => {
      const id = el.getAttribute(attrName);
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
}

/* --- 共通：金額・種別・カテゴリ・名前・メモ・レシートの編集フォーム（入力／定型選択後／履歴選択後／編集で共用） --- */
function ensureDraftReceiptFields(draft) {
  if (!Array.isArray(draft.receiptIds)) draft.receiptIds = [];
  if (!Array.isArray(draft.pendingReceipts)) draft.pendingReceipts = [];
  if (!Array.isArray(draft.removedReceiptIds)) draft.removedReceiptIds = [];
  if (!Array.isArray(draft.receiptOrder)) draft.receiptOrder = [];
  if (!(draft.loadedReceiptMap instanceof Map)) draft.loadedReceiptMap = new Map();
}

function getActiveExistingReceiptIds(draft) {
  const removed = new Set(draft.removedReceiptIds || []);
  return (draft.receiptIds || []).filter((id) => !removed.has(id));
}

function syncDraftReceiptOrder(draft) {
  ensureDraftReceiptFields(draft);
  const existingKeys = getActiveExistingReceiptIds(draft).map((id) => `existing:${id}`);
  const pendingKeys = draft.pendingReceipts.map((p) => `pending:${p.tempId}`);
  const activeSet = new Set([...existingKeys, ...pendingKeys]);

  const ordered = [];
  const seen = new Set();
  for (const key of draft.receiptOrder) {
    if (activeSet.has(key) && !seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }
  for (const key of existingKeys) {
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }
  for (const key of pendingKeys) {
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }
  draft.receiptOrder = ordered;
  return ordered;
}

function getDraftReceiptCount(draft) {
  return getActiveExistingReceiptIds(draft).length + (draft.pendingReceipts?.length || 0);
}

export function renderInlineTxEditorHtml(draft, key, topBannerHtml = '') {
  ensureDraftReceiptFields(draft);
  const nameValidation = validateTransactionName(draft.name);
  const memoValidation = validateMemo(draft.memo);
  const receiptCount = getDraftReceiptCount(draft);
  const atReceiptLimit = receiptCount >= MAX_RECEIPTS_PER_TX;

  return `
    <div class="sheet-form sheet-form--pane" data-inline-editor="${key}">
      ${topBannerHtml}
      <div class="segmented segmented--full" role="tablist" aria-label="収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${draft.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${draft.type === 'expense' ? 'is-active' : ''}"
          data-editor-type="${key}:expense"
        >${renderCategoryIcon('expense', 'segmented__icon')}<span>支出</span></button>
        <button
          type="button"
          role="tab"
          aria-selected="${draft.type === 'income'}"
          class="segmented__btn segmented__btn--income ${draft.type === 'income' ? 'is-active' : ''}"
          data-editor-type="${key}:income"
        >${renderCategoryIcon('income', 'segmented__icon')}<span>収入</span></button>
      </div>

      ${renderAmountFieldWithCalcHtml({
        key,
        type: draft.type,
        amountRaw: draft.amountRaw,
        calcOpen: Boolean(draft.calcOpen),
        showInitialError: Boolean(draft.amountRaw),
      })}

      ${renderCategoryPickerSectionHtml({
        key,
        type: draft.type,
        selectedCategoryId: draft.categoryId,
        attrName: `data-editor-cat-${key}`,
        preserveSelected: key !== 'manual',
      })}

      <div class="field-group">
        <div class="field-label-row">
          <label class="field-label" for="tx-name-input-${key}">名前</label>
          <span id="tx-name-count-${key}" class="char-count tabular-nums">${draft.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
        </div>
        ${renderClearableInputHtml(
          `tx-name-input-${key}`,
          `<input
            type="text"
            id="tx-name-input-${key}"
            class="text-input"
            maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
            placeholder="例：くら寿司、定期代など"
            value="${escapeHtml(draft.name)}"
          >`,
          Boolean(draft.name)
        )}
        <p id="tx-name-error-${key}" class="field-error">${escapeHtml(nameValidation.error)}</p>
      </div>

      <div class="field-group">
        <div class="field-label-row">
          <label class="field-label" for="tx-memo-input-${key}">メモ</label>
          <span id="tx-memo-count-${key}" class="char-count tabular-nums">${draft.memo.length}/${MAX_MEMO_LENGTH}</span>
        </div>
        ${renderClearableInputHtml(
          `tx-memo-input-${key}`,
          `<input
            type="text"
            id="tx-memo-input-${key}"
            class="text-input"
            maxlength="${MAX_MEMO_LENGTH}"
            placeholder="例：ランチ、スーパーなど"
            value="${escapeHtml(draft.memo)}"
          >`,
          Boolean(draft.memo)
        )}
        <p id="tx-memo-error-${key}" class="field-error">${escapeHtml(memoValidation.error)}</p>
      </div>

      <div class="field-group receipt-attach-section" data-receipt-attach="${key}">
        <div class="field-label-row">
          <span class="field-label receipt-attach-label">
            ${renderUiIcon('image', 'receipt-attach-label__svg')}
            <span>レシート・写真</span>
          </span>
          <span id="tx-receipt-count-${key}" class="char-count tabular-nums">${receiptCount}/${MAX_RECEIPTS_PER_TX}</span>
        </div>
        <div class="receipt-attach-thumbs" id="tx-receipt-thumbs-${key}" ${receiptCount > 0 ? '' : 'hidden'}></div>
        <div class="receipt-attach-actions">
          <button
            type="button"
            class="receipt-attach-btn"
            id="tx-receipt-camera-btn-${key}"
            ${atReceiptLimit ? 'disabled' : ''}
          >
            ${renderUiIcon('camera', 'receipt-attach-btn__svg')}
            <span>カメラで撮影</span>
          </button>
          <button
            type="button"
            class="receipt-attach-btn"
            id="tx-receipt-library-btn-${key}"
            ${atReceiptLimit ? 'disabled' : ''}
          >
            ${renderUiIcon('image', 'receipt-attach-btn__svg')}
            <span>写真・ファイル</span>
          </button>
        </div>
        <input
          type="file"
          id="tx-receipt-camera-input-${key}"
          accept="image/*"
          capture="environment"
          hidden
        >
        <input
          type="file"
          id="tx-receipt-library-input-${key}"
          accept="image/*"
          multiple
          hidden
        >
      </div>

      ${
        key === 'manual' || key === 'history' || key === 'edit'
          ? `
            <button
              type="button"
              class="template-toggle-row ${draft.saveAsTemplate ? 'is-active' : ''}"
              id="tx-save-tpl-btn-${key}"
              aria-pressed="${Boolean(draft.saveAsTemplate)}"
            >
              <span class="template-toggle-row__icon">
                ${renderUiIcon('bookmarkPlus', 'template-toggle-row__svg')}
              </span>
              <span class="template-toggle-row__label">${key === 'edit' ? 'この内容を定型にも追加' : '今回の入力を定型にも追加'}</span>
              <span class="template-toggle-row__state">${draft.saveAsTemplate ? 'ON' : 'OFF'}</span>
            </button>
          `
          : ''
      }
    </div>
  `;
}

export function bindInlineTxEditor(
  paneEl,
  draft,
  key,
  onTypeChange,
  { onChange = syncAddSheetSaveButtonState, onFooterSync = syncAddSheetFooter } = {}
) {
  ensureDraftReceiptFields(draft);

  paneEl.querySelectorAll(`[data-editor-type^="${key}:"]`).forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-editor-type').split(':')[1];
      if (nextType === draft.type) return;
      draft.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      draft.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      onTypeChange();
    });
  });

  bindAmountFieldWithCalc(paneEl, {
    key,
    getValue: () => draft.amountRaw,
    setValue: (val) => {
      draft.amountRaw = val;
    },
    getCalcOpen: () => Boolean(draft.calcOpen),
    setCalcOpen: (open) => {
      draft.calcOpen = open;
    },
    onChange: () => onChange(),
  });

  bindCategoryPickerSection(paneEl, {
    key,
    type: draft.type,
    attrName: `data-editor-cat-${key}`,
    preserveSelected: key !== 'manual',
    getSelectedId: () => draft.categoryId,
    onSelectId: (nextCatId) => {
      draft.categoryId = nextCatId;
      onChange();
    },
    onRerender: () => onTypeChange(),
  });

  const nameInput = document.getElementById(`tx-name-input-${key}`);
  const nameCount = document.getElementById(`tx-name-count-${key}`);
  const nameErrEl = document.getElementById(`tx-name-error-${key}`);
  const memoInput = document.getElementById(`tx-memo-input-${key}`);
  const memoCount = document.getElementById(`tx-memo-count-${key}`);
  const memoErrEl = document.getElementById(`tx-memo-error-${key}`);
  const saveTplBtn = document.getElementById(`tx-save-tpl-btn-${key}`);

  if (nameInput) {
    nameInput.addEventListener('input', () => {
      draft.name = nameInput.value;
      nameCount.textContent = `${draft.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
      const nv = validateTransactionName(draft.name);
      nameErrEl.textContent = nv.error;
      onChange();
    });
  }

  if (memoInput) {
    memoInput.addEventListener('input', () => {
      draft.memo = memoInput.value;
      memoCount.textContent = `${draft.memo.length}/${MAX_MEMO_LENGTH}`;
      const mv = validateMemo(draft.memo);
      memoErrEl.textContent = mv.error;
      onChange();
    });
  }

  if (saveTplBtn) {
    saveTplBtn.addEventListener('click', () => {
      draft.saveAsTemplate = !draft.saveAsTemplate;
      saveTplBtn.classList.toggle('is-active', draft.saveAsTemplate);
      saveTplBtn.setAttribute('aria-pressed', String(draft.saveAsTemplate));
      const stateEl = saveTplBtn.querySelector('.template-toggle-row__state');
      if (stateEl) stateEl.textContent = draft.saveAsTemplate ? 'ON' : 'OFF';
      onFooterSync();
    });
  }

  bindReceiptAttachmentControls(paneEl, draft, key);
}

function bindReceiptAttachmentControls(paneEl, draft, key) {
  const thumbsEl = paneEl.querySelector(`#tx-receipt-thumbs-${key}`);
  const countEl = paneEl.querySelector(`#tx-receipt-count-${key}`);
  const cameraBtn = paneEl.querySelector(`#tx-receipt-camera-btn-${key}`);
  const libraryBtn = paneEl.querySelector(`#tx-receipt-library-btn-${key}`);
  const cameraInput = paneEl.querySelector(`#tx-receipt-camera-input-${key}`);
  const libraryInput = paneEl.querySelector(`#tx-receipt-library-input-${key}`);
  if (!thumbsEl) return;

  const removeReceiptItem = (kind, itemId) => {
    if (kind === 'pending') {
      const idx = draft.pendingReceipts.findIndex((p) => p.tempId === itemId);
      if (idx >= 0) {
        const [removed] = draft.pendingReceipts.splice(idx, 1);
        if (removed?.url) {
          try {
            URL.revokeObjectURL(removed.url);
          } catch {
            // 無視
          }
        }
      }
    } else if (kind === 'existing') {
      if (!draft.removedReceiptIds.includes(itemId)) {
        draft.removedReceiptIds.push(itemId);
      }
    }
    renderReceiptThumbs();
  };

  const renderReceiptThumbs = () => {
    if (!thumbsEl.isConnected) return;
    const orderedKeys = syncDraftReceiptOrder(draft);
    const total = orderedKeys.length;
    const atLimit = total >= MAX_RECEIPTS_PER_TX;

    if (countEl) countEl.textContent = `${total}/${MAX_RECEIPTS_PER_TX}`;
    if (cameraBtn) cameraBtn.disabled = atLimit;
    if (libraryBtn) libraryBtn.disabled = atLimit;

    if (total === 0) {
      thumbsEl.hidden = true;
      thumbsEl.innerHTML = '';
      return;
    }

    thumbsEl.hidden = false;
    const pendingById = new Map(draft.pendingReceipts.map((p) => [p.tempId, p]));
    const showReorder = total >= 2;
    const cardsHtml = [];

    for (let idx = 0; idx < orderedKeys.length; idx += 1) {
      const token = orderedKeys[idx];
      const sep = token.indexOf(':');
      const kind = token.slice(0, sep);
      const itemId = token.slice(sep + 1);
      const reorderBarHtml = showReorder
        ? `
          <div class="receipt-thumb__order">
            <button
              type="button"
              class="receipt-thumb__move-btn"
              data-receipt-move="${escapeHtml(token)}:-1"
              aria-label="写真を左へ移動"
              ${idx === 0 ? 'disabled' : ''}
            >${renderUiIcon('chevronLeft', 'receipt-thumb__move-svg')}</button>
            <button
              type="button"
              class="receipt-thumb__move-btn"
              data-receipt-move="${escapeHtml(token)}:1"
              aria-label="写真を右へ移動"
              ${idx === total - 1 ? 'disabled' : ''}
            >${renderUiIcon('chevronRight', 'receipt-thumb__move-svg')}</button>
          </div>
        `
        : '';

      if (kind === 'existing') {
        const loaded = draft.loadedReceiptMap.get(itemId);
        let boxHtml = '';
        if (loaded && loaded.url) {
          boxHtml = `
            <div class="receipt-thumb">
              <button
                type="button"
                class="receipt-thumb__open"
                data-receipt-open="existing:${escapeHtml(itemId)}"
                aria-label="写真を拡大表示"
              >
                <img src="${escapeHtml(loaded.url)}" alt="写真" class="receipt-thumb__img" loading="lazy">
              </button>
              <button
                type="button"
                class="receipt-thumb__remove"
                data-receipt-remove="existing:${escapeHtml(itemId)}"
                aria-label="この写真を削除"
              >${renderUiIcon('close', 'receipt-thumb__remove-svg')}</button>
            </div>
          `;
        } else if (loaded && loaded.missing) {
          boxHtml = `
            <div class="receipt-thumb receipt-thumb--placeholder">
              <button
                type="button"
                class="receipt-thumb__retry"
                data-receipt-retry="${escapeHtml(itemId)}"
                aria-label="写真を再取得"
              >
                ${renderUiIcon('refresh', 'receipt-thumb__placeholder-svg')}
                <span>未取得</span>
              </button>
              <button
                type="button"
                class="receipt-thumb__remove"
                data-receipt-remove="existing:${escapeHtml(itemId)}"
                aria-label="この写真を削除"
              >${renderUiIcon('close', 'receipt-thumb__remove-svg')}</button>
            </div>
          `;
        } else {
          boxHtml = `
            <div class="receipt-thumb receipt-thumb--loading">
              <span class="receipt-thumb__spinner" aria-hidden="true"></span>
              <button
                type="button"
                class="receipt-thumb__remove"
                data-receipt-remove="existing:${escapeHtml(itemId)}"
                aria-label="この写真を削除"
              >${renderUiIcon('close', 'receipt-thumb__remove-svg')}</button>
            </div>
          `;
        }
        cardsHtml.push(`<div class="receipt-thumb-slot">${boxHtml}${reorderBarHtml}</div>`);
      } else {
        const item = pendingById.get(itemId);
        if (!item) continue;
        const boxHtml = `
          <div class="receipt-thumb">
            <button
              type="button"
              class="receipt-thumb__open"
              data-receipt-open="pending:${escapeHtml(item.tempId)}"
              aria-label="追加した写真を拡大表示"
            >
              <img src="${escapeHtml(item.url)}" alt="追加した写真" class="receipt-thumb__img">
            </button>
            <button
              type="button"
              class="receipt-thumb__remove"
              data-receipt-remove="pending:${escapeHtml(item.tempId)}"
              aria-label="この写真を削除"
            >${renderUiIcon('close', 'receipt-thumb__remove-svg')}</button>
          </div>
        `;
        cardsHtml.push(`<div class="receipt-thumb-slot">${boxHtml}${reorderBarHtml}</div>`);
      }
    }

    thumbsEl.innerHTML = cardsHtml.join('');
  };

  const isDraftAlive = () => {
    if (!thumbsEl.isConnected || !state.sheet) return false;
    const matchesSheet = (s, seen = new Set()) => {
      if (!s || seen.has(s)) return false;
      seen.add(s);
      return (
        s.form === draft ||
        s.manualForm === draft ||
        s.templatePick === draft ||
        s.historyPick === draft ||
        matchesSheet(s.returnSheet, seen)
      );
    };
    return matchesSheet(state.sheet);
  };

  const setLoadedReceipt = (id, entry) => {
    const prev = draft.loadedReceiptMap.get(id);
    if (entry.missing && prev && prev.url) return;
    if (prev && prev.url && prev.url !== entry.url) {
      try {
        URL.revokeObjectURL(prev.url);
      } catch {
        // 無視
      }
    }
    draft.loadedReceiptMap.set(id, entry);
  };

  const loadExistingReceipts = async (retryOnlyId = null) => {
    if (!isDraftAlive()) return;
    const existingIds = getActiveExistingReceiptIds(draft);
    const idsToLoad = retryOnlyId
      ? [retryOnlyId]
      : existingIds.filter((id) => !draft.loadedReceiptMap.has(id));
    if (idsToLoad.length === 0) return;

    if (retryOnlyId) {
      const prev = draft.loadedReceiptMap.get(retryOnlyId);
      if (prev && prev.url) {
        try {
          URL.revokeObjectURL(prev.url);
        } catch {
          // 無視
        }
      }
      draft.loadedReceiptMap.delete(retryOnlyId);
      renderReceiptThumbs();
    }

    let localRecords = [];
    try {
      localRecords = await getReceiptsByIds(idsToLoad);
    } catch (err) {
      console.error('レシート読込エラー:', err);
    }
    if (!isDraftAlive()) return;
    const localMap = new Map(localRecords.map((r) => [r.id, r]));

    for (const id of idsToLoad) {
      if (!isDraftAlive()) return;
      const rec = localMap.get(id);
      if (rec && rec.blob) {
        setLoadedReceipt(id, {
          id: rec.id,
          url: URL.createObjectURL(rec.blob),
          blob: rec.blob,
          mimeType: rec.mimeType,
          ext: rec.ext,
          width: rec.width,
          height: rec.height,
          size: rec.size || rec.blob.size,
        });
        continue;
      }

      // ローカルに無い場合、GitHub 連携済み＆オンラインならオンデマンド取得
      try {
        const metaHint = state.receiptMetaMap.get(id) || null;
        const fetched = await ensureReceiptBlobFromGithub(id, metaHint, draft.id || '');
        if (!isDraftAlive()) return;
        if (fetched && fetched.blob) {
          setLoadedReceipt(id, {
            id: fetched.id,
            url: URL.createObjectURL(fetched.blob),
            blob: fetched.blob,
            mimeType: fetched.mimeType,
            ext: fetched.ext,
            width: fetched.width,
            height: fetched.height,
            size: fetched.size || fetched.blob.size,
          });
          continue;
        }
      } catch (err) {
        console.warn('GitHubからのレシート取得に失敗:', err);
      }

      if (!isDraftAlive()) return;
      setLoadedReceipt(id, { id, missing: true });
    }

    if (isDraftAlive()) {
      renderReceiptThumbs();
    }
  };

  let selectingFiles = false;

  const handleSelectedFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0 || selectingFiles) return;

    const remaining = MAX_RECEIPTS_PER_TX - getDraftReceiptCount(draft);
    if (remaining <= 0) {
      showToast(`写真は1明細につき最大${MAX_RECEIPTS_PER_TX}枚まで添付できます`, 'info');
      return;
    }

    const targets = files.slice(0, remaining);
    if (files.length > remaining) {
      showToast(
        `上限（最大${MAX_RECEIPTS_PER_TX}枚）のため先頭${targets.length}枚を取り込みます`,
        'info',
        3200
      );
    }

    selectingFiles = true;
    try {
      const total = targets.length;
      for (let i = 0; i < total; i += 1) {
        if (!isDraftAlive()) break;
        const result = await openReceiptCropModal(targets[i], {
          batchIndex: i + 1,
          batchTotal: total,
        });
        if (!result || result.action === 'stop') {
          // キャンセル・終了時は残りの連続取り込みを終了（それまでに確定した写真は保持）
          break;
        }
        if (result.action === 'skip' || !result.blob) {
          // この1枚だけスキップして次の写真へ進む
          continue;
        }
        if (!isDraftAlive()) break;

        const url = URL.createObjectURL(result.blob);
        draft.pendingReceipts.push({
          tempId: generateId('rcpt'),
          blob: result.blob,
          mimeType: result.mimeType,
          ext: result.ext,
          width: result.width,
          height: result.height,
          size: result.size,
          url,
        });
        renderReceiptThumbs();
      }
    } finally {
      selectingFiles = false;
    }
  };

  cameraBtn?.addEventListener('click', () => {
    if (!cameraInput || cameraBtn.disabled) return;
    cameraInput.value = '';
    cameraInput.click();
  });

  libraryBtn?.addEventListener('click', () => {
    if (!libraryInput || libraryBtn.disabled) return;
    libraryInput.value = '';
    libraryInput.click();
  });

  cameraInput?.addEventListener('change', () => {
    const files = Array.from(cameraInput.files || []);
    cameraInput.value = '';
    handleSelectedFiles(files);
  });

  libraryInput?.addEventListener('change', () => {
    const files = Array.from(libraryInput.files || []);
    libraryInput.value = '';
    handleSelectedFiles(files);
  });

  thumbsEl.addEventListener('click', (e) => {
    const moveBtn = e.target.closest('[data-receipt-move]');
    if (moveBtn) {
      const spec = moveBtn.getAttribute('data-receipt-move') || '';
      const lastColon = spec.lastIndexOf(':');
      if (lastColon > 0) {
        const token = spec.slice(0, lastColon);
        const delta = Number(spec.slice(lastColon + 1)) || 0;
        const order = syncDraftReceiptOrder(draft);
        const curIdx = order.indexOf(token);
        const nextIdx = curIdx + delta;
        if (curIdx >= 0 && nextIdx >= 0 && nextIdx < order.length) {
          [order[curIdx], order[nextIdx]] = [order[nextIdx], order[curIdx]];
          draft.receiptOrder = order;
          renderReceiptThumbs();
        }
      }
      return;
    }

    const removeBtn = e.target.closest('[data-receipt-remove]');
    if (removeBtn) {
      const raw = removeBtn.getAttribute('data-receipt-remove') || '';
      const sep = raw.indexOf(':');
      if (sep > 0) {
        removeReceiptItem(raw.slice(0, sep), raw.slice(sep + 1));
      }
      return;
    }

    const retryBtn = e.target.closest('[data-receipt-retry]');
    if (retryBtn) {
      const id = retryBtn.getAttribute('data-receipt-retry');
      loadExistingReceipts(id);
      return;
    }

    const openBtn = e.target.closest('[data-receipt-open]');
    if (!openBtn) return;
    const rawOpen = openBtn.getAttribute('data-receipt-open') || '';
    const openSep = rawOpen.indexOf(':');
    if (openSep <= 0) return;
    const targetKind = rawOpen.slice(0, openSep);
    const targetId = rawOpen.slice(openSep + 1);

    const orderedKeys = syncDraftReceiptOrder(draft);
    const pendingById = new Map(draft.pendingReceipts.map((p) => [p.tempId, p]));
    const viewerItems = [];
    for (const token of orderedKeys) {
      const sep = token.indexOf(':');
      const kind = token.slice(0, sep);
      const itemId = token.slice(sep + 1);
      if (kind === 'existing') {
        const loaded = draft.loadedReceiptMap.get(itemId);
        if (loaded && loaded.url) {
          viewerItems.push({ ...loaded, _kind: 'existing', _key: itemId });
        }
      } else {
        const p = pendingById.get(itemId);
        if (p) {
          viewerItems.push({
            id: p.tempId,
            url: p.url,
            blob: p.blob,
            mimeType: p.mimeType,
            ext: p.ext,
            width: p.width,
            height: p.height,
            size: p.size,
            _kind: 'pending',
            _key: p.tempId,
          });
        }
      }
    }

    const initialIdx = viewerItems.findIndex(
      (item) => item._kind === targetKind && item._key === targetId
    );
    if (initialIdx < 0) return;

    openReceiptViewerModal(viewerItems, initialIdx, {
      onDelete: (item) => {
        removeReceiptItem(item._kind, item._key);
        return true;
      },
    });
  });

  renderReceiptThumbs();
  loadExistingReceipts();
}

/* --- 共通：定型・固定費フォーム用タグ選択（フラグ・固定費） --- */
export function renderTagPickerFieldHtml({ key, flagged = false, fixedCost = false }) {
  const isFlagged = Boolean(flagged);
  const isFixed = Boolean(fixedCost);
  return `
    <div class="field-group" data-tag-picker="${escapeHtml(key)}">
      <span class="field-label">タグ</span>
      <div class="filter-option-grid">
        <button
          type="button"
          class="filter-option-btn filter-option-btn--flag ${isFlagged ? 'is-selected' : ''}"
          data-tag-toggle="flagged"
          aria-pressed="${isFlagged}"
        >
          <span class="filter-option-btn__icon filter-option-btn__icon--flag" aria-hidden="true">
            ${renderUiIcon(isFlagged ? 'flagFilled' : 'flag', 'filter-option-btn__svg')}
          </span>
          <span class="filter-option-btn__text">フラグ</span>
          <span class="filter-option-btn__check" aria-hidden="true">
            ${isFlagged ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
          </span>
        </button>
        <button
          type="button"
          class="filter-option-btn filter-option-btn--fixed ${isFixed ? 'is-selected' : ''}"
          data-tag-toggle="fixedCost"
          aria-pressed="${isFixed}"
        >
          <span class="filter-option-btn__icon filter-option-btn__icon--fixed" aria-hidden="true">
            ${renderUiIcon('repeat', 'filter-option-btn__svg')}
          </span>
          <span class="filter-option-btn__text">固定費</span>
          <span class="filter-option-btn__check" aria-hidden="true">
            ${isFixed ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
          </span>
        </button>
      </div>
    </div>
  `;
}

export function bindTagPickerField(
  scopeEl,
  { key, getFlagged, setFlagged, getFixedCost, setFixedCost }
) {
  const wrapEl = scopeEl.querySelector(`[data-tag-picker="${key}"]`);
  if (!wrapEl) return;

  const flagBtn = wrapEl.querySelector('[data-tag-toggle="flagged"]');
  const fixedBtn = wrapEl.querySelector('[data-tag-toggle="fixedCost"]');

  if (flagBtn) {
    flagBtn.addEventListener('click', () => {
      const next = !getFlagged();
      setFlagged(next);
      flagBtn.classList.toggle('is-selected', next);
      flagBtn.setAttribute('aria-pressed', String(next));
      const iconEl = flagBtn.querySelector('.filter-option-btn__icon--flag');
      if (iconEl) {
        iconEl.innerHTML = renderUiIcon(
          next ? 'flagFilled' : 'flag',
          'filter-option-btn__svg'
        );
      }
      const checkEl = flagBtn.querySelector('.filter-option-btn__check');
      if (checkEl) {
        checkEl.innerHTML = next ? renderUiIcon('check', 'filter-option-btn__check-svg') : '';
      }
    });
  }

  if (fixedBtn) {
    fixedBtn.addEventListener('click', () => {
      const next = !getFixedCost();
      setFixedCost(next);
      fixedBtn.classList.toggle('is-selected', next);
      fixedBtn.setAttribute('aria-pressed', String(next));
      const checkEl = fixedBtn.querySelector('.filter-option-btn__check');
      if (checkEl) {
        checkEl.innerHTML = next ? renderUiIcon('check', 'filter-option-btn__check-svg') : '';
      }
    });
  }
}
