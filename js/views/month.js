/**
 * 月別ページ（収支サマリー・カレンダー＆長押し記録・円グラフ内訳・明細検索/一覧）
 */

import { renderDonutChart } from '../charts.js';
import { SYSTEM_CATEGORY_IDS, getReceiptsByIds, putTransactionsBatch } from '../db.js';
import { renderCategoryIcon, renderTagIcon, renderUiIcon } from '../icons.js';
import {
  escapeHtml,
  formatCalendarCompactAmount,
  formatCurrency,
  formatDateString,
  formatMonthDateLabel,
  formatTransactionDisplayTitle,
  getContrastIconColor,
  getDaysInMonth,
  getJapaneseHolidaysForYear,
  getNextYearMonth,
  getPrevYearMonth,
  getTodayParts,
  hexToRgba,
  isTransactionFixedCost,
  parseDateString,
  renderTransactionTitleHtml,
} from '../utils.js';
import { CALENDAR_DATE_HOLD_MS, MONTH_ALL_SCOPE_PAGE_SIZE } from '../core/constants.js';
import { ensureReceiptBlobFromGithub } from '../core/github-sync-controller.js';
import { swipeGesture } from '../core/page-transition.js';
import { navigateTo, renderCurrentRoute } from '../core/router.js';
import {
  aggregateByCategory,
  dom,
  getCategoryMap,
  getCustomTagConfig,
  getFixedCostTagConfig,
  getFlagTagConfig,
  state,
  summarizeTransactions,
  syncDerivedLists,
} from '../core/state.js';
import { closeOpenSwipeRow } from '../core/swipe-row.js';
import { showToast } from '../core/ui-feedback.js';
import { openReceiptViewerModal } from '../sheets/receipt-modal.js';
import { openTransactionSheet } from '../sheets/tx-add-sheet.js';
import {
  getActiveMonthFilterCount,
  openMonthFilterSheet,
  sanitizeMonthFilterState,
} from '../sheets/tx-filter-sheet.js';
import { buildTagStyleAttr, renderTagBadgesHtml } from '../sheets/tx-form-helpers.js';

let openingReceiptViewer = false;

async function openTransactionReceiptsViewer(txId, triggerBtn = null) {
  if (openingReceiptViewer || !txId) return;
  const tx = state.transactions.find((t) => t.id === txId);
  const receiptIds = Array.isArray(tx?.receiptIds) ? tx.receiptIds : [];
  if (receiptIds.length === 0) return;

  openingReceiptViewer = true;
  if (triggerBtn) {
    triggerBtn.classList.add('is-loading');
    triggerBtn.setAttribute('aria-busy', 'true');
  }
  closeOpenSwipeRow({ immediate: true });
  const createdUrls = [];

  try {
    let localRecords = [];
    try {
      localRecords = await getReceiptsByIds(receiptIds);
    } catch (err) {
      console.error('レシート読込エラー:', err);
    }
    const localMap = new Map(localRecords.map((r) => [r.id, r]));

    const viewerItems = [];
    for (const id of receiptIds) {
      let rec = localMap.get(id) || null;
      if (!rec || !rec.blob) {
        try {
          rec = await ensureReceiptBlobFromGithub(
            id,
            state.receiptMetaMap.get(id) || null,
            txId
          );
        } catch (err) {
          console.warn('GitHubからのレシート取得に失敗:', err);
          rec = null;
        }
      }
      if (rec && rec.blob) {
        const url = URL.createObjectURL(rec.blob);
        createdUrls.push(url);
        viewerItems.push({
          id: rec.id,
          url,
          blob: rec.blob,
          mimeType: rec.mimeType,
          ext: rec.ext,
          width: rec.width,
          height: rec.height,
          size: rec.size || rec.blob.size,
        });
      }
    }

    const canOpenNow =
      state.route?.view === 'month' &&
      !state.monthEditMode &&
      dom.sheetOverlay.hidden &&
      dom.dialogOverlay.hidden &&
      dom.receiptOverlay.hidden &&
      state.transactions.some((t) => t.id === txId);
    if (!canOpenNow) return;

    if (viewerItems.length === 0) {
      showToast('写真を読み込めませんでした。通信状況を確認してください。', 'error', 3500);
      return;
    }

    if (triggerBtn) {
      triggerBtn.classList.remove('is-loading');
      triggerBtn.removeAttribute('aria-busy');
    }
    await openReceiptViewerModal(viewerItems, 0);
  } finally {
    if (triggerBtn) {
      triggerBtn.classList.remove('is-loading');
      triggerBtn.removeAttribute('aria-busy');
    }
    for (const url of createdUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // 無視
      }
    }
    openingReceiptViewer = false;
  }
}

function compareSameDayTransactions(a, b, dir = 'desc') {
  const aHasOrder = typeof a.dayOrder === 'number' && Number.isFinite(a.dayOrder);
  const bHasOrder = typeof b.dayOrder === 'number' && Number.isFinite(b.dayOrder);
  if (aHasOrder && bHasOrder && a.dayOrder !== b.dayOrder) {
    return dir === 'desc' ? a.dayOrder - b.dayOrder : b.dayOrder - a.dayOrder;
  }
  if (aHasOrder !== bHasOrder) {
    if (dir === 'desc') return aHasOrder ? 1 : -1;
    return aHasOrder ? -1 : 1;
  }
  return dir === 'desc'
    ? (b.createdAt || 0) - (a.createdAt || 0)
    : (a.createdAt || 0) - (b.createdAt || 0);
}

export async function handleReorderDayTransactions(dateStr, orderedIds) {
  if (!dateStr || !Array.isArray(orderedIds) || orderedIds.length < 2) return;
  const dir = state.monthSortDir === 'asc' ? 'asc' : 'desc';
  const sameDayTxs = state.transactions
    .filter((tx) => tx.date === dateStr)
    .sort((a, b) => compareSameDayTransactions(a, b, dir));
  if (sameDayTxs.length < 2) return;

  const movedSet = new Set(orderedIds);
  const movedMap = new Map(sameDayTxs.map((tx) => [tx.id, tx]));
  const orderedSublist = orderedIds.map((id) => movedMap.get(id)).filter(Boolean);
  if (orderedSublist.length < 2) return;

  // 絞り込み中などで一部のみ表示している場合も、非表示行の相対位置を維持して並び替える
  let subIdx = 0;
  const nextDayList = sameDayTxs.map((tx) =>
    movedSet.has(tx.id) ? orderedSublist[subIdx++] : tx
  );

  const now = Date.now();
  const orderById = new Map();
  const len = nextDayList.length;
  nextDayList.forEach((tx, idx) => {
    const orderVal = dir === 'desc' ? idx : len - 1 - idx;
    orderById.set(tx.id, orderVal);
  });

  const snapshot = state.allTransactions;
  const scrollY = window.scrollY;
  const updatedRecords = [];
  state.allTransactions = state.allTransactions.map((tx) => {
    if (!orderById.has(tx.id)) return tx;
    const nextOrder = orderById.get(tx.id);
    if (tx.dayOrder === nextOrder) return tx;
    const updated = { ...tx, dayOrder: nextOrder, updatedAt: now };
    updatedRecords.push(updated);
    return updated;
  });
  if (!updatedRecords.length) return;

  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);

  try {
    await putTransactionsBatch(updatedRecords);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('並び順の保存に失敗しました。', 'error');
  }
}

