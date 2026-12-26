/**
 * 年度まとめページ（年間サマリー・月別棒グラフ・カテゴリ別内訳）
 */

import { renderAnnualBarChart, renderDonutChart } from '../charts.js';
import { renderCategoryIcon, renderUiIcon } from '../icons.js';
import {
  escapeHtml,
  formatCurrency,
  getAnnualAverageMeta,
  getFiscalMonths,
  getTodayParts,
  hexToRgba,
} from '../utils.js';
import { navigateTo } from '../core/router.js';
import {
  aggregateByCategory,
  dom,
  state,
  summarizeTransactions,
} from '../core/state.js';

export function renderAnnualView(fiscalYear) {
  const today = getTodayParts();
  const isCurrentFY = fiscalYear === today.fiscalYear;

  dom.header.innerHTML = `
    <div class="header-bar header-bar--month">
      <button type="button" class="icon-btn" id="annual-prev-btn" aria-label="前の年度（${fiscalYear - 1}年度）">
        ${renderUiIcon('chevronLeft', 'icon-btn__svg')}
      </button>
      <div class="header-title-group">
        <h1 class="header-title">${fiscalYear}年度まとめ</h1>
        ${
          !isCurrentFY
            ? `<button type="button" class="today-pill" id="annual-today-btn">今年度へ戻る</button>`
            : `<span class="header-sub">${fiscalYear}年4月〜${fiscalYear + 1}年3月</span>`
        }
      </div>
      <button type="button" class="icon-btn" id="annual-next-btn" aria-label="次の年度（${fiscalYear + 1}年度）">
        ${renderUiIcon('chevronRight', 'icon-btn__svg')}
      </button>
    </div>
  `;

  document.getElementById('annual-prev-btn').addEventListener('click', () => {
    navigateTo(`#/annual/${fiscalYear - 1}`);
  });
  document.getElementById('annual-next-btn').addEventListener('click', () => {
    navigateTo(`#/annual/${fiscalYear + 1}`);
  });
  const todayFyBtn = document.getElementById('annual-today-btn');
  if (todayFyBtn) {
    todayFyBtn.addEventListener('click', () => {
      navigateTo(`#/annual/${today.fiscalYear}`);
    });
  }

  const fyTxs = state.transactions.filter((t) => t.fiscalYear === fiscalYear);
  const summary = summarizeTransactions(fyTxs);

  // 月別集計（4月〜3月を1パス O(N) で集計）
  const monthStatsMap = new Map();
  for (const t of fyTxs) {
    let entry = monthStatsMap.get(t.yearMonth);
    if (!entry) {
      entry = { income: 0, expense: 0, count: 0 };
      monthStatsMap.set(t.yearMonth, entry);
    }
    if (t.type === 'income') entry.income += t.amount;
    else entry.expense += t.amount;
    entry.count += 1;
  }

  const fiscalMonths = getFiscalMonths(fiscalYear);
  const monthsData = fiscalMonths.map((m) => {
    const s = monthStatsMap.get(m.yearMonth) || { income: 0, expense: 0, count: 0 };
    return {
      ...m,
      income: s.income,
      expense: s.expense,
      balance: s.income - s.expense,
      count: s.count,
    };
  });

  const activeMonthCount = monthsData.filter((m) => m.count > 0).length;
  const avgMeta = getAnnualAverageMeta(fiscalYear, activeMonthCount);

  const chartType = state.annualChartType;
  const agg = aggregateByCategory(fyTxs, chartType);

  const annualCatListHtml = agg.items.length
    ? `
      <ul class="breakdown-list">
        ${agg.items
          .map((item) => {
            const avgAmount =
              avgMeta.divisor > 0 ? Math.round(item.amount / avgMeta.divisor) : 0;
            const isSelected = state.annualSelectedCategoryId === item.categoryId;
            return `
              <li>
                <button
                  type="button"
                  class="breakdown-row breakdown-row--annual ${isSelected ? 'is-selected' : ''}"
                  data-annual-cat="${escapeHtml(item.categoryId)}"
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
                    <span class="breakdown-row__meta-row">
                      <span class="breakdown-row__avg tabular-nums">月平均 ${formatCurrency(avgAmount)}</span>
                      <span class="breakdown-row__pct-inline tabular-nums">${item.percent}</span>
                    </span>
                    <span class="breakdown-row__bar-wrap">
                      <span class="breakdown-row__bar" style="width:${item.percent}; background:${escapeHtml(item.color)}"></span>
                    </span>
                  </span>
                </button>
              </li>
            `;
          })
          .join('')}
      </ul>
    `
    : `<p class="subtle-empty-note">${chartType === 'expense' ? '支出' : '収入'}の記録はありません</p>`;

  dom.main.innerHTML = `
    <div class="page-container">
      <!-- 年間サマリー -->
      <section class="card summary-card" aria-label="年間収支サマリー">
        <div class="summary-card__balance-row">
          <span class="summary-card__label">年間収支</span>
          <span class="summary-card__balance ${summary.balance < 0 ? 'is-negative' : ''} tabular-nums">
            ${formatCurrency(summary.balance)}
          </span>
        </div>
        <div class="summary-card__split">
          <div class="summary-card__col">
            <span class="summary-card__sublabel">年間総収入</span>
            <span class="summary-card__val is-income tabular-nums">${formatCurrency(summary.income)}</span>
          </div>
          <div class="summary-card__divider" aria-hidden="true"></div>
          <div class="summary-card__col">
            <span class="summary-card__sublabel">年間総支出</span>
            <span class="summary-card__val is-expense tabular-nums">${formatCurrency(summary.expense)}</span>
          </div>
        </div>
      </section>

      <!-- 月別推移棒グラフ -->
      <section class="card chart-card" aria-label="月別推移グラフ">
        <div class="card-head-col">
          <h2 class="section-title-inline">月別推移（4月〜3月）</h2>
          <div class="segmented segmented--full" role="tablist" aria-label="棒グラフ表示モード">
            <button
              type="button"
              role="tab"
              aria-selected="${state.annualBarMode === 'both'}"
              class="segmented__btn ${state.annualBarMode === 'both' ? 'is-active' : ''}"
              data-bar-mode="both"
            >収入・支出</button>
            <button
              type="button"
              role="tab"
              aria-selected="${state.annualBarMode === 'expense'}"
              class="segmented__btn ${state.annualBarMode === 'expense' ? 'is-active' : ''}"
              data-bar-mode="expense"
            >支出のみ</button>
            <button
              type="button"
              role="tab"
              aria-selected="${state.annualBarMode === 'income'}"
              class="segmented__btn ${state.annualBarMode === 'income' ? 'is-active' : ''}"
              data-bar-mode="income"
            >収入のみ</button>
          </div>
        </div>
        <div id="annual-bar-slot"></div>
      </section>

      <!-- 年間カテゴリ割合＆一覧 -->
      <section class="card chart-card" aria-label="年間カテゴリ分析">
        <div class="card-head-row">
          <div>
            <h2 class="section-title-inline">年間カテゴリ分析</h2>
            <p class="avg-note">${escapeHtml(avgMeta.note)}</p>
          </div>
          <div class="segmented segmented--sm" role="tablist" aria-label="年間カテゴリ種別切替">
            <button
              type="button"
              role="tab"
              aria-selected="${chartType === 'expense'}"
              class="segmented__btn ${chartType === 'expense' ? 'is-active' : ''}"
              data-annual-chart-type="expense"
            >支出</button>
            <button
              type="button"
              role="tab"
              aria-selected="${chartType === 'income'}"
              class="segmented__btn ${chartType === 'income' ? 'is-active' : ''}"
              data-annual-chart-type="income"
            >収入</button>
          </div>
        </div>
        <div id="annual-donut-slot" class="donut-slot"></div>
        ${annualCatListHtml}
      </section>
    </div>
  `;

  // 棒グラフ描画（選択時は棒グラフ領域のみ部分更新）
  const barSlot = document.getElementById('annual-bar-slot');
  const syncAnnualBar = () => {
    renderAnnualBarChart(barSlot, {
      months: monthsData,
      mode: state.annualBarMode,
      selectedYearMonth: state.annualSelectedMonth,
      onSelectMonth: (ym) => {
        state.annualSelectedMonth = ym;
        syncAnnualBar();
      },
      onOpenMonth: (ym) => {
        navigateTo(`#/month/${ym}`);
      },
    });
  };
  syncAnnualBar();

  // 年間円グラフ描画（選択時は円グラフとリストハイライトのみ部分更新）
  const donutSlot = document.getElementById('annual-donut-slot');
  const syncAnnualDonut = () => {
    renderDonutChart(donutSlot, {
      items: agg.items,
      totalAmount: agg.totalAmount,
      type: chartType,
      selectedCategoryId: state.annualSelectedCategoryId,
      onSelect: (catId) => {
        state.annualSelectedCategoryId = catId;
        syncAnnualDonut();
      },
    });
    dom.main.querySelectorAll('[data-annual-cat]').forEach((el) => {
      el.classList.toggle(
        'is-selected',
        el.getAttribute('data-annual-cat') === state.annualSelectedCategoryId
      );
    });
  };
  syncAnnualDonut();

  dom.main.querySelectorAll('[data-bar-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-bar-mode');
      if (mode !== state.annualBarMode) {
        state.annualBarMode = mode;
        dom.main.querySelectorAll('[data-bar-mode]').forEach((el) => {
          const active = el.getAttribute('data-bar-mode') === mode;
          el.classList.toggle('is-active', active);
          el.setAttribute('aria-selected', String(active));
        });
        syncAnnualBar();
      }
    });
  });

  dom.main.querySelectorAll('[data-annual-chart-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-annual-chart-type');
      if (nextType !== state.annualChartType) {
        state.annualChartType = nextType;
        state.annualSelectedCategoryId = null;
        renderAnnualView(fiscalYear);
      }
    });
  });

  dom.main.querySelectorAll('[data-annual-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.getAttribute('data-annual-cat');
      state.annualSelectedCategoryId =
        state.annualSelectedCategoryId === catId ? null : catId;
      syncAnnualDonut();
    });
  });
}
