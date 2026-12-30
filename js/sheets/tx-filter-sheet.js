/**
 * 月別画面・明細絞り込みポップアップ
 * - 収支（支出 / 収入）、タグ（フラグ / 固定費 / 任意タグ / 写真あり）をそれぞれ独立して選択可能
 * - 「カテゴリ」をタップするとアイコン付きカテゴリ一覧が下に展開し、複数選択可能
 * - タップ時は DOM を作り直さず差分のみ部分更新し、ちらつき・レイアウトズレを防止
 */

import { renderCategoryIcon, renderTagIcon, renderUiIcon } from '../icons.js';
import { escapeHtml, hexToRgba } from '../utils.js';
import { closeBottomSheet, openBottomSheet } from '../core/bottom-sheet.js';
import { MONTH_ALL_SCOPE_PAGE_SIZE } from '../core/constants.js';
import {
  dom,
  getCategoriesByType,
  getCategoryMap,
  getCustomTagConfig,
  getFixedCostTagConfig,
  getFlagTagConfig,
  state,
} from '../core/state.js';
import { closeOpenSwipeRow } from '../core/swipe-row.js';
import { focusWithoutScroll } from '../core/ui-feedback.js';
import { buildTagStyleAttr } from './tx-form-helpers.js';

/**
 * 絞り込み状態の整合性を補正（削除済みカテゴリ・選択種別と不整合なカテゴリを除外）
 */
export function sanitizeMonthFilterState() {
  const catMap = getCategoryMap();
  const validTypes = Array.isArray(state.monthFilterTypes)
    ? state.monthFilterTypes.filter((t) => t === 'expense' || t === 'income')
    : [];
  state.monthFilterTypes = [...new Set(validTypes)];

  const allowedTypeSet =
    state.monthFilterTypes.length === 1
      ? new Set(state.monthFilterTypes)
      : new Set(['expense', 'income']);

  const rawCatIds = Array.isArray(state.monthFilterCategoryIds)
    ? state.monthFilterCategoryIds
    : [];
  const seen = new Set();
  const cleaned = [];
  for (const id of rawCatIds) {
    if (seen.has(id)) continue;
    const cat = catMap.get(id);
    if (!cat || !allowedTypeSet.has(cat.type)) continue;
    seen.add(id);
    cleaned.push(id);
  }
  state.monthFilterCategoryIds = cleaned;
  if (!getCustomTagConfig()) {
    state.monthFilterCustomTag = false;
  }
}

/**
 * ポップアップ内で設定する絞り込み条件の有効件数を返す
 */
export function getActiveMonthFilterCount() {
  let count = 0;
  if (state.monthFilterTypes.length > 0) count += state.monthFilterTypes.length;
  if (state.monthFilterFlagged) count += 1;
  if (state.monthFilterFixedCost) count += 1;
  if (state.monthFilterCustomTag && getCustomTagConfig()) count += 1;
  if (state.monthFilterHasReceipt) count += 1;
  if (state.monthFilterCategoryIds.length > 0) {
    count += state.monthFilterCategoryIds.length;
  }
  return count;
}

export function openMonthFilterSheet({ onUpdate, getMatchCount } = {}) {
  closeOpenSwipeRow({ immediate: true });
  sanitizeMonthFilterState();

  let dirty = false;
  state.sheet = {
    mode: 'monthFilter',
    categoryListOpen: false,
    renderedCatScopeKey: null,
    markDirty: () => {
      dirty = true;
    },
    onClose: () => {
      if (dirty && typeof onUpdate === 'function') {
        onUpdate();
      }
    },
    getMatchCount: typeof getMatchCount === 'function' ? getMatchCount : null,
  };

  renderMonthFilterSheetContent();
  openBottomSheet();
}

function getOrderedFilterCategories(type) {
  const cats = getCategoriesByType(type);
  if (!state.favCatPinTop) return cats;
  return [...cats.filter((c) => c.favorite), ...cats.filter((c) => !c.favorite)];
}

