/**
 * アプリ共有状態・DOMキャッシュ・設定永続化・データ派生および集計ヘルパー
 */

import {
  SYSTEM_CATEGORY_IDS,
  getAllCategories,
  getAllReceiptMetas,
  getAllRecurringRules,
  getAllTemplates,
  getAllTransactions,
  notifyDataMutated,
} from '../db.js';
import { buildBackupJson } from '../export.js';
import { isValidTagIconId } from '../icons.js';
import {
  formatPercent,
  getTodayParts,
  hasAmountValue,
  isValidHexColor,
  normalizeHexColor,
} from '../utils.js';
import {
  AMOUNT_KEYPAD_MODE_KEY,
  APP_VERSION,
  CAT_FAV_ONLY_KEY,
  CAT_FAV_PIN_TOP_KEY,
  CONTINUOUS_KEEP_CATEGORY_KEY,
  CUSTOM_FOLDER_YEARS_KEY,
  DEFAULT_TAG_SETTINGS,
  FIXED_COST_TAG_COLOR,
  HISTORY_SORT_BY_KEY,
  HISTORY_SORT_DIR_KEY,
  LAST_SEEN_VERSION_KEY,
  MAX_TAG_NAME_LENGTH,
  MONTH_ALL_SCOPE_PAGE_SIZE,
  MONTH_DEFAULT_VIEW_KEY,
  RECEIPT_FILTER_MODE_KEY,
  TAG_SETTINGS_KEY,
  TEMPLATE_SORT_BY_KEY,
  TEMPLATE_SORT_DIR_KEY,
  THEME_MODE_KEY,
} from './constants.js';

function getLastSeenAppVersion() {
  try {
    return localStorage.getItem(LAST_SEEN_VERSION_KEY);
  } catch {
    return null;
  }
}

