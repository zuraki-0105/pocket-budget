/**
 * 自前SVGグラフ描画モジュール（外部チャートライブラリ不使用）
 * 1. ドーナツグラフ（カテゴリ構成比・タップ/ホバー対応・0件状態対応）
 * 2. 月別推移棒グラフ（4月〜3月・3モード切替・タップ/ホバー詳細表示）
 */

import {
  escapeHtml,
  formatCompactYen,
  formatCurrency,
  formatPercent,
} from './utils.js';

function polarToCartesian(cx, cy, radius, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

/**
 * ドーナツセクター（外弧と内弧で囲まれた扇形リング）のSVGパスを生成
 */
function describeDonutArc(cx, cy, outerR, innerR, startAngle, endAngle) {
  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/**
 * ドーナツグラフ描画
 * @param {HTMLElement} container
 * @param {object} options
 * @param {Array<{categoryId: string, name: string, color: string, amount: number}>} options.items
 * @param {number} options.totalAmount
 * @param {'expense'|'income'} options.type
 * @param {string|null} options.selectedCategoryId
 * @param {(categoryId: string|null) => void} options.onSelect
 */
export function renderDonutChart(container, options) {
  const {
    items,
    totalAmount,
    type,
    selectedCategoryId,
    onSelect,
    hintText = 'タップ・なぞりで内訳表示',
  } = options;

  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const baseOuterR = 92;
  const activeOuterR = 99;
  const innerR = 59;

  if (!items.length || totalAmount <= 0) {
    container._donutState = null;
    container.innerHTML = `
      <div class="donut-wrap">
        <svg class="donut-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="記録なし">
          <circle
            cx="${cx}"
            cy="${cy}"
            r="${(baseOuterR + innerR) / 2}"
            fill="none"
            stroke="var(--chart-empty-ring, #E5E5EA)"
            stroke-width="${baseOuterR - innerR}"
          />
        </svg>
        <div class="donut-center">
          <span class="donut-center__empty">記録なし</span>
        </div>
      </div>
    `;
    return;
  }

  const selectedItem =
    items.find((it) => it.categoryId === selectedCategoryId) || null;
  const hasSelection = Boolean(selectedItem);

  let shapesHtml = '';
  const sliceAngles = [];

  if (items.length === 1) {
    const it = items[0];
    sliceAngles.push({ categoryId: it.categoryId, startDeg: 0, endDeg: 360 });
    const outerR = hasSelection ? activeOuterR : baseOuterR;
    const strokeW = outerR - innerR;
    const midR = innerR + strokeW / 2;
    const pct = formatPercent(it.amount, totalAmount);
    shapesHtml = `
      <circle
        class="donut-segment ${hasSelection ? 'is-selected' : ''}"
        cx="${cx}"
        cy="${cy}"
        r="${midR.toFixed(2)}"
        fill="none"
        stroke="${escapeHtml(it.color)}"
        stroke-width="${strokeW.toFixed(2)}"
        data-category-id="${escapeHtml(it.categoryId)}"
        tabindex="0"
        role="button"
        aria-label="${escapeHtml(it.name)} ${formatCurrency(it.amount)} (${pct})"
      />
    `;
  } else {
    // 最小表示角度を確保しつつ、合計が厳密に360°に収まるよう大きいセグメントから比例配分で調整
    const rawSweeps = items.map((it) => (it.amount / totalAmount) * 360);
    const minSweep = items.length > 1 ? Math.min(1.8, 360 / items.length) : 360;
    const adjustedSweeps = [...rawSweeps];
    let deficit = 0;
    let reducibleSum = 0;
    for (let i = 0; i < adjustedSweeps.length; i += 1) {
      if (adjustedSweeps[i] < minSweep) {
        deficit += minSweep - adjustedSweeps[i];
        adjustedSweeps[i] = minSweep;
      } else {
        reducibleSum += adjustedSweeps[i] - minSweep;
      }
    }
    if (deficit > 0 && reducibleSum > 0) {
      for (let i = 0; i < adjustedSweeps.length; i += 1) {
        const room = adjustedSweeps[i] - minSweep;
        if (room > 0) {
          adjustedSweeps[i] -= deficit * (room / reducibleSum);
        }
      }
    }

    let currentAngle = 0;
    const gapDeg = items.length > 1 ? Math.min(1.2, minSweep * 0.45) : 0;

    shapesHtml = items
      .map((it, idx) => {
        const sweep = adjustedSweeps[idx];
        const sliceStart = currentAngle;
        const sliceEnd = currentAngle + sweep;
        sliceAngles.push({
          categoryId: it.categoryId,
          startDeg: sliceStart,
          endDeg: sliceEnd,
        });
        const startAngle = sliceStart + gapDeg / 2;
        const endAngle = sliceEnd - gapDeg / 2;
        currentAngle = sliceEnd;

        const isSelected = selectedCategoryId === it.categoryId;
        const outerR = isSelected ? activeOuterR : baseOuterR;
        const safeEnd =
          endAngle > startAngle
            ? Math.min(359.95, endAngle)
            : Math.min(359.95, startAngle + 0.5);
        const d = describeDonutArc(cx, cy, outerR, innerR, startAngle, safeEnd);
        const pct = formatPercent(it.amount, totalAmount);
        const dimmedClass = hasSelection && !isSelected ? 'is-dimmed' : '';

        return `
          <path
            class="donut-segment ${isSelected ? 'is-selected' : ''} ${dimmedClass}"
            d="${d}"
            fill="${escapeHtml(it.color)}"
            data-category-id="${escapeHtml(it.categoryId)}"
            tabindex="0"
            role="button"
            aria-label="${escapeHtml(it.name)} ${formatCurrency(it.amount)} (${pct})"
          />
        `;
      })
      .join('');
  }

  const centerHtml = selectedItem
    ? `
      <div class="donut-center__cat">
        <span class="donut-center__dot" style="background:${escapeHtml(selectedItem.color)}"></span>
        <span class="donut-center__name">${escapeHtml(selectedItem.name)}</span>
      </div>
      <div class="donut-center__amount tabular-nums">${formatCurrency(selectedItem.amount)}</div>
      <div class="donut-center__percent tabular-nums">${formatPercent(selectedItem.amount, totalAmount)}</div>
    `
    : `
      <div class="donut-center__label">${type === 'expense' ? '支出合計' : '収入合計'}</div>
      <div class="donut-center__amount tabular-nums">${formatCurrency(totalAmount)}</div>
      <div class="donut-center__hint">${escapeHtml(hintText)}</div>
    `;

  container.innerHTML = `
    <div class="donut-wrap">
      <svg class="donut-svg" viewBox="0 0 ${size} ${size}" role="group" aria-label="${type === 'expense' ? '支出' : '収入'}カテゴリ構成比">
        ${shapesHtml}
      </svg>
      <div class="donut-center" data-donut-reset="true">
        ${centerHtml}
      </div>
    </div>
  `;

  const centerEl = container.querySelector('[data-donut-reset="true"]');
  if (centerEl && hasSelection) {
    centerEl.style.cursor = 'pointer';
  }

  container._donutState = {
    size,
    innerR,
    activeOuterR,
    sliceAngles,
    selectedCategoryId,
    onSelect,
  };

  if (!container._donutBound) {
    container._donutBound = true;

    const hitTestDonut = (clientX, clientY, allowLooseRadius = false) => {
      const st = container._donutState;
      const svgEl = container.querySelector('.donut-svg');
      if (!st || !svgEl) return { zone: 'outside', categoryId: null };
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { zone: 'outside', categoryId: null };
      const scale = rect.width / st.size;
      const dx = (clientX - (rect.left + rect.width / 2)) / scale;
      const dy = (clientY - (rect.top + rect.height / 2)) / scale;
      const dist = Math.hypot(dx, dy);

      if (!allowLooseRadius) {
        if (dist < st.innerR - 6) return { zone: 'center', categoryId: null };
        if (dist > st.activeOuterR + 14) return { zone: 'outside', categoryId: null };
      } else if (dist < st.innerR * 0.42) {
        return { zone: 'center', categoryId: null };
      }

      let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (deg < 0) deg += 360;
      if (deg >= 360) deg -= 360;

      for (const s of st.sliceAngles) {
        if (deg >= s.startDeg && deg <= s.endDeg) {
          return { zone: 'ring', categoryId: s.categoryId };
        }
      }
      const last = st.sliceAngles[st.sliceAngles.length - 1];
      return last ? { zone: 'ring', categoryId: last.categoryId } : { zone: 'outside', categoryId: null };
    };

    let activeDrag = null;

    const detachWindowListeners = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };

    const onPointerMove = (e) => {
      if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
      const st = container._donutState;
      if (!st || !container.isConnected) {
        activeDrag = null;
        detachWindowListeners();
        return;
      }
      const distMoved = Math.hypot(e.clientX - activeDrag.startX, e.clientY - activeDrag.startY);
      if (!activeDrag.moved && distMoved >= 6) {
        activeDrag.moved = true;
      }
      if (!activeDrag.moved) return;
      if (activeDrag.zone !== 'ring') return;
      if (e.cancelable) e.preventDefault();

      const hit = hitTestDonut(e.clientX, e.clientY, true);
      if (hit.zone === 'ring' && hit.categoryId && hit.categoryId !== st.selectedCategoryId) {
        st.onSelect(hit.categoryId);
      }
    };

    const finishPointer = (e, cancelled) => {
      if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
      const drag = activeDrag;
      activeDrag = null;
      detachWindowListeners();
      if (cancelled) return;
      const st = container._donutState;
      if (!st) return;

      if (!drag.moved) {
        if (drag.zone === 'ring' && drag.downCatId) {
          st.onSelect(st.selectedCategoryId === drag.downCatId ? null : drag.downCatId);
        } else if (drag.zone === 'center' && st.selectedCategoryId) {
          st.onSelect(null);
        }
      }
    };

    const onPointerUp = (e) => finishPointer(e, false);
    const onPointerCancel = (e) => finishPointer(e, true);

    container.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!container._donutState) return;
      const hit = hitTestDonut(e.clientX, e.clientY, false);
      if (hit.zone === 'outside') return;

      detachWindowListeners();
      activeDrag = {
        pointerId: e.pointerId,
        zone: hit.zone,
        downCatId: hit.categoryId,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    });

    container.addEventListener('keydown', (e) => {
      const seg = e.target.closest('.donut-segment');
      const st = container._donutState;
      if (!seg || !st) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const catId = seg.getAttribute('data-category-id');
        st.onSelect(st.selectedCategoryId === catId ? null : catId);
        const escaped =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(catId)
            : catId.replace(/["\\]/g, '\\$&');
        const nextSeg = container.querySelector(`.donut-segment[data-category-id="${escaped}"]`);
        if (nextSeg && typeof nextSeg.focus === 'function') {
          nextSeg.focus({ preventScroll: true });
        }
      }
    });
  }
}

