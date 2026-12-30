/**
 * タグ追加・編集ボトムシート（フラグ／固定費アイコン／任意タグ1件）
 */

import { clearAllCustomTags, isQuotaExceededError } from '../db.js';
import {
  ICON_GROUPS,
  TAG_ICON_CHOICES,
  TAG_ICON_MAP,
  renderTagIcon,
  renderUiIcon,
} from '../icons.js';
import {
  escapeHtml,
  hexToRgba,
  isValidHexColor,
  normalizeHexColor,
} from '../utils.js';
import { closeBottomSheet, openBottomSheet } from '../core/bottom-sheet.js';
import {
  COLOR_PALETTE_ROWS,
  FIXED_COST_TAG_COLOR,
  MAX_TAG_NAME_LENGTH,
} from '../core/constants.js';
import { renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getCustomTagConfig,
  getFixedCostTagConfig,
  getFlagTagConfig,
  saveTagSettings,
  state,
  syncDerivedLists,
} from '../core/state.js';
import {
  renderClearableInputHtml,
  showConfirmDialog,
  showQuotaErrorToast,
  showToast,
  syncInputClearButton,
} from '../core/ui-feedback.js';

function validateTagName(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, value: '', error: 'タグ名を入力してください' };
  }
  if (trimmed.length > MAX_TAG_NAME_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      error: `タグ名は${MAX_TAG_NAME_LENGTH}文字以内で入力してください`,
    };
  }
  return { valid: true, value: trimmed, error: '' };
}

export function openTagSheet(slot) {
  if (slot !== 'flag' && slot !== 'fixedCost' && slot !== 'custom') return;
  const flagCfg = getFlagTagConfig();
  const fixedCfg = getFixedCostTagConfig();
  const customCfg = getCustomTagConfig();

  let form;
  if (slot === 'flag') {
    form = {
      slot: 'flag',
      isEdit: true,
      iconOnly: false,
      name: flagCfg.name,
      color: flagCfg.color.toUpperCase(),
      hexInput: flagCfg.color.toUpperCase(),
      iconId: flagCfg.iconId,
      iconGroup: 'all',
    };
  } else if (slot === 'fixedCost') {
    form = {
      slot: 'fixedCost',
      isEdit: true,
      iconOnly: true,
      name: fixedCfg.name,
      color: FIXED_COST_TAG_COLOR,
      hexInput: FIXED_COST_TAG_COLOR,
      iconId: fixedCfg.iconId,
      iconGroup: 'all',
    };
  } else {
    const isEdit = Boolean(customCfg);
    form = {
      slot: 'custom',
      isEdit,
      iconOnly: false,
      name: isEdit ? customCfg.name : '',
      color: isEdit ? customCfg.color.toUpperCase() : '#8B5CF6',
      hexInput: isEdit ? customCfg.color.toUpperCase() : '#8B5CF6',
      iconId: isEdit ? customCfg.iconId : 'star',
      iconGroup: 'all',
    };
  }

  state.sheet = { mode: 'tag', form };
  dom.sheetPanel.classList.remove('sheet-panel--add');
  renderTagSheetContent();
  dom.sheetContent.scrollTop = 0;
  openBottomSheet();
}