export function markChangelogSeen() {
  try {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

export function hasPendingAppUpdate() {
  return Boolean(state.waitingWorker);
}

export function hasUnreadChangelog() {
  return getLastSeenAppVersion() !== APP_VERSION;
}

export function hasVersionNotification() {
  return hasPendingAppUpdate() || hasUnreadChangelog();
}

function loadStringPref(key, allowed, defaultValue) {
  try {
    const raw = localStorage.getItem(key);
    return raw && allowed.includes(raw) ? raw : defaultValue;
  } catch {
    return defaultValue;
  }
}

export function saveStringPref(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

function loadBoolPref(key, defaultValue) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return raw === '1';
  } catch {
    return defaultValue;
  }
}

export function saveBoolPref(key, value) {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

function loadCustomFolderYears() {
  try {
    const raw = localStorage.getItem(CUSTOM_FOLDER_YEARS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (y) => Number.isInteger(y) && y >= 1900 && y <= 2199
      )
    );
  } catch {
    return new Set();
  }
}

export function saveCustomFolderYears(yearSet) {
  try {
    localStorage.setItem(
      CUSTOM_FOLDER_YEARS_KEY,
      JSON.stringify(Array.from(yearSet).sort((a, b) => b - a))
    );
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

export function normalizeTagSettings(raw) {
  const def = DEFAULT_TAG_SETTINGS;
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const rawFlag =
    src.flag && typeof src.flag === 'object' && !Array.isArray(src.flag)
      ? src.flag
      : {};
  const flagNameRaw = typeof rawFlag.name === 'string' ? rawFlag.name.trim() : '';
  const flagName =
    flagNameRaw && flagNameRaw.length <= MAX_TAG_NAME_LENGTH
      ? flagNameRaw
      : def.flag.name;
  const flagIconId =
    typeof rawFlag.iconId === 'string' && isValidTagIconId(rawFlag.iconId)
      ? rawFlag.iconId
      : def.flag.iconId;
  const flagColorNorm = normalizeHexColor(rawFlag.color);
  const flagColor = isValidHexColor(flagColorNorm) ? flagColorNorm : def.flag.color;

  const rawFixed =
    src.fixedCost &&
    typeof src.fixedCost === 'object' &&
    !Array.isArray(src.fixedCost)
      ? src.fixedCost
      : {};
  const fixedIconId =
    typeof rawFixed.iconId === 'string' && isValidTagIconId(rawFixed.iconId)
      ? rawFixed.iconId
      : def.fixedCost.iconId;

  let custom = null;
  if (src.custom && typeof src.custom === 'object' && !Array.isArray(src.custom)) {
    const customNameRaw =
      typeof src.custom.name === 'string' ? src.custom.name.trim() : '';
    if (customNameRaw && customNameRaw.length <= MAX_TAG_NAME_LENGTH) {
      const customIconId =
        typeof src.custom.iconId === 'string' && isValidTagIconId(src.custom.iconId)
          ? src.custom.iconId
          : 'star';
      const customColorNorm = normalizeHexColor(src.custom.color);
      const customColor = isValidHexColor(customColorNorm)
        ? customColorNorm
        : '#8B5CF6';
      custom = {
        name: customNameRaw,
        iconId: customIconId,
        color: customColor,
      };
    }
  }

  return {
    flag: { name: flagName, iconId: flagIconId, color: flagColor },
    fixedCost: { iconId: fixedIconId },
    custom,
  };
}

function loadTagSettings() {
  try {
    const raw = localStorage.getItem(TAG_SETTINGS_KEY);
    if (!raw) return normalizeTagSettings(null);
    return normalizeTagSettings(JSON.parse(raw));
  } catch {
    return normalizeTagSettings(null);
  }
}

export function saveTagSettings(nextSettings, { triggerSync = true } = {}) {
  const normalized = normalizeTagSettings(nextSettings);
  state.tagSettings = normalized;
  state.dataRevision += 1;
  if (!normalized.custom) {
    state.monthFilterCustomTag = false;
  }
  try {
    localStorage.setItem(TAG_SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // ストレージ制限時は無音スキップ
  }
  if (triggerSync) {
    notifyDataMutated();
  }
  return normalized;
}

export function resetTagSettings() {
  const normalized = normalizeTagSettings(null);
  state.tagSettings = normalized;
  state.monthFilterCustomTag = false;
  try {
    localStorage.removeItem(TAG_SETTINGS_KEY);
  } catch {
    // ストレージ制限時は無音スキップ
  }
  return normalized;
}

export function getFlagTagConfig() {
  return state.tagSettings?.flag || DEFAULT_TAG_SETTINGS.flag;
}

export function getFixedCostTagConfig() {
  return {
    name: '固定費',
    iconId: state.tagSettings?.fixedCost?.iconId || DEFAULT_TAG_SETTINGS.fixedCost.iconId,
    color: FIXED_COST_TAG_COLOR,
  };
}

export function getCustomTagConfig() {
  return state.tagSettings?.custom || null;
}

export function applyThemeMode(mode = state.themeMode) {
  const valid = mode === 'dark' || mode === 'system' ? mode : 'light';
  let resolved = valid;
  if (valid === 'system') {
    resolved =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = resolved;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', resolved === 'dark' ? '#000000' : '#F2F2F7');
    }
  }
  return resolved;
}

export function resetTransientViewFilters() {
  state.monthSelectedCategoryId = null;
  state.monthSelectedDate = null;
  state.monthFilterTypes = [];
  state.monthFilterFlagged = false;
  state.monthFilterFixedCost = false;
  state.monthFilterCustomTag = false;
  state.monthFilterHasReceipt = false;
  state.monthFilterCategoryIds = [];
  state.monthSearchQuery = '';
  state.monthSearchScope = 'month';
  state.monthListLimit = MONTH_ALL_SCOPE_PAGE_SIZE;
  state.monthEditMode = false;
  state.monthSortBy = 'date';
  state.monthSortDir = 'desc';
  state.annualSelectedMonth = null;
  state.annualSelectedCategoryId = null;
}

export const state = {
  allCategories: [],
  allTransactions: [],
  allTemplates: [],
  allRecurringRules: [],
  receiptMetas: [],
  receiptMetaMap: new Map(),
  categories: [],
  transactions: [],
  templates: [],
  recurringRules: [],
  trashedCategories: [],
  trashedTransactions: [],
  trashedTemplates: [],
  dataRevision: 0,
  route: null,
  prevRoute: null,
  themeMode: loadStringPref(THEME_MODE_KEY, ['light', 'dark', 'system'], 'light'),
  continuousKeepCategory: loadBoolPref(CONTINUOUS_KEEP_CATEGORY_KEY, false),
  amountKeypadMode: loadStringPref(AMOUNT_KEYPAD_MODE_KEY, ['calc', 'numpad'], 'calc'),
  tagSettings: loadTagSettings(),
  receiptFilterMode: loadStringPref(
    RECEIPT_FILTER_MODE_KEY,
    ['enhanced', 'original', 'bw'],
    'enhanced'
  ),
  monthDefaultView: loadStringPref(MONTH_DEFAULT_VIEW_KEY, ['calendar', 'chart'], 'calendar'),
  monthMainTab: loadStringPref(MONTH_DEFAULT_VIEW_KEY, ['calendar', 'chart'], 'calendar'),
  monthSelectedDate: null,
  monthChartType: 'expense',
  monthSelectedCategoryId: null,
  monthFilterTypes: [],
  monthFilterFlagged: false,
  monthFilterFixedCost: false,
  monthFilterCustomTag: false,
  monthFilterHasReceipt: false,
  monthFilterCategoryIds: [],
  monthSearchQuery: '',
  monthSearchScope: 'month',
  monthListLimit: MONTH_ALL_SCOPE_PAGE_SIZE,
  monthEditMode: false,
  monthSortBy: 'date',
  monthSortDir: 'desc',
  annualBarMode: 'both',
  annualSelectedMonth: null,
  annualChartType: 'expense',
  annualSelectedCategoryId: null,
  categoryManageType: 'expense',
  recurringManageTab: 'recurring',
  templateSortBy: loadStringPref(TEMPLATE_SORT_BY_KEY, ['custom', 'date', 'amount'], 'custom'),
  templateSortDir: loadStringPref(TEMPLATE_SORT_DIR_KEY, ['asc', 'desc'], 'asc'),
  historySortBy: loadStringPref(HISTORY_SORT_BY_KEY, ['date', 'created'], 'date'),
  historySortDir: loadStringPref(HISTORY_SORT_DIR_KEY, ['desc', 'asc'], 'desc'),
  favCatPinTop: loadBoolPref(CAT_FAV_PIN_TOP_KEY, true),
  favCatOnly: loadBoolPref(CAT_FAV_ONLY_KEY, false),
  trashTab: 'transactions',
  extraFolderYears: loadCustomFolderYears(),
  lastViewedAnnualFY: getTodayParts().fiscalYear,
  csvExportRange: 'all',
  githubSyncBusy: false,
  githubSyncProgress: '',
  githubPendingRemoteUpdate: null,
  githubEditingConfig: false,
  githubTokenVisible: false,
  githubFormDraft: null,
  guideTab: 'usage',
  changelogMajorTab: null,
  swRegistration: null,
  waitingWorker: null,
  swUpdateRequested: false,
  swReloading: false,
  storagePersisted: null,
  sheet: null,
  sheetCloseTimer: null,
  sheetSettleTimer: null,
  dialogResolve: null,
  dialogCloseTimer: null,
  toastTimer: null,
};

export const dom = {};

export function cacheDom() {
  dom.app = document.getElementById('app');
  dom.updateBanner = document.getElementById('update-banner');
  dom.updateApplyBtn = document.getElementById('update-apply-btn');
  dom.updateDismissBtn = document.getElementById('update-dismiss-btn');
  dom.header = document.getElementById('app-header');
  dom.main = document.getElementById('app-main');
  dom.fab = document.getElementById('fab-add');
  dom.bottomNav = document.getElementById('bottom-nav');
  dom.sheetOverlay = document.getElementById('sheet-overlay');
  dom.sheetPanel = document.getElementById('sheet-panel');
  dom.sheetHandleArea = document.getElementById('sheet-handle-area');
  dom.sheetContent = document.getElementById('sheet-content');
  dom.receiptOverlay = document.getElementById('receipt-overlay');
  dom.receiptModal = document.getElementById('receipt-modal');
  dom.dialogOverlay = document.getElementById('dialog-overlay');
  dom.dialogPanel = document.getElementById('dialog-panel');
  dom.dialogTitle = document.getElementById('dialog-title');
  dom.dialogMessage = document.getElementById('dialog-message');
  dom.dialogExtra = document.getElementById('dialog-extra');
  dom.dialogActions = document.getElementById('dialog-actions');
  dom.toastRegion = document.getElementById('toast-region');
}

export async function reloadMemoryState() {
  const [categories, transactions, templates, recurringRules, receiptMetas] =
    await Promise.all([
      getAllCategories(),
      getAllTransactions(),
      getAllTemplates(),
      getAllRecurringRules(),
      getAllReceiptMetas(),
    ]);
  state.allCategories = sortCategories(categories);
  state.allTransactions = transactions;
  state.allTemplates = templates;
  state.allRecurringRules = recurringRules;
  state.receiptMetas = receiptMetas;
  syncDerivedLists();
}

export function syncDerivedLists() {
  state.dataRevision += 1;
  state.receiptMetaMap = new Map(state.receiptMetas.map((m) => [m.id, m]));
  state.categories = sortCategories(
    state.allCategories.filter((c) => !c.deletedAt)
  );
  state.trashedCategories = state.allCategories
    .filter((c) => Boolean(c.deletedAt))
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));

  state.transactions = state.allTransactions.filter((t) => !t.deletedAt);
  state.trashedTransactions = state.allTransactions
    .filter((t) => Boolean(t.deletedAt))
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));

  state.templates = sortTemplatesBase(
    state.allTemplates.filter((t) => !t.deletedAt)
  );
  state.trashedTemplates = state.allTemplates
    .filter((t) => Boolean(t.deletedAt))
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));

  state.recurringRules = [...state.allRecurringRules].sort((a, b) => {
    if (Boolean(a.enabled) !== Boolean(b.enabled)) return a.enabled ? -1 : 1;
    if (a.dayOfMonth !== b.dayOfMonth) return a.dayOfMonth - b.dayOfMonth;
    if (a.type !== b.type) return a.type === 'expense' ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

function sortTemplatesBase(list) {
  return [...list].sort((a, b) => {
    const aHas = typeof a.order === 'number' && Number.isFinite(a.order);
    const bHas = typeof b.order === 'number' && Number.isFinite(b.order);
    if (aHas && bHas && a.order !== b.order) return a.order - b.order;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function getNextTemplateTopOrder() {
  const ordered = state.templates.filter(
    (t) => typeof t.order === 'number' && Number.isFinite(t.order)
  );
  if (!ordered.length) return 1;
  return Math.min(...ordered.map((t) => t.order)) - 1;
}

/**
 * 現在のソート基準（手動／登録／金額）と昇順・降順に従って定型明細一覧を返す
 */
export function getSortedTemplates() {
  const base = state.templates;
  const sortBy = state.templateSortBy;
  const sortDir = state.templateSortDir;

  if (sortBy === 'custom') {
    return sortDir === 'desc' ? [...base].reverse() : [...base];
  }

  const baseIdx = new Map(base.map((t, i) => [t.id, i]));
  return [...base].sort((a, b) => {
    if (sortBy === 'amount') {
      const aHas = hasAmountValue(a.amount);
      const bHas = hasAmountValue(b.amount);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (!aHas && !bHas) {
        return (baseIdx.get(a.id) ?? 0) - (baseIdx.get(b.id) ?? 0);
      }
      // 明細一覧と同一ルール（降順＝支出大→支出小→収入小→収入大）
      const aVal = a.type === 'expense' ? a.amount : -a.amount;
      const bVal = b.type === 'expense' ? b.amount : -b.amount;
      const diff = sortDir === 'desc' ? bVal - aVal : aVal - bVal;
      if (diff !== 0) return diff;
      return (baseIdx.get(a.id) ?? 0) - (baseIdx.get(b.id) ?? 0);
    }
    // 登録順（date）
    const cmp =
      sortDir === 'desc'
        ? (b.createdAt || 0) - (a.createdAt || 0)
        : (a.createdAt || 0) - (b.createdAt || 0);
    if (cmp !== 0) return cmp;
    return (baseIdx.get(a.id) ?? 0) - (baseIdx.get(b.id) ?? 0);
  });
}

export function sortCategories(categories) {
  return [...categories].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja')
  );
}

export function getCategoryMap() {
  return new Map(state.categories.map((c) => [c.id, c]));
}

export function getCategoriesByType(type) {
  return state.categories
    .filter((c) => c.type === type)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja'));
}

let cachedByteSizeRevision = -1;
let cachedByteSizeValue = 0;

export function getLocalReceiptStats() {
  let bytes = 0;
  for (const meta of state.receiptMetas) {
    bytes += Number(meta.size) || 0;
  }
  return { count: state.receiptMetas.length, bytes };
}

export function getLocalDataByteSize() {
  if (cachedByteSizeRevision === state.dataRevision) {
    return cachedByteSizeValue;
  }
  try {
    const jsonText = buildBackupJson(
      state.allCategories,
      state.allTransactions,
      state.allTemplates,
      state.allRecurringRules,
      state.receiptMetas,
      state.tagSettings
    );
    const jsonBytes =
      typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(jsonText).length
        : new Blob([jsonText]).size;
    const bytes = jsonBytes + getLocalReceiptStats().bytes;
    cachedByteSizeRevision = state.dataRevision;
    cachedByteSizeValue = bytes;
    return bytes;
  } catch {
    return 0;
  }
}

export function summarizeTransactions(list) {
  let income = 0;
  let expense = 0;
  for (const tx of list) {
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;
  }
  return { income, expense, balance: income - expense };
}

/**
 * カテゴリ別集計（金額降順・同額時はカテゴリの order 昇順）
 */
export function aggregateByCategory(list, type) {
  const catMap = getCategoryMap();
  const totals = new Map();
  let totalAmount = 0;

  for (const tx of list) {
    if (tx.type !== type) continue;
    totalAmount += tx.amount;
    totals.set(tx.categoryId, (totals.get(tx.categoryId) || 0) + tx.amount);
  }

  const fallbackId = SYSTEM_CATEGORY_IDS[type];
  const items = [];
  for (const [categoryId, amount] of totals.entries()) {
    const cat = catMap.get(categoryId) || catMap.get(fallbackId);
    items.push({
      categoryId,
      name: cat ? cat.name : '未分類',
      color: cat ? cat.color : '#64748B',
      iconId: cat ? cat.iconId : 'tag',
      order: cat ? cat.order : 9999,
      amount,
      percent: formatPercent(amount, totalAmount),
    });
  }

  items.sort((a, b) => b.amount - a.amount || a.order - b.order);
  return { items, totalAmount };
}

export function getAvailableFiscalYears() {
  const today = getTodayParts();
  const years = new Set([today.fiscalYear, ...state.extraFolderYears]);
  for (const tx of state.transactions) {
    years.add(tx.fiscalYear);
  }
  return Array.from(years).sort((a, b) => b - a);
}