function renderCategoryListRowsHtml(cats, selectedSet) {
  return cats
    .map((cat) => {
      const selected = selectedSet.has(cat.id);
      return `
        <button
          type="button"
          class="filter-cat-row ${selected ? 'is-selected' : ''}"
          data-filter-cat-id="${escapeHtml(cat.id)}"
          role="checkbox"
          aria-checked="${selected}"
        >
          <span
            class="cat-badge filter-cat-row__badge"
            style="background:${hexToRgba(cat.color, 0.14)}; color:${escapeHtml(cat.color)}"
          >
            ${renderCategoryIcon(cat.iconId, 'cat-badge__svg')}
          </span>
          <span class="filter-cat-row__name">
            ${escapeHtml(cat.name)}
            ${
              cat.favorite
                ? `<span class="filter-cat-row__star" aria-label="お気に入り">${renderUiIcon('starFilled', 'filter-cat-row__star-svg')}</span>`
                : ''
            }
          </span>
          <span class="filter-cat-row__check" aria-hidden="true">
            ${selected ? renderUiIcon('check', 'filter-cat-row__check-svg') : ''}
          </span>
        </button>
      `;
    })
    .join('');
}

function buildCategoryDrawerListHtml(showExpenseCats, showIncomeCats, selectedCatSet) {
  const showGroupHeadings = showExpenseCats && showIncomeCats;
  const expCats = showExpenseCats ? getOrderedFilterCategories('expense') : [];
  const incCats = showIncomeCats ? getOrderedFilterCategories('income') : [];

  if (expCats.length === 0 && incCats.length === 0) {
    return '<p class="subtle-empty-note">選択可能なカテゴリがありません</p>';
  }

  return `
    ${
      expCats.length > 0
        ? `
          ${showGroupHeadings ? '<div class="filter-cat-group-label">支出カテゴリ</div>' : ''}
          <div class="filter-cat-list" role="group" aria-label="支出カテゴリ絞り込み">
            ${renderCategoryListRowsHtml(expCats, selectedCatSet)}
          </div>
        `
        : ''
    }
    ${
      incCats.length > 0
        ? `
          ${showGroupHeadings ? '<div class="filter-cat-group-label">収入カテゴリ</div>' : ''}
          <div class="filter-cat-list" role="group" aria-label="収入カテゴリ絞り込み">
            ${renderCategoryListRowsHtml(incCats, selectedCatSet)}
          </div>
        `
        : ''
    }
  `;
}

function syncOptionButtonState(btn, selected, checkClass) {
  if (!btn) return;
  const wasSelected = btn.classList.contains('is-selected');
  if (wasSelected !== selected) {
    btn.classList.toggle('is-selected', selected);
    btn.setAttribute('aria-pressed', String(selected));
    const checkEl = btn.querySelector('.filter-option-btn__check');
    if (checkEl) {
      checkEl.innerHTML = selected ? renderUiIcon('check', checkClass) : '';
    }
  }
}