export function renderMonthView(route) {
  const { year, month, yearMonth, fiscalYear } = route;
  const today = getTodayParts();
  const isCurrentMonth = yearMonth === today.yearMonth;
  const prev = getPrevYearMonth(year, month);
  const next = getNextYearMonth(year, month);

  // ヘッダー
  dom.header.innerHTML = `
    <div class="header-bar header-bar--month">
      <button type="button" class="icon-btn" id="month-prev-btn" aria-label="前の月（${prev.year}年${prev.month}月）">
        ${renderUiIcon('chevronLeft', 'icon-btn__svg')}
      </button>
      <div class="header-title-group">
        <h1 class="header-title">${fiscalYear}年度 ${month}月</h1>
        ${
          !isCurrentMonth
            ? `<button type="button" class="today-pill" id="month-today-btn">今月へ戻る</button>`
            : `<span class="header-sub">${year}年</span>`
        }
      </div>
      <button type="button" class="icon-btn" id="month-next-btn" aria-label="次の月（${next.year}年${next.month}月）">
        ${renderUiIcon('chevronRight', 'icon-btn__svg')}
      </button>
    </div>
  `;

  document.getElementById('month-prev-btn').addEventListener('click', () => {
    navigateTo(`#/month/${prev.yearMonth}`);
  });
  document.getElementById('month-next-btn').addEventListener('click', () => {
    navigateTo(`#/month/${next.yearMonth}`);
  });
  const todayBtn = document.getElementById('month-today-btn');
  if (todayBtn) {
    todayBtn.addEventListener('click', () => {
      navigateTo(`#/month/${today.yearMonth}`);
    });
  }

  // 当月トランザクション抽出（サマリー・円グラフは全件基準）
  const monthTxs = state.transactions.filter((tx) => tx.yearMonth === yearMonth);

  const summary = summarizeTransactions(monthTxs);
  const chartType = state.monthChartType;
  const agg = aggregateByCategory(monthTxs, chartType);
  const catMap = getCategoryMap();

  // フィルター状態の整合性補正（削除済みカテゴリ・種別不整合を除外）
  sanitizeMonthFilterState();

  const categoryBreakdownHtml = agg.items.length
    ? `
      <ul class="breakdown-list">
        ${agg.items
          .map((item) => {
            const isSelected = state.monthSelectedCategoryId === item.categoryId;
            return `
              <li>
                <button
                  type="button"
                  class="breakdown-row ${isSelected ? 'is-selected' : ''}"
                  data-breakdown-cat="${escapeHtml(item.categoryId)}"
                >
                  <span
                    class="cat-badge"
                    style="background:${hexToRgba(item.color, 0.14)}; color:${escapeHtml(item.color)}"
                  >
                    ${renderCategoryIcon(item.iconId, 'cat-badge__svg')}
                  </span>
                  <span class="breakdown-row__info">
                    <span class="breakdown-row__top">
                      <span class="breakdown-row__name">${escapeHtml(item.name)}</span>
                      <span class="breakdown-row__amount tabular-nums">${formatCurrency(item.amount)}</span>
                    </span>
                    <span class="breakdown-row__bar-wrap">
                      <span class="breakdown-row__bar" style="width:${item.percent}; background:${escapeHtml(item.color)}"></span>
                    </span>
                  </span>
                  <span class="breakdown-row__pct tabular-nums">${item.percent}</span>
                </button>
              </li>
            `;
          })
          .join('')}
      </ul>
    `
    : `<p class="subtle-empty-note">${chartType === 'expense' ? '支出' : '収入'}の記録はありません</p>`;

  const matchesSearch = (tx, terms) => {
    if (!terms.length) return true;
    const cat =
      catMap.get(tx.categoryId) ||
      catMap.get(SYSTEM_CATEGORY_IDS[tx.type]);
    const catName = cat ? cat.name : '未分類';
    const displayTitle = formatTransactionDisplayTitle(catName, tx.name);
    const haystack = `${displayTitle} ${catName} ${tx.name || ''} ${tx.memo || ''}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  };

  const renderMonthTxSwipeRow = (
    tx,
    { showDateSub = false, showFullDate = false, isEditMode = false, canReorder = false } = {}
  ) => {
    const cat =
      catMap.get(tx.categoryId) ||
      catMap.get(SYSTEM_CATEGORY_IDS[tx.type]);
    const color = cat ? cat.color : '#64748B';
    const iconId = cat ? cat.iconId : 'tag';
    const catName = cat ? cat.name : '未分類';
    const displayTitle = formatTransactionDisplayTitle(catName, tx.name);
    const amountClass = tx.type === 'income' ? 'is-income' : 'is-expense';
    const amountPrefix = tx.type === 'income' ? '+' : '-';
    const isFlagged = Boolean(tx.flagged);
    const isFixedCost = isTransactionFixedCost(tx);
    const flagCfg = getFlagTagConfig();
    const customCfg = getCustomTagConfig();
    const isCustomTagged = Boolean(customCfg && tx.customTag);
    const receiptCount = Array.isArray(tx.receiptIds) ? tx.receiptIds.length : 0;
    const subParts = [];
    if (showFullDate) subParts.push(tx.date.replace(/-/g, '/'));
    else if (showDateSub) subParts.push(formatMonthDateLabel(tx.date));
    if (tx.memo) subParts.push(tx.memo);
    const subLine = subParts.join('・');

    const titleAndMemoHtml = `
      <span
        class="cat-badge"
        style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
      >
        ${renderCategoryIcon(iconId, 'cat-badge__svg')}
      </span>
      <span class="tx-row__body">
        <span class="tx-row__title-row">
          <span class="tx-row__cat">${renderTransactionTitleHtml(catName, tx.name, color)}</span>
          ${renderTagBadgesHtml({
            flagged: isFlagged,
            fixedCost: isFixedCost,
            customTag: isCustomTagged,
          })}
        </span>
        ${
          subLine
            ? `<span class="tx-row__memo">${escapeHtml(subLine)}</span>`
            : ''
        }
      </span>
    `;

    const amountText = `${amountPrefix}${formatCurrency(tx.amount)}`;
    const rowAriaLabel = [displayTitle, amountText, subLine].filter(Boolean).join(' ');
    const rowInnerHtml =
      receiptCount > 0
        ? `
          <div class="tx-row-with-photo">
            <button
              type="button"
              class="tx-row tx-row--split-main"
              data-tx-id="${escapeHtml(tx.id)}"
              aria-label="${escapeHtml(rowAriaLabel)}"
              ${isEditMode ? 'tabindex="-1"' : ''}
            >
              ${titleAndMemoHtml}
            </button>
            <button
              type="button"
              class="tx-photo-btn"
              data-tx-receipts="${escapeHtml(tx.id)}"
              aria-label="写真を表示（${receiptCount}枚）"
              title="写真を表示"
              ${isEditMode ? 'tabindex="-1"' : ''}
            >
              ${renderUiIcon('image', 'tx-photo-btn__svg')}
            </button>
            <button
              type="button"
              class="tx-row__amount-trigger ${amountClass} tabular-nums"
              data-tx-id="${escapeHtml(tx.id)}"
              tabindex="-1"
              aria-hidden="true"
            >${amountText}</button>
          </div>
        `
        : `
          <button
            type="button"
            class="tx-row"
            data-tx-id="${escapeHtml(tx.id)}"
            ${isEditMode ? 'tabindex="-1"' : ''}
          >
            ${titleAndMemoHtml}
            <span class="tx-row__amount ${amountClass} tabular-nums">${amountText}</span>
          </button>
        `;

    if (isEditMode) {
      return `
        <div
          class="swipe-row swipe-row--tx-edit"
          data-swipe-scope="tx"
          data-swipe-id="${escapeHtml(tx.id)}"
          data-swipe-mode="quick-delete"
        >
          <div class="swipe-row__actions" aria-hidden="true">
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
            <div class="tx-edit-row">
              ${rowInnerHtml}
              ${
                canReorder
                  ? `<button
                      type="button"
                      class="drag-handle tx-drag-handle"
                      data-drag-handle="${escapeHtml(tx.id)}"
                      aria-label="${escapeHtml(displayTitle)}をドラッグして順番を変更"
                    >${renderUiIcon('grip', 'drag-handle__svg')}</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;
    }

    const flagBtnTextColor = getContrastIconColor(flagCfg.color);
    const customActionHtml = customCfg
      ? `
          <button
            type="button"
            class="swipe-row__btn swipe-row__btn--custom-tag"
            style="background:${escapeHtml(customCfg.color)}; color:${getContrastIconColor(customCfg.color)}"
            data-swipe-action="tertiary"
            tabindex="-1"
            aria-label="${escapeHtml(isCustomTagged ? `${customCfg.name}を解除` : `${customCfg.name}を付ける`)}"
          >
            ${renderTagIcon(customCfg.iconId, 'swipe-row__icon', { filled: isCustomTagged })}
            <span class="swipe-row__label">${escapeHtml(isCustomTagged ? '解除' : customCfg.name)}</span>
          </button>
        `
      : '';

    return `
      <div
        class="swipe-row"
        data-swipe-scope="tx"
        data-swipe-id="${escapeHtml(tx.id)}"
      >
        <div class="swipe-row__actions" aria-hidden="true">
          ${customActionHtml}
          <button
            type="button"
            class="swipe-row__btn swipe-row__btn--flag"
            style="background:${escapeHtml(flagCfg.color)}; color:${flagBtnTextColor}"
            data-swipe-action="secondary"
            tabindex="-1"
            aria-label="${escapeHtml(isFlagged ? `${flagCfg.name}を解除` : `${flagCfg.name}を付ける`)}"
          >
            ${renderTagIcon(flagCfg.iconId, 'swipe-row__icon', { filled: isFlagged })}
            <span class="swipe-row__label">${escapeHtml(isFlagged ? '解除' : flagCfg.name)}</span>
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
          ${rowInnerHtml}
        </div>
      </div>
    `;
  };

  // 選択日の整合性確認（別月の日付が残っていればクリア）
  if (state.monthSelectedDate && !state.monthSelectedDate.startsWith(yearMonth)) {
    state.monthSelectedDate = null;
  }

  const activeMonthTab = state.monthMainTab === 'chart' ? 'chart' : 'calendar';

  // カレンダー用：日別集計マップ（収入・支出・件数・タグ有無）
  const calFlagCfg = getFlagTagConfig();
  const calCustomCfg = getCustomTagConfig();
  const daySummaryMap = new Map();
  for (const tx of monthTxs) {
    let entry = daySummaryMap.get(tx.date);
    if (!entry) {
      entry = {
        income: 0,
        expense: 0,
        count: 0,
        hasFlag: false,
        hasFixedCost: false,
        hasCustomTag: false,
      };
      daySummaryMap.set(tx.date, entry);
    }
    if (tx.type === 'income') entry.income += tx.amount;
    else entry.expense += tx.amount;
    entry.count += 1;
    if (tx.flagged) entry.hasFlag = true;
    if (isTransactionFixedCost(tx)) entry.hasFixedCost = true;
    if (calCustomCfg && tx.customTag) entry.hasCustomTag = true;
  }

  const buildCalendarCardHtml = () => {
    const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
    const firstDow = new Date(year, month - 1, 1).getDay();
    const daysInMonth = getDaysInMonth(year, month);
    const trailingEmpty = (7 - ((firstDow + daysInMonth) % 7)) % 7;
    const holidayMap = getJapaneseHolidaysForYear(year);

    const cells = [];
    for (let i = 0; i < firstDow; i += 1) {
      cells.push('<span class="cal-cell cal-cell--empty" aria-hidden="true"></span>');
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = formatDateString(year, month, day);
      const dow = (firstDow + day - 1) % 7;
      const ds = daySummaryMap.get(dateStr);
      const holidayName = holidayMap.get(dateStr) || '';
      const isTodayCell = dateStr === today.dateStr;
      const isSelectedCell = state.monthSelectedDate === dateStr;
      const dowClass = dow === 0 ? 'is-sun' : dow === 6 ? 'is-sat' : '';
      const holidayClass = holidayName ? 'is-holiday' : '';
      const incText = ds && ds.income > 0 ? formatCalendarCompactAmount(ds.income) : '';
      const expText = ds && ds.expense > 0 ? formatCalendarCompactAmount(ds.expense) : '';
      const ariaParts = [`${month}月${day}日`];
      if (holidayName) ariaParts.push(holidayName);
      if (ds && ds.income > 0) ariaParts.push(`収入${formatCurrency(ds.income)}`);
      if (ds && ds.expense > 0) ariaParts.push(`支出${formatCurrency(ds.expense)}`);
      if (!ds) ariaParts.push('記録なし');

      cells.push(`
        <button
          type="button"
          class="cal-cell ${dowClass} ${holidayClass} ${isTodayCell ? 'is-today' : ''} ${isSelectedCell ? 'is-selected' : ''} ${ds ? 'has-records' : ''}"
          data-cal-date="${escapeHtml(dateStr)}"
          aria-pressed="${isSelectedCell}"
          aria-label="${escapeHtml(ariaParts.join(' '))}"
          ${holidayName ? `title="${escapeHtml(holidayName)}"` : ''}
        >
          <span class="cal-cell__day tabular-nums">${day}</span>
          ${
            ds?.hasFlag || ds?.hasFixedCost || ds?.hasCustomTag
              ? `<span class="cal-cell__dots" aria-hidden="true">${
                  ds.hasFlag
                    ? `<span class="cal-cell__flag-dot" style="background:${escapeHtml(calFlagCfg.color)}"></span>`
                    : ''
                }${
                  ds.hasFixedCost ? '<span class="cal-cell__fixed-dot"></span>' : ''
                }${
                  ds.hasCustomTag && calCustomCfg
                    ? `<span class="cal-cell__custom-dot" style="background:${escapeHtml(calCustomCfg.color)}"></span>`
                    : ''
                }</span>`
              : ''
          }
          <span class="cal-cell__amounts tabular-nums">
            ${expText ? `<span class="cal-cell__amt is-expense">${escapeHtml(expText)}</span>` : ''}
            ${incText ? `<span class="cal-cell__amt is-income">${escapeHtml(incText)}</span>` : ''}
          </span>
        </button>
      `);
    }
    for (let i = 0; i < trailingEmpty; i += 1) {
      cells.push('<span class="cal-cell cal-cell--empty" aria-hidden="true"></span>');
    }

    return `
      <section class="card cal-card" aria-label="月間カレンダー">
        <div class="cal-weekdays" aria-hidden="true">
          ${weekdays
            .map(
              (w, idx) =>
                `<span class="cal-weekday ${idx === 0 ? 'is-sun' : idx === 6 ? 'is-sat' : ''}">${w}</span>`
            )
            .join('')}
        </div>
        <div class="cal-grid" role="grid" aria-label="${year}年${month}月のカレンダー">
          ${cells.join('')}
        </div>
        <div id="cal-selected-bar" class="cal-selected-bar" ${state.monthSelectedDate ? '' : 'hidden'}></div>
      </section>
    `;
  };

  const renderCalendarSelectedBarHtml = () => {
    const selDate = state.monthSelectedDate;
    if (!selDate) return '';
    const ds = daySummaryMap.get(selDate);
    const label = formatMonthDateLabel(selDate);
    const summaryParts = [];
    if (ds && ds.income > 0) {
      summaryParts.push(`<span class="is-income">+${formatCurrency(ds.income)}</span>`);
    }
    if (ds && ds.expense > 0) {
      summaryParts.push(`<span class="is-expense">-${formatCurrency(ds.expense)}</span>`);
    }
    const totalsHtml = summaryParts.length
      ? `<span class="cal-selected-bar__totals tabular-nums">${summaryParts.join(' / ')}</span>`
      : '<span class="cal-selected-bar__totals">記録なし</span>';

    return `
      <div class="cal-selected-bar__info">
        <span class="cal-selected-bar__date">${escapeHtml(label)}</span>
        ${totalsHtml}
      </div>
      <button type="button" class="cal-selected-bar__clear" id="cal-clear-date-btn">全表示</button>
    `;
  };

  const getSortDirLabel = () =>
    state.monthSortBy === 'date'
      ? state.monthSortDir === 'desc'
        ? '日付：新しい順（降順）'
        : '日付：古い順（昇順）'
      : state.monthSortDir === 'desc'
        ? '金額：支出から順（降順）'
        : '金額：収入から順（昇順）';

  const getFilteredMonthTxs = () => {
    const isAllScope = state.monthSearchScope === 'all';
    const activeCalDate =
      activeMonthTab === 'calendar' && !isAllScope ? state.monthSelectedDate : null;
    const activeChartCategoryId =
      activeMonthTab === 'chart' && !isAllScope ? state.monthSelectedCategoryId : null;
    const sourceTxs = isAllScope ? state.transactions : monthTxs;
    const rawQuery = (state.monthSearchQuery || '').trim();
    const searchTerms = rawQuery
      ? rawQuery.toLowerCase().split(/[\s\u3000]+/).filter(Boolean)
      : [];

    const selectedCatIdSet =
      state.monthFilterCategoryIds.length > 0
        ? new Set(state.monthFilterCategoryIds)
        : null;

    const filteredTxs = sourceTxs.filter((tx) => {
      if (activeCalDate && tx.date !== activeCalDate) {
        return false;
      }
      if (
        activeChartCategoryId &&
        (tx.categoryId !== activeChartCategoryId || tx.type !== state.monthChartType)
      ) {
        return false;
      }
      if (
        state.monthFilterTypes.length > 0 &&
        !state.monthFilterTypes.includes(tx.type)
      ) {
        return false;
      }
      if (state.monthFilterFlagged && !tx.flagged) {
        return false;
      }
      if (state.monthFilterFixedCost && !isTransactionFixedCost(tx)) {
        return false;
      }
      if (state.monthFilterCustomTag && getCustomTagConfig() && !tx.customTag) {
        return false;
      }
      if (
        state.monthFilterHasReceipt &&
        (!Array.isArray(tx.receiptIds) || tx.receiptIds.length === 0)
      ) {
        return false;
      }
      if (selectedCatIdSet && !selectedCatIdSet.has(tx.categoryId)) {
        return false;
      }
      if (!matchesSearch(tx, searchTerms)) {
        return false;
      }
      return true;
    });

    return {
      isAllScope,
      activeCalDate,
      activeChartCategoryId,
      sourceTxs,
      rawQuery,
      searchTerms,
      filteredTxs,
    };
  };

  const computeMonthTxListParts = () => {
    const curSortBy = state.monthSortBy;
    const curSortDir = state.monthSortDir;
    const {
      isAllScope,
      activeCalDate,
      activeChartCategoryId,
      sourceTxs,
      rawQuery,
      searchTerms,
      filteredTxs,
    } = getFilteredMonthTxs();

    const sortedTxs = [...filteredTxs].sort((a, b) => {
      if (curSortBy === 'amount') {
        const aVal = a.type === 'expense' ? a.amount : -a.amount;
        const bVal = b.type === 'expense' ? b.amount : -b.amount;
        const diff = curSortDir === 'desc' ? bVal - aVal : aVal - bVal;
        if (diff !== 0) return diff;
        const dateTie =
          curSortDir === 'desc'
            ? b.date.localeCompare(a.date)
            : a.date.localeCompare(b.date);
        if (dateTie !== 0) return dateTie;
        return curSortDir === 'desc'
          ? b.createdAt - a.createdAt
          : a.createdAt - b.createdAt;
      }
      const dateCmp =
        curSortDir === 'desc'
          ? b.date.localeCompare(a.date)
          : a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return compareSameDayTransactions(a, b, curSortDir);
    });

    const hasOtherFilter =
      state.monthFilterTypes.length > 0 ||
      state.monthFilterFlagged ||
      state.monthFilterFixedCost ||
      Boolean(state.monthFilterCustomTag && getCustomTagConfig()) ||
      state.monthFilterHasReceipt ||
      state.monthFilterCategoryIds.length > 0 ||
      searchTerms.length > 0 ||
      isAllScope;

    const hasActiveFilter =
      hasOtherFilter || Boolean(activeCalDate) || Boolean(activeChartCategoryId);

    // 全期間など大量件数時は表示上限を設け、残り件数を「さらに表示」で段階描画する
    const maxVisible = isAllScope
      ? Math.max(MONTH_ALL_SCOPE_PAGE_SIZE, Number(state.monthListLimit) || MONTH_ALL_SCOPE_PAGE_SIZE)
      : sortedTxs.length;
    const visibleTxs =
      sortedTxs.length > maxVisible ? sortedTxs.slice(0, maxVisible) : sortedTxs;
    const remainingCount = Math.max(0, sortedTxs.length - visibleTxs.length);

    const isEditMode = Boolean(state.monthEditMode);
    let txListHtml = '';
    if (activeCalDate && sortedTxs.length === 0 && !hasOtherFilter) {
      txListHtml = `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">${escapeHtml(formatMonthDateLabel(activeCalDate))} の記録はまだありません。</p>
          <div class="empty-state-card__actions">
            <button type="button" class="btn btn--primary empty-state-card__btn" id="empty-add-selected-date-btn">
              ＋ この日に記録を追加
            </button>
          </div>
        </div>
      `;
    } else if (sourceTxs.length === 0) {
      txListHtml = `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">${
            isAllScope
              ? 'まだ記録がありません。<br>右下の＋ボタンから追加できます。'
              : 'この月の記録はまだありません。<br>右下の＋ボタンから追加できます。'
          }</p>
        </div>
      `;
    } else if (sortedTxs.length === 0) {
      const searchHint =
        !isAllScope && searchTerms.length > 0
          ? `<button type="button" class="btn btn--primary empty-state-card__btn" id="empty-search-all-btn">全期間から「${escapeHtml(rawQuery)}」を検索</button>`
          : '';
      txListHtml = `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">条件に一致する明細はありません。</p>
          <div class="empty-state-card__actions">
            ${searchHint}
            <button type="button" class="btn btn--secondary empty-state-card__btn" id="empty-reset-filter-btn">
              条件を解除
            </button>
          </div>
        </div>
      `;
    } else if (curSortBy === 'amount' || activeCalDate) {
      const canReorderSingleDay =
        isEditMode && Boolean(activeCalDate) && curSortBy === 'date' && visibleTxs.length >= 2;
      txListHtml = `
        <div
          class="card card--list ${canReorderSingleDay ? 'reorderable-list' : ''}"
          ${canReorderSingleDay ? `data-reorder-scope="tx" data-reorder-date="${escapeHtml(activeCalDate)}"` : ''}
        >
          ${visibleTxs
            .map((tx) =>
              renderMonthTxSwipeRow(tx, {
                showDateSub: !isAllScope && !activeCalDate,
                showFullDate: isAllScope,
                isEditMode,
                canReorder: canReorderSingleDay,
              })
            )
            .join('')}
        </div>
      `;
    } else {
      const groupedDays = [];
      let currentGroup = null;
      for (const tx of visibleTxs) {
        if (!currentGroup || currentGroup.date !== tx.date) {
          currentGroup = { date: tx.date, items: [] };
          groupedDays.push(currentGroup);
        }
        currentGroup.items.push(tx);
      }
      txListHtml = groupedDays
        .map((group) => {
          const parsed = parseDateString(group.date);
          const dayLabel =
            isAllScope && parsed
              ? `${parsed.year}年${formatMonthDateLabel(group.date)}`
              : formatMonthDateLabel(group.date);
          const canReorderGroup = isEditMode && group.items.length >= 2;
          return `
            <div class="tx-day-group">
              <h3 class="tx-day-header">${escapeHtml(dayLabel)}</h3>
              <div
                class="card card--list ${canReorderGroup ? 'reorderable-list' : ''}"
                ${canReorderGroup ? `data-reorder-scope="tx" data-reorder-date="${escapeHtml(group.date)}"` : ''}
              >
                ${group.items
                  .map((tx) =>
                    renderMonthTxSwipeRow(tx, {
                      isEditMode,
                      canReorder: canReorderGroup,
                    })
                  )
                  .join('')}
              </div>
            </div>
          `;
        })
        .join('');
    }

    const loadMoreHtml =
      remainingCount > 0
        ? `
          <button type="button" class="btn btn--secondary btn--full list-load-more-btn" id="month-tx-load-more-btn">
            さらに表示（残り ${remainingCount.toLocaleString('ja-JP')}件）
          </button>
        `
        : '';

    const filteredSummary = hasActiveFilter ? summarizeTransactions(sortedTxs) : null;
    const showFilteredSummaryBar =
      hasActiveFilter &&
      filteredSummary &&
      sortedTxs.length > 0 &&
      (!activeCalDate || hasOtherFilter);
    const summaryBarHtml = showFilteredSummaryBar
      ? `
          <div class="tx-filter-summary tabular-nums">
            <span>${isAllScope ? '全期間の絞り込み計' : '絞り込み計'}</span>
            <span>
              ${filteredSummary.income > 0 ? `<strong class="is-income">+${formatCurrency(filteredSummary.income)}</strong>` : ''}
              ${filteredSummary.income > 0 && filteredSummary.expense > 0 ? ' / ' : ''}
              ${filteredSummary.expense > 0 ? `<strong class="is-expense">-${formatCurrency(filteredSummary.expense)}</strong>` : ''}
            </span>
          </div>
        `
      : '';

    const chartSelectedCat = activeChartCategoryId
      ? catMap.get(activeChartCategoryId) || null
      : null;

    const countText =
      activeCalDate || (activeChartCategoryId && !hasOtherFilter)
        ? `${sortedTxs.length}件`
        : hasActiveFilter
          ? `${sortedTxs.length} / ${sourceTxs.length}件`
          : `${sourceTxs.length}件`;

    const headingText = activeCalDate
      ? `${formatMonthDateLabel(activeCalDate)}の明細`
      : chartSelectedCat
        ? `${chartSelectedCat.name}の明細`
        : '明細一覧';

    return {
      hasActiveFilter,
      matchCount: sortedTxs.length,
      countText,
      headingText,
      bodyHtml: `${summaryBarHtml}${txListHtml}${loadMoreHtml}`,
    };
  };

  const renderFilterBarInnerHtml = (hasAnyFilter) => {
    const popupCount = getActiveMonthFilterCount();
    const activeChips = [];

    if (state.monthFilterTypes.includes('expense')) {
      activeChips.push(`
        <button type="button" class="tx-active-chip tx-active-chip--expense" data-remove-filter="type:expense" aria-label="支出の絞り込みを解除">
          <span>支出</span>
          ${renderUiIcon('close', 'tx-active-chip__close')}
        </button>
      `);
    }
    if (state.monthFilterTypes.includes('income')) {
      activeChips.push(`
        <button type="button" class="tx-active-chip tx-active-chip--income" data-remove-filter="type:income" aria-label="収入の絞り込みを解除">
          <span>収入</span>
          ${renderUiIcon('close', 'tx-active-chip__close')}
        </button>
      `);
    }
    const flagCfg = getFlagTagConfig();
    const fixedCfg = getFixedCostTagConfig();
    const customCfg = getCustomTagConfig();
    if (state.monthFilterFlagged) {
      activeChips.push(`
        <button type="button" class="tx-active-chip tx-active-chip--custom-tag" style="${buildTagStyleAttr(flagCfg.color)}" data-remove-filter="attr:flagged" aria-label="${escapeHtml(flagCfg.name)}の絞り込みを解除">
          ${renderTagIcon(flagCfg.iconId, 'tx-active-chip__icon', { filled: true })}
          <span>${escapeHtml(flagCfg.name)}</span>
          ${renderUiIcon('close', 'tx-active-chip__close')}
        </button>
      `);
    }
    if (state.monthFilterFixedCost) {
      activeChips.push(`
        <button type="button" class="tx-active-chip tx-active-chip--fixed" data-remove-filter="attr:fixedCost" aria-label="${escapeHtml(fixedCfg.name)}の絞り込みを解除">
          ${renderTagIcon(fixedCfg.iconId, 'tx-active-chip__icon')}
          <span>${escapeHtml(fixedCfg.name)}</span>
          ${renderUiIcon('close', 'tx-active-chip__close')}
        </button>
      `);
    }
    if (state.monthFilterCustomTag && customCfg) {
      activeChips.push(`
        <button type="button" class="tx-active-chip tx-active-chip--custom-tag" style="${buildTagStyleAttr(customCfg.color)}" data-remove-filter="attr:customTag" aria-label="${escapeHtml(customCfg.name)}の絞り込みを解除">
          ${renderTagIcon(customCfg.iconId, 'tx-active-chip__icon', { filled: true })}
          <span>${escapeHtml(customCfg.name)}</span>
          ${renderUiIcon('close', 'tx-active-chip__close')}
        </button>
      `);
    }
    if (state.monthFilterHasReceipt) {
      activeChips.push(`
        <button type="button" class="tx-active-chip tx-active-chip--photo" data-remove-filter="attr:hasReceipt" aria-label="写真ありの絞り込みを解除">
          ${renderUiIcon('image', 'tx-active-chip__icon')}
          <span>写真あり</span>
          ${renderUiIcon('close', 'tx-active-chip__close')}
        </button>
      `);
    }
    for (const catId of state.monthFilterCategoryIds) {
      const cat = catMap.get(catId);
      if (!cat) continue;
      activeChips.push(`
        <button
          type="button"
          class="tx-active-chip tx-active-chip--cat"
          data-remove-filter="cat:${escapeHtml(cat.id)}"
          aria-label="${escapeHtml(cat.name)}の絞り込みを解除"
        >
          <span
            class="tx-active-chip__cat-icon"
            style="background:${hexToRgba(cat.color, 0.16)}; color:${escapeHtml(cat.color)}"
          >${renderCategoryIcon(cat.iconId, 'tx-active-chip__cat-svg')}</span>
          <span>${escapeHtml(cat.name)}</span>
          ${renderUiIcon('close', 'tx-active-chip__close')}
        </button>
      `);
    }
    if (
      activeMonthTab === 'chart' &&
      state.monthSearchScope !== 'all' &&
      state.monthSelectedCategoryId &&
      !state.monthFilterCategoryIds.includes(state.monthSelectedCategoryId)
    ) {
      const chartCat = catMap.get(state.monthSelectedCategoryId);
      if (chartCat) {
        activeChips.push(`
          <button
            type="button"
            class="tx-active-chip tx-active-chip--cat"
            data-remove-filter="chartCat:${escapeHtml(chartCat.id)}"
            aria-label="グラフ選択中の${escapeHtml(chartCat.name)}の絞り込みを解除"
          >
            <span
              class="tx-active-chip__cat-icon"
              style="background:${hexToRgba(chartCat.color, 0.16)}; color:${escapeHtml(chartCat.color)}"
            >${renderCategoryIcon(chartCat.iconId, 'tx-active-chip__cat-svg')}</span>
            <span>${escapeHtml(chartCat.name)}</span>
            ${renderUiIcon('close', 'tx-active-chip__close')}
          </button>
        `);
      }
    }

    return `
      <div class="tx-filter-bar__left">
        <button
          type="button"
          class="tx-filter-trigger ${popupCount > 0 ? 'is-active' : ''}"
          id="tx-filter-open-btn"
          aria-haspopup="dialog"
        >
          ${renderUiIcon('filter', 'tx-filter-trigger__svg')}
          <span>絞り込み</span>
          ${
            popupCount > 0
              ? `<span class="tx-filter-trigger__badge tabular-nums">${popupCount}</span>`
              : ''
          }
        </button>
        ${activeChips.join('')}
        <button
          type="button"
          class="tx-filter-reset-btn"
          id="tx-filter-reset-btn"
          ${hasAnyFilter ? '' : 'hidden'}
        >解除</button>
      </div>
      <button
        type="button"
        class="tx-edit-mode-btn ${state.monthEditMode ? 'is-active' : ''}"
        id="tx-edit-mode-btn"
        aria-pressed="${Boolean(state.monthEditMode)}"
      >
        ${renderUiIcon('edit', 'tx-edit-mode-btn__svg')}
        <span>編集</span>
      </button>
    `;
  };

  const sortBy = state.monthSortBy;
  const sortDir = state.monthSortDir;
  const initialParts = computeMonthTxListParts();
  const sortDirLabel = getSortDirLabel();

  const mainVisualCardHtml =
    activeMonthTab === 'calendar'
      ? buildCalendarCardHtml()
      : `
        <!-- 円グラフ＆カテゴリ内訳 -->
        <section class="card chart-card" aria-label="カテゴリ別内訳">
          <div class="card-head-row">
            <h2 class="section-title-inline">カテゴリ別内訳</h2>
            <div class="segmented segmented--sm" role="tablist" aria-label="グラフ種別切替">
              <button
                type="button"
                role="tab"
                aria-selected="${chartType === 'expense'}"
                class="segmented__btn ${chartType === 'expense' ? 'is-active' : ''}"
                data-month-chart-type="expense"
              >支出</button>
              <button
                type="button"
                role="tab"
                aria-selected="${chartType === 'income'}"
                class="segmented__btn ${chartType === 'income' ? 'is-active' : ''}"
                data-month-chart-type="income"
              >収入</button>
            </div>
          </div>
          <div id="month-donut-slot" class="donut-slot"></div>
          ${categoryBreakdownHtml}
        </section>
      `;

  dom.main.innerHTML = `
    <div class="page-container page-container--with-fab">
      <!-- トップサマリーカード -->
      <section class="card summary-card" aria-label="月別収支サマリー">
        <div class="summary-card__balance-row">
          <span class="summary-card__label">収支</span>
          <span class="summary-card__balance ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">
            ${formatCurrency(summary.balance)}
          </span>
        </div>
        <div class="summary-card__split">
          <div class="summary-card__col">
            <span class="summary-card__sublabel">総収入</span>
            <span class="summary-card__val is-income tabular-nums">${formatCurrency(summary.income)}</span>
          </div>
          <div class="summary-card__divider" aria-hidden="true"></div>
          <div class="summary-card__col">
            <span class="summary-card__sublabel">総支出</span>
            <span class="summary-card__val is-expense tabular-nums">${formatCurrency(summary.expense)}</span>
          </div>
        </div>
      </section>

      <!-- カレンダー ／ 円グラフ（内訳）タブ切替 -->
      <div class="segmented segmented--full month-view-tabs" role="tablist" aria-label="カレンダーとグラフの切替">
        <button
          type="button"
          role="tab"
          aria-selected="${activeMonthTab === 'calendar'}"
          class="segmented__btn ${activeMonthTab === 'calendar' ? 'is-active' : ''}"
          data-month-main-tab="calendar"
        >カレンダー</button>
        <button
          type="button"
          role="tab"
          aria-selected="${activeMonthTab === 'chart'}"
          class="segmented__btn ${activeMonthTab === 'chart' ? 'is-active' : ''}"
          data-month-main-tab="chart"
        >グラフ</button>
      </div>

      ${mainVisualCardHtml}

      <!-- 明細一覧（名前検索・並び替え・フィルター・スワイプ操作対応） -->
      <section class="tx-section" aria-label="明細一覧">
        <div class="section-header-row section-header-row--tx">
          <div class="section-heading-group">
            <h2 class="section-heading" id="month-tx-heading">${escapeHtml(initialParts.headingText)}</h2>
            <span class="section-count tabular-nums" id="month-tx-count">${initialParts.countText}</span>
          </div>
          <div class="tx-sort-controls" role="group" aria-label="明細の並び替え">
            <div class="segmented segmented--xs" role="tablist" aria-label="並び替え基準">
              <button
                type="button"
                role="tab"
                aria-selected="${sortBy === 'date'}"
                class="segmented__btn ${sortBy === 'date' ? 'is-active' : ''}"
                data-tx-sort="date"
              >日付</button>
              <button
                type="button"
                role="tab"
                aria-selected="${sortBy === 'amount'}"
                class="segmented__btn ${sortBy === 'amount' ? 'is-active' : ''}"
                data-tx-sort="amount"
              >金額</button>
            </div>
            <button
              type="button"
              class="sort-dir-btn"
              id="month-sort-dir-btn"
              aria-label="${escapeHtml(sortDirLabel)}（タップで昇順・降順を切替）"
              title="${escapeHtml(sortDirLabel)}"
            >
              ${renderUiIcon(sortDir === 'desc' ? 'arrowDown' : 'arrowUp', 'sort-dir-btn__svg')}
            </button>
          </div>
        </div>

        <div class="tx-search-bar" role="search" aria-label="明細の名前検索">
          <div class="tx-search-input-wrap">
            <span class="tx-search-icon" aria-hidden="true">${renderUiIcon('search', 'tx-search-icon__svg')}</span>
            <input
              type="text"
              id="tx-search-input"
              class="text-input tx-search-input"
              placeholder="名前・カテゴリ・メモで検索"
              autocomplete="off"
              value="${escapeHtml(state.monthSearchQuery)}"
            >
            <button
              type="button"
              class="input-clear-btn"
              data-clear-input="tx-search-input"
              aria-label="検索をクリア"
              ${state.monthSearchQuery ? '' : 'hidden'}
            >${renderUiIcon('close', 'input-clear-btn__svg')}</button>
          </div>
          <div class="segmented segmented--xs tx-search-scope" role="tablist" aria-label="検索対象範囲">
            <button
              type="button"
              role="tab"
              aria-selected="${state.monthSearchScope === 'month'}"
              class="segmented__btn ${state.monthSearchScope === 'month' ? 'is-active' : ''}"
              data-search-scope="month"
            >この月</button>
            <button
              type="button"
              role="tab"
              aria-selected="${state.monthSearchScope === 'all'}"
              class="segmented__btn ${state.monthSearchScope === 'all' ? 'is-active' : ''}"
              data-search-scope="all"
            >全期間</button>
          </div>
        </div>

        <div class="tx-filter-bar" id="tx-filter-bar" aria-label="明細フィルター">
          ${renderFilterBarInnerHtml(initialParts.hasActiveFilter)}
        </div>

        <div id="month-tx-list-slot" class="tx-list-slot ${state.monthEditMode ? 'is-edit-mode' : ''}">
          ${initialParts.bodyHtml}
        </div>
      </section>
    </div>
  `;

  // カレンダー ／ グラフ タブ切替
  dom.main.querySelectorAll('[data-month-main-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.getAttribute('data-month-main-tab');
      if (nextTab !== state.monthMainTab) {
        state.monthMainTab = nextTab;
        renderMonthView(route);
      }
    });
  });

  const donutSlot = document.getElementById('month-donut-slot');
  const searchInputEl = document.getElementById('tx-search-input');
  const filterBarEl = document.getElementById('tx-filter-bar');
  const sortDirBtnEl = document.getElementById('month-sort-dir-btn');
  const listSlotEl = document.getElementById('month-tx-list-slot');
  let searchDebounceTimer = null;

  const syncMonthFilterAndSortUi = () => {
    sanitizeMonthFilterState();
    dom.main.querySelectorAll('[data-tx-sort]').forEach((el) => {
      const active = el.getAttribute('data-tx-sort') === state.monthSortBy;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', String(active));
    });
    if (sortDirBtnEl) {
      const nextLabel = getSortDirLabel();
      sortDirBtnEl.setAttribute('aria-label', `${nextLabel}（タップで昇順・降順を切替）`);
      sortDirBtnEl.setAttribute('title', nextLabel);
      sortDirBtnEl.innerHTML = renderUiIcon(
        state.monthSortDir === 'desc' ? 'arrowDown' : 'arrowUp',
        'sort-dir-btn__svg'
      );
    }
    dom.main.querySelectorAll('[data-search-scope]').forEach((el) => {
      const active = el.getAttribute('data-search-scope') === state.monthSearchScope;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', String(active));
    });
    if (searchInputEl && searchInputEl.value !== state.monthSearchQuery) {
      searchInputEl.value = state.monthSearchQuery;
      const clearBtn = dom.main.querySelector('[data-clear-input="tx-search-input"]');
      if (clearBtn) clearBtn.hidden = !state.monthSearchQuery;
    }
    if (filterBarEl) {
      const isAllScope = state.monthSearchScope === 'all';
      const activeCalDate =
        activeMonthTab === 'calendar' && !isAllScope ? state.monthSelectedDate : null;
      const activeChartCat =
        activeMonthTab === 'chart' && !isAllScope ? state.monthSelectedCategoryId : null;
      const hasAnyFilter =
        getActiveMonthFilterCount() > 0 ||
        Boolean((state.monthSearchQuery || '').trim()) ||
        isAllScope ||
        Boolean(activeCalDate) ||
        Boolean(activeChartCat);
      filterBarEl.innerHTML = renderFilterBarInnerHtml(hasAnyFilter);
    }
  };

  // 円グラフ描画（グラフタブ表示時のみ・タップ＆ドラッグで下の明細一覧も絞り込み連動）
  const syncMonthDonut = () => {
    if (!donutSlot) return;
    renderDonutChart(donutSlot, {
      items: agg.items,
      totalAmount: agg.totalAmount,
      type: chartType,
      selectedCategoryId: state.monthSelectedCategoryId,
      hintText: 'タップ・なぞりで絞り込み',
      onSelect: (catId) => {
        state.monthSelectedCategoryId = catId;
        if (catId && state.monthSearchScope === 'all') {
          state.monthSearchScope = 'month';
        }
        syncMonthDonut();
        syncMonthFilterAndSortUi();
        updateMonthTxListSection();
      },
    });
    dom.main.querySelectorAll('[data-breakdown-cat]').forEach((el) => {
      el.classList.toggle(
        'is-selected',
        el.getAttribute('data-breakdown-cat') === state.monthSelectedCategoryId
      );
    });
  };

  const resetMonthFilters = () => {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    state.monthFilterTypes = [];
    state.monthFilterFlagged = false;
    state.monthFilterFixedCost = false;
    state.monthFilterCustomTag = false;
    state.monthFilterHasReceipt = false;
    state.monthFilterCategoryIds = [];
    state.monthSearchQuery = '';
    state.monthSearchScope = 'month';
    state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
    state.monthSelectedDate = null;
    state.monthSelectedCategoryId = null;
    syncMonthDonut();
    syncMonthFilterAndSortUi();
    syncCalendarSelectedUi();
    updateMonthTxListSection();
  };

  const syncCalendarSelectedUi = () => {
    dom.main.querySelectorAll('[data-cal-date]').forEach((cell) => {
      const sel = cell.getAttribute('data-cal-date') === state.monthSelectedDate;
      cell.classList.toggle('is-selected', sel);
      cell.setAttribute('aria-pressed', String(sel));
    });
    const selBarEl = document.getElementById('cal-selected-bar');
    if (selBarEl) {
      if (state.monthSelectedDate) {
        selBarEl.hidden = false;
        selBarEl.innerHTML = renderCalendarSelectedBarHtml();
        const clearBtn = document.getElementById('cal-clear-date-btn');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => {
            state.monthSelectedDate = null;
            syncCalendarSelectedUi();
            updateMonthTxListSection();
          });
        }
      } else {
        selBarEl.hidden = true;
        selBarEl.innerHTML = '';
      }
    }
  };

  const updateMonthTxListSection = () => {
    closeOpenSwipeRow({ immediate: true });
    const parts = computeMonthTxListParts();
    const headingEl = document.getElementById('month-tx-heading');
    if (headingEl) headingEl.textContent = parts.headingText;
    const countEl = document.getElementById('month-tx-count');
    if (countEl) countEl.textContent = parts.countText;
    const resetBtnEl = document.getElementById('tx-filter-reset-btn');
    if (resetBtnEl) resetBtnEl.hidden = !parts.hasActiveFilter;
    if (listSlotEl) {
      listSlotEl.classList.toggle('is-edit-mode', Boolean(state.monthEditMode));
      listSlotEl.innerHTML = parts.bodyHtml;
    }
  };

  // 明細リスト内の操作はすべてイベント委譲で処理（大量行時のリスナー増大を防止）
  if (listSlotEl) {
    listSlotEl.addEventListener('click', (e) => {
      const target = e.target;
      if (target.closest('#empty-add-selected-date-btn')) {
        openTransactionSheet(null);
        return;
      }
      if (target.closest('#empty-reset-filter-btn')) {
        resetMonthFilters();
        return;
      }
      if (target.closest('#empty-search-all-btn')) {
        state.monthSearchScope = 'all';
        state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
        state.monthSelectedDate = null;
        syncMonthFilterAndSortUi();
        syncCalendarSelectedUi();
        updateMonthTxListSection();
        return;
      }
      if (target.closest('#month-tx-load-more-btn')) {
        state.monthListLimit =
          (Number(state.monthListLimit) || MONTH_ALL_SCOPE_PAGE_SIZE) +
          MONTH_ALL_SCOPE_PAGE_SIZE;
        updateMonthTxListSection();
        return;
      }
      const photoBtn = target.closest('[data-tx-receipts]');
      if (photoBtn) {
        if (state.monthEditMode) return;
        const id = photoBtn.getAttribute('data-tx-receipts');
        openTransactionReceiptsViewer(id, photoBtn);
        return;
      }
      const row = target.closest('[data-tx-id]');
      if (row) {
        if (state.monthEditMode) return;
        const id = row.getAttribute('data-tx-id');
        const tx = state.transactions.find((t) => t.id === id);
        if (tx) openTransactionSheet(tx);
      }
    });
  }

  // カレンダー日付操作（タップ絞り込み・長押し追加）を .cal-grid へイベント委譲
  if (activeMonthTab === 'calendar') {
    syncCalendarSelectedUi();
    const calGridEl = dom.main.querySelector('.cal-grid');
    if (calGridEl) {
      let holdTimer = null;
      let holdCell = null;
      let holdStartX = 0;
      let holdStartY = 0;
      let holdTriggeredCell = null;
      let lastTouchAt = 0;

      // 長押しでシートを開いた後、指／マウスを離した瞬間のゴーストクリックを 1 回だけ抑止
      const armPostHoldClickGuard = () => {
        let releaseTimer = null;
        const armClickBlock = (isTouchRelease) => {
          let cleanupTimer = null;
          const cleanup = () => {
            if (cleanupTimer) {
              clearTimeout(cleanupTimer);
              cleanupTimer = null;
            }
            window.removeEventListener('click', blockClick, true);
            window.removeEventListener('touchstart', cleanup, true);
            window.removeEventListener('mousedown', cleanup, true);
          };
          const blockClick = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            cleanup();
          };
          window.addEventListener('click', blockClick, true);
          window.addEventListener('touchstart', cleanup, true);
          if (!isTouchRelease) {
            window.addEventListener('mousedown', cleanup, true);
          }
          cleanupTimer = window.setTimeout(cleanup, 450);
        };

        const cleanupRelease = () => {
          if (releaseTimer) {
            clearTimeout(releaseTimer);
            releaseTimer = null;
          }
          window.removeEventListener('touchend', onRelease, true);
          window.removeEventListener('touchcancel', onRelease, true);
          window.removeEventListener('mouseup', onRelease, true);
          window.removeEventListener('blur', cleanupRelease);
        };

        const onRelease = (ev) => {
          holdTriggeredCell = null;
          cleanupRelease();
          armClickBlock(ev.type !== 'mouseup');
        };
        window.addEventListener('touchend', onRelease, true);
        window.addEventListener('touchcancel', onRelease, true);
        window.addEventListener('mouseup', onRelease, true);
        window.addEventListener('blur', cleanupRelease);
        // ウィンドウ外でマウスが離される等の取りこぼし対策
        releaseTimer = window.setTimeout(() => {
          holdTriggeredCell = null;
          cleanupRelease();
        }, 4000);
      };

      const clearHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        if (holdCell) {
          holdCell.classList.remove('is-holding');
          holdCell = null;
        }
      };

      const startHold = (cell, x, y) => {
        clearHold();
        holdTriggeredCell = null;
        holdCell = cell;
        holdStartX = x;
        holdStartY = y;
        cell.classList.add('is-holding');
        holdTimer = window.setTimeout(() => {
          holdTimer = null;
          const activeCell = holdCell;
          holdCell = null;
          if (activeCell) activeCell.classList.remove('is-holding');
          if (
            !activeCell ||
            !activeCell.isConnected ||
            state.route?.view !== 'month' ||
            !dom.sheetOverlay.hidden ||
            !dom.receiptOverlay.hidden ||
            !dom.dialogOverlay.hidden ||
            swipeGesture.mode === 'dragging'
          ) {
            return;
          }
          const targetDate = activeCell.getAttribute('data-cal-date');
          if (!targetDate) return;
          holdTriggeredCell = activeCell;
          armPostHoldClickGuard();
          if (swipeGesture.mode === 'pending') {
            swipeGesture.mode = 'ignored';
          }
          if (typeof navigator.vibrate === 'function') {
            try { navigator.vibrate(14); } catch { /* ignore */ }
          }
          state.monthSelectedDate = targetDate;
          if (state.monthSearchScope === 'all') {
            state.monthSearchScope = 'month';
            syncMonthFilterAndSortUi();
          }
          syncCalendarSelectedUi();
          updateMonthTxListSection();
          openTransactionSheet(null);
        }, CALENDAR_DATE_HOLD_MS);
      };

      const checkMove = (x, y) => {
        if (!holdTimer) return;
        if (Math.hypot(x - holdStartX, y - holdStartY) > 10) {
          clearHold();
        }
      };

      calGridEl.addEventListener(
        'touchstart',
        (e) => {
          lastTouchAt = Date.now();
          if (e.touches.length !== 1) {
            clearHold();
            return;
          }
          const cell = e.target.closest('[data-cal-date]');
          if (!cell) return;
          startHold(cell, e.touches[0].clientX, e.touches[0].clientY);
        },
        { passive: true }
      );
      calGridEl.addEventListener(
        'touchmove',
        (e) => {
          if (!holdTimer || e.touches.length !== 1) return;
          checkMove(e.touches[0].clientX, e.touches[0].clientY);
        },
        { passive: true }
      );
      calGridEl.addEventListener('touchend', clearHold, { passive: true });
      calGridEl.addEventListener('touchcancel', clearHold, { passive: true });

      calGridEl.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || Date.now() - lastTouchAt < 600) return;
        const cell = e.target.closest('[data-cal-date]');
        if (!cell) return;
        startHold(cell, e.clientX, e.clientY);
      });
      calGridEl.addEventListener('mousemove', (e) => checkMove(e.clientX, e.clientY));
      calGridEl.addEventListener('mouseup', clearHold);
      calGridEl.addEventListener('mouseleave', clearHold);
      calGridEl.addEventListener('contextmenu', (e) => {
        if (e.target.closest('[data-cal-date]')) {
          e.preventDefault();
        }
      });

      calGridEl.addEventListener('click', (e) => {
        const cell = e.target.closest('[data-cal-date]');
        if (!cell) return;
        if (holdTriggeredCell === cell) {
          holdTriggeredCell = null;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const clickedDate = cell.getAttribute('data-cal-date');
        state.monthSelectedDate =
          state.monthSelectedDate === clickedDate ? null : clickedDate;
        if (state.monthSelectedDate && state.monthSearchScope === 'all') {
          state.monthSearchScope = 'month';
          syncMonthFilterAndSortUi();
        }
        syncCalendarSelectedUi();
        updateMonthTxListSection();
      });
    }
  }

  // 支出 / 収入 切替タブ
  dom.main.querySelectorAll('[data-month-chart-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-month-chart-type');
      if (nextType !== state.monthChartType) {
        state.monthChartType = nextType;
        state.monthSelectedCategoryId = null;
        renderMonthView(route);
      }
    });
  });

  if (donutSlot) {
    syncMonthDonut();
  }

  // カテゴリ集計リストタップで円グラフと明細一覧を連動絞り込み
  dom.main.querySelectorAll('[data-breakdown-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.getAttribute('data-breakdown-cat');
      state.monthSelectedCategoryId =
        state.monthSelectedCategoryId === catId ? null : catId;
      if (state.monthSelectedCategoryId && state.monthSearchScope === 'all') {
        state.monthSearchScope = 'month';
      }
      syncMonthDonut();
      syncMonthFilterAndSortUi();
      updateMonthTxListSection();
    });
  });

  // 明細並び替え基準切替（リスト領域のみ部分更新）
  dom.main.querySelectorAll('[data-tx-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSort = btn.getAttribute('data-tx-sort');
      if (nextSort !== state.monthSortBy) {
        state.monthSortBy = nextSort;
        state.monthSortDir = 'desc';
        state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
        syncMonthFilterAndSortUi();
        updateMonthTxListSection();
      }
    });
  });

  // 明細昇順・降順トグル（リスト領域のみ部分更新）
  if (sortDirBtnEl) {
    sortDirBtnEl.addEventListener('click', () => {
      state.monthSortDir = state.monthSortDir === 'desc' ? 'asc' : 'desc';
      state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
      syncMonthFilterAndSortUi();
      updateMonthTxListSection();
    });
  }

  // 名前検索（入力中は軽量デバウンスで部分更新し、キーボード・フォーカスを維持）
  if (searchInputEl) {
    searchInputEl.addEventListener('input', () => {
      state.monthSearchQuery = searchInputEl.value;
      state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
      if (searchDebounceTimer) {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
      }
      if (!searchInputEl.value.trim()) {
        updateMonthTxListSection();
        return;
      }
      searchDebounceTimer = window.setTimeout(() => {
        searchDebounceTimer = null;
        if (searchInputEl.isConnected) {
          updateMonthTxListSection();
        }
      }, 120);
    });
  }

  // 検索範囲切替（この月 / 全期間）
  dom.main.querySelectorAll('[data-search-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextScope = btn.getAttribute('data-search-scope');
      if (nextScope === state.monthSearchScope) return;
      state.monthSearchScope = nextScope;
      state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
      if (nextScope === 'all' && state.monthSelectedDate) {
        state.monthSelectedDate = null;
        syncCalendarSelectedUi();
      }
      if (nextScope === 'all' && state.monthSelectedCategoryId) {
        state.monthSelectedCategoryId = null;
        syncMonthDonut();
      }
      syncMonthFilterAndSortUi();
      updateMonthTxListSection();
    });
  });

  // フィルター操作（絞り込みポップアップ起動・適用中チップの個別解除・全体解除・編集モード切替）
  if (filterBarEl) {
    filterBarEl.addEventListener('click', (e) => {
      if (e.target.closest('#tx-edit-mode-btn')) {
        state.monthEditMode = !state.monthEditMode;
        if (state.monthEditMode && state.monthSortBy !== 'date') {
          state.monthSortBy = 'date';
        }
        syncMonthFilterAndSortUi();
        updateMonthTxListSection();
        return;
      }

      if (e.target.closest('#tx-filter-open-btn')) {
        openMonthFilterSheet({
          onUpdate: () => {
            if (!filterBarEl.isConnected) return;
            syncMonthFilterAndSortUi();
            updateMonthTxListSection();
          },
          getMatchCount: () => getFilteredMonthTxs().filteredTxs.length,
        });
        return;
      }

      if (e.target.closest('#tx-filter-reset-btn')) {
        resetMonthFilters();
        return;
      }

      const removeBtn = e.target.closest('[data-remove-filter]');
      if (removeBtn) {
        const spec = removeBtn.getAttribute('data-remove-filter') || '';
        const sepIdx = spec.indexOf(':');
        if (sepIdx > 0) {
          const kind = spec.slice(0, sepIdx);
          const val = spec.slice(sepIdx + 1);
          if (kind === 'type') {
            state.monthFilterTypes = state.monthFilterTypes.filter((t) => t !== val);
          } else if (kind === 'attr' && val === 'flagged') {
            state.monthFilterFlagged = false;
          } else if (kind === 'attr' && val === 'fixedCost') {
            state.monthFilterFixedCost = false;
          } else if (kind === 'attr' && val === 'customTag') {
            state.monthFilterCustomTag = false;
          } else if (kind === 'attr' && val === 'hasReceipt') {
            state.monthFilterHasReceipt = false;
          } else if (kind === 'cat') {
            state.monthFilterCategoryIds = state.monthFilterCategoryIds.filter(
              (id) => id !== val
            );
          } else if (kind === 'chartCat') {
            state.monthSelectedCategoryId = null;
            syncMonthDonut();
          }
          state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
          syncMonthFilterAndSortUi();
          updateMonthTxListSection();
        }
      }
    });
  }
}
