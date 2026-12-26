/**
 * フォルダ画面（年度一覧・年度追加/削除・月一覧）
 */

import { moveFiscalYearTransactionsToTrash } from '../db.js';
import { renderUiIcon } from '../icons.js';
import {
  escapeHtml,
  formatCurrency,
  getFiscalMonths,
  getTodayParts,
  normalizeAmountInput,
} from '../utils.js';
import { navigateTo } from '../core/router.js';
import {
  dom,
  getAvailableFiscalYears,
  reloadMemoryState,
  saveCustomFolderYears,
  state,
  summarizeTransactions,
} from '../core/state.js';
import {
  focusWithoutScroll,
  prepareCustomDialog,
  renderClearableInputHtml,
  resolveDialog,
  showConfirmDialog,
  showCustomDialogOverlay,
  showToast,
  syncInputClearButton,
} from '../core/ui-feedback.js';

export function renderFoldersView() {
  const today = getTodayParts();
  const years = getAvailableFiscalYears();

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <span class="header-spacer" aria-hidden="true"></span>
      <h1 class="header-title">フォルダ</h1>
      <button type="button" class="header-text-btn" id="add-fy-btn">＋ 追加</button>
    </div>
  `;

  document.getElementById('add-fy-btn').addEventListener('click', () => {
    openAddFiscalYearDialog();
  });

  // 1パスで年度別に件数・収支を集計（O(N)）
  const fyStatsMap = new Map();
  for (const t of state.transactions) {
    let entry = fyStatsMap.get(t.fiscalYear);
    if (!entry) {
      entry = { income: 0, expense: 0, count: 0 };
      fyStatsMap.set(t.fiscalYear, entry);
    }
    if (t.type === 'income') entry.income += t.amount;
    else entry.expense += t.amount;
    entry.count += 1;
  }

  const yearCardsHtml = years
    .map((fy) => {
      const stat = fyStatsMap.get(fy) || { income: 0, expense: 0, count: 0 };
      const summary = {
        income: stat.income,
        expense: stat.expense,
        balance: stat.income - stat.expense,
      };
      const isCurrent = fy === today.fiscalYear;

      return `
        <div class="card folder-year-card" data-folder-card="${fy}">
          <div class="folder-year-card__head">
            <button type="button" class="folder-year-card__open" data-folder-fy="${fy}">
              <span class="folder-icon-wrap">${renderUiIcon('folder', 'folder-icon-svg')}</span>
              <span class="folder-year-card__titles">
                <span class="folder-year-card__title">
                  ${fy}年度
                  ${isCurrent ? '<span class="badge-pill">今年度</span>' : ''}
                </span>
                <span class="folder-year-card__period">${fy}年4月〜${fy + 1}年3月・${stat.count}件</span>
              </span>
              <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
            </button>
            ${
              isCurrent
                ? ''
                : `<button
                    type="button"
                    class="mini-icon-btn mini-icon-btn--danger folder-year-card__del"
                    data-delete-fy="${fy}"
                    aria-label="${fy}年度を削除"
                  >${renderUiIcon('trash', 'mini-icon-btn__svg')}</button>`
            }
          </div>
          <button type="button" class="folder-year-card__metrics" data-folder-fy="${fy}">
            <span class="mini-metric">
              <span class="mini-metric__label">収入</span>
              <span class="mini-metric__val is-income tabular-nums">${formatCurrency(summary.income)}</span>
            </span>
            <span class="mini-metric">
              <span class="mini-metric__label">支出</span>
              <span class="mini-metric__val is-expense tabular-nums">${formatCurrency(summary.expense)}</span>
            </span>
            <span class="mini-metric">
              <span class="mini-metric__label">収支</span>
              <span class="mini-metric__val ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">${formatCurrency(summary.balance)}</span>
            </span>
          </button>
        </div>
      `;
    })
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <div class="stack-list">
        ${yearCardsHtml}
      </div>
      <p class="settings-help settings-help--page">
        右上の「＋ 追加」から任意の年度を追加できます。今年度以外のフォルダはゴミ箱アイコンから削除できます。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-folder-fy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fy = btn.getAttribute('data-folder-fy');
      navigateTo(`#/folders/${fy}`);
    });
  });

  dom.main.querySelectorAll('[data-delete-fy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fy = Number(btn.getAttribute('data-delete-fy'));
      handleDeleteFiscalYear(fy);
    });
  });
}