function syncFilterPopupUi({ animateDrawer = false, forceRebuildCats = false } = {}) {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'monthFilter') return;

  sanitizeMonthFilterState();

  const isExpenseOn = state.monthFilterTypes.includes('expense');
  const isIncomeOn = state.monthFilterTypes.includes('income');
  const flagCfg = getFlagTagConfig();
  const customCfg = getCustomTagConfig();
  const isFlaggedOn = Boolean(state.monthFilterFlagged);
  const isFixedOn = Boolean(state.monthFilterFixedCost);
  const isCustomTagOn = Boolean(customCfg && state.monthFilterCustomTag);
  const isHasReceiptOn = Boolean(state.monthFilterHasReceipt);
  const selectedCatSet = new Set(state.monthFilterCategoryIds);
  const selectedCatCount = selectedCatSet.size;
  const activeCount = getActiveMonthFilterCount();
  const matchCount = sheet.getMatchCount ? sheet.getMatchCount() : null;

  // 収支ボタン
  syncOptionButtonState(
    dom.sheetContent.querySelector('[data-filter-type="expense"]'),
    isExpenseOn,
    'filter-option-btn__check-svg'
  );
  syncOptionButtonState(
    dom.sheetContent.querySelector('[data-filter-type="income"]'),
    isIncomeOn,
    'filter-option-btn__check-svg'
  );

  // タグ・写真ありボタン
  const flagBtn = dom.sheetContent.querySelector('[data-filter-attr="flagged"]');
  const wasFlagged = flagBtn?.classList.contains('is-selected') ?? false;
  syncOptionButtonState(flagBtn, isFlaggedOn, 'filter-option-btn__check-svg');
  if (flagBtn && wasFlagged !== isFlaggedOn) {
    const flagIconEl = flagBtn.querySelector('.filter-option-btn__icon--custom-tag');
    if (flagIconEl) {
      flagIconEl.innerHTML = renderTagIcon(flagCfg.iconId, 'filter-option-btn__svg', {
        filled: isFlaggedOn,
      });
    }
  }
  syncOptionButtonState(
    dom.sheetContent.querySelector('[data-filter-attr="fixedCost"]'),
    isFixedOn,
    'filter-option-btn__check-svg'
  );
  const customTagBtn = dom.sheetContent.querySelector('[data-filter-attr="customTag"]');
  if (customTagBtn && customCfg) {
    const wasCustom = customTagBtn.classList.contains('is-selected');
    syncOptionButtonState(customTagBtn, isCustomTagOn, 'filter-option-btn__check-svg');
    if (wasCustom !== isCustomTagOn) {
      const iconEl = customTagBtn.querySelector('.filter-option-btn__icon--custom-tag');
      if (iconEl) {
        iconEl.innerHTML = renderTagIcon(customCfg.iconId, 'filter-option-btn__svg', {
          filled: isCustomTagOn,
        });
      }
    }
  }
  syncOptionButtonState(
    dom.sheetContent.querySelector('[data-filter-attr="hasReceipt"]'),
    isHasReceiptOn,
    'filter-option-btn__check-svg'
  );

  // カテゴリアコーディオン見出し
  const accBtn = document.getElementById('filter-cat-accordion-btn');
  const accSummary = document.getElementById('filter-cat-accordion-summary');
  if (accBtn) {
    accBtn.classList.toggle('is-open', Boolean(sheet.categoryListOpen));
    accBtn.classList.toggle('has-selection', selectedCatCount > 0);
    accBtn.setAttribute('aria-expanded', String(Boolean(sheet.categoryListOpen)));
    if (sheet.categoryListOpen) {
      accBtn.setAttribute('aria-controls', 'filter-cat-drawer');
    } else {
      accBtn.removeAttribute('aria-controls');
    }
  }
  if (accSummary) {
    accSummary.textContent = selectedCatCount > 0 ? `${selectedCatCount}件選択` : 'すべて';
    accSummary.classList.toggle('is-active', selectedCatCount > 0);
  }

  // カテゴリ一覧ドロワー（DOMを作り直さず差分のみ反映）
  const drawerEl = document.getElementById('filter-cat-drawer');
  const drawerListEl = document.getElementById('filter-cat-drawer-list');
  const drawerCountEl = document.getElementById('filter-cat-drawer-count');
  const catClearBtn = document.getElementById('filter-cat-clear-btn');

  if (drawerEl && drawerListEl) {
    if (!sheet.categoryListOpen) {
      drawerEl.hidden = true;
      drawerEl.classList.remove('is-animating-in');
    } else {
      const showExpenseCats = state.monthFilterTypes.length === 0 || isExpenseOn;
      const showIncomeCats = state.monthFilterTypes.length === 0 || isIncomeOn;
      const catScopeKey = `${showExpenseCats ? 1 : 0}:${showIncomeCats ? 1 : 0}`;

      if (forceRebuildCats || sheet.renderedCatScopeKey !== catScopeKey) {
        drawerListEl.innerHTML = buildCategoryDrawerListHtml(
          showExpenseCats,
          showIncomeCats,
          selectedCatSet
        );
        sheet.renderedCatScopeKey = catScopeKey;
      } else {
        drawerListEl.querySelectorAll('[data-filter-cat-id]').forEach((row) => {
          const catId = row.getAttribute('data-filter-cat-id');
          const selected = selectedCatSet.has(catId);
          if (row.classList.contains('is-selected') !== selected) {
            row.classList.toggle('is-selected', selected);
            row.setAttribute('aria-checked', String(selected));
            const checkEl = row.querySelector('.filter-cat-row__check');
            if (checkEl) {
              checkEl.innerHTML = selected
                ? renderUiIcon('check', 'filter-cat-row__check-svg')
                : '';
            }
          }
        });
      }

      if (drawerCountEl) {
        drawerCountEl.textContent =
          selectedCatCount > 0 ? `${selectedCatCount}件選択中` : '複数選択できます';
        drawerCountEl.classList.toggle('is-empty', selectedCatCount === 0);
      }
      if (catClearBtn) {
        const wasFocused =
          document.activeElement === catClearBtn && catClearBtn.matches(':focus-visible');
        catClearBtn.disabled = selectedCatCount === 0;
        if (wasFocused && catClearBtn.disabled && accBtn) {
          focusWithoutScroll(accBtn);
        }
      }

      if (drawerEl.hidden) {
        drawerEl.hidden = false;
        if (animateDrawer) {
          drawerEl.classList.remove('is-animating-in');
          void drawerEl.offsetWidth;
          drawerEl.classList.add('is-animating-in');
        }
      }
    }
  }

  // フッターボタン
  const resetBtn = document.getElementById('filter-popup-reset-btn');
  const doneBtn = document.getElementById('filter-popup-done-btn');
  if (resetBtn) {
    const wasFocused =
      document.activeElement === resetBtn && resetBtn.matches(':focus-visible');
    resetBtn.disabled = activeCount === 0;
    if (wasFocused && resetBtn.disabled && doneBtn) {
      focusWithoutScroll(doneBtn);
    }
  }
  if (doneBtn) {
    doneBtn.textContent =
      matchCount !== null ? `完了（${matchCount.toLocaleString('ja-JP')}件）` : '完了';
  }
}

