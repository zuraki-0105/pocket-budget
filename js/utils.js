/**
 * 日付・年度計算、数値フォーマット、入力バリデーション、カラーユーティリティ
 * すべて端末ローカル時刻基準で処理し、UTC解釈ズレを防止する。
 */

export const MAX_AMOUNT = 999999999;
export const MIN_AMOUNT = 1;
export const MAX_TRANSACTION_NAME_LENGTH = 40;
export const MAX_MEMO_LENGTH = 100;
export const MAX_CATEGORY_NAME_LENGTH = 20;

const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'];

/**
 * 年度を算出する（4月1日〜翌年3月31日）
 * @param {number} year
 * @param {number} month 1-12
 * @returns {number}
 */
export function getFiscalYear(year, month) {
  return month >= 4 ? year : year - 1;
}

/**
 * 2桁ゼロ埋め
 * @param {number} n
 * @returns {string}
 */
export function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * YYYY-MM-DD を厳格にパース・実在日付チェックする
 * @param {string} dateStr
 * @returns {{ year: number, month: number, day: number } | null}
 */
export function parseDateString(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * YYYY-MM を厳格にパースする
 * @param {string} ymStr
 * @returns {{ year: number, month: number } | null}
 */
export function parseYearMonth(ymStr) {
  if (typeof ymStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})$/.exec(ymStr);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 1900 || year > 2199 || month < 1 || month > 12) {
    return null;
  }
  return { year, month };
}

/**
 * 年月日から YYYY-MM-DD 文字列を生成
 */
export function formatDateString(year, month, day) {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * 年月から YYYY-MM 文字列を生成
 */
export function formatYearMonth(year, month) {
  return `${String(year).padStart(4, '0')}-${pad2(month)}`;
}

/**
 * 端末ローカル時刻の今日情報を取得
 */
export function getTodayParts() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  return {
    year,
    month,
    day,
    dateStr: formatDateString(year, month, day),
    yearMonth: formatYearMonth(year, month),
    fiscalYear: getFiscalYear(year, month),
  };
}

/**
 * 端末ローカル時刻の今日 (YYYY-MM-DD)
 */
export function getTodayString() {
  return getTodayParts().dateStr;
}

/**
 * YYYY-MM-DD を指定日数だけ前後させたローカル日付文字列を返す
 * 不正または空の場合は今日を基準とし、許可年範囲外（1900〜2199）は null を返す
 * @param {string} dateStr
 * @param {number} daysOffset
 * @returns {string | null}
 */
export function shiftDateString(dateStr, daysOffset) {
  const base = parseDateString(dateStr) || getTodayParts();
  const d = new Date(base.year, base.month - 1, base.day + daysOffset);
  const year = d.getFullYear();
  if (year < 1900 || year > 2199) return null;
  return formatDateString(year, d.getMonth() + 1, d.getDate());
}

/**
 * 明細が固定費マーク付きかどうかを判定（旧バージョンの自動登録明細にも後方互換対応）
 * - fixedCost が真偽値で明示されている場合はその値を優先
 * - 未設定の場合は recurringId の有無で判定
 * @param {object | null | undefined} tx
 * @returns {boolean}
 */
export function isTransactionFixedCost(tx) {
  if (!tx) return false;
  if (typeof tx.fixedCost === 'boolean') return tx.fixedCost;
  return Boolean(tx.recurringId);
}

/**
 * 固定費ルールが固定費タグ付きかどうかを判定（旧データ互換：未設定時はデフォルト true）
 * @param {object | null | undefined} rule
 * @returns {boolean}
 */
export function isRecurringRuleFixedCost(rule) {
  if (!rule) return false;
  if (typeof rule.fixedCost === 'boolean') return rule.fixedCost;
  return true;
}

/**
 * 前月を返す
 */
