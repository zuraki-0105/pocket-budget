/**
 * タグ管理画面（フラグ・固定費のカスタマイズおよび任意タグ1件の追加・編集・削除）
 */

import { renderTagIcon, renderUiIcon } from '../icons.js';
import { escapeHtml, hexToRgba } from '../utils.js';
import { navigateTo } from '../core/router.js';
import {
  dom,
  getCustomTagConfig,
  getFixedCostTagConfig,
  getFlagTagConfig,
  state,
} from '../core/state.js';
import { openTagSheet } from '../sheets/tag-sheet.js';

export function renderTagsView() {
  const flagCfg = getFlagTagConfig();
  const fixedCfg = getFixedCostTagConfig();
  const customCfg = getCustomTagConfig();

  // 1パスで各タグの使用件数を集計
  let flagCount = 0;
  let fixedCount = 0;
  let customCount = 0;
  for (const tx of state.transactions) {
    if (tx.flagged) flagCount += 1;
    if (tx.fixedCost === true || (tx.fixedCost !== false && tx.recurringId)) {
      fixedCount += 1;
    }
    if (customCfg && tx.customTag) customCount += 1;
  }

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="tags-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">タグ</h1>
      ${
        customCfg
          ? '<span class="header-spacer header-spacer--sm" aria-hidden="true"></span>'
          : '<button type="button" class="header-text-btn" id="tags-add-btn">＋ 追加</button>'
      }
    </div>
  `;

  document.getElementById('tags-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });
  const addBtn = document.getElementById('tags-add-btn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      openTagSheet('custom');
    });
  }

  dom.main.innerHTML = `
    <div class="page-container">
      <section class="settings-section">
        <div class="card card--list">
          <button type="button" class="tag-manage-row" data-edit-tag-slot="flag">
            <span
              class="cat-badge"
              style="background:${hexToRgba(flagCfg.color, 0.16)}; color:${escapeHtml(flagCfg.color)}"
            >
              ${renderTagIcon(flagCfg.iconId, 'cat-badge__svg', { filled: true })}
            </span>
            <span class="tag-manage-row__body">
              <span class="tag-manage-row__title-row">
                <span class="tag-manage-row__name">${escapeHtml(flagCfg.name)}</span>
                <span class="badge-pill badge-pill--muted tabular-nums">${flagCount}件</span>
              </span>
              <span class="tag-manage-row__sub">名前・アイコン・色を変更できます</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="tag-manage-row" data-edit-tag-slot="fixedCost">
            <span
              class="cat-badge"
              style="background:${hexToRgba(fixedCfg.color, 0.16)}; color:${escapeHtml(fixedCfg.color)}"
            >
              ${renderTagIcon(fixedCfg.iconId, 'cat-badge__svg')}
            </span>
            <span class="tag-manage-row__body">
              <span class="tag-manage-row__title-row">
                <span class="tag-manage-row__name">${escapeHtml(fixedCfg.name)}</span>
                <span class="badge-pill badge-pill--muted tabular-nums">${fixedCount}件</span>
              </span>
              <span class="tag-manage-row__sub">アイコンのみ変更できます</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          ${
            customCfg
              ? `
                <button type="button" class="tag-manage-row" data-edit-tag-slot="custom">
                  <span
                    class="cat-badge"
                    style="background:${hexToRgba(customCfg.color, 0.16)}; color:${escapeHtml(customCfg.color)}"
                  >
                    ${renderTagIcon(customCfg.iconId, 'cat-badge__svg', { filled: true })}
                  </span>
                  <span class="tag-manage-row__body">
                    <span class="tag-manage-row__title-row">
                      <span class="tag-manage-row__name">${escapeHtml(customCfg.name)}</span>
                      <span class="badge-pill badge-pill--muted tabular-nums">${customCount}件</span>
                    </span>
                    <span class="tag-manage-row__sub">追加タグ・名前・アイコン・色を変更できます</span>
                  </span>
                  <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
                </button>
              `
              : ''
          }
        </div>
      </section>

      ${
        customCfg
          ? '<p class="settings-help settings-help--page">追加タグは1つまで登録できます。行をタップして編集・削除できます。</p>'
          : `
            <button type="button" class="btn btn--secondary btn--full tag-add-card-btn" id="tags-add-inline-btn">
              ${renderUiIcon('plus', 'btn__svg')}
              <span>タグを追加（あと1つ）</span>
            </button>
          `
      }
    </div>
  `;

  dom.main.querySelectorAll('[data-edit-tag-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = btn.getAttribute('data-edit-tag-slot');
      if (slot) openTagSheet(slot);
    });
  });

  const inlineAddBtn = document.getElementById('tags-add-inline-btn');
  if (inlineAddBtn) {
    inlineAddBtn.addEventListener('click', () => {
      openTagSheet('custom');
    });
  }
}
