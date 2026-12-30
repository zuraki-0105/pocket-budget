/**
 * JSONバックアップ（エクスポート・厳格バリデーション復元）
 * および RFC 4180 準拠・BOM付きUTF-8 CSVエクスポート
 */

import { SYSTEM_CATEGORY_IDS } from './db.js';
import { hasIconId, isValidTagIconId } from './icons.js';
import { MAX_TAG_NAME_LENGTH } from './core/constants.js';
import {
  MAX_AMOUNT,
  MAX_CATEGORY_NAME_LENGTH,
  MAX_MEMO_LENGTH,
  MAX_TRANSACTION_NAME_LENGTH,
  MIN_AMOUNT,
  getFiscalYear,
  getTodayString,
  isValidHexColor,
  normalizeHexColor,
  parseDateString,
  parseYearMonth,
} from './utils.js';

export const BACKUP_SCHEMA_VERSION = 4;
export const SUPPORTED_BACKUP_SCHEMA_VERSIONS = new Set([1, 2, 3, 4]);
export const LAST_BACKUP_STORAGE_KEY = 'kakeibo_last_backup_at';

const SAFE_RECEIPT_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const ALLOWED_RECEIPT_EXTS = new Set(['webp', 'jpg', 'jpeg', 'png']);
const ALLOWED_RECEIPT_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const MAX_RECEIPTS_PER_TRANSACTION = 5;

function resolveSafeReceiptExt(ext, mimeType) {
  const lowerExt = typeof ext === 'string' ? ext.trim().toLowerCase() : '';
  if (ALLOWED_RECEIPT_EXTS.has(lowerExt)) return lowerExt;
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/png') return 'png';
  return 'jpg';
}

function resolveSafeReceiptMime(mimeType, ext) {
  const lowerMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
  if (ALLOWED_RECEIPT_MIME_TYPES.has(lowerMime)) return lowerMime;
  if (ext === 'webp') return 'image/webp';
  if (ext === 'png') return 'image/png';
  return 'image/jpeg';
}

/**
 * 最終JSONバックアップ日時を localStorage から取得
 */
export function getLastBackupAt() {
  try {
    return localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * 最終JSONバックアップ日時を localStorage へ保存
 */
export function setLastBackupAt(isoString) {
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, isoString);
  } catch {
    // ストレージ制限環境では無音スキップ
  }
}

/**
 * 最終JSONバックアップ日時を localStorage から削除（初期化時用）
 */
export function clearLastBackupAt() {
  try {
    localStorage.removeItem(LAST_BACKUP_STORAGE_KEY);
  } catch {
    // ストレージ制限環境では無音スキップ
  }
}

/**
 * バックアップJSON文字列を生成（レシートは軽量メタ情報のみ含め、画像Blob本体は含めない）
 */
export function buildBackupJson(
  categories,
  transactions,
  templates = [],
  recurring = [],
  receipts = [],
  tagSettings = null
) {
  const cleanReceipts = Array.isArray(receipts)
    ? receipts
        .filter((r) => r && typeof r.id === 'string' && SAFE_RECEIPT_ID_RE.test(r.id))
        .map((r) => {
          const ext = resolveSafeReceiptExt(r.ext, r.mimeType);
          const mimeType = resolveSafeReceiptMime(r.mimeType, ext);
          return {
            id: r.id,
            transactionId: typeof r.transactionId === 'string' ? r.transactionId : '',
            mimeType,
            ext,
            width: Number.isFinite(Number(r.width)) ? Math.max(0, Math.round(Number(r.width))) : 0,
            height: Number.isFinite(Number(r.height)) ? Math.max(0, Math.round(Number(r.height))) : 0,
            size: Number.isFinite(Number(r.size)) ? Math.max(0, Math.round(Number(r.size))) : 0,
            createdAt: Number.isFinite(Number(r.createdAt)) ? Number(r.createdAt) : 0,
            updatedAt: Number.isFinite(Number(r.updatedAt)) ? Number(r.updatedAt) : 0,
          };
        })
    : [];

  const payload = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    categories,
    transactions,
    templates,
    recurring,
    receipts: cleanReceipts,
  };
  if (tagSettings && typeof tagSettings === 'object' && !Array.isArray(tagSettings)) {
    payload.tagSettings = tagSettings;
  }
  return JSON.stringify(payload, null, 2);
}

/**
 * JSONバックアップファイルをダウンロードし、最終バックアップ日時を更新する
 */
export function downloadBackupJson(
  categories,
  transactions,
  templates = [],
  recurring = [],
  receipts = [],
  tagSettings = null
) {
  const json = buildBackupJson(
    categories,
    transactions,
    templates,
    recurring,
    receipts,
    tagSettings
  );
  const filename = `kakeibo_backup_${getTodayString()}.json`;
  triggerBlobDownload(
    new Blob([json], { type: 'application/json;charset=utf-8' }),
    filename
  );
  const nowIso = new Date().toISOString();
  setLastBackupAt(nowIso);
  return { filename, exportedAt: nowIso };
}