export function getPrevYearMonth(year, month) {
  if (month === 1) {
    return { year: year - 1, month: 12, yearMonth: formatYearMonth(year - 1, 12) };
  }
  return { year, month: month - 1, yearMonth: formatYearMonth(year, month - 1) };
}

/**
 * 翌月を返す
 */
export function getNextYearMonth(year, month) {
  if (month === 12) {
    return { year: year + 1, month: 1, yearMonth: formatYearMonth(year + 1, 1) };
  }
  return { year, month: month + 1, yearMonth: formatYearMonth(year, month + 1) };
}

/**
 * 指定年度の4月〜翌年3月の12ヶ月リストを返す
 * @param {number} fiscalYear
 */
export function getFiscalMonths(fiscalYear) {
  const months = [];
  for (let i = 0; i < 12; i += 1) {
    const month = ((3 + i) % 12) + 1;
    const year = month >= 4 ? fiscalYear : fiscalYear + 1;
    months.push({
      year,
      month,
      fiscalYear,
      yearMonth: formatYearMonth(year, month),
      label: `${month}月`,
    });
  }
  return months;
}

/**
 * 指定年月の日数（28〜31）を返す
 */
export function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

const japaneseHolidayCache = new Map();

function getNthWeekdayOfMonth(year, month, weekday, nth) {
  const firstDow = new Date(year, month - 1, 1).getDay();
  const offset = (weekday - firstDow + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

function getVernalEquinoxDay(year) {
  if (year <= 1979) {
    return Math.floor(20.8357 + 0.242194 * (year - 1980) - Math.floor((year - 1983) / 4));
  }
  if (year <= 2099) {
    return Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
  }
  return Math.floor(21.851 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

function getAutumnalEquinoxDay(year) {
  if (year <= 1979) {
    return Math.floor(23.2588 + 0.242194 * (year - 1980) - Math.floor((year - 1983) / 4));
  }
  if (year <= 2099) {
    return Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
  }
  return Math.floor(24.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
}

/**
 * 日本の国民の祝日・振替休日・国民の休日マップ (YYYY-MM-DD -> 祝日名) を返す
 * 国民の祝日に関する法律に基づき完全オフラインで算出する（年単位キャッシュ付き）
 * @param {number} year
 * @returns {Map<string, string>}
 */
export function getJapaneseHolidaysForYear(year) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 1948 || y > 2150) {
    return new Map();
  }
  if (japaneseHolidayCache.has(y)) {
    return japaneseHolidayCache.get(y);
  }

  const baseHolidays = new Map();
  const addBase = (month, day, name) => {
    baseHolidays.set(formatDateString(y, month, day), name);
  };

  // 1月
  if (y >= 1949) addBase(1, 1, '元日');
  if (y >= 2000) addBase(1, getNthWeekdayOfMonth(y, 1, 1, 2), '成人の日');
  else if (y >= 1949) addBase(1, 15, '成人の日');

  // 2月
  if (y >= 1967) addBase(2, 11, '建国記念の日');
  if (y >= 2020) addBase(2, 23, '天皇誕生日');

  // 3月
  if (y >= 1949) addBase(3, getVernalEquinoxDay(y), '春分の日');

  // 4月
  if (y >= 2007) addBase(4, 29, '昭和の日');
  else if (y >= 1989) addBase(4, 29, 'みどりの日');
  else if (y >= 1949) addBase(4, 29, '天皇誕生日');

  // 5月
  if (y === 2019) addBase(5, 1, '天皇の即位の日');
  if (y >= 1949) addBase(5, 3, '憲法記念日');
  if (y >= 2007) addBase(5, 4, 'みどりの日');
  if (y >= 1949) addBase(5, 5, 'こどもの日');

  // 7月
  if (y === 2020) {
    addBase(7, 23, '海の日');
    addBase(7, 24, 'スポーツの日');
  } else if (y === 2021) {
    addBase(7, 22, '海の日');
    addBase(7, 23, 'スポーツの日');
  } else if (y >= 2003) {
    addBase(7, getNthWeekdayOfMonth(y, 7, 1, 3), '海の日');
  } else if (y >= 1996) {
    addBase(7, 20, '海の日');
  }

  // 8月
  if (y === 2020) addBase(8, 10, '山の日');
  else if (y === 2021) addBase(8, 8, '山の日');
  else if (y >= 2016) addBase(8, 11, '山の日');

  // 9月
  if (y >= 2003) addBase(9, getNthWeekdayOfMonth(y, 9, 1, 3), '敬老の日');
  else if (y >= 1966) addBase(9, 15, '敬老の日');
  addBase(9, getAutumnalEquinoxDay(y), '秋分の日');

  // 10月
  if (y !== 2020 && y !== 2021) {
    if (y >= 2020) addBase(10, getNthWeekdayOfMonth(y, 10, 1, 2), 'スポーツの日');
    else if (y >= 2000) addBase(10, getNthWeekdayOfMonth(y, 10, 1, 2), '体育の日');
    else if (y >= 1966) addBase(10, 10, '体育の日');
  }
  if (y === 2019) addBase(10, 22, '即位礼正殿の儀');

  // 11月
  addBase(11, 3, '文化の日');
  addBase(11, 23, '勤労感謝の日');

  // 12月
  if (y >= 1989 && y <= 2018) addBase(12, 23, '天皇誕生日');

  // 慶弔の特例祝日
  if (y === 1959) addBase(4, 10, '皇太子明仁親王の結婚の儀');
  if (y === 1989) addBase(2, 24, '昭和天皇の大喪の礼');
  if (y === 1990) addBase(11, 12, '即位礼正殿の儀');
  if (y === 1993) addBase(6, 9, '皇太子徳仁親王の結婚の儀');

  const holidays = new Map(baseHolidays);

  // 国民の休日（1986年〜：前後両日が「国民の祝日」である非祝日・非日曜）
  if (y >= 1986) {
    for (const dateStr of baseHolidays.keys()) {
      const p = parseDateString(dateStr);
      if (!p) continue;
      const next1 = new Date(p.year, p.month - 1, p.day + 1);
      const next2 = new Date(p.year, p.month - 1, p.day + 2);
      if (next2.getFullYear() !== y) continue;
      const next1Str = formatDateString(y, next1.getMonth() + 1, next1.getDate());
      const next2Str = formatDateString(y, next2.getMonth() + 1, next2.getDate());
      if (
        next1.getDay() !== 0 &&
        !baseHolidays.has(next1Str) &&
        baseHolidays.has(next2Str)
      ) {
        holidays.set(next1Str, '国民の休日');
      }
    }
  }

  // 振替休日（1973年4月12日〜：日曜の「国民の祝日」に対し、以降の最初の非祝日）
  if (y >= 1973) {
    for (const dateStr of baseHolidays.keys()) {
      const p = parseDateString(dateStr);
      if (!p) continue;
      if (y === 1973 && (p.month < 4 || (p.month === 4 && p.day < 12))) continue;
      const d = new Date(p.year, p.month - 1, p.day);
      if (d.getDay() !== 0) continue;

      if (y >= 2007) {
        const sub = new Date(p.year, p.month - 1, p.day + 1);
        while (sub.getFullYear() === y) {
          const subStr = formatDateString(y, sub.getMonth() + 1, sub.getDate());
          if (!baseHolidays.has(subStr)) {
            holidays.set(subStr, '振替休日');
            break;
          }
          sub.setDate(sub.getDate() + 1);
        }
      } else {
        const sub = new Date(p.year, p.month - 1, p.day + 1);
        if (sub.getFullYear() === y) {
          const subStr = formatDateString(y, sub.getMonth() + 1, sub.getDate());
          if (!baseHolidays.has(subStr)) {
            holidays.set(subStr, '振替休日');
          }
        }
      }
    }
  }

  japaneseHolidayCache.set(y, holidays);
  return holidays;
}

/**
 * 固定費の計上日ラベル（31日は「毎月末日」、それ以外は「毎月○日」）
 */
export function formatRecurringDayLabel(dayOfMonth) {
  const d = Number(dayOfMonth);
  if (d >= 31) return '毎月末日';
  return `毎月${d}日`;
}

/**
 * 指定年月にクランプした固定費の計上日 (YYYY-MM-DD) を返す
 */
export function resolveRecurringDateInMonth(year, month, dayOfMonth) {
  const maxDay = getDaysInMonth(year, month);
  const actualDay = Math.max(1, Math.min(Number(dayOfMonth) || 1, maxDay));
  return formatDateString(year, month, actualDay);
}

/**
 * 明細見出し用の日付ラベル（例: 12月21日 (月)）
 */
export function formatMonthDateLabel(dateStr) {
  const parts = parseDateString(dateStr);
  if (!parts) return dateStr;
  const d = new Date(parts.year, parts.month - 1, parts.day);
  const wd = WEEKDAYS_JA[d.getDay()];
  return `${parts.month}月${parts.day}日 (${wd})`;
}

/**
 * ISO日時文字列を日本語のローカル日時表記へ整形
 */
export function formatDateTimeLabel(isoStr) {
  if (!isoStr) return 'まだありません';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return 'まだありません';
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const h = pad2(d.getHours());
  const min = pad2(d.getMinutes());
  return `${y}年${m}月${day}日 ${h}:${min}`;
}

/**
 * ISO日時からの経過日数（小数）
 */
export function daysSinceIso(isoStr) {
  if (!isoStr) return Infinity;
  const t = new Date(isoStr).getTime();
  if (Number.isNaN(t)) return Infinity;
  return (Date.now() - t) / (1000 * 60 * 60 * 24);
}

/**
 * 日本円フォーマット（整数のみ。負のときは -¥12,340）
 * @param {number} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  const num = Math.round(Number(amount) || 0);
  const absFormatted = Math.abs(num).toLocaleString('ja-JP');
  return num < 0 ? `-¥${absFormatted}` : `¥${absFormatted}`;
}

/**
 * グラフY軸向けのコンパクト金額表記
 * @param {number} amount
 * @returns {string}
 */
export function formatCompactYen(amount) {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return '¥0';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 100000000) {
    const oku = Math.round((abs / 100000000) * 10) / 10;
    return `${sign}¥${Number.isInteger(oku) ? oku : oku.toFixed(1)}億`;
  }
  if (abs >= 10000) {
    const man = Math.round((abs / 10000) * 10) / 10;
    if (man >= 10000) {
      const oku = Math.round((man / 10000) * 10) / 10;
      return `${sign}¥${Number.isInteger(oku) ? oku : oku.toFixed(1)}億`;
    }
    return `${sign}¥${Number.isInteger(man) ? man : man.toFixed(1)}万`;
  }
  return `${sign}¥${abs.toLocaleString('ja-JP')}`;
}

/**
 * カレンダーの1マス向けコンパクト金額表記（色分け前提で記号省略・5桁までコンマ付き、10万以上は万/億表記）
 * @param {number} amount
 * @returns {string}
 */
export function formatCalendarCompactAmount(amount) {
  const num = Math.abs(Math.round(Number(amount) || 0));
  if (num === 0) return '';
  if (num >= 100000000) {
    const oku = Math.round((num / 100000000) * 10) / 10;
    return `${Number.isInteger(oku) ? oku : oku.toFixed(1)}億`;
  }
  if (num >= 100000) {
    const man = Math.round((num / 10000) * 10) / 10;
    if (man >= 10000) {
      const oku = Math.round((man / 10000) * 10) / 10;
      return `${Number.isInteger(oku) ? oku : oku.toFixed(1)}億`;
    }
    return `${Number.isInteger(man) ? man : man.toFixed(1)}万`;
  }
  return num.toLocaleString('ja-JP');
}

/**
 * 構成比(%)を小数第1位まで四捨五入して整形（総計0時は 0.0%）
 */
export function formatPercent(part, total) {
  if (!total || total <= 0) return '0.0%';
  const rounded = Math.round((part / total) * 1000) / 10;
  return `${rounded.toFixed(1)}%`;
}

/**
 * バイト数を読みやすい単位（B / KB / MB）へ整形する
 */
export function formatByteSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * 年度まとめ「月平均額」の分母と注記を仕様ルール通りに算出
 * - 過去年度: 12ヶ月固定
 * - 現在年度: 4月〜現在月の経過月数（1〜12）
 * - 未来年度: 記録が存在する月数（0件なら分母0）
 */
export function getAnnualAverageMeta(fiscalYear, activeMonthCount) {
  const today = getTodayParts();
  if (fiscalYear < today.fiscalYear) {
    return { divisor: 12, note: '※12ヶ月平均' };
  }
  if (fiscalYear === today.fiscalYear) {
    const elapsed =
      today.month >= 4 ? today.month - 3 : today.month + 9;
    return { divisor: elapsed, note: `※${elapsed}ヶ月平均` };
  }
  if (activeMonthCount > 0) {
    return {
      divisor: activeMonthCount,
      note: `※${activeMonthCount}ヶ月平均（記録月）`,
    };
  }
  return { divisor: 0, note: '※記録なし' };
}

/**
 * 全角数字を半角に変換し、数字以外の文字を除去する
 */
export function normalizeAmountInput(raw) {
  if (typeof raw !== 'string') return '';
  const halfWidth = raw.replace(/[０-９]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
  return halfWidth.replace(/[^0-9]/g, '');
}

/**
 * 金額の簡易電卓入力を正規化する（数字・四則演算子 + - × ÷・小数点のみ許可／コンマ等は除去）
 */
export function normalizeAmountExpression(raw) {
  if (typeof raw !== 'string') return '';
  const converted = raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[＋]/g, '+')
    .replace(/[－−ー―]/g, '-')
    .replace(/[＊*×xX]/g, '×')
    .replace(/[／/÷]/g, '÷')
    .replace(/[．。]/g, '.')
    .replace(/\s+/g, '');
  return converted.replace(/[^0-9+\-×÷.]/g, '');
}

/**
 * 金額入力欄の表示用に、数値（または電卓式中の各数値の整数部）へ 3 桁区切りコンマを付与する
 * 例: "12000" -> "12,000", "12000+3500×2" -> "12,000+3,500×2"
 */
export function formatAmountInputDisplay(raw) {
  const expr = normalizeAmountExpression(String(raw ?? ''));
  if (!expr) return '';
  return expr.replace(/[0-9]+(?:\.[0-9]*)?/g, (token) => {
    const dotIdx = token.indexOf('.');
    const intPart = dotIdx >= 0 ? token.slice(0, dotIdx) : token;
    const decPart = dotIdx >= 0 ? token.slice(dotIdx) : '';
    const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${withCommas}${decPart}`;
  });
}

/**
 * 計算式に四則演算子が含まれているか判定
 */
export function hasAmountOperator(raw) {
  return /[+\-×÷]/.test(String(raw ?? ''));
}

/**
 * 金額の簡易電卓式を安全に評価する（eval不使用・乗除優先・小数点は四捨五入で整数円）
 * @param {string} raw
 * @returns {{ ok: true, value: number, isExpression: boolean } | { ok: false, error: string, isExpression: boolean }}
 */
export function evaluateAmountExpression(raw) {
  const expr = normalizeAmountExpression(String(raw ?? ''));
  const isExpression = hasAmountOperator(expr);
  if (!expr) {
    return { ok: false, error: '金額を入力してください', isExpression };
  }

  // トークン化（数値と演算子）
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
        if (expr[i] === '.') dotCount += 1;
        numStr += expr[i];
        i += 1;
      }
      if (dotCount > 1 || numStr === '.') {
        return { ok: false, error: '数値の形式が正しくありません', isExpression };
      }
      const num = Number(numStr);
      if (!Number.isFinite(num)) {
        return { ok: false, error: '数値が大きすぎます', isExpression };
      }
      tokens.push({ type: 'num', value: num });
    } else if (ch === '+' || ch === '-' || ch === '×' || ch === '÷') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
    } else {
      return { ok: false, error: '計算式が正しくありません', isExpression };
    }
  }

  if (tokens.length === 0) {
    return { ok: false, error: '金額を入力してください', isExpression };
  }
  if (tokens[0].type !== 'num') {
    return { ok: false, error: '先頭に演算子は入力できません', isExpression };
  }
  if (tokens[tokens.length - 1].type !== 'num') {
    return { ok: false, error: '計算式を最後まで入力してください', isExpression };
  }
  for (let k = 1; k < tokens.length; k += 1) {
    if (tokens[k].type === tokens[k - 1].type) {
      return { ok: false, error: '演算子が連続しています', isExpression };
    }
  }

  // 乗算・除算を先に評価
  const collapsed = [tokens[0]];
  for (let k = 1; k < tokens.length; k += 2) {
    const op = tokens[k].value;
    const rhs = tokens[k + 1].value;
    if (op === '×' || op === '÷') {
      const lhs = collapsed[collapsed.length - 1].value;
      if (op === '÷') {
        if (rhs === 0) {
          return { ok: false, error: '0で割ることはできません', isExpression };
        }
        collapsed[collapsed.length - 1] = { type: 'num', value: lhs / rhs };
      } else {
        collapsed[collapsed.length - 1] = { type: 'num', value: lhs * rhs };
      }
    } else {
      collapsed.push({ type: 'op', value: op }, { type: 'num', value: rhs });
    }
  }

  // 加算・減算を左から評価
  let total = collapsed[0].value;
  for (let k = 1; k < collapsed.length; k += 2) {
    const op = collapsed[k].value;
    const rhs = collapsed[k + 1].value;
    total = op === '+' ? total + rhs : total - rhs;
  }

  if (!Number.isFinite(total)) {
    return { ok: false, error: '計算結果が範囲外です', isExpression };
  }

  const rounded = Math.round(total);
  return { ok: true, value: rounded, isExpression };
}

/**
 * 有効な金額（1〜999,999,999の整数）が設定されているか判定
 */
export function hasAmountValue(amount) {
  return (
    typeof amount === 'number' &&
    Number.isInteger(amount) &&
    amount >= MIN_AMOUNT &&
    amount <= MAX_AMOUNT
  );
}

/**
 * 金額文字列（または簡易電卓の計算式）を検証する（結果が 1〜999,999,999 の整数）
 * @param {string} raw
 * @param {{ allowEmpty?: boolean }} [options]
 */
export function validateAmount(raw, { allowEmpty = false } = {}) {
  const expr = normalizeAmountExpression(String(raw ?? ''));
  if (!expr) {
    if (allowEmpty) {
      return { valid: true, value: null, error: '', isExpression: false };
    }
    return { valid: false, value: 0, error: '金額を入力してください', isExpression: false };
  }
  const evaluated = evaluateAmountExpression(expr);
  if (!evaluated.ok) {
    return {
      valid: false,
      value: 0,
      error: evaluated.error,
      isExpression: evaluated.isExpression,
    };
  }
  const num = evaluated.value;
  if (!Number.isFinite(num) || num > MAX_AMOUNT || (num > 0 && !Number.isSafeInteger(num))) {
    return {
      valid: false,
      value: num,
      error: '999,999,999円以下で入力してください',
      isExpression: evaluated.isExpression,
    };
  }
  if (!Number.isSafeInteger(num) || num < MIN_AMOUNT) {
    return {
      valid: false,
      value: 0,
      error: '1円以上の金額を入力してください',
      isExpression: evaluated.isExpression,
    };
  }
  return { valid: true, value: num, error: '', isExpression: evaluated.isExpression };
}

/**
 * カテゴリ名の検証（trim後 1〜20文字）
 */
export function validateCategoryName(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, value: '', error: 'カテゴリ名を入力してください' };
  }
  if (trimmed.length > MAX_CATEGORY_NAME_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      error: `${MAX_CATEGORY_NAME_LENGTH}文字以内で入力してください`,
    };
  }
  return { valid: true, value: trimmed, error: '' };
}

/**
 * 明細・定型の任意名の検証（trim後 0〜40文字）
 */
export function validateTransactionName(raw) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed.length > MAX_TRANSACTION_NAME_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      error: `名前は${MAX_TRANSACTION_NAME_LENGTH}文字以内で入力してください`,
    };
  }
  return { valid: true, value: trimmed, error: '' };
}

/**
 * 明細・定型の表示タイトルを生成（名前がある場合は「カテゴリ名-任意の名前」、ない場合はカテゴリ名のみ）
 */
export function formatTransactionDisplayTitle(categoryName, itemName) {
  const base = String(categoryName || '未分類');
  const trimmedName = String(itemName ?? '').trim();
  return trimmedName ? `${base}-${trimmedName}` : base;
}

/**
 * 明細・定型・固定費の表示タイトル HTML を生成
 * - カテゴリ名にカテゴリ色を薄くしたマーカー背景を塗り、名前がある場合は「-名前」をカテゴリ未満・メモ以上のサイズで表示
 */
export function renderTransactionTitleHtml(
  categoryName,
  itemName,
  categoryColor = '#64748B'
) {
  const base = String(categoryName || '未分類');
  const trimmedName = String(itemName ?? '').trim();
  const markerLight = hexToRgba(categoryColor, 0.18);
  const markerDark = hexToRgba(categoryColor, 0.30);
  const markerStyle = `--tx-cat-marker:${markerLight}; --tx-cat-marker-dark:${markerDark};`;
  const catSpan = `<span class="tx-title__cat ${trimmedName ? 'has-name' : ''}" style="${markerStyle}">${escapeHtml(base)}</span>`;
  if (!trimmedName) return catSpan;
  return `${catSpan}<span class="tx-title__name"><span class="tx-title__sep" aria-hidden="true">-</span>${escapeHtml(trimmedName)}</span>`;
}

/**
 * メモの検証（trim後 0〜100文字）
 */
export function validateMemo(raw) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed.length > MAX_MEMO_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      error: `メモは${MAX_MEMO_LENGTH}文字以内で入力してください`,
    };
  }
  return { valid: true, value: trimmed, error: '' };
}

/**
 * HEXカラーの正規化（先頭#補完・大文字化）
 */
export function normalizeHexColor(raw) {
  const trimmed = String(raw ?? '').trim().toUpperCase();
  if (!trimmed) return '';
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

/**
 * #RRGGBB 形式の厳格検証
 */
export function isValidHexColor(hex) {
  return typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex);
}

/**
 * HEXカラーを rgba() 文字列へ変換
 */
export function hexToRgba(hex, alpha = 1) {
  if (!isValidHexColor(hex)) return `rgba(142, 142, 147, ${alpha})`;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 背景HEX色に対して十分なコントラストを持つ前景色を返す
 */
export function getContrastIconColor(hex) {
  if (!isValidHexColor(hex)) return '#FFFFFF';
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = (c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.45 ? '#1C1C1E' : '#FFFFFF';
}

/**
 * 一意ID生成（crypto.randomUUID優先）
 */
export function generateId(prefix = 'id') {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * HTMLエスケープ
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