export function renderMonthFilterSheetContent() {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'monthFilter') return;

  sanitizeMonthFilterState();
  sheet.renderedCatScopeKey = null;

  const isExpenseOn = state.monthFilterTypes.includes('expense');
  const isIncomeOn = state.monthFilterTypes.includes('income');
  const flagCfg = getFlagTagConfig();
  const fixedCfg = getFixedCostTagConfig();
  const customCfg = getCustomTagConfig();
  const isFlaggedOn = Boolean(state.monthFilterFlagged);
  const isFixedOn = Boolean(state.monthFilterFixedCost);
  const isCustomTagOn = Boolean(customCfg && state.monthFilterCustomTag);
  const isHasReceiptOn = Boolean(state.monthFilterHasReceipt);
  const selectedCatCount = state.monthFilterCategoryIds.length;
  const activeCount = getActiveMonthFilterCount();
  const matchCount = sheet.getMatchCount ? sheet.getMatchCount() : null;

  dom.sheetContent.innerHTML = `
    <div class="filter-popup">
      <div class="filter-popup__header">
        <div class="filter-popup__title-wrap">
          <span class="filter-popup__title-icon" aria-hidden="true">${renderUiIcon('filter', 'filter-popup__title-svg')}</span>
          <h2 id="sheet-title" class="sheet-title">絞り込み</h2>
        </div>
        <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
          ${renderUiIcon('close', 'sheet-close-btn__svg')}
        </button>
      </div>

      <div class="filter-popup__body">
        <!-- 収支 -->
        <section class="filter-popup__section" aria-label="収支で絞り込み">
          <h3 class="filter-popup__label">収支</h3>
          <div class="filter-option-grid">
            <button
              type="button"
              class="filter-option-btn filter-option-btn--expense ${isExpenseOn ? 'is-selected' : ''}"
              data-filter-type="expense"
              aria-pressed="${isExpenseOn}"
            >
              <span class="filter-option-btn__dot filter-option-btn__dot--expense" aria-hidden="true"></span>
              <span class="filter-option-btn__text">支出</span>
              <span class="filter-option-btn__check" aria-hidden="true">
                ${isExpenseOn ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
              </span>
            </button>
            <button
              type="button"
              class="filter-option-btn filter-option-btn--income ${isIncomeOn ? 'is-selected' : ''}"
              data-filter-type="income"
              aria-pressed="${isIncomeOn}"
            >
              <span class="filter-option-btn__dot filter-option-btn__dot--income" aria-hidden="true"></span>
              <span class="filter-option-btn__text">収入</span>
              <span class="filter-option-btn__check" aria-hidden="true">
                ${isIncomeOn ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
              </span>
            </button>
          </div>
        </section>

        <!-- タグ・写真あり -->
        <section class="filter-popup__section" aria-label="タグ・写真ありで絞り込み">
          <h3 class="filter-popup__label">タグ</h3>
          <div class="filter-option-grid">
            <button
              type="button"
              class="filter-option-btn filter-option-btn--custom-tag ${isFlaggedOn ? 'is-selected' : ''}"
              style="${buildTagStyleAttr(flagCfg.color)}"
              data-filter-attr="flagged"
              aria-pressed="${isFlaggedOn}"
            >
              <span class="filter-option-btn__icon filter-option-btn__icon--custom-tag" aria-hidden="true">
                ${renderTagIcon(flagCfg.iconId, 'filter-option-btn__svg', { filled: isFlaggedOn })}
              </span>
              <span class="filter-option-btn__text">${escapeHtml(flagCfg.name)}</span>
              <span class="filter-option-btn__check" aria-hidden="true">
                ${isFlaggedOn ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
              </span>
            </button>
            <button
              type="button"
              class="filter-option-btn filter-option-btn--fixed ${isFixedOn ? 'is-selected' : ''}"
              data-filter-attr="fixedCost"
              aria-pressed="${isFixedOn}"
            >
              <span class="filter-option-btn__icon filter-option-btn__icon--fixed" aria-hidden="true">
                ${renderTagIcon(fixedCfg.iconId, 'filter-option-btn__svg')}
              </span>
              <span class="filter-option-btn__text">${escapeHtml(fixedCfg.name)}</span>
              <span class="filter-option-btn__check" aria-hidden="true">
                ${isFixedOn ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
              </span>
            </button>
            ${
              customCfg
                ? `
                  <button
                    type="button"
                    class="filter-option-btn filter-option-btn--custom-tag ${isCustomTagOn ? 'is-selected' : ''}"
                    style="${buildTagStyleAttr(customCfg.color)}"
                    data-filter-attr="customTag"
                    aria-pressed="${isCustomTagOn}"
                  >
                    <span class="filter-option-btn__icon filter-option-btn__icon--custom-tag" aria-hidden="true">
                      ${renderTagIcon(customCfg.iconId, 'filter-option-btn__svg', { filled: isCustomTagOn })}
                    </span>
                    <span class="filter-option-btn__text">${escapeHtml(customCfg.name)}</span>
                    <span class="filter-option-btn__check" aria-hidden="true">
                      ${isCustomTagOn ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
                    </span>
                  </button>
                `
                : ''
            }
            <button
              type="button"
              class="filter-option-btn filter-option-btn--photo ${isHasReceiptOn ? 'is-selected' : ''}"
              data-filter-attr="hasReceipt"
              aria-pressed="${isHasReceiptOn}"
            >
              <span class="filter-option-btn__icon filter-option-btn__icon--photo" aria-hidden="true">
                ${renderUiIcon('image', 'filter-option-btn__svg')}
              </span>
              <span class="filter-option-btn__text">写真あり</span>
              <span class="filter-option-btn__check" aria-hidden="true">
                ${isHasReceiptOn ? renderUiIcon('check', 'filter-option-btn__check-svg') : ''}
              </span>
            </button>
          </div>
        </section>

        <!-- カテゴリ（タップでアイコン付き一覧を下に展開・複数選択） -->
        <section class="filter-popup__section" aria-label="カテゴリで絞り込み">
          <button
            type="button"
            class="filter-cat-accordion ${sheet.categoryListOpen ? 'is-open' : ''} ${selectedCatCount > 0 ? 'has-selection' : ''}"
            id="filter-cat-accordion-btn"
            aria-expanded="${Boolean(sheet.categoryListOpen)}"
            ${sheet.categoryListOpen ? 'aria-controls="filter-cat-drawer"' : ''}
          >
            <span class="filter-cat-accordion__left">
              <span class="filter-cat-accordion__icon" aria-hidden="true">
                ${renderCategoryIcon('tag', 'filter-cat-accordion__svg')}
              </span>
              <span class="filter-cat-accordion__title">カテゴリ</span>
            </span>
            <span class="filter-cat-accordion__right">
              <span
                class="filter-cat-accordion__summary tabular-nums ${selectedCatCount > 0 ? 'is-active' : ''}"
                id="filter-cat-accordion-summary"
              >
                ${selectedCatCount > 0 ? `${selectedCatCount}件選択` : 'すべて'}
              </span>
              <span class="filter-cat-accordion__chevron" aria-hidden="true">
                ${renderUiIcon('chevronRight', 'filter-cat-accordion__chevron-svg')}
              </span>
            </span>
          </button>

          <div class="filter-cat-drawer" id="filter-cat-drawer" hidden>
            <div class="filter-cat-drawer__bar">
              <span class="filter-cat-drawer__count tabular-nums" id="filter-cat-drawer-count"></span>
              <button type="button" class="filter-cat-drawer__clear" id="filter-cat-clear-btn">選択を解除</button>
            </div>
            <div id="filter-cat-drawer-list"></div>
          </div>
        </section>
      </div>

      <div class="filter-popup__footer">
        <button
          type="button"
          class="btn btn--secondary filter-popup__reset-btn"
          id="filter-popup-reset-btn"
          ${activeCount > 0 ? '' : 'disabled'}
        >リセット</button>
        <button
          type="button"
          class="btn btn--primary btn--grow"
          id="filter-popup-done-btn"
        >${matchCount !== null ? `完了（${matchCount.toLocaleString('ja-JP')}件）` : '完了'}</button>
      </div>
    </div>
  `;

  const drawerEl = document.getElementById('filter-cat-drawer');
  if (drawerEl) {
    drawerEl.addEventListener('animationend', () => {
      drawerEl.classList.remove('is-animating-in');
    });
  }

  if (sheet.categoryListOpen) {
    syncFilterPopupUi({ animateDrawer: false, forceRebuildCats: true });
  }

  const notifyAndSync = () => {
    state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
    sanitizeMonthFilterState();
    if (sheet.markDirty) sheet.markDirty();
    syncFilterPopupUi();
  };

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  document.getElementById('filter-popup-done-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  document.getElementById('filter-popup-reset-btn').addEventListener('click', () => {
    state.monthFilterTypes = [];
    state.monthFilterFlagged = false;
    state.monthFilterFixedCost = false;
    state.monthFilterCustomTag = false;
    state.monthFilterHasReceipt = false;
    state.monthFilterCategoryIds = [];
    notifyAndSync();
  });

  dom.sheetContent.querySelectorAll('[data-filter-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetType = btn.getAttribute('data-filter-type');
      const idx = state.monthFilterTypes.indexOf(targetType);
      if (idx >= 0) {
        state.monthFilterTypes = state.monthFilterTypes.filter((t) => t !== targetType);
      } else {
        state.monthFilterTypes = [...state.monthFilterTypes, targetType];
      }
      notifyAndSync();
    });
  });

  dom.sheetContent.querySelectorAll('[data-filter-attr]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const attr = btn.getAttribute('data-filter-attr');
      if (attr === 'flagged') {
        state.monthFilterFlagged = !state.monthFilterFlagged;
      } else if (attr === 'fixedCost') {
        state.monthFilterFixedCost = !state.monthFilterFixedCost;
      } else if (attr === 'customTag') {
        state.monthFilterCustomTag = !state.monthFilterCustomTag;
      } else if (attr === 'hasReceipt') {
        state.monthFilterHasReceipt = !state.monthFilterHasReceipt;
      }
      notifyAndSync();
    });
  });

  document
    .getElementById('filter-cat-accordion-btn')
    .addEventListener('click', () => {
      sheet.categoryListOpen = !sheet.categoryListOpen;
      syncFilterPopupUi({ animateDrawer: sheet.categoryListOpen });
      if (sheet.categoryListOpen) {
        requestAnimationFrame(() => {
          const accBtn = document.getElementById('filter-cat-accordion-btn');
          if (accBtn && typeof accBtn.scrollIntoView === 'function') {
            accBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }
        });
      }
    });

  document.getElementById('filter-cat-clear-btn').addEventListener('click', () => {
    state.monthFilterCategoryIds = [];
    notifyAndSync();
  });

  document.getElementById('filter-cat-drawer-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-filter-cat-id]');
    if (!row) return;
    const catId = row.getAttribute('data-filter-cat-id');
    if (!catId) return;
    if (state.monthFilterCategoryIds.includes(catId)) {
      state.monthFilterCategoryIds = state.monthFilterCategoryIds.filter(
        (id) => id !== catId
      );
    } else {
      state.monthFilterCategoryIds = [...state.monthFilterCategoryIds, catId];
    }
    notifyAndSync();
  });
}