function renderTagSheetContent() {
  if (!state.sheet || state.sheet.mode !== 'tag') return;
  const { form } = state.sheet;
  const nameVal = form.iconOnly
    ? { valid: true, value: form.name, error: '' }
    : validateTagName(form.name);
  const normalizedHex = normalizeHexColor(form.hexInput);
  const hexValid = form.iconOnly ? true : isValidHexColor(normalizedHex);
  const previewColor = form.iconOnly
    ? FIXED_COST_TAG_COLOR
    : hexValid
      ? normalizedHex
      : form.color;
  const canSave = nameVal.valid && hexValid;

  const titleText =
    form.slot === 'fixedCost'
      ? '固定費アイコンを編集'
      : form.slot === 'flag'
        ? 'タグを編集'
        : form.isEdit
          ? '追加タグを編集'
          : 'タグを追加';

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
                data-tag-palette-color="${hex}"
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
        ? TAG_ICON_CHOICES
        : TAG_ICON_CHOICES.filter((ic) => ic.group === form.iconGroup);
    return filtered
      .map((ic) => {
        const selected = ic.id === form.iconId;
        return `
          <button
            type="button"
            class="icon-picker__item ${selected ? 'is-selected' : ''}"
            data-tag-pick-icon="${escapeHtml(ic.id)}"
            aria-label="${escapeHtml(ic.label)}"
            aria-pressed="${selected}"
            title="${escapeHtml(ic.label)}"
          >
            ${renderTagIcon(ic.id, 'icon-picker__svg', { filled: !form.iconOnly })}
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
        data-tag-icon-group="${escapeHtml(grp.id)}"
        aria-pressed="${active}"
      >${escapeHtml(grp.label)}</button>
    `;
  }).join('');

  const selectedIconLabel = TAG_ICON_MAP.get(form.iconId)?.label || 'その他';

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">${escapeHtml(titleText)}</h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="tag-form" class="sheet-form" novalidate>
      <div class="cat-preview-card">
        <span
          id="tag-preview-badge"
          class="cat-badge cat-badge--lg"
          style="background:${hexToRgba(previewColor, 0.16)}; color:${escapeHtml(previewColor)}"
        >
          ${renderTagIcon(form.iconId, 'cat-badge__svg', { filled: !form.iconOnly })}
        </span>
        <div class="cat-preview-card__text">
          <span id="tag-preview-name" class="cat-preview-card__name">${escapeHtml(form.name.trim() || 'タグ名')}</span>
          <span class="cat-preview-card__sub">${
            form.iconOnly
              ? '固定費はアイコンのみ変更できます'
              : form.slot === 'flag'
                ? '標準タグ'
                : '追加タグ'
          }</span>
        </div>
      </div>

      ${
        form.iconOnly
          ? ''
          : `
            <div class="field-group">
              <div class="field-label-row">
                <label class="field-label" for="tag-name-input">タグ名</label>
                <span id="tag-name-count" class="char-count tabular-nums">${form.name.trim().length}/${MAX_TAG_NAME_LENGTH}</span>
              </div>
              ${renderClearableInputHtml(
                'tag-name-input',
                `<input
                  type="text"
                  id="tag-name-input"
                  class="text-input"
                  maxlength="${MAX_TAG_NAME_LENGTH}"
                  placeholder="例：割り勘、経費、要確認"
                  value="${escapeHtml(form.name)}"
                >`,
                Boolean(form.name)
              )}
              <p id="tag-name-error" class="field-error">${escapeHtml(form.name ? nameVal.error : '')}</p>
            </div>

            <div class="field-group">
              <span class="field-label">カラー</span>
              <div class="color-palette" id="tag-color-palette">
                ${paletteHtml}
              </div>
              <div class="color-custom-row">
                <label class="color-picker-wrap" for="tag-color-picker">
                  <input
                    type="color"
                    id="tag-color-picker"
                    class="color-picker-input"
                    value="${escapeHtml(previewColor)}"
                    aria-label="カラーピッカーで任意の色を選択"
                  >
                  <span class="color-picker-label">カスタム色</span>
                </label>
                <div class="hex-input-wrap">
                  <label class="sr-only" for="tag-hex-input">HEXカラーコード</label>
                  ${renderClearableInputHtml(
                    'tag-hex-input',
                    `<input
                      type="text"
                      id="tag-hex-input"
                      class="text-input hex-input tabular-nums"
                      value="${escapeHtml(form.hexInput)}"
                      maxlength="7"
                      spellcheck="false"
                      autocomplete="off"
                      placeholder="#8B5CF6"
                      aria-invalid="${!hexValid}"
                    >`,
                    Boolean(form.hexInput)
                  )}
                </div>
              </div>
              <p id="tag-color-error" class="field-error">${
                hexValid ? '' : '#RRGGBB形式（例: #FF6B6B）で入力してください'
              }</p>
            </div>
          `
      }

      <div class="field-group">
        <div class="field-label-row">
          <span class="field-label">アイコン（全${TAG_ICON_CHOICES.length}種）</span>
          <span id="tag-icon-selected-label" class="char-count">${escapeHtml(selectedIconLabel)}</span>
        </div>
        <div class="filter-chip-row" id="tag-icon-groups" role="group" aria-label="アイコンジャンル絞込">
          ${iconGroupsHtml}
        </div>
        <div class="icon-picker-grid" id="tag-icon-grid">
          ${renderFilteredIconsHtml()}
        </div>
      </div>

      <div class="sheet-footer">
        ${
          form.slot === 'custom' && form.isEdit
            ? '<button type="button" class="btn btn--danger-outline" id="tag-delete-btn">削除</button>'
            : ''
        }
        <button type="submit" class="btn btn--primary btn--grow" id="tag-save-btn" ${canSave ? '' : 'disabled'}>
          ${form.slot === 'custom' && !form.isEdit ? '追加する' : '保存する'}
        </button>
      </div>
    </form>
  `;

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const previewBadge = document.getElementById('tag-preview-badge');
  const previewName = document.getElementById('tag-preview-name');
  const saveBtn = document.getElementById('tag-save-btn');

  if (!form.iconOnly) {
    const nameInput = document.getElementById('tag-name-input');
    const nameCount = document.getElementById('tag-name-count');
    const nameErrorEl = document.getElementById('tag-name-error');
    const colorPicker = document.getElementById('tag-color-picker');
    const hexInput = document.getElementById('tag-hex-input');
    const colorErrorEl = document.getElementById('tag-color-error');

    const syncTagFormUi = () => {
      syncInputClearButton(hexInput);
      const nv = validateTagName(form.name);
      const normHex = normalizeHexColor(form.hexInput);
      const hv = isValidHexColor(normHex);

      nameErrorEl.textContent = form.name ? nv.error : '';
      nameCount.textContent = `${form.name.trim().length}/${MAX_TAG_NAME_LENGTH}`;
      previewName.textContent = form.name.trim() || 'タグ名';

      if (hv) {
        form.color = normHex;
        colorPicker.value = normHex;
        colorErrorEl.textContent = '';
        hexInput.setAttribute('aria-invalid', 'false');
        previewBadge.style.background = hexToRgba(normHex, 0.16);
        previewBadge.style.color = normHex;
        dom.sheetContent.querySelectorAll('[data-tag-palette-color]').forEach((sw) => {
          const match = sw.getAttribute('data-tag-palette-color') === normHex;
          sw.classList.toggle('is-selected', match);
          sw.setAttribute('aria-pressed', String(match));
        });
      } else {
        colorErrorEl.textContent = '#RRGGBB形式（例: #FF6B6B）で入力してください';
        hexInput.setAttribute('aria-invalid', 'true');
      }

      saveBtn.disabled = !(nv.valid && hv);
    };

    nameInput.addEventListener('input', () => {
      form.name = nameInput.value;
      syncTagFormUi();
    });

    dom.sheetContent.querySelectorAll('[data-tag-palette-color]').forEach((sw) => {
      sw.addEventListener('click', () => {
        const hex = sw.getAttribute('data-tag-palette-color');
        form.color = hex;
        form.hexInput = hex;
        hexInput.value = hex;
        syncTagFormUi();
      });
    });

    colorPicker.addEventListener('input', () => {
      const hex = colorPicker.value.toUpperCase();
      form.color = hex;
      form.hexInput = hex;
      hexInput.value = hex;
      syncTagFormUi();
    });

    hexInput.addEventListener('input', () => {
      form.hexInput = hexInput.value;
      syncTagFormUi();
    });
    hexInput.addEventListener('blur', () => {
      const norm = normalizeHexColor(hexInput.value);
      if (isValidHexColor(norm)) {
        form.hexInput = norm;
        hexInput.value = norm;
        syncTagFormUi();
      }
    });
  }

  const iconGridEl = document.getElementById('tag-icon-grid');
  const iconSelectedLabelEl = document.getElementById('tag-icon-selected-label');

  const bindIconButtons = () => {
    iconGridEl.querySelectorAll('[data-tag-pick-icon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.iconId = btn.getAttribute('data-tag-pick-icon');
        previewBadge.innerHTML = renderTagIcon(form.iconId, 'cat-badge__svg', {
          filled: !form.iconOnly,
        });
        if (iconSelectedLabelEl) {
          iconSelectedLabelEl.textContent = TAG_ICON_MAP.get(form.iconId)?.label || '';
        }
        iconGridEl.querySelectorAll('[data-tag-pick-icon]').forEach((el) => {
          const sel = el.getAttribute('data-tag-pick-icon') === form.iconId;
          el.classList.toggle('is-selected', sel);
          el.setAttribute('aria-pressed', String(sel));
        });
      });
    });
  };
  bindIconButtons();

  dom.sheetContent.querySelectorAll('[data-tag-icon-group]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const nextGroup = chip.getAttribute('data-tag-icon-group');
      if (nextGroup === form.iconGroup) return;
      form.iconGroup = nextGroup;
      dom.sheetContent.querySelectorAll('[data-tag-icon-group]').forEach((el) => {
        const active = el.getAttribute('data-tag-icon-group') === nextGroup;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', String(active));
      });
      iconGridEl.innerHTML = renderFilteredIconsHtml();
      iconGridEl.scrollTop = 0;
      bindIconButtons();
    });
  });

  const deleteBtn = document.getElementById('tag-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => {
      handleDeleteCustomTag();
    });
  }

  document.getElementById('tag-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveTag(form);
  });
}

function handleSaveTag(form) {
  const cur = state.tagSettings;
  let next;

  if (form.slot === 'fixedCost') {
    next = {
      ...cur,
      fixedCost: { iconId: form.iconId },
    };
  } else {
    const nv = validateTagName(form.name);
    const normHex = normalizeHexColor(form.hexInput);
    if (!nv.valid || !isValidHexColor(normHex)) return;
    if (form.slot === 'flag') {
      next = {
        ...cur,
        flag: {
          name: nv.value,
          iconId: form.iconId,
          color: normHex,
        },
      };
    } else {
      next = {
        ...cur,
        custom: {
          name: nv.value,
          iconId: form.iconId,
          color: normHex,
        },
      };
    }
  }

  saveTagSettings(next, { triggerSync: true });
  closeBottomSheet();
  renderCurrentRoute('none');
  showToast(
    form.slot === 'custom' && !form.isEdit ? 'タグを追加しました' : 'タグを保存しました',
    'success'
  );
}

async function handleDeleteCustomTag() {
  const customCfg = getCustomTagConfig();
  if (!customCfg) return;
  const confirmed = await showConfirmDialog({
    title: '追加タグを削除',
    message: `タグ「${customCfg.name}」を削除しますか？\n明細・定型・固定費に付いていたこのタグのマークも解除されます。`,
    confirmLabel: '削除する',
    destructive: true,
  });
  if (!confirmed) return;

  const prevSettings = state.tagSettings;
  const prevTxs = state.allTransactions;
  const prevTpls = state.allTemplates;
  const prevRecs = state.allRecurringRules;

  const stripCustomTag = (list) =>
    list.map((item) => {
      if (!item || !item.customTag) return item;
      const next = { ...item };
      delete next.customTag;
      return next;
    });

  state.allTransactions = stripCustomTag(state.allTransactions);
  state.allTemplates = stripCustomTag(state.allTemplates);
  state.allRecurringRules = stripCustomTag(state.allRecurringRules);
  saveTagSettings({ ...state.tagSettings, custom: null }, { triggerSync: true });
  syncDerivedLists();
  closeBottomSheet();
  renderCurrentRoute('none');
  showToast(`タグ「${customCfg.name}」を削除しました`, 'info');

  try {
    await clearAllCustomTags();
  } catch (err) {
    console.error(err);
    state.allTransactions = prevTxs;
    state.allTemplates = prevTpls;
    state.allRecurringRules = prevRecs;
    saveTagSettings(prevSettings, { triggerSync: false });
    syncDerivedLists();
    renderCurrentRoute('none');
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('タグの削除に失敗しました。', 'error');
    }
  }
}