/**
 * JSONバックアップファイルの厳格なバリデーション
 * 不正時は具体的なエラーメッセージを返し、既存データには一切触れない
 * @param {string} jsonText
 * @returns {{ ok: true, categories: Array, transactions: Array, templates: Array, recurring: Array } | { ok: false, error: string }}
 */
export function validateBackupJson(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: 'ファイルが空です。有効なJSONファイルを選択してください。' };
  }

  let data;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSONの形式が壊れています。正しいバックアップファイルか確認してください。' };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'バックアップデータのルート形式が不正です。' };
  }

  if (!SUPPORTED_BACKUP_SCHEMA_VERSIONS.has(data.schemaVersion)) {
    return {
      ok: false,
      error: `未対応のバックアップバージョンです（schemaVersion: ${String(data.schemaVersion)}）。`,
    };
  }

  if (!Array.isArray(data.categories)) {
    return { ok: false, error: 'カテゴリデータ（categories）が見つからないか配列ではありません。' };
  }

  if (!Array.isArray(data.transactions)) {
    return { ok: false, error: '明細データ（transactions）が見つからないか配列ではありません。' };
  }

  // カテゴリ検証
  const categoryMap = new Map();
  const normalizedCategories = [];

  for (let i = 0; i < data.categories.length; i += 1) {
    const c = data.categories[i];
    const label = `カテゴリ[${i + 1}]`;
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      return { ok: false, error: `${label}の形式が不正です。` };
    }
    if (typeof c.id !== 'string' || !c.id.trim()) {
      return { ok: false, error: `${label}のidが不正です。` };
    }
    const cleanCatId = c.id.trim();
    if (categoryMap.has(cleanCatId)) {
      return { ok: false, error: `カテゴリID「${cleanCatId}」が重複しています。` };
    }
    if (typeof c.name !== 'string') {
      return { ok: false, error: `${label}の名称が不正です。` };
    }
    const trimmedName = c.name.trim();
    if (!trimmedName || trimmedName.length > MAX_CATEGORY_NAME_LENGTH) {
      return {
        ok: false,
        error: `${label}の名称は1〜${MAX_CATEGORY_NAME_LENGTH}文字である必要があります。`,
      };
    }
    if (c.type !== 'expense' && c.type !== 'income') {
      return { ok: false, error: `${label}の種別（type）が不正です。` };
    }
    if (!isValidHexColor(c.color)) {
      return {
        ok: false,
        error: `${label}の色（${String(c.color)}）が #RRGGBB 形式ではありません。`,
      };
    }
    if (typeof c.iconId !== 'string' || !hasIconId(c.iconId)) {
      return {
        ok: false,
        error: `${label}のアイコンID（${String(c.iconId)}）が無効です。`,
      };
    }
    if (typeof c.order !== 'number' || !Number.isFinite(c.order)) {
      return { ok: false, error: `${label}の表示順（order）が数値ではありません。` };
    }
    if (typeof c.isSystem !== 'boolean') {
      return { ok: false, error: `${label}のisSystemフラグが真偽値ではありません。` };
    }
    const isKnownSystemId =
      cleanCatId === SYSTEM_CATEGORY_IDS.expense ||
      cleanCatId === SYSTEM_CATEGORY_IDS.income;
    if (c.isSystem && !isKnownSystemId) {
      return {
        ok: false,
        error: `${label}のisSystemフラグが不正です（未分類以外のカテゴリには設定できません）。`,
      };
    }
    if (c.favorite !== undefined && typeof c.favorite !== 'boolean') {
      return { ok: false, error: `${label}のfavoriteフラグが真偽値ではありません。` };
    }

    if (c.deletedAt !== undefined) {
      if (
        typeof c.deletedAt !== 'number' ||
        !Number.isFinite(c.deletedAt) ||
        c.deletedAt < 0
      ) {
        return { ok: false, error: `${label}のdeletedAtが不正です。` };
      }
      if (c.isSystem) {
        return { ok: false, error: 'システム固定カテゴリに削除日時を設定することはできません。' };
      }
    }

    const cleanCat = {
      id: cleanCatId,
      name: trimmedName,
      type: c.type,
      color: c.color.toUpperCase(),
      iconId: c.iconId,
      order: c.order,
      isSystem: c.isSystem,
    };
    if (c.favorite === true) {
      cleanCat.favorite = true;
    }
    if (c.deletedAt !== undefined) {
      cleanCat.deletedAt = c.deletedAt;
    }
    categoryMap.set(cleanCat.id, cleanCat);
    normalizedCategories.push(cleanCat);
  }

  // システム固定カテゴリの存在確認
  const sysExp = categoryMap.get(SYSTEM_CATEGORY_IDS.expense);
  if (!sysExp || sysExp.type !== 'expense' || !sysExp.isSystem) {
    return {
      ok: false,
      error: '必須のシステムカテゴリ（支出・未分類: uncategorized_expense）が不足または不正です。',
    };
  }
  const sysInc = categoryMap.get(SYSTEM_CATEGORY_IDS.income);
  if (!sysInc || sysInc.type !== 'income' || !sysInc.isSystem) {
    return {
      ok: false,
      error: '必須のシステムカテゴリ（収入・未分類: uncategorized_income）が不足または不正です。',
    };
  }

  // トランザクション検証
  const txIdSet = new Set();
  const globalReceiptIdSet = new Set();
  const normalizedTransactions = [];

  for (let i = 0; i < data.transactions.length; i += 1) {
    const t = data.transactions[i];
    const label = `記録[${i + 1}]`;
    if (!t || typeof t !== 'object' || Array.isArray(t)) {
      return { ok: false, error: `${label}の形式が不正です。` };
    }
    if (typeof t.id !== 'string' || !t.id.trim()) {
      return { ok: false, error: `${label}のidが不正です。` };
    }
    const cleanTxId = t.id.trim();
    if (txIdSet.has(cleanTxId)) {
      return { ok: false, error: `記録ID「${cleanTxId}」が重複しています。` };
    }
    if (t.type !== 'expense' && t.type !== 'income') {
      return { ok: false, error: `${label}の種別（type）が不正です。` };
    }
    if (
      typeof t.amount !== 'number' ||
      !Number.isInteger(t.amount) ||
      t.amount < MIN_AMOUNT ||
      t.amount > MAX_AMOUNT
    ) {
      return {
        ok: false,
        error: `${label}の金額（${String(t.amount)}）は1〜999,999,999の整数である必要があります。`,
      };
    }
    if (typeof t.categoryId !== 'string' || !categoryMap.has(t.categoryId.trim())) {
      return {
        ok: false,
        error: `${label}が参照するカテゴリID（${String(t.categoryId)}）が存在しません。`,
      };
    }
    const cleanTxCatId = t.categoryId.trim();
    const referencedCat = categoryMap.get(cleanTxCatId);
    if (referencedCat.type !== t.type) {
      return {
        ok: false,
        error: `${label}の種別と参照先カテゴリの種別が一致しません。`,
      };
    }
    if (t.deletedAt === undefined && referencedCat.deletedAt !== undefined) {
      return {
        ok: false,
        error: `${label}がゴミ箱内のカテゴリ（${referencedCat.name}）を参照しています。`,
      };
    }
    const parsedDate = parseDateString(t.date);
    if (!parsedDate) {
      return {
        ok: false,
        error: `${label}の日付（${String(t.date)}）が有効な YYYY-MM-DD 形式ではありません。`,
      };
    }
    const expectedYM = t.date.slice(0, 7);
    if (typeof t.yearMonth !== 'string' || t.yearMonth !== expectedYM) {
      return {
        ok: false,
        error: `${label}のyearMonth（${String(t.yearMonth)}）が日付と一致しません。`,
      };
    }
    const expectedFY = getFiscalYear(parsedDate.year, parsedDate.month);
    if (
      typeof t.fiscalYear !== 'number' ||
      !Number.isInteger(t.fiscalYear) ||
      t.fiscalYear !== expectedFY
    ) {
      return {
        ok: false,
        error: `${label}の年度（fiscalYear）が日付と一致しません。`,
      };
    }
    if (t.name !== undefined && typeof t.name !== 'string') {
      return { ok: false, error: `${label}の名前が文字列ではありません。` };
    }
    const name = (t.name ?? '').trim();
    if (name.length > MAX_TRANSACTION_NAME_LENGTH) {
      return {
        ok: false,
        error: `${label}の名前が${MAX_TRANSACTION_NAME_LENGTH}文字を超えています。`,
      };
    }
    if (t.memo !== undefined && typeof t.memo !== 'string') {
      return { ok: false, error: `${label}のメモが文字列ではありません。` };
    }
    const memo = (t.memo ?? '').trim();
    if (memo.length > MAX_MEMO_LENGTH) {
      return {
        ok: false,
        error: `${label}のメモが${MAX_MEMO_LENGTH}文字を超えています。`,
      };
    }
    if (
      typeof t.createdAt !== 'number' ||
      !Number.isFinite(t.createdAt) ||
      t.createdAt < 0
    ) {
      return { ok: false, error: `${label}のcreatedAtが不正です。` };
    }
    if (
      typeof t.updatedAt !== 'number' ||
      !Number.isFinite(t.updatedAt) ||
      t.updatedAt < 0
    ) {
      return { ok: false, error: `${label}のupdatedAtが不正です。` };
    }

    if (t.deletedAt !== undefined) {
      if (
        typeof t.deletedAt !== 'number' ||
        !Number.isFinite(t.deletedAt) ||
        t.deletedAt < 0
      ) {
        return { ok: false, error: `${label}のdeletedAtが不正です。` };
      }
    }
    if (t.historyDeletedAt !== undefined) {
      if (
        typeof t.historyDeletedAt !== 'number' ||
        !Number.isFinite(t.historyDeletedAt) ||
        t.historyDeletedAt < 0
      ) {
        return { ok: false, error: `${label}のhistoryDeletedAtが不正です。` };
      }
    }
    if (t.flagged !== undefined && typeof t.flagged !== 'boolean') {
      return { ok: false, error: `${label}のflaggedが真偽値ではありません。` };
    }
    if (t.fixedCost !== undefined && typeof t.fixedCost !== 'boolean') {
      return { ok: false, error: `${label}のfixedCostが真偽値ではありません。` };
    }
    if (t.customTag !== undefined && typeof t.customTag !== 'boolean') {
      return { ok: false, error: `${label}のcustomTagが真偽値ではありません。` };
    }
    if (
      t.previousCategoryId !== undefined &&
      typeof t.previousCategoryId !== 'string'
    ) {
      return { ok: false, error: `${label}のpreviousCategoryIdが不正です。` };
    }
    if (
      t.recurringId !== undefined &&
      typeof t.recurringId !== 'string'
    ) {
      return { ok: false, error: `${label}のrecurringIdが不正です。` };
    }
    if (
      t.recurringYearMonth !== undefined &&
      !parseYearMonth(t.recurringYearMonth)
    ) {
      return { ok: false, error: `${label}のrecurringYearMonthが不正です。` };
    }
    if (
      t.dayOrder !== undefined &&
      (typeof t.dayOrder !== 'number' || !Number.isFinite(t.dayOrder))
    ) {
      return { ok: false, error: `${label}の同日内表示順（dayOrder）が数値ではありません。` };
    }
    let cleanReceiptIds = null;
    if (t.receiptIds !== undefined) {
      if (!Array.isArray(t.receiptIds)) {
        return { ok: false, error: `${label}のレシートID一覧（receiptIds）が配列ではありません。` };
      }
      if (t.receiptIds.length > MAX_RECEIPTS_PER_TRANSACTION) {
        return {
          ok: false,
          error: `${label}のレシート枚数が上限（${MAX_RECEIPTS_PER_TRANSACTION}枚）を超えています。`,
        };
      }
      const seenRcpt = new Set();
      cleanReceiptIds = [];
      for (const rid of t.receiptIds) {
        if (typeof rid !== 'string' || !SAFE_RECEIPT_ID_RE.test(rid.trim())) {
          return { ok: false, error: `${label}のレシートID（${String(rid)}）が不正です。` };
        }
        const trimmedRid = rid.trim();
        if (seenRcpt.has(trimmedRid)) continue;
        if (globalReceiptIdSet.has(trimmedRid)) {
          return {
            ok: false,
            error: `レシートID「${trimmedRid}」が複数の明細で重複参照されています。`,
          };
        }
        seenRcpt.add(trimmedRid);
        globalReceiptIdSet.add(trimmedRid);
        cleanReceiptIds.push(trimmedRid);
      }
    }

    txIdSet.add(cleanTxId);
    const cleanTx = {
      id: cleanTxId,
      type: t.type,
      amount: t.amount,
      categoryId: cleanTxCatId,
      date: t.date,
      yearMonth: expectedYM,
      fiscalYear: expectedFY,
      name,
      memo,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
    if (t.flagged === true) {
      cleanTx.flagged = true;
    }
    if (t.fixedCost === true) {
      cleanTx.fixedCost = true;
    } else if (t.fixedCost === false && t.recurringId !== undefined) {
      cleanTx.fixedCost = false;
    }
    if (t.customTag === true) {
      cleanTx.customTag = true;
    }
    if (t.dayOrder !== undefined) {
      cleanTx.dayOrder = t.dayOrder;
    }
    if (cleanReceiptIds && cleanReceiptIds.length > 0) {
      cleanTx.receiptIds = cleanReceiptIds;
    }
    if (t.deletedAt !== undefined) {
      cleanTx.deletedAt = t.deletedAt;
    }
    if (t.historyDeletedAt !== undefined) {
      cleanTx.historyDeletedAt = t.historyDeletedAt;
    }
    if (t.previousCategoryId !== undefined) {
      cleanTx.previousCategoryId = t.previousCategoryId;
    }
    if (t.recurringId !== undefined) {
      cleanTx.recurringId = t.recurringId;
    }
    if (t.recurringYearMonth !== undefined) {
      cleanTx.recurringYearMonth = t.recurringYearMonth;
    }
    normalizedTransactions.push(cleanTx);
  }

  // 定型明細検証（v1バックアップでは未定義のため空配列扱い）
  const normalizedTemplates = [];
  if (data.templates !== undefined) {
    if (!Array.isArray(data.templates)) {
      return { ok: false, error: '定型明細データ（templates）が配列ではありません。' };
    }
    const tplIdSet = new Set();
    for (let i = 0; i < data.templates.length; i += 1) {
      const tpl = data.templates[i];
      const label = `定型明細[${i + 1}]`;
      if (!tpl || typeof tpl !== 'object' || Array.isArray(tpl)) {
        return { ok: false, error: `${label}の形式が不正です。` };
      }
      if (typeof tpl.id !== 'string' || !tpl.id.trim()) {
        return { ok: false, error: `${label}のidが不正です。` };
      }
      const cleanTplId = tpl.id.trim();
      if (tplIdSet.has(cleanTplId)) {
        return { ok: false, error: `定型明細ID「${cleanTplId}」が重複しています。` };
      }
      if (tpl.type !== 'expense' && tpl.type !== 'income') {
        return { ok: false, error: `${label}の種別（type）が不正です。` };
      }
      const hasTplAmount = tpl.amount !== null && tpl.amount !== undefined;
      if (
        hasTplAmount &&
        (typeof tpl.amount !== 'number' ||
          !Number.isInteger(tpl.amount) ||
          tpl.amount < MIN_AMOUNT ||
          tpl.amount > MAX_AMOUNT)
      ) {
        return {
          ok: false,
          error: `${label}の金額（${String(tpl.amount)}）は1〜999,999,999の整数である必要があります。`,
        };
      }
      if (typeof tpl.categoryId !== 'string' || !categoryMap.has(tpl.categoryId.trim())) {
        return {
          ok: false,
          error: `${label}が参照するカテゴリID（${String(tpl.categoryId)}）が存在しません。`,
        };
      }
      const cleanTplCatId = tpl.categoryId.trim();
      const refCat = categoryMap.get(cleanTplCatId);
      if (refCat.type !== tpl.type) {
        return {
          ok: false,
          error: `${label}の種別と参照先カテゴリの種別が一致しません。`,
        };
      }
      if (tpl.deletedAt === undefined && refCat.deletedAt !== undefined) {
        return {
          ok: false,
          error: `${label}がゴミ箱内のカテゴリ（${refCat.name}）を参照しています。`,
        };
      }
      if (tpl.name !== undefined && typeof tpl.name !== 'string') {
        return { ok: false, error: `${label}の名前が文字列ではありません。` };
      }
      const tplName = (tpl.name ?? '').trim();
      if (tplName.length > MAX_TRANSACTION_NAME_LENGTH) {
        return {
          ok: false,
          error: `${label}の名前が${MAX_TRANSACTION_NAME_LENGTH}文字を超えています。`,
        };
      }
      if (tpl.memo !== undefined && typeof tpl.memo !== 'string') {
        return { ok: false, error: `${label}のメモが文字列ではありません。` };
      }
      const tplMemo = (tpl.memo ?? '').trim();
      if (tplMemo.length > MAX_MEMO_LENGTH) {
        return {
          ok: false,
          error: `${label}のメモが${MAX_MEMO_LENGTH}文字を超えています。`,
        };
      }
      if (
        typeof tpl.createdAt !== 'number' ||
        !Number.isFinite(tpl.createdAt) ||
        tpl.createdAt < 0
      ) {
        return { ok: false, error: `${label}のcreatedAtが不正です。` };
      }
      if (
        typeof tpl.updatedAt !== 'number' ||
        !Number.isFinite(tpl.updatedAt) ||
        tpl.updatedAt < 0
      ) {
        return { ok: false, error: `${label}のupdatedAtが不正です。` };
      }
      if (tpl.deletedAt !== undefined) {
        if (
          typeof tpl.deletedAt !== 'number' ||
          !Number.isFinite(tpl.deletedAt) ||
          tpl.deletedAt < 0
        ) {
          return { ok: false, error: `${label}のdeletedAtが不正です。` };
        }
      }
      if (
        tpl.previousCategoryId !== undefined &&
        typeof tpl.previousCategoryId !== 'string'
      ) {
        return { ok: false, error: `${label}のpreviousCategoryIdが不正です。` };
      }
      if (
        tpl.order !== undefined &&
        (typeof tpl.order !== 'number' || !Number.isFinite(tpl.order))
      ) {
        return { ok: false, error: `${label}の表示順（order）が数値ではありません。` };
      }
      if (tpl.flagged !== undefined && typeof tpl.flagged !== 'boolean') {
        return { ok: false, error: `${label}のフラグが真偽値ではありません。` };
      }
      if (tpl.fixedCost !== undefined && typeof tpl.fixedCost !== 'boolean') {
        return { ok: false, error: `${label}の固定費マークが真偽値ではありません。` };
      }
      if (tpl.customTag !== undefined && typeof tpl.customTag !== 'boolean') {
        return { ok: false, error: `${label}のカスタムタグが真偽値ではありません。` };
      }

      tplIdSet.add(cleanTplId);
      const cleanTpl = {
        id: cleanTplId,
        type: tpl.type,
        amount: hasTplAmount ? tpl.amount : null,
        categoryId: cleanTplCatId,
        name: tplName,
        memo: tplMemo,
        createdAt: tpl.createdAt,
        updatedAt: tpl.updatedAt,
      };
      if (tpl.flagged === true) {
        cleanTpl.flagged = true;
      }
      if (tpl.fixedCost === true) {
        cleanTpl.fixedCost = true;
      }
      if (tpl.customTag === true) {
        cleanTpl.customTag = true;
      }
      if (tpl.order !== undefined) {
        cleanTpl.order = tpl.order;
      }
      if (tpl.deletedAt !== undefined) {
        cleanTpl.deletedAt = tpl.deletedAt;
      }
      if (tpl.previousCategoryId !== undefined) {
        cleanTpl.previousCategoryId = tpl.previousCategoryId;
      }
      normalizedTemplates.push(cleanTpl);
    }
  }

  // 固定費・定期収支ルール検証（v1/v2バックアップでは未定義のため空配列扱い）
  const normalizedRecurring = [];
  if (data.recurring !== undefined) {
    if (!Array.isArray(data.recurring)) {
      return { ok: false, error: '固定費データ（recurring）が配列ではありません。' };
    }
    const recIdSet = new Set();
    for (let i = 0; i < data.recurring.length; i += 1) {
      const r = data.recurring[i];
      const label = `固定費[${i + 1}]`;
      if (!r || typeof r !== 'object' || Array.isArray(r)) {
        return { ok: false, error: `${label}の形式が不正です。` };
      }
      if (typeof r.id !== 'string' || !r.id.trim()) {
        return { ok: false, error: `${label}のidが不正です。` };
      }
      const cleanRecId = r.id.trim();
      if (recIdSet.has(cleanRecId)) {
        return { ok: false, error: `固定費ID「${cleanRecId}」が重複しています。` };
      }
      if (r.type !== 'expense' && r.type !== 'income') {
        return { ok: false, error: `${label}の種別（type）が不正です。` };
      }
      if (
        typeof r.amount !== 'number' ||
        !Number.isInteger(r.amount) ||
        r.amount < MIN_AMOUNT ||
        r.amount > MAX_AMOUNT
      ) {
        return {
          ok: false,
          error: `${label}の金額（${String(r.amount)}）は1〜999,999,999の整数である必要があります。`,
        };
      }
      if (typeof r.categoryId !== 'string' || !categoryMap.has(r.categoryId.trim())) {
        return {
          ok: false,
          error: `${label}が参照するカテゴリID（${String(r.categoryId)}）が存在しません。`,
        };
      }
      const cleanRecCatId = r.categoryId.trim();
      const refCat = categoryMap.get(cleanRecCatId);
      if (refCat.type !== r.type) {
        return {
          ok: false,
          error: `${label}の種別と参照先カテゴリの種別が一致しません。`,
        };
      }
      if (refCat.deletedAt !== undefined) {
        return {
          ok: false,
          error: `${label}がゴミ箱内のカテゴリ（${refCat.name}）を参照しています。`,
        };
      }
      if (r.name !== undefined && typeof r.name !== 'string') {
        return { ok: false, error: `${label}の名前が文字列ではありません。` };
      }
      const recName = (r.name ?? '').trim();
      if (recName.length > MAX_TRANSACTION_NAME_LENGTH) {
        return {
          ok: false,
          error: `${label}の名前が${MAX_TRANSACTION_NAME_LENGTH}文字を超えています。`,
        };
      }
      if (r.memo !== undefined && typeof r.memo !== 'string') {
        return { ok: false, error: `${label}のメモが文字列ではありません。` };
      }
      const recMemo = (r.memo ?? '').trim();
      if (recMemo.length > MAX_MEMO_LENGTH) {
        return {
          ok: false,
          error: `${label}のメモが${MAX_MEMO_LENGTH}文字を超えています。`,
        };
      }
      if (
        typeof r.dayOfMonth !== 'number' ||
        !Number.isInteger(r.dayOfMonth) ||
        r.dayOfMonth < 1 ||
        r.dayOfMonth > 31
      ) {
        return { ok: false, error: `${label}の計上日（dayOfMonth）は1〜31の整数である必要があります。` };
      }
      if (typeof r.enabled !== 'boolean') {
        return { ok: false, error: `${label}のenabledフラグが真偽値ではありません。` };
      }
      if (typeof r.startYearMonth !== 'string' || !parseYearMonth(r.startYearMonth)) {
        return { ok: false, error: `${label}の開始月（startYearMonth）が不正です。` };
      }
      if (
        r.lastGeneratedYearMonth !== undefined &&
        r.lastGeneratedYearMonth !== null &&
        (typeof r.lastGeneratedYearMonth !== 'string' ||
          !parseYearMonth(r.lastGeneratedYearMonth))
      ) {
        return { ok: false, error: `${label}の最終登録月（lastGeneratedYearMonth）が不正です。` };
      }
      if (
        typeof r.createdAt !== 'number' ||
        !Number.isFinite(r.createdAt) ||
        r.createdAt < 0
      ) {
        return { ok: false, error: `${label}のcreatedAtが不正です。` };
      }
      if (
        typeof r.updatedAt !== 'number' ||
        !Number.isFinite(r.updatedAt) ||
        r.updatedAt < 0
      ) {
        return { ok: false, error: `${label}のupdatedAtが不正です。` };
      }
      if (
        r.previousCategoryId !== undefined &&
        typeof r.previousCategoryId !== 'string'
      ) {
        return { ok: false, error: `${label}のpreviousCategoryIdが不正です。` };
      }
      if (r.flagged !== undefined && typeof r.flagged !== 'boolean') {
        return { ok: false, error: `${label}のフラグが真偽値ではありません。` };
      }
      if (r.fixedCost !== undefined && typeof r.fixedCost !== 'boolean') {
        return { ok: false, error: `${label}の固定費マークが真偽値ではありません。` };
      }
      if (r.customTag !== undefined && typeof r.customTag !== 'boolean') {
        return { ok: false, error: `${label}のカスタムタグが真偽値ではありません。` };
      }

      recIdSet.add(cleanRecId);
      const cleanRec = {
        id: cleanRecId,
        type: r.type,
        amount: r.amount,
        categoryId: cleanRecCatId,
        name: recName,
        memo: recMemo,
        dayOfMonth: r.dayOfMonth,
        enabled: r.enabled,
        startYearMonth: r.startYearMonth,
        lastGeneratedYearMonth: r.lastGeneratedYearMonth ?? null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
      if (r.flagged === true) {
        cleanRec.flagged = true;
      }
      if (typeof r.fixedCost === 'boolean') {
        cleanRec.fixedCost = r.fixedCost;
      }
      if (r.customTag === true) {
        cleanRec.customTag = true;
      }
      if (r.previousCategoryId !== undefined) {
        cleanRec.previousCategoryId = r.previousCategoryId;
      }
      normalizedRecurring.push(cleanRec);
    }
  }

  // レシートメタ情報検証（v1〜v3バックアップでは未定義のため空配列扱い）
  const normalizedReceipts = [];
  if (data.receipts !== undefined) {
    if (!Array.isArray(data.receipts)) {
      return { ok: false, error: 'レシートメタ情報（receipts）が配列ではありません。' };
    }
    const rcptIdSet = new Set();
    for (let i = 0; i < data.receipts.length; i += 1) {
      const r = data.receipts[i];
      const label = `レシート[${i + 1}]`;
      if (!r || typeof r !== 'object' || Array.isArray(r)) {
        return { ok: false, error: `${label}の形式が不正です。` };
      }
      if (typeof r.id !== 'string' || !SAFE_RECEIPT_ID_RE.test(r.id.trim())) {
        return { ok: false, error: `${label}のidが不正です。` };
      }
      const cleanId = r.id.trim();
      if (rcptIdSet.has(cleanId)) {
        return { ok: false, error: `レシートID「${cleanId}」が重複しています。` };
      }
      if (typeof r.transactionId !== 'string') {
        return { ok: false, error: `${label}のtransactionIdが不正です。` };
      }
      const cleanTxRefId = r.transactionId.trim();
      if (cleanTxRefId && !txIdSet.has(cleanTxRefId)) {
        return {
          ok: false,
          error: `${label}が参照する明細ID（${cleanTxRefId}）が存在しません。`,
        };
      }
      const rawExt = typeof r.ext === 'string' ? r.ext.trim().toLowerCase() : 'jpg';
      const ext = ALLOWED_RECEIPT_EXTS.has(rawExt) ? rawExt : 'jpg';
      if (r.mimeType !== undefined) {
        if (
          typeof r.mimeType !== 'string' ||
          !ALLOWED_RECEIPT_MIME_TYPES.has(r.mimeType.trim().toLowerCase())
        ) {
          return {
            ok: false,
            error: `${label}のmimeType（${String(r.mimeType)}）は未対応の形式です。`,
          };
        }
      }
      const mimeType = resolveSafeReceiptMime(r.mimeType, ext);

      rcptIdSet.add(cleanId);
      normalizedReceipts.push({
        id: cleanId,
        transactionId: cleanTxRefId,
        mimeType,
        ext,
        width:
          typeof r.width === 'number' && Number.isFinite(r.width) && r.width >= 0
            ? Math.round(r.width)
            : 0,
        height:
          typeof r.height === 'number' && Number.isFinite(r.height) && r.height >= 0
            ? Math.round(r.height)
            : 0,
        size:
          typeof r.size === 'number' && Number.isFinite(r.size) && r.size >= 0
            ? Math.round(r.size)
            : 0,
        createdAt:
          typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) && r.createdAt >= 0
            ? r.createdAt
            : 0,
        updatedAt:
          typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) && r.updatedAt >= 0
            ? r.updatedAt
            : 0,
      });
    }
  }

  // タグ設定検証（未定義の旧バックアップでは null 扱い）
  let normalizedTagSettings = null;
  if (data.tagSettings !== undefined && data.tagSettings !== null) {
    if (typeof data.tagSettings !== 'object' || Array.isArray(data.tagSettings)) {
      return { ok: false, error: 'タグ設定（tagSettings）の形式が不正です。' };
    }
    const ts = data.tagSettings;
    if (ts.flag !== undefined) {
      if (!ts.flag || typeof ts.flag !== 'object' || Array.isArray(ts.flag)) {
        return { ok: false, error: 'タグ設定（flag）の形式が不正です。' };
      }
      if (
        ts.flag.name !== undefined &&
        (typeof ts.flag.name !== 'string' ||
          !ts.flag.name.trim() ||
          ts.flag.name.trim().length > MAX_TAG_NAME_LENGTH)
      ) {
        return { ok: false, error: 'タグ設定（flag.name）が不正です。' };
      }
      if (
        ts.flag.iconId !== undefined &&
        (typeof ts.flag.iconId !== 'string' || !isValidTagIconId(ts.flag.iconId))
      ) {
        return { ok: false, error: 'タグ設定（flag.iconId）が不正です。' };
      }
      if (
        ts.flag.color !== undefined &&
        !isValidHexColor(normalizeHexColor(ts.flag.color))
      ) {
        return { ok: false, error: 'タグ設定（flag.color）が不正です。' };
      }
    }
    if (ts.fixedCost !== undefined) {
      if (
        !ts.fixedCost ||
        typeof ts.fixedCost !== 'object' ||
        Array.isArray(ts.fixedCost)
      ) {
        return { ok: false, error: 'タグ設定（fixedCost）の形式が不正です。' };
      }
      if (
        ts.fixedCost.iconId !== undefined &&
        (typeof ts.fixedCost.iconId !== 'string' ||
          !isValidTagIconId(ts.fixedCost.iconId))
      ) {
        return { ok: false, error: 'タグ設定（fixedCost.iconId）が不正です。' };
      }
    }
    let cleanCustom = null;
    if (ts.custom !== undefined && ts.custom !== null) {
      if (typeof ts.custom !== 'object' || Array.isArray(ts.custom)) {
        return { ok: false, error: 'タグ設定（custom）の形式が不正です。' };
      }
      const cName = typeof ts.custom.name === 'string' ? ts.custom.name.trim() : '';
      if (!cName || cName.length > MAX_TAG_NAME_LENGTH) {
        return { ok: false, error: 'タグ設定（custom.name）が不正です。' };
      }
      if (
        typeof ts.custom.iconId !== 'string' ||
        !isValidTagIconId(ts.custom.iconId)
      ) {
        return { ok: false, error: 'タグ設定（custom.iconId）が不正です。' };
      }
      const cColor = normalizeHexColor(ts.custom.color);
      if (!isValidHexColor(cColor)) {
        return { ok: false, error: 'タグ設定（custom.color）が不正です。' };
      }
      cleanCustom = { name: cName, iconId: ts.custom.iconId, color: cColor };
    }
    normalizedTagSettings = {
      flag: {
        name: ts.flag?.name ? ts.flag.name.trim() : 'フラグ',
        iconId: ts.flag?.iconId || 'flag',
        color: ts.flag?.color ? normalizeHexColor(ts.flag.color) : '#F97316',
      },
      fixedCost: {
        iconId: ts.fixedCost?.iconId || 'repeat',
      },
      custom: cleanCustom,
    };
  }

  return {
    ok: true,
    categories: normalizedCategories,
    transactions: normalizedTransactions,
    templates: normalizedTemplates,
    recurring: normalizedRecurring,
    receipts: normalizedReceipts,
    tagSettings: normalizedTagSettings,
  };
}