function openAddFiscalYearDialog() {
  const today = getTodayParts();
  const existingYears = new Set(getAvailableFiscalYears());
  const quickCandidates = [
    today.fiscalYear + 1,
    today.fiscalYear - 1,
    today.fiscalYear - 2,
    today.fiscalYear - 3,
  ].filter((y) => !existingYears.has(y));

  prepareCustomDialog({ onClose: () => {}, danger: false });
  dom.dialogTitle.textContent = '年度を追加';
  dom.dialogMessage.textContent = '追加したい年度（西暦4桁）を入力してください。';
  dom.dialogExtra.hidden = false;
  dom.dialogExtra.innerHTML = `
    <div class="fy-add-box">
      <div class="fy-add-input-row">
        <label class="sr-only" for="fy-add-input">追加する年度</label>
        ${renderClearableInputHtml(
          'fy-add-input',
          `<input
            type="text"
            id="fy-add-input"
            class="text-input fy-add-input tabular-nums"
            inputmode="numeric"
            maxlength="4"
            autocomplete="off"
            placeholder="例: ${today.fiscalYear - 1}"
            value="${quickCandidates[0] ?? ''}"
          >`,
          Boolean(quickCandidates[0])
        )}
        <span class="fy-add-suffix">年度</span>
      </div>
      <p id="fy-add-error" class="field-error" role="alert"></p>
      ${
        quickCandidates.length
          ? `
            <div class="fy-quick-row" aria-label="候補から選択">
              ${quickCandidates
                .map(
                  (y) =>
                    `<button type="button" class="filter-chip fy-quick-chip" data-quick-fy="${y}">${y}年度</button>`
                )
                .join('')}
            </div>
          `
          : ''
      }
    </div>
  `;
  dom.dialogActions.innerHTML = `
    <button type="button" class="btn btn--secondary" id="fy-cancel-btn">キャンセル</button>
    <button type="button" class="btn btn--primary" id="fy-confirm-btn">追加する</button>
  `;

  showCustomDialogOverlay();

  const inputEl = document.getElementById('fy-add-input');
  const errorEl = document.getElementById('fy-add-error');
  const confirmBtn = document.getElementById('fy-confirm-btn');

  const validateYearInput = () => {
    const cleaned = normalizeAmountInput(inputEl.value).slice(0, 4);
    if (inputEl.value !== cleaned) inputEl.value = cleaned;
    syncInputClearButton(inputEl);
    if (!cleaned) {
      errorEl.textContent = '年度を入力してください';
      confirmBtn.disabled = true;
      return null;
    }
    const y = Number(cleaned);
    if (cleaned.length < 4 || y < 1900 || y > 2199) {
      errorEl.textContent = '1900〜2199の4桁で入力してください';
      confirmBtn.disabled = true;
      return null;
    }
    if (existingYears.has(y)) {
      errorEl.textContent = `${y}年度はすでに表示されています`;
      confirmBtn.disabled = true;
      return null;
    }
    errorEl.textContent = '';
    confirmBtn.disabled = false;
    return y;
  };

  validateYearInput();

  inputEl.addEventListener('input', validateYearInput);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!confirmBtn.disabled) confirmBtn.click();
    }
  });

  dom.dialogExtra.querySelectorAll('[data-quick-fy]').forEach((chip) => {
    chip.addEventListener('click', () => {
      inputEl.value = chip.getAttribute('data-quick-fy');
      validateYearInput();
    });
  });

  document.getElementById('fy-cancel-btn').addEventListener('click', () => {
    resolveDialog(false);
  });

  confirmBtn.addEventListener('click', () => {
    const fy = validateYearInput();
    if (!fy) return;
    state.extraFolderYears.add(fy);
    saveCustomFolderYears(state.extraFolderYears);
    resolveDialog(true);
    renderFoldersView();
    showToast(`${fy}年度を追加しました`, 'success');
  });

  requestAnimationFrame(() => {
    focusWithoutScroll(inputEl);
    inputEl.select();
  });
}

let deletingFiscalYearBusy = false;

