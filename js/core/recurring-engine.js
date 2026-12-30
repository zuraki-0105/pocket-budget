/**
 * 固定費・定期収支の毎月自動登録エンジン
 */

import { SYSTEM_CATEGORY_IDS, applyRecurringTransactionsBatch } from '../db.js';
import {
  generateId,
  getFiscalYear,
  getNextYearMonth,
  getPrevYearMonth,
  getTodayParts,
  isRecurringRuleFixedCost,
  parseYearMonth,
  resolveRecurringDateInMonth,
} from '../utils.js';
import { renderCurrentRoute } from './router.js';
import { dom, reloadMemoryState, state } from './state.js';
import { showToast } from './ui-feedback.js';

let recurringProcessing = false;

const MAX_BACKFILL_MONTHS = 12;

export function hasRecurringTransactionForMonth(ruleId, yearMonth) {
  return state.allTransactions.some(
    (t) => t.recurringId === ruleId && t.recurringYearMonth === yearMonth
  );
}

/**
 * 指定年月より N ヶ月前の YYYY-MM を返す
 */
function shiftYearMonthBack(year, month, monthsBack) {
  let y = year;
  let m = month;
  for (let i = 0; i < monthsBack; i += 1) {
    const prev = getPrevYearMonth(y, m);
    y = prev.year;
    m = prev.month;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

/**
 * 指定ルールについて、現時点で計上日到来済みかつ未反映の年月一覧を算出（最大直近12ヶ月以内）
 */
export function getDueRecurringMonthsForRule(rule, today = getTodayParts()) {
  if (!rule) return [];

  let cursorYM;
  if (rule.lastGeneratedYearMonth) {
    const parsedLast = parseYearMonth(rule.lastGeneratedYearMonth);
    if (!parsedLast) return [];
    cursorYM = getNextYearMonth(parsedLast.year, parsedLast.month).yearMonth;
  } else {
    cursorYM = rule.startYearMonth || today.yearMonth;
  }

  // 長期放置後に複数回起動で12ヶ月超が分割生成されないよう、開始月を直近12ヶ月以内にクランプ
  const oldestAllowedYM = shiftYearMonthBack(
    today.year,
    today.month,
    MAX_BACKFILL_MONTHS - 1
  );
  if (cursorYM < oldestAllowedYM) {
    cursorYM = oldestAllowedYM;
  }

  const dueMonths = [];
  let guard = 0;
  while (cursorYM <= today.yearMonth && guard < MAX_BACKFILL_MONTHS) {
    const parsed = parseYearMonth(cursorYM);
    if (!parsed) break;
    const dateStr = resolveRecurringDateInMonth(
      parsed.year,
      parsed.month,
      rule.dayOfMonth
    );
    const actualDay = Number(dateStr.slice(8, 10));
    const isDue =
      cursorYM < today.yearMonth ||
      (cursorYM === today.yearMonth && today.day >= actualDay);
    if (isDue && !hasRecurringTransactionForMonth(rule.id, cursorYM)) {
      dueMonths.push(cursorYM);
    }
    cursorYM = getNextYearMonth(parsed.year, parsed.month).yearMonth;
    guard += 1;
  }
  return dueMonths;
}

/**
 * 適用開始月〜今月までの未登録な固定費ルールを自動登録する
 * - 重複防止：lastGeneratedYearMonth と既存明細の recurringId+recurringYearMonth の二重チェック
 * - forceMonth 指定時は、今月の指定日前でも指定月の未反映分（startYearMonth 以降）を一括登録する
 */
export async function processDueRecurringRules({
  showNotification = false,
  forceMonth = null,
  throwOnError = false,
} = {}) {
  if (recurringProcessing) return 0;
  recurringProcessing = true;

  try {
    const today = getTodayParts();
    const activeRules = state.recurringRules.filter((r) => r.enabled);
    if (!activeRules.length) return 0;

    const newTxs = [];
    const updatedRules = [];
    const now = Date.now();

    for (const rule of activeRules) {
      const targetMonths = [];
      let shouldAdvanceLastGenerated = true;

      if (forceMonth) {
        if (rule.startYearMonth && rule.startYearMonth > forceMonth) {
          continue;
        }
        if (
          !hasRecurringTransactionForMonth(rule.id, forceMonth) &&
          (!rule.lastGeneratedYearMonth || rule.lastGeneratedYearMonth < forceMonth)
        ) {
          targetMonths.push(forceMonth);
          // 過去の未生成月が残っている場合は lastGeneratedYearMonth を飛ばさず二重チェックに委ねる
          if (rule.lastGeneratedYearMonth) {
            const parsedLast = parseYearMonth(rule.lastGeneratedYearMonth);
            const expectedNext = parsedLast
              ? getNextYearMonth(parsedLast.year, parsedLast.month).yearMonth
              : null;
            if (expectedNext && expectedNext < forceMonth) {
              shouldAdvanceLastGenerated = false;
            }
          } else if (rule.startYearMonth && rule.startYearMonth < forceMonth) {
            shouldAdvanceLastGenerated = false;
          }
        }
      } else {
        targetMonths.push(...getDueRecurringMonthsForRule(rule, today));
      }

      if (!targetMonths.length) continue;

      const validCat = state.categories.find(
        (c) => c.id === rule.categoryId && c.type === rule.type
      );
      const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[rule.type];
      let latestYm = rule.lastGeneratedYearMonth || null;

      for (const ym of targetMonths) {
        if (hasRecurringTransactionForMonth(rule.id, ym)) {
          if (shouldAdvanceLastGenerated && (!latestYm || ym > latestYm)) {
            latestYm = ym;
          }
          continue;
        }
        const parsed = parseYearMonth(ym);
        if (!parsed) continue;
        const dateStr = resolveRecurringDateInMonth(
          parsed.year,
          parsed.month,
          rule.dayOfMonth
        );
        const txNow = now + newTxs.length;
        const txRecord = {
          id: generateId('tx'),
          type: rule.type,
          amount: rule.amount,
          categoryId,
          date: dateStr,
          yearMonth: ym,
          fiscalYear: getFiscalYear(parsed.year, parsed.month),
          name: (rule.name || '').trim(),
          memo: (rule.memo || '').trim(),
          fixedCost: isRecurringRuleFixedCost(rule),
          recurringId: rule.id,
          recurringYearMonth: ym,
          createdAt: txNow,
          updatedAt: txNow,
        };
        if (rule.flagged) {
          txRecord.flagged = true;
        }
        if (rule.customTag) {
          txRecord.customTag = true;
        }
        newTxs.push(txRecord);
        if (shouldAdvanceLastGenerated && (!latestYm || ym > latestYm)) {
          latestYm = ym;
        }
      }

      if (latestYm !== rule.lastGeneratedYearMonth) {
        updatedRules.push({
          ...rule,
          lastGeneratedYearMonth: latestYm,
          updatedAt: now,
        });
      }
    }

    if (!newTxs.length && !updatedRules.length) return 0;

    await applyRecurringTransactionsBatch(newTxs, updatedRules);
    await reloadMemoryState();

    // ボトムシート操作中や検索入力欄にフォーカス中は強制再描画で入力状態を飛ばさない
    const isTypingInSearch =
      document.activeElement && document.activeElement.id === 'tx-search-input';
    const isModalOpen =
      (dom.sheetOverlay && !dom.sheetOverlay.hidden) ||
      (dom.dialogOverlay && !dom.dialogOverlay.hidden);
    if (state.route && !isTypingInSearch && !isModalOpen) {
      renderCurrentRoute('none');
    }
    if (showNotification && newTxs.length > 0) {
      showToast(`固定費 ${newTxs.length}件を自動登録しました`, 'success', 3200);
    }
    return newTxs.length;
  } catch (err) {
    console.error('[RecurringAutoApply]', err);
    if (throwOnError) throw err;
    return 0;
  } finally {
    recurringProcessing = false;
  }
}

export function getPendingCurrentMonthRecurringCount() {
  const today = getTodayParts();
  return state.recurringRules.filter((r) => {
    if (!r.enabled) return false;
    if (r.startYearMonth && r.startYearMonth > today.yearMonth) return false;
    if (r.lastGeneratedYearMonth && r.lastGeneratedYearMonth >= today.yearMonth) {
      return false;
    }
    return !hasRecurringTransactionForMonth(r.id, today.yearMonth);
  }).length;
}
