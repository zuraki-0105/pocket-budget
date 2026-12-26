/**
 * 固定費・定期収支の毎月自動登録エンジン
 */

import { SYSTEM_CATEGORY_IDS, applyRecurringTransactionsBatch } from '../db.js';
import {
  generateId,
  getFiscalYear,
  getNextYearMonth,
  getTodayParts,
  parseYearMonth,
  resolveRecurringDateInMonth,
} from '../utils.js';
import { renderCurrentRoute } from './router.js';
import { reloadMemoryState, state } from './state.js';
import { showToast } from './ui-feedback.js';

let recurringProcessing = false;

export function hasRecurringTransactionForMonth(ruleId, yearMonth) {
  return state.allTransactions.some(
    (t) => t.recurringId === ruleId && t.recurringYearMonth === yearMonth
  );
}

/**
 * 適用開始月〜今月までの未登録な固定費ルールを自動登録する
 * - 重複防止：lastGeneratedYearMonth と既存明細の recurringId+recurringYearMonth の二重チェック
 * - forceMonth 指定時は、今月の指定日前でも指定月の未反映分を一括登録する
 */
export async function processDueRecurringRules({ showNotification = false, forceMonth = null } = {}) {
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

      if (forceMonth) {
        if (!hasRecurringTransactionForMonth(rule.id, forceMonth)) {
          if (!rule.lastGeneratedYearMonth || rule.lastGeneratedYearMonth < forceMonth) {
            targetMonths.push(forceMonth);
          }
        }
      } else {
        let cursorYM;
        if (rule.lastGeneratedYearMonth) {
          const parsedLast = parseYearMonth(rule.lastGeneratedYearMonth);
          if (!parsedLast) continue;
          cursorYM = getNextYearMonth(parsedLast.year, parsedLast.month).yearMonth;
        } else {
          cursorYM = rule.startYearMonth || today.yearMonth;
        }

        // 安全ガード：最大12ヶ月分まで
        let guard = 0;
        while (cursorYM <= today.yearMonth && guard < 12) {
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
          if (isDue) {
            targetMonths.push(cursorYM);
          }
          cursorYM = getNextYearMonth(parsed.year, parsed.month).yearMonth;
          guard += 1;
        }
      }

      if (!targetMonths.length) continue;

      const validCat = state.categories.find(
        (c) => c.id === rule.categoryId && c.type === rule.type
      );
      const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[rule.type];
      let latestYm = rule.lastGeneratedYearMonth || null;

      for (const ym of targetMonths) {
        if (hasRecurringTransactionForMonth(rule.id, ym)) {
          if (!latestYm || ym > latestYm) latestYm = ym;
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
        newTxs.push({
          id: generateId('tx'),
          type: rule.type,
          amount: rule.amount,
          categoryId,
          date: dateStr,
          yearMonth: ym,
          fiscalYear: getFiscalYear(parsed.year, parsed.month),
          name: (rule.name || '').trim(),
          memo: (rule.memo || '').trim(),
          recurringId: rule.id,
          recurringYearMonth: ym,
          createdAt: txNow,
          updatedAt: txNow,
        });
        if (!latestYm || ym > latestYm) latestYm = ym;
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

    if (state.route) {
      renderCurrentRoute('none');
    }
    if (showNotification && newTxs.length > 0) {
      showToast(`固定費 ${newTxs.length}件を自動登録しました`, 'success', 3200);
    }
    return newTxs.length;
  } catch (err) {
    console.error('[RecurringAutoApply]', err);
    return 0;
  } finally {
    recurringProcessing = false;
  }
}

export function getPendingCurrentMonthRecurringCount() {
  const today = getTodayParts();
  return state.recurringRules.filter((r) => {
    if (!r.enabled) return false;
    if (r.lastGeneratedYearMonth && r.lastGeneratedYearMonth >= today.yearMonth) {
      return false;
    }
    return !hasRecurringTransactionForMonth(r.id, today.yearMonth);
  }).length;
}
