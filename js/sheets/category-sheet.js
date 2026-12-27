/**
 * カテゴリ作成・編集ボトムシート（カラーパレット・アイコン選択・保存）
 */

import { isQuotaExceededError, putCategory } from '../db.js';
import {
  CATEGORY_ICONS,
  ICON_GROUPS,
  ICON_MAP,
  renderCategoryIcon,
  renderUiIcon,
} from '../icons.js';
import {
  MAX_CATEGORY_NAME_LENGTH,
  escapeHtml,
  generateId,
  hexToRgba,
  isValidHexColor,
  normalizeHexColor,
  validateCategoryName,
} from '../utils.js';
import { closeBottomSheet, openBottomSheet } from '../core/bottom-sheet.js';
import { COLOR_PALETTE_ROWS } from '../core/constants.js';
import { renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getCategoriesByType,
  sortCategories,
  state,
  syncDerivedLists,
} from '../core/state.js';
import { closeOpenSwipeRow } from '../core/swipe-row.js';
import {
  renderClearableInputHtml,
  showQuotaErrorToast,
  showToast,
  syncInputClearButton,
} from '../core/ui-feedback.js';
import { renderRecurringSheetContent, renderTemplateSheetContent } from './recurring-sheet.js';
import { renderTransactionSheetContent } from './tx-add-sheet.js';
import { sheetPagerState } from './tx-form-helpers.js';
import { abortCategoryReorder, renderCategoriesView } from '../views/categories.js';

export function openCategorySheet(existingCat, type, { returnSheet = null } = {}) {
  const isEdit = Boolean(existingCat);
  const form = {
    isEdit,
    id: isEdit ? existingCat.id : null,
    type: isEdit ? existingCat.type : type,
    isSystem: isEdit ? Boolean(existingCat.isSystem) : false,
    favorite: isEdit ? Boolean(existingCat.favorite) : false,
    order: isEdit ? existingCat.order : null,
    name: isEdit ? existingCat.name : '',
    color: isEdit ? existingCat.color.toUpperCase() : '#3B82F6',
    hexInput: isEdit ? existingCat.color.toUpperCase() : '#3B82F6',
    iconId: isEdit ? existingCat.iconId : 'tag',
    iconGroup: 'all',
  };

  state.sheet = { mode: 'category', form, returnSheet };
  dom.sheetPanel.classList.remove('sheet-panel--add');
  renderCategorySheetContent();
  dom.sheetContent.scrollTop = 0;
  if (dom.sheetOverlay.hidden || !dom.sheetOverlay.classList.contains('is-open')) {
    openBottomSheet();
  }
}

export function restoreReturnSheet(returnSheet) {
  if (!returnSheet) {
    closeBottomSheet({ force: true });
    return;
  }
  closeOpenSwipeRow({ immediate: true });
  abortCategoryReorder();
  sheetPagerState.active = null;
  state.sheet = returnSheet;
  dom.sheetPanel.classList.toggle(
    'sheet-panel--add',
    returnSheet.mode === 'transaction'
  );
  if (returnSheet.mode === 'transaction') {
    renderTransactionSheetContent();
  } else if (returnSheet.mode === 'template') {
    renderTemplateSheetContent();
  } else if (returnSheet.mode === 'recurring') {
    renderRecurringSheetContent();
  } else {
    closeBottomSheet({ force: true });
    return;
  }
  dom.sheetContent.scrollTop = 0;
}