/**
 * 棒グラフのY軸最大値をキリの良い数値へ丸め上げる
 */
function getNiceMaxValue(maxVal) {
  if (maxVal <= 0) return 10000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const normalized = maxVal / magnitude;
  let nice;
  if (normalized <= 1.2) nice = 1.2;
  else if (normalized <= 1.6) nice = 1.6;
  else if (normalized <= 2) nice = 2;
  else if (normalized <= 2.4) nice = 2.4;
  else if (normalized <= 3) nice = 3;
  else if (normalized <= 4) nice = 4;
  else if (normalized <= 5) nice = 5;
  else if (normalized <= 6) nice = 6;
  else if (normalized <= 8) nice = 8;
  else nice = 10;
  return nice * magnitude;
}

/**
 * 年度まとめ・月別推移棒グラフ描画（4月〜3月）
 * @param {HTMLElement} container
 * @param {object} options
 * @param {Array<{year: number, month: number, yearMonth: string, label: string, income: number, expense: number, balance: number}>} options.months
 * @param {'both'|'expense'|'income'} options.mode
 * @param {string|null} options.selectedYearMonth
 * @param {(yearMonth: string|null) => void} options.onSelectMonth
 * @param {(yearMonth: string) => void} [options.onOpenMonth]
 */
export function renderAnnualBarChart(container, options) {
  const { months, mode, selectedYearMonth, onSelectMonth, onOpenMonth } = options;

  const hasAnyValue = months.some((m) => {
    if (mode === 'income') return m.income > 0;
    if (mode === 'expense') return m.expense > 0;
    return m.income > 0 || m.expense > 0;
  });

  if (!hasAnyValue) {
    const emptyMsg =
      mode === 'income'
        ? 'この年度の収入記録はまだありません'
        : mode === 'expense'
          ? 'この年度の支出記録はまだありません'
          : 'この年度の記録はまだありません';
    container.innerHTML = `
      <div class="chart-empty-box">
        <p class="chart-empty-box__text">${emptyMsg}</p>
      </div>
    `;
    return;
  }

  let rawMax = 0;
  for (const m of months) {
    if (mode === 'both' || mode === 'income') rawMax = Math.max(rawMax, m.income);
    if (mode === 'both' || mode === 'expense') rawMax = Math.max(rawMax, m.expense);
  }
  const maxVal = getNiceMaxValue(rawMax);
  // グリッド（4段階）とY軸ラベル長に応じて左パディングを動的確保（高額時の左端クリップ防止）
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const tickLabels = ticks.map((ratio) => formatCompactYen(Math.round(maxVal * ratio)));
  const maxLabelLen = Math.max(...tickLabels.map((lbl) => lbl.length));

  const width = 360;
  const height = 212;
  const padLeft = Math.max(52, Math.min(76, maxLabelLen * 6.5 + 12));
  const padRight = 10;
  const padTop = 14;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const colW = plotW / 12;

  const gridHtml = ticks
    .map((ratio, idx) => {
      const y = padTop + plotH * (1 - ratio);
      const label = tickLabels[idx];
      return `
        <line
          x1="${padLeft}"
          y1="${y.toFixed(1)}"
          x2="${width - padRight}"
          y2="${y.toFixed(1)}"
          stroke="${ratio === 0 ? 'var(--chart-grid-base, #D1D1D6)' : 'var(--chart-grid-line, #ECECEF)'}"
          stroke-width="1"
        />
        <text
          x="${padLeft - 6}"
          y="${(y + 3.5).toFixed(1)}"
          text-anchor="end"
          class="bar-axis-text"
        >${escapeHtml(label)}</text>
      `;
    })
    .join('');

  // 各月の棒とタップヒットエリア
  const colsHtml = months
    .map((m, idx) => {
      const colX = padLeft + idx * colW;
      const centerX = colX + colW / 2;
      const isSelected = selectedYearMonth === m.yearMonth;

      const incH = m.income > 0 ? Math.max(2, (m.income / maxVal) * plotH) : 0;
      const expH = m.expense > 0 ? Math.max(2, (m.expense / maxVal) * plotH) : 0;

      let bars = '';
      if (mode === 'both') {
        const barW = 7.5;
        const gap = 2;
        const leftX = centerX - barW - gap / 2;
        const rightX = centerX + gap / 2;
        if (incH > 0) {
          bars += `<rect class="bar-rect bar-rect--income" x="${leftX.toFixed(1)}" y="${(padTop + plotH - incH).toFixed(1)}" width="${barW}" height="${incH.toFixed(1)}" rx="2.5" />`;
        }
        if (expH > 0) {
          bars += `<rect class="bar-rect bar-rect--expense" x="${rightX.toFixed(1)}" y="${(padTop + plotH - expH).toFixed(1)}" width="${barW}" height="${expH.toFixed(1)}" rx="2.5" />`;
        }
      } else if (mode === 'income') {
        const barW = 13;
        if (incH > 0) {
          bars += `<rect class="bar-rect bar-rect--income" x="${(centerX - barW / 2).toFixed(1)}" y="${(padTop + plotH - incH).toFixed(1)}" width="${barW}" height="${incH.toFixed(1)}" rx="3" />`;
        }
      } else if (mode === 'expense') {
        const barW = 13;
        if (expH > 0) {
          bars += `<rect class="bar-rect bar-rect--expense" x="${(centerX - barW / 2).toFixed(1)}" y="${(padTop + plotH - expH).toFixed(1)}" width="${barW}" height="${expH.toFixed(1)}" rx="3" />`;
        }
      }

      const ariaDesc = `${m.year}年${m.month}月 収入${formatCurrency(m.income)} 支出${formatCurrency(m.expense)} 収支${formatCurrency(m.balance)}`;

      return `
        <g
          class="bar-col ${isSelected ? 'is-selected' : ''}"
          data-ym="${escapeHtml(m.yearMonth)}"
          tabindex="0"
          role="button"
          aria-label="${escapeHtml(ariaDesc)}"
        >
          <rect
            class="bar-col__bg"
            x="${(colX + 1).toFixed(1)}"
            y="${padTop - 4}"
            width="${(colW - 2).toFixed(1)}"
            height="${plotH + 8}"
            rx="5"
          />
          ${bars}
          <text
            x="${centerX.toFixed(1)}"
            y="${height - 10}"
            text-anchor="middle"
            class="bar-month-label ${isSelected ? 'is-selected' : ''}"
          >${m.month}</text>
          <rect
            class="bar-col__hit"
            x="${colX.toFixed(1)}"
            y="${padTop - 6}"
            width="${colW.toFixed(1)}"
            height="${plotH + padBottom + 4}"
            fill="transparent"
          />
        </g>
      `;
    })
    .join('');

  // 凡例
  const legendHtml =
    mode === 'both'
      ? `
        <div class="bar-legend">
          <span class="bar-legend__item"><span class="bar-legend__swatch bar-legend__swatch--income"></span>収入</span>
          <span class="bar-legend__item"><span class="bar-legend__swatch bar-legend__swatch--expense"></span>支出</span>
        </div>
      `
      : '';

  // 選択月の詳細ツールチップ
  const activeMonth =
    months.find((m) => m.yearMonth === selectedYearMonth) || null;
  const inspectorHtml = activeMonth
    ? `
      <div class="bar-inspector">
        <div class="bar-inspector__head">
          <span class="bar-inspector__month">${activeMonth.year}年${activeMonth.month}月</span>
          ${
            onOpenMonth
              ? `<button type="button" class="bar-inspector__link" data-open-month="${escapeHtml(activeMonth.yearMonth)}">この月を見る ›</button>`
              : ''
          }
        </div>
        <div class="bar-inspector__grid">
          <div class="bar-inspector__cell">
            <span class="bar-inspector__label">収入</span>
            <span class="bar-inspector__val is-income tabular-nums">${formatCurrency(activeMonth.income)}</span>
          </div>
          <div class="bar-inspector__cell">
            <span class="bar-inspector__label">支出</span>
            <span class="bar-inspector__val is-expense tabular-nums">${formatCurrency(activeMonth.expense)}</span>
          </div>
          <div class="bar-inspector__cell">
            <span class="bar-inspector__label">収支</span>
            <span class="bar-inspector__val ${activeMonth.balance < 0 ? 'is-negative' : ''} tabular-nums">${formatCurrency(activeMonth.balance)}</span>
          </div>
        </div>
      </div>
    `
    : '';

  container.innerHTML = `
    ${inspectorHtml}
    <div class="bar-svg-wrap">
      <svg class="bar-svg" viewBox="0 0 ${width} ${height}" role="group" aria-label="月別推移棒グラフ">
        ${gridHtml}
        ${colsHtml}
      </svg>
    </div>
    ${legendHtml}
  `;

  container.querySelectorAll('.bar-col').forEach((col) => {
    const ym = col.getAttribute('data-ym');
    col.addEventListener('click', () => {
      onSelectMonth(selectedYearMonth === ym ? null : ym);
    });
    col.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectMonth(selectedYearMonth === ym ? null : ym);
        const nextCol = container.querySelector(`.bar-col[data-ym="${ym}"]`);
        if (nextCol && typeof nextCol.focus === 'function') {
          nextCol.focus({ preventScroll: true });
        }
      }
    });
    col.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && selectedYearMonth !== ym) {
        onSelectMonth(ym);
      }
    });
  });

  const openBtn = container.querySelector('[data-open-month]');
  if (openBtn && onOpenMonth) {
    openBtn.addEventListener('click', () => {
      onOpenMonth(openBtn.getAttribute('data-open-month'));
    });
  }
}