/**
 * Excel・Googleスプレッドシート向けの数式インジェクション対策（テキスト列用）
 * 先頭が = + - @ \t \r の場合は先頭に ' を付与して文字列として安全に表示させる
 */
export function sanitizeCsvText(value) {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * RFC 4180 準拠のCSVフィールドエスケープ
 */
export function escapeCsvField(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * CSV本文を生成（UTF-8 BOMは呼び出し側またはBlob生成時に付与）
 * カラム: 日付,年度,月,種別,カテゴリ名,名前,金額,メモ
 * ソート: 日付昇順、同日内 createdAt 昇順
 * @param {Array} transactions
 * @param {Array} categories
 * @param {number | 'all'} fiscalYearFilter
 */
export function buildCsvContent(transactions, categories, fiscalYearFilter = 'all') {
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const activeTxs = transactions.filter((t) => !t.deletedAt);
  const filtered =
    fiscalYearFilter === 'all'
      ? [...activeTxs]
      : activeTxs.filter((t) => t.fiscalYear === Number(fiscalYearFilter));

  filtered.sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date);
    if (dateDiff !== 0) return dateDiff;
    return a.createdAt - b.createdAt;
  });

  const rows = ['日付,年度,月,種別,カテゴリ名,名前,金額,メモ'];

  for (const tx of filtered) {
    const parsed = parseDateString(tx.date);
    const monthNum = parsed ? parsed.month : Number(tx.date.slice(5, 7));
    const typeLabel = tx.type === 'expense' ? '支出' : '収入';
    const catName = catMap.get(tx.categoryId)?.name ?? '未分類';

    const fields = [
      tx.date,
      `${tx.fiscalYear}`,
      `${monthNum}`,
      typeLabel,
      sanitizeCsvText(catName),
      sanitizeCsvText(tx.name ?? ''),
      `${tx.amount}`,
      sanitizeCsvText(tx.memo ?? ''),
    ].map(escapeCsvField);

    rows.push(fields.join(','));
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

/**
 * CSVファイルをダウンロード
 */
export function downloadCsv(transactions, categories, fiscalYearFilter = 'all') {
  const csvWithBom = buildCsvContent(transactions, categories, fiscalYearFilter);
  const today = getTodayString();
  const filename =
    fiscalYearFilter === 'all'
      ? `kakeibo_all_${today}.csv`
      : `kakeibo_FY${fiscalYearFilter}_${today}.csv`;

  triggerBlobDownload(
    new Blob([csvWithBom], { type: 'text/csv;charset=utf-8;' }),
    filename
  );
  return { filename };
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}