async function handleDeleteFiscalYear(fiscalYear) {
  if (deletingFiscalYearBusy) return;
  const today = getTodayParts();
  if (fiscalYear === today.fiscalYear) return;

  deletingFiscalYearBusy = true;
  try {
    const fyTxs = state.transactions.filter((t) => t.fiscalYear === fiscalYear);
    const message =
      fyTxs.length > 0
        ? `${fiscalYear}年度には ${fyTxs.length} 件の記録があります。削除すると、この年度の記録はすべてゴミ箱へ移動され、フォルダが一覧から削除されます。削除しますか？`
        : `${fiscalYear}年度フォルダを一覧から削除しますか？`;

    const confirmed = await showConfirmDialog({
      title: `${fiscalYear}年度を削除`,
      message,
      confirmLabel: fyTxs.length > 0 ? 'ゴミ箱へ移動して削除' : '削除する',
      destructive: true,
    });

    if (!confirmed) return;

    try {
      let movedCount = 0;
      if (fyTxs.length > 0) {
        movedCount = await moveFiscalYearTransactionsToTrash(fiscalYear);
        await reloadMemoryState();
      }
      state.extraFolderYears.delete(fiscalYear);
      saveCustomFolderYears(state.extraFolderYears);
      renderFoldersView();
      showToast(
        movedCount > 0
          ? `${fiscalYear}年度を削除しました（${movedCount}件をゴミ箱へ移動）`
          : `${fiscalYear}年度を削除しました`,
        'success'
      );
    } catch (err) {
      console.error(err);
      showToast('年度の削除に失敗しました。', 'error');
    }
  } finally {
    deletingFiscalYearBusy = false;
  }
}

export function renderFolderYearView(fiscalYear) {
  const today = getTodayParts();
  const months = getFiscalMonths(fiscalYear);

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="folder-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>フォルダ</span>
      </button>
      <h1 class="header-title">${fiscalYear}年度</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('folder-back-btn').addEventListener('click', () => {
    navigateTo('#/folders');
  });

  // 1パスで月別集計（O(N)）
  const monthStatsMap = new Map();
  for (const t of state.transactions) {
    if (t.fiscalYear !== fiscalYear) continue;
    let entry = monthStatsMap.get(t.yearMonth);
    if (!entry) {
      entry = { income: 0, expense: 0, count: 0 };
      monthStatsMap.set(t.yearMonth, entry);
    }
    if (t.type === 'income') entry.income += t.amount;
    else entry.expense += t.amount;
    entry.count += 1;
  }

  const monthsHtml = months
    .map((m) => {
      const stat = monthStatsMap.get(m.yearMonth) || { income: 0, expense: 0, count: 0 };
      const summary = {
        income: stat.income,
        expense: stat.expense,
        balance: stat.income - stat.expense,
      };
      const isEmpty = stat.count === 0;
      const isCurrent = m.yearMonth === today.yearMonth;

      return `
        <button
          type="button"
          class="month-folder-row ${isEmpty ? 'is-empty' : ''}"
          data-open-ym="${escapeHtml(m.yearMonth)}"
        >
          <div class="month-folder-row__left">
            <span class="month-folder-row__title">
              ${m.month}月
              ${isCurrent ? '<span class="badge-pill">今月</span>' : ''}
            </span>
            <span class="month-folder-row__sub">${m.year}年・${stat.count}件</span>
          </div>
          <div class="month-folder-row__right">
            ${
              isEmpty
                ? '<span class="month-folder-row__empty-text">記録なし</span>'
                : `
                  <div class="month-folder-row__nums">
                    <span class="month-folder-row__line"><span class="dot-tag is-income">収</span><span class="tabular-nums">${formatCurrency(summary.income)}</span></span>
                    <span class="month-folder-row__line"><span class="dot-tag is-expense">支</span><span class="tabular-nums">${formatCurrency(summary.expense)}</span></span>
                    <span class="month-folder-row__balance ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">差 ${formatCurrency(summary.balance)}</span>
                  </div>
                `
            }
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </div>
        </button>
      `;
    })
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <button type="button" class="card annual-cta-card" id="open-annual-from-folder">
        <span class="annual-cta-card__icon">${renderUiIcon('barChart', 'annual-cta-card__svg')}</span>
        <span class="annual-cta-card__text">
          <span class="annual-cta-card__title">${fiscalYear}年度のまとめを見る</span>
          <span class="annual-cta-card__sub">月別推移・年間カテゴリ分析</span>
        </span>
        <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
      </button>

      <div class="card card--list">
        ${monthsHtml}
      </div>
    </div>
  `;

  document.getElementById('open-annual-from-folder').addEventListener('click', () => {
    navigateTo(`#/annual/${fiscalYear}`);
  });

  dom.main.querySelectorAll('[data-open-ym]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(`#/month/${btn.getAttribute('data-open-ym')}`);
    });
  });
}