function renderCategorySheetContent() {
  const { form } = state.sheet;
  const nameVal = form.isSystem
    ? { valid: true, value: form.name, error: '' }
    : validateCategoryName(form.name);
  const normalizedHex = normalizeHexColor(form.hexInput);
  const hexValid = isValidHexColor(normalizedHex);
  const previewColor = hexValid ? normalizedHex : form.color;
  const canSave = nameVal.valid && hexValid;

  const paletteHtml = COLOR_PALETTE_ROWS.map(
    (row) => `
      <div class="color-palette__row">
        ${row
          .map((hex) => {
            const active = previewColor.toUpperCase() === hex;
            return `
              <button
                type="button"
                class="color-swatch ${active ? 'is-selected' : ''}"
                style="background:${hex}"
                data-palette-color="${hex}"
                aria-label="色 ${hex}"
                aria-pressed="${active}"
              ></button>
            `;
          })
          .join('')}
      </div>
    `
  ).join('');

  const renderFilteredIconsHtml = () => {
    const filtered =
      form.iconGroup === 'all'
        ? CATEGORY_ICONS
        : CATEGORY_ICONS.filter((ic) => ic.group === form.iconGroup);
    return filtered
      .map((ic) => {
        const selected = ic.id === form.iconId;
        return `
          <button
            type="button"
            class="icon-picker__item ${selected ? 'is-selected' : ''}"
            data-pick-icon="${escapeHtml(ic.id)}"
            aria-label="${escapeHtml(ic.label)}"
            aria-pressed="${selected}"
            title="${escapeHtml(ic.label)}"
          >
            ${renderCategoryIcon(ic.id, 'icon-picker__svg')}
            <span class="icon-picker__label">${escapeHtml(ic.label)}</span>
          </button>
        `;
      })
      .join('');
  };

  const iconGroupsHtml = ICON_GROUPS.map((grp) => {
    const active = grp.id === form.iconGroup;
    return `
      <button
        type="button"
        class="filter-chip ${active ? 'is-active' : ''}"
        data-icon-group="${escapeHtml(grp.id)}"
        aria-pressed="${active}"
      >${escapeHtml(grp.label)}</button>
    `;
  }).join('');

  const selectedIconLabel = ICON_MAP.get(form.iconId)?.label || 'その他';

  const hasReturnSheet = Boolean(state.sheet?.returnSheet);
  const returnBackLabel =
    state.sheet?.returnSheet?.mode === 'transaction' && state.sheet.returnSheet.isEdit
      ? '編集に戻る'
      : '入力に戻る';

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      ${
        hasReturnSheet
          ? `<button type="button" class="pane-back-btn" id="cat-sheet-back-btn">
              ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
              <span>${returnBackLabel}</span>
            </button>`
          : ''
      }
      <h2 id="sheet-title" class="sheet-title">
        ${form.isEdit ? 'カテゴリを編集' : `${form.type === 'expense' ? '支出' : '収入'}カテゴリを追加`}
      </h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="${hasReturnSheet ? '入力画面へ戻る' : '閉じる'}">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="cat-form" class="sheet-form" novalidate>
      <!-- ライブプレビュー -->
      <div class="cat-preview-card">
        <span
          id="cat-preview-badge"
          class="cat-badge cat-badge--lg"
          style="background:${hexToRgba(previewColor, 0.16)}; color:${escapeHtml(previewColor)}"
        >
          ${renderCategoryIcon(form.iconId, 'cat-badge__svg')}
        </span>
        <div class="cat-preview-card__text">
          <span id="cat-preview-name" class="cat-preview-card__name">${escapeHtml(form.name.trim() || 'カテゴリ名')}</span>
          <span class="cat-preview-card__sub">${form.type === 'expense' ? '支出カテゴリ' : '収入カテゴリ'}</span>
        </div>
      </div>

      <!-- カテゴリ名 -->
      <div class="field-group">
        <div class="field-label-row">
          <label class="field-label" for="cat-name-input">カテゴリ名</label>
          <span id="cat-name-count" class="char-count tabular-nums">${form.name.trim().length}/${MAX_CATEGORY_NAME_LENGTH}</span>
        </div>
        ${
          form.isSystem
            ? `<input
                type="text"
                id="cat-name-input"
                class="text-input"
                maxlength="${MAX_CATEGORY_NAME_LENGTH}"
                placeholder="例：食費、カフェ、サブスク"
                value="${escapeHtml(form.name)}"
                disabled
              >`
            : renderClearableInputHtml(
                'cat-name-input',
                `<input
                  type="text"
                  id="cat-name-input"
                  class="text-input"
                  maxlength="${MAX_CATEGORY_NAME_LENGTH}"
                  placeholder="例：食費、カフェ、サブスク"
                  value="${escapeHtml(form.name)}"
                >`,
                Boolean(form.name)
              )
        }
        ${
          form.isSystem
            ? '<p class="field-hint">「未分類」は名称・種別を変更できません。色とアイコンのみ変更できます。</p>'
            : `<p id="cat-name-error" class="field-error">${escapeHtml(nameVal.error)}</p>`
        }
      </div>

      <!-- カラー選択（PowerPoint風パレット ＋ ピッカー ＋ HEXコード双方向同期） -->
      <div class="field-group">
        <span class="field-label">カラー</span>
        <div class="color-palette" id="cat-color-palette">
          ${paletteHtml}
        </div>
        <div class="color-custom-row">
          <label class="color-picker-wrap" for="cat-color-picker">
            <input
              type="color"
              id="cat-color-picker"
              class="color-picker-input"
              value="${escapeHtml(previewColor)}"
              aria-label="カラーピッカーで任意の色を選択"
            >
            <span class="color-picker-label">カスタム色</span>
          </label>
          <div class="hex-input-wrap">
            <label class="sr-only" for="cat-hex-input">HEXカラーコード</label>
            ${renderClearableInputHtml(
              'cat-hex-input',
              `<input
                type="text"
                id="cat-hex-input"
                class="text-input hex-input tabular-nums"
                value="${escapeHtml(form.hexInput)}"
                maxlength="7"
                spellcheck="false"
                autocomplete="off"
                placeholder="#3B82F6"
                aria-invalid="${!hexValid}"
              >`,
              Boolean(form.hexInput)
            )}
          </div>
        </div>
        <p id="cat-color-error" class="field-error">${
          hexValid ? '' : '#RRGGBB形式（例: #FF6B6B）で入力してください'
        }</p>
      </div>

      <!-- SVGアイコン選択（全100種＋ジャンルフィルタ） -->
      <div class="field-group">
        <div class="field-label-row">
          <span class="field-label">アイコン（全${CATEGORY_ICONS.length}種）</span>
          <span id="cat-icon-selected-label" class="char-count">${escapeHtml(selectedIconLabel)}</span>
        </div>
        <div class="filter-chip-row" id="cat-icon-groups" role="group" aria-label="アイコンジャンル絞込">
          ${iconGroupsHtml}
        </div>
        <div class="icon-picker-grid" id="cat-icon-grid">
          ${renderFilteredIconsHtml()}
        </div>
      </div>

      <div class="sheet-footer">
        <button type="submit" class="btn btn--primary btn--grow" id="cat-save-btn" ${canSave ? '' : 'disabled'}>
          保存する
        </button>
      </div>
    </form>
  `;

  const catBackBtn = document.getElementById('cat-sheet-back-btn');
  if (catBackBtn) {
    catBackBtn.addEventListener('click', () => {
      closeBottomSheet();
    });
  }
  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const nameInput = document.getElementById('cat-name-input');
  const nameCount = document.getElementById('cat-name-count');
  const nameErrorEl = document.getElementById('cat-name-error');
  const previewName = document.getElementById('cat-preview-name');
  const previewBadge = document.getElementById('cat-preview-badge');
  const colorPicker = document.getElementById('cat-color-picker');
  const hexInput = document.getElementById('cat-hex-input');
  const colorErrorEl = document.getElementById('cat-color-error');
  const saveBtn = document.getElementById('cat-save-btn');

  const syncCategoryUi = () => {
    syncInputClearButton(hexInput);
    const nv = form.isSystem
      ? { valid: true, value: form.name, error: '' }
      : validateCategoryName(form.name);
    const normHex = normalizeHexColor(form.hexInput);
    const hv = isValidHexColor(normHex);

    if (nameErrorEl) nameErrorEl.textContent = nv.error;
    nameCount.textContent = `${form.name.trim().length}/${MAX_CATEGORY_NAME_LENGTH}`;
    previewName.textContent = form.name.trim() || 'カテゴリ名';

    if (hv) {
      form.color = normHex;
      colorPicker.value = normHex;
      colorErrorEl.textContent = '';
      hexInput.setAttribute('aria-invalid', 'false');
      previewBadge.style.background = hexToRgba(normHex, 0.16);
      previewBadge.style.color = normHex;
      dom.sheetContent.querySelectorAll('[data-palette-color]').forEach((sw) => {
        const match = sw.getAttribute('data-palette-color') === normHex;
        sw.classList.toggle('is-selected', match);
        sw.setAttribute('aria-pressed', String(match));
      });
    } else {
      colorErrorEl.textContent = '#RRGGBB形式（例: #FF6B6B）で入力してください';
      hexInput.setAttribute('aria-invalid', 'true');
    }

    saveBtn.disabled = !(nv.valid && hv);
  };

  if (!form.isSystem) {
    nameInput.addEventListener('input', () => {
      form.name = nameInput.value;
      syncCategoryUi();
    });
  }

  // パレットクリック → ピッカー & HEX 同期
  dom.sheetContent.querySelectorAll('[data-palette-color]').forEach((sw) => {
    sw.addEventListener('click', () => {
      const hex = sw.getAttribute('data-palette-color');
      form.color = hex;
      form.hexInput = hex;
      hexInput.value = hex;
      syncCategoryUi();
    });
  });

  // ネイティブカラーピッカー → パレット & HEX 同期
  colorPicker.addEventListener('input', () => {
    const hex = colorPicker.value.toUpperCase();
    form.color = hex;
    form.hexInput = hex;
    hexInput.value = hex;
    syncCategoryUi();
  });

  // HEXテキスト入力 → パレット & ピッカー 同期
  hexInput.addEventListener('input', () => {
    form.hexInput = hexInput.value;
    syncCategoryUi();
  });
  hexInput.addEventListener('blur', () => {
    const norm = normalizeHexColor(hexInput.value);
    if (isValidHexColor(norm)) {
      form.hexInput = norm;
      hexInput.value = norm;
      syncCategoryUi();
    }
  });

  // アイコン選択＆ジャンルフィルタ（スクロール位置を保ちつつ部分更新）
  const iconGridEl = document.getElementById('cat-icon-grid');
  const iconSelectedLabelEl = document.getElementById('cat-icon-selected-label');

  const bindIconButtons = () => {
    iconGridEl.querySelectorAll('[data-pick-icon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.iconId = btn.getAttribute('data-pick-icon');
        previewBadge.innerHTML = renderCategoryIcon(form.iconId, 'cat-badge__svg');
        if (iconSelectedLabelEl) {
          iconSelectedLabelEl.textContent = ICON_MAP.get(form.iconId)?.label || '';
        }
        iconGridEl.querySelectorAll('[data-pick-icon]').forEach((el) => {
          const sel = el.getAttribute('data-pick-icon') === form.iconId;
          el.classList.toggle('is-selected', sel);
          el.setAttribute('aria-pressed', String(sel));
        });
      });
    });
  };
  bindIconButtons();

  dom.sheetContent.querySelectorAll('[data-icon-group]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const nextGroup = chip.getAttribute('data-icon-group');
      if (nextGroup === form.iconGroup) return;
      form.iconGroup = nextGroup;
      dom.sheetContent.querySelectorAll('[data-icon-group]').forEach((el) => {
        const active = el.getAttribute('data-icon-group') === nextGroup;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', String(active));
      });
      iconGridEl.innerHTML = renderFilteredIconsHtml();
      iconGridEl.scrollTop = 0;
      bindIconButtons();
    });
  });

  document.getElementById('cat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveCategory(form);
  });
}

async function handleSaveCategory(form) {
  const nv = form.isSystem
    ? { valid: true, value: form.name }
    : validateCategoryName(form.name);
  const normHex = normalizeHexColor(form.hexInput);
  if (!nv.valid || !isValidHexColor(normHex)) return;

  let order = form.order;
  if (!form.isEdit) {
    // 新規作成時は「未分類」の直前（または既存通常カテゴリの末尾）に配置
    const sameType = getCategoriesByType(form.type);
    const nonSystem = sameType.filter((c) => !c.isSystem);
    const maxNonSysOrder = nonSystem.reduce((m, c) => Math.max(m, c.order), 0);
    order = maxNonSysOrder + 1;
  }

  const category = {
    id: form.isEdit ? form.id : generateId('cat'),
    name: form.isSystem ? form.name : nv.value,
    type: form.type,
    color: normHex,
    iconId: form.iconId,
    order,
    isSystem: form.isSystem,
  };
  if (form.favorite) {
    category.favorite = true;
  }

  const returnSheet =
    state.sheet?.mode === 'category' ? state.sheet.returnSheet : null;

  const snapshot = state.allCategories;
  if (form.isEdit) {
    state.allCategories = sortCategories(
      state.allCategories.map((c) => (c.id === category.id ? category : c))
    );
  } else {
    state.allCategories = sortCategories([...state.allCategories, category]);
  }
  syncDerivedLists();

  if (returnSheet) {
    restoreReturnSheet(returnSheet);
    renderCurrentRoute('none');
  } else {
    closeBottomSheet({ force: true });
    renderCategoriesView();
  }
  showToast(
    form.isEdit ? 'カテゴリを更新しました' : 'カテゴリを追加しました',
    'success'
  );

  try {
    await putCategory(category);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    if (returnSheet && state.sheet === returnSheet) {
      restoreReturnSheet(returnSheet);
    }
    if (state.route?.view === 'categories') {
      renderCategoriesView();
    } else {
      renderCurrentRoute('none');
    }
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('カテゴリの保存に失敗しました。', 'error');
    }
  }
}
