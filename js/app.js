/**
 * 個人用PWA家計簿アプリ メインコントローラ
 * - ハッシュルーティング・画面遷移アニメーション
 * - 月別ページ / フォルダ / 年度まとめ / 設定 / カテゴリ管理
 * - ボトムシート（下スワイプ閉じ）・月別横スワイプ（iOSエッジ回避）
 * - 楽観的更新＋ロールバック・Service Worker安全更新・永続化リクエスト
 */

import { renderAnnualBarChart, renderDonutChart } from './charts.js';
import {
  DbUnavailableError,
  SYSTEM_CATEGORY_IDS,
  applyRecurringTransactionsBatch,
  emptyTrashAll,
  getAllCategories,
  getAllRecurringRules,
  getAllTemplates,
  getAllTransactions,
  initDatabase,
  isQuotaExceededError,
  moveCategoryToTrash,
  moveFiscalYearTransactionsToTrash,
  moveTemplateToTrash,
  moveTransactionToTrash,
  permanentlyDeleteCategory,
  purgeExpiredTrashItems,
  putCategoriesBatch,
  putCategory,
  putRecurringRule,
  putTemplate,
  putTemplatesBatch,
  putTransaction,
  removeRecurringRule,
  removeTemplate,
  removeTransaction,
  resetAllData,
  restoreAllData,
  restoreCategoryFromTrash,
  restoreTemplateFromTrash,
  restoreTransactionFromTrash,
  setCategoryFavorite,
  setOnDataMutated,
  setTransactionFlagged,
  setTransactionHistoryDeleted,
} from './db.js';
import {
  buildBackupJson,
  clearLastBackupAt,
  downloadBackupJson,
  downloadCsv,
  getLastBackupAt,
  setLastBackupAt,
  validateBackupJson,
} from './export.js';
import {
  checkRemoteGithubBackup,
  clearGithubSyncConfig,
  downloadBackupFromGithub,
  getGithubSyncConfig,
  getGithubSyncState,
  parseRepoInput,
  saveGithubSyncConfig,
  testGithubConnection,
  updateGithubSyncState,
  uploadBackupToGithub,
  validateRepoFilePath,
} from './github-sync.js';
import {
  CATEGORY_ICONS,
  ICON_GROUPS,
  ICON_MAP,
  renderCategoryIcon,
  renderUiIcon,
} from './icons.js';
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_MEMO_LENGTH,
  MAX_TRANSACTION_NAME_LENGTH,
  daysSinceIso,
  escapeHtml,
  evaluateAmountExpression,
  formatAmountInputDisplay,
  formatByteSize,
  formatCalendarCompactAmount,
  formatCurrency,
  formatDateString,
  formatDateTimeLabel,
  formatMonthDateLabel,
  formatPercent,
  formatRecurringDayLabel,
  formatTransactionDisplayTitle,
  generateId,
  getAnnualAverageMeta,
  getContrastIconColor,
  getDaysInMonth,
  getFiscalMonths,
  getFiscalYear,
  getNextYearMonth,
  getPrevYearMonth,
  getTodayParts,
  getTodayString,
  hasAmountOperator,
  hexToRgba,
  isValidHexColor,
  normalizeAmountExpression,
  normalizeAmountInput,
  normalizeHexColor,
  parseDateString,
  parseYearMonth,
  resolveRecurringDateInMonth,
  validateAmount,
  validateCategoryName,
  validateMemo,
  validateTransactionName,
} from './utils.js';

/**
 * アプリバージョン・バージョン履歴（新しいバージョンを先頭に追加）
 */
const APP_VERSION = '2.5.0';

const CHANGELOG_ENTRIES = [
  {
    version: '2.5.0',
    date: '2026-12-27',
    tag: '最新',
    title: 'カレンダー表示・明細検索・ゴミ箱自動削除などを追加',
    items: [
      '月別ページにカレンダー表示を追加（グラフとタブ切替）',
      'カレンダーの日付タップで明細表示、長押しや＋でその日に記録',
      '設定で今月画面の初期表示（カレンダー／グラフ）を選択可能に',
      '明細の名前検索（この月／全期間）を追加',
      '履歴タブに記録順の並び替えを追加',
      'カテゴリ選択で長押しするとその場で編集可能に',
      'ゴミ箱のアイテムを30日後に自動削除',
      'デフォルトカテゴリを刷新',
      '使い方ガイドを「操作方法」「バックアップ」の2タブに刷新',
    ],
  },
  {
    version: '2.4.3',
    date: '2026-12-27',
    tag: '',
    title: '入力まわりの細かな改善',
    items: [
      '金額入力欄にコンマを表示',
      '「収支差」の表記を「収支」に統一',
      '入力欄に×（全消し）ボタンを追加',
      '元に戻すトーストを3秒に短縮し、下フリックで消去可能に',
      '端末データ・バックアップ画面にデータ容量を表示',
      '記録後に画面が拡大されたままになる問題を修正',
    ],
  },
  {
    version: '2.4.2',
    date: '2026-12-26',
    tag: '',
    title: '旧機種での保存ボタンの反応を改善',
    items: [
      'iPhone XR等で保存ボタンが反応しないことがある問題を改善',
      'キーボード表示中の保存ボタンのタップ空振りを修正',
    ],
  },
  {
    version: '2.4.1',
    date: '2026-12-26',
    tag: '',
    title: 'GitHub未取得データとバージョン更新の通知を追加',
    items: [
      '起動時にGitHub上の未取得データがあればダウンロードを確認',
      '新しいバージョンがあると設定のバージョン履歴に通知マークを表示',
      '設定にアプリのURL表示・コピー・共有を追加',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-25',
    tag: '',
    title: '固定費・定型の統合、電卓、右スワイプ戻りを追加',
    items: [
      'サブ画面で右スワイプによる戻るに対応',
      '固定費と定型の管理を統合し、定型の並び替えに対応',
      '金額入力に簡易電卓を追加',
      'お気に入りカテゴリの先頭表示・絞り込みに対応',
    ],
  },
  {
    version: '2.3.1',
    date: '2026-12-24',
    tag: '',
    title: '入力時に定型へ同時追加できる機能を追加',
    items: [
      '入力・履歴・編集画面から保存と同時に定型へ追加可能に',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-12-24',
    tag: '',
    title: 'GitHub自動バックアップを追加',
    items: [
      'GitHub非公開リポジトリへ自動で上書きバックアップ',
      'オフライン中の変更はオンライン復帰時に自動送信',
      'GitHubからのワンタップ復元に対応',
    ],
  },
  {
    version: '2.2.0',
    date: '2026-12-23',
    tag: '',
    title: '画面端スワイプでの誤戻りを防止',
    items: [
      'iPhoneの画面端スワイプによる意図しない戻る／進むを抑止',
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-23',
    tag: '',
    title: 'カテゴリ管理のスワイプ操作と並び替えを追加',
    items: [
      '左スワイプでお気に入り・削除に対応（振り切りで削除）',
      '三本線の長押しドラッグで並び替えに対応',
    ],
  },
  {
    version: '2.0.1',
    date: '2026-12-23',
    tag: '',
    title: '明細に名前を付けられる機能を追加',
    items: [
      '一覧で「カテゴリ-名前」形式で表示（例：食費-くら寿司）',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-23',
    tag: '',
    title: '明細のスワイプ操作・並び替え・定型/履歴入力を追加',
    items: [
      '左スワイプでフラグ・ゴミ箱に対応（振り切りで削除）',
      '明細の並び替えとフィルターを追加',
      '収支入力に「入力」「定型」「履歴」タブを追加',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-23',
    tag: '',
    title: '左右スライドを滑らかに改良・年度まとめのスワイプ切替に対応',
    items: [
      '年度まとめ画面で左右スワイプによる年度の切り替えに対応',
      '月別・年度まとめのスワイプが指に追従し、前の画面を保持したまま滑らかにスライドするよう改良',
      '月・年度の切替ボタンやフォルダ・設定の画面遷移も、前後の画面が連続してスライドするアニメーションに変更',
    ],
  },
  {
    version: '1.4.1',
    date: '2026-12-22',
    tag: '',
    title: 'フォルダの任意年度追加・削除と更新処理を改善',
    items: [
      'フォルダ画面で任意の年度を追加・削除できるよう変更',
      '初期化確認ダイアログの「キャンセル」と「次へ」ボタンをステップごとに交互配置',
      'スマホブラウザ・PWA環境でのバージョン更新検知と手動リロード処理を改善',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-22',
    tag: '',
    title: 'ゴミ箱機能を追加',
    items: [
      '設定の「管理・データ」にゴミ箱を追加',
      '削除した明細・カテゴリをゴミ箱へ移動し、タブ別に復元・完全削除に対応',
    ],
  },
  {
    version: '1.3.1',
    date: '2026-12-22',
    tag: '',
    title: 'ガイド固定表示・履歴タブ化・設定に更新ボタンを追加',
    items: [
      '使い方ガイド上部のもくじチップをスクロール時も上部に薄く固定表示',
      'バージョン履歴をメジャーバージョン別タブ構成に変更（現在はv1のみ）',
      '設定画面の右上にアプリ再読み込み用の更新ボタンを追加',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-22',
    tag: '',
    title: '家計簿の初期化機能を追加',
    items: [
      '設定画面の最下部に家計簿の全データを初期化する機能を追加',
      '誤操作防止のため赤文字による3段階確認とランダム文字列入力（コピーボタン付き）を実装',
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-22',
    tag: '',
    title: '使い方ガイドの刷新・バージョン履歴へ改称',
    items: [
      '実画面スクリーンショットと図解を用いた使い方ガイドへ刷新',
      'ガイド内のもくじチップによるジャンプ移動に対応',
      '「更新履歴」の名称を「バージョン履歴」へ変更',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-22',
    tag: '',
    title: 'カテゴリアイコンを全100種へ拡充',
    items: [
      '70種の新規SVGアイコンを追加（全100種）',
      'アイコン選択にジャンル別フィルタと名称ラベルを追加',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-21',
    tag: '',
    title: '設定画面の整理・ガイドとバージョン履歴を追加',
    items: [
      '設定画面をメニュー形式に再構成し、バックアップ・出力を分離',
      '「使い方ガイド」および「バージョン履歴」画面を追加',
      '入力シート連続開閉時の表示競合とフッター余白を修正',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-21',
    tag: '初回リリース',
    title: '初回リリース',
    items: [
      '端末内IndexedDB保存・完全オフライン対応のPWA家計簿を実装',
      '月別収支サマリー・円グラフ・明細管理・横スワイプ切替に対応',
      '4月始まり年度フォルダおよび年度まとめ（棒グラフ・月平均）を実装',
      'カテゴリ管理（色・アイコン編集、削除時の未分類自動移行）を実装',
      'JSONバックアップ/復元・BOM付きCSV出力・SW安全更新に対応',
    ],
  },
];

/**
 * PowerPoint風カラーパレット（10色相 × 5明度バリエーション = 50色）
 */
const COLOR_PALETTE_ROWS = [
  ['#FCA5A5', '#FDBA74', '#FDE047', '#86EFAC', '#5EEAD4', '#7DD3FC', '#93C5FD', '#A5B4FC', '#D8B4FE', '#F9A8D4'],
  ['#F87171', '#FB923C', '#FACC15', '#4ADE80', '#2DD4BF', '#38BDF8', '#60A5FA', '#818CF8', '#C084FC', '#F472B6'],
  ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#14B8A6', '#0EA5E9', '#3B82F6', '#6366F1', '#A855F7', '#EC4899'],
  ['#DC2626', '#EA580C', '#CA8A04', '#16A34A', '#0D9488', '#0284C7', '#2563EB', '#4F46E5', '#9333EA', '#DB2777'],
  ['#991B1B', '#9A3412', '#854D0E', '#166534', '#115E59', '#075985', '#1E40AF', '#3730A3', '#6B21A8', '#64748B'],
];

const CUSTOM_FOLDER_YEARS_KEY = 'kakeibo_custom_folder_years';
const CAT_FAV_PIN_TOP_KEY = 'kakeibo_cat_fav_pin_top';
const CAT_FAV_ONLY_KEY = 'kakeibo_cat_fav_only';
const TEMPLATE_SORT_BY_KEY = 'kakeibo_template_sort_by';
const TEMPLATE_SORT_DIR_KEY = 'kakeibo_template_sort_dir';
const HISTORY_SORT_BY_KEY = 'kakeibo_history_sort_by';
const HISTORY_SORT_DIR_KEY = 'kakeibo_history_sort_dir';
const MONTH_DEFAULT_VIEW_KEY = 'kakeibo_month_default_view';
const LAST_SEEN_VERSION_KEY = 'kakeibo_last_seen_version';
const UNDO_TOAST_DURATION_MS = 3000;
const TRASH_RETENTION_DAYS = 30;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const CAT_PICKER_HOLD_MS = 420;
const CALENDAR_DATE_HOLD_MS = 420;

let trashPurgeInFlight = false;

function formatTrashRemainingMeta(deletedAt) {
  if (typeof deletedAt !== 'number' || !Number.isFinite(deletedAt)) {
    return { text: `${TRASH_RETENTION_DAYS}日後に自動削除`, soon: false };
  }
  const remainingMs = deletedAt + TRASH_RETENTION_MS - Date.now();
  if (remainingMs <= 0) {
    return { text: 'まもなく自動削除', soon: true };
  }
  const dayMs = 24 * 60 * 60 * 1000;
  const remainingDays = Math.ceil(remainingMs / dayMs);
  if (remainingDays <= 1) {
    return { text: '残り1日未満で自動削除', soon: true };
  }
  return {
    text: `あと${remainingDays}日で自動削除`,
    soon: remainingDays <= 3,
  };
}

async function purgeExpiredTrashIfNeeded() {
  if (trashPurgeInFlight) return 0;
  trashPurgeInFlight = true;
  try {
    const res = await purgeExpiredTrashItems(TRASH_RETENTION_MS);
    if (res.totalPurged > 0) {
      await reloadMemoryState();
      if (state.route && (state.route.view === 'trash' || state.route.view === 'settings' || state.route.view === 'backup')) {
        renderCurrentRoute('none');
      }
    }
    return res.totalPurged;
  } catch (err) {
    console.warn('[TrashAutoPurge]', err);
    return 0;
  } finally {
    trashPurgeInFlight = false;
  }
}

function getLocalDataByteSize() {
  try {
    const jsonText = buildBackupJson(
      state.allCategories,
      state.allTransactions,
      state.allTemplates,
      state.allRecurringRules
    );
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(jsonText).length;
    }
    return new Blob([jsonText]).size;
  } catch {
    return 0;
  }
}

function renderClearableInputHtml(inputId, inputHtml, hasValue) {
  return `
    <div class="input-clear-wrap">
      ${inputHtml}
      <button
        type="button"
        class="input-clear-btn"
        data-clear-input="${escapeHtml(inputId)}"
        aria-label="入力をクリア"
        ${hasValue ? '' : 'hidden'}
      >${renderUiIcon('close', 'input-clear-btn__svg')}</button>
    </div>
  `;
}

function syncInputClearButton(inputEl) {
  if (!inputEl || !inputEl.id) return;
  const escapedId =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(inputEl.id)
      : inputEl.id.replace(/["\\]/g, '\\$&');
  const btn = document.querySelector(`[data-clear-input="${escapedId}"]`);
  if (!btn) return;
  btn.hidden = Boolean(inputEl.disabled || inputEl.readOnly || !inputEl.value);
}

function focusWithoutScroll(el) {
  if (!el || typeof el.focus !== 'function') return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}

function setupInputClearButtons() {
  document.addEventListener('input', (e) => {
    if (e.target instanceof HTMLInputElement) {
      syncInputClearButton(e.target);
    }
  });

  // バツ押下時にフォーカスが外れてキーボードが閉じるのを抑止
  document.addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-clear-input], [data-amount-clear]')) {
      e.preventDefault();
    }
  });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-clear-input]');
    if (!btn) return;
    const targetId = btn.getAttribute('data-clear-input');
    const inputEl = targetId ? document.getElementById(targetId) : null;
    if (!inputEl || inputEl.disabled || inputEl.readOnly) return;
    inputEl.value = '';
    btn.hidden = true;
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    focusWithoutScroll(inputEl);
  });
}

function getLastSeenAppVersion() {
  try {
    return localStorage.getItem(LAST_SEEN_VERSION_KEY);
  } catch {
    return null;
  }
}

function markChangelogSeen() {
  try {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

function hasPendingAppUpdate() {
  return Boolean(state.waitingWorker);
}

function hasUnreadChangelog() {
  return getLastSeenAppVersion() !== APP_VERSION;
}

function hasVersionNotification() {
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

function saveStringPref(key, value) {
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

function saveBoolPref(key, value) {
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

function saveCustomFolderYears(yearSet) {
  try {
    localStorage.setItem(
      CUSTOM_FOLDER_YEARS_KEY,
      JSON.stringify(Array.from(yearSet).sort((a, b) => b - a))
    );
  } catch {
    // ストレージ制限時は無音スキップ
  }
}

const state = {
  allCategories: [],
  allTransactions: [],
  allTemplates: [],
  allRecurringRules: [],
  categories: [],
  transactions: [],
  templates: [],
  recurringRules: [],
  trashedCategories: [],
  trashedTransactions: [],
  trashedTemplates: [],
  route: null,
  prevRoute: null,
  monthDefaultView: loadStringPref(MONTH_DEFAULT_VIEW_KEY, ['calendar', 'chart'], 'calendar'),
  monthMainTab: loadStringPref(MONTH_DEFAULT_VIEW_KEY, ['calendar', 'chart'], 'calendar'),
  monthSelectedDate: null,
  monthChartType: 'expense',
  monthSelectedCategoryId: null,
  monthFilterType: 'all',
  monthFilterFlag: 'all',
  monthFilterCategoryId: 'all',
  monthSearchQuery: '',
  monthSearchScope: 'month',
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
  githubPendingRemoteUpdate: null,
  githubEditingConfig: false,
  githubTokenVisible: false,
  githubFormDraft: null,
  guideTab: 'usage',
  changelogMajorTab: null,
  swRegistration: null,
  waitingWorker: null,
  swReloading: false,
  storagePersisted: null,
  sheet: null,
  sheetCloseTimer: null,
  sheetSettleTimer: null,
  dialogResolve: null,
  dialogCloseTimer: null,
  toastTimer: null,
};

const dom = {};

function cacheDom() {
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
  dom.dialogOverlay = document.getElementById('dialog-overlay');
  dom.dialogPanel = document.getElementById('dialog-panel');
  dom.dialogTitle = document.getElementById('dialog-title');
  dom.dialogMessage = document.getElementById('dialog-message');
  dom.dialogExtra = document.getElementById('dialog-extra');
  dom.dialogActions = document.getElementById('dialog-actions');
  dom.toastRegion = document.getElementById('toast-region');
}

/* ============================================================================
 * 初期化・エラー境界・PWA永続化 / Service Worker 更新制御
 * ========================================================================== */

async function bootstrap() {
  cacheDom();
  setupGlobalErrorBoundary();
  setupStaticInteractions();
  setupInputClearButtons();
  setupBottomSheetGestures();
  setupReliableSheetSaveTap();
  setupSwipeRowGestures();
  setupCategoryDragReorder();
  setupSheetPagerGestures();
  setupPageSwipeGesture();
  setupGithubSyncLifecycle();
  registerServiceWorker();
  requestPersistentStorage();

  try {
    await initDatabase();
    await reloadMemoryState();
  } catch (err) {
    if (err instanceof DbUnavailableError) {
      renderDbUnavailableScreen(err.message);
      return;
    }
    renderDbUnavailableScreen(
      'データの読み込み中にエラーが発生しました。通常ブラウザでのアクセスや空き容量を確認してください。'
    );
    return;
  }

  // ゴミ箱へ移動後30日経過したアイテムを自動完全削除
  await purgeExpiredTrashIfNeeded();

  // 固定費・定期収支の未登録分を自動反映
  await processDueRecurringRules({ showNotification: true });

  // フォアグラウンド復帰時にも日付またぎの固定費自動登録・ゴミ箱期限切れ削除を確認
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      purgeExpiredTrashIfNeeded();
      processDueRecurringRules({ showNotification: true });
    }
  });

  renderBottomNav();

  window.addEventListener('hashchange', handleHashChange);

  // 初回ハッシュが空または不正なら今月の月別ページへ遷移
  if (!window.location.hash || !parseHashRoute(window.location.hash)) {
    const today = getTodayParts();
    navigateTo(`#/month/${today.yearMonth}`, { replace: true });
  } else {
    handleHashChange();
  }

  // 起動時に GitHub 上の未ダウンロード更新を確認し、更新がなければ未送信分を自動同期
  checkGithubRemoteUpdate({ trigger: 'launch', force: true }).then((hasRemoteUpdate) => {
    if (!hasRemoteUpdate) {
      flushPendingGithubBackupIfNeeded();
    }
  });
}

async function reloadMemoryState() {
  const [categories, transactions, templates, recurringRules] = await Promise.all([
    getAllCategories(),
    getAllTransactions(),
    getAllTemplates(),
    getAllRecurringRules(),
  ]);
  state.allCategories = sortCategories(categories);
  state.allTransactions = transactions;
  state.allTemplates = templates;
  state.allRecurringRules = recurringRules;
  syncDerivedLists();
}

function syncDerivedLists() {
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

function getNextTemplateTopOrder() {
  const ordered = state.templates.filter(
    (t) => typeof t.order === 'number' && Number.isFinite(t.order)
  );
  if (!ordered.length) return 1;
  return Math.min(...ordered.map((t) => t.order)) - 1;
}

/**
 * 現在のソート基準（手動／登録／金額）と昇順・降順に従って定型明細一覧を返す
 */
function getSortedTemplates() {
  const base = state.templates;
  const sortBy = state.templateSortBy;
  const sortDir = state.templateSortDir;

  if (sortBy === 'custom') {
    return sortDir === 'desc' ? [...base].reverse() : [...base];
  }

  const baseIdx = new Map(base.map((t, i) => [t.id, i]));
  return [...base].sort((a, b) => {
    if (sortBy === 'amount') {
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

function sortCategories(categories) {
  return [...categories].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja')
  );
}

function getCategoryMap() {
  return new Map(state.categories.map((c) => [c.id, c]));
}

function getCategoriesByType(type) {
  return state.categories
    .filter((c) => c.type === type)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja'));
}

function setupGlobalErrorBoundary() {
  window.addEventListener('error', (event) => {
    if (event.error) {
      console.error('[GlobalError]', event.error);
      showToast('予期しないエラーが発生しました。操作をやり直してください。', 'error');
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    console.error('[UnhandledRejection]', event.reason);
    if (isQuotaExceededError(event.reason)) {
      showQuotaErrorToast();
    } else {
      showToast('処理中にエラーが発生しました。', 'error');
    }
  });
}

function showQuotaErrorToast() {
  showToast(
    '端末の保存容量が不足しています。設定からJSONバックアップを保存し空き容量を確保してください。',
    'error',
    5500
  );
}

async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const persisted = await navigator.storage.persist();
      state.storagePersisted = persisted;
    }
  } catch {
    // 非対応環境では無音スキップ
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  const watchInstallingWorker = (worker) => {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (
        worker.state === 'installed' &&
        navigator.serviceWorker.controller
      ) {
        showUpdateBanner(worker);
      }
    });
  };

  const initRegistration = async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', {
        scope: './',
        updateViaCache: 'none',
      });
      state.swRegistration = reg;

      if (reg.waiting && navigator.serviceWorker.controller) {
        showUpdateBanner(reg.waiting);
      }
      if (reg.installing) {
        watchInstallingWorker(reg.installing);
      }

      reg.addEventListener('updatefound', () => {
        watchInstallingWorker(reg.installing);
      });

      // 起動直後に最新バージョンの有無をネットワーク確認
      reg.update().catch(() => {});

      // ホーム画面PWAのフォアグラウンド復帰時にも自動チェック
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          reg.update().catch(() => {});
        }
      });
    } catch (err) {
      console.warn('Service Worker registration skipped:', err);
    }
  };

  // キャッシュ起動で既に load 完了済みでも確実に登録・更新監視を開始する
  if (document.readyState === 'complete') {
    initRegistration();
  } else {
    window.addEventListener('load', initRegistration, { once: true });
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (state.swReloading) return;
    state.swReloading = true;
    window.location.reload();
  });
}

function applyWaitingAppUpdate() {
  if (!state.waitingWorker) return false;
  state.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  if (dom.updateApplyBtn) {
    dom.updateApplyBtn.disabled = true;
    dom.updateApplyBtn.textContent = '更新中...';
  }
  return true;
}

function showUpdateBanner(worker) {
  state.waitingWorker = worker;
  dom.updateBanner.hidden = false;
  renderBottomNav();
  if (state.route?.view === 'settings' || state.route?.view === 'changelog') {
    renderCurrentRoute('none');
  }
}

function setupStaticInteractions() {
  dom.updateApplyBtn.addEventListener('click', () => {
    applyWaitingAppUpdate();
  });

  dom.updateDismissBtn.addEventListener('click', () => {
    dom.updateBanner.hidden = true;
  });

  dom.fab.innerHTML = renderUiIcon('plus', 'fab__icon');
  dom.fab.addEventListener('click', () => {
    openTransactionSheet(null);
  });

  // ボトムナビゲーションの遷移も履歴を積まずに replaceState で切り替える（iPhone端スワイプ戻り抑止）
  dom.bottomNav.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#/"]');
    if (!link) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigateTo(link.getAttribute('href'));
  });

  // ボトムシート背景タップで閉じる
  dom.sheetOverlay.addEventListener('click', (e) => {
    if (e.target === dom.sheetOverlay) {
      closeBottomSheet();
    }
  });

  // Escapeキーでモーダル/シートを閉じる
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!dom.dialogOverlay.hidden) {
        resolveDialog(false);
      } else if (!dom.sheetOverlay.hidden) {
        closeBottomSheet();
      }
    }
  });
}

function renderDbUnavailableScreen(message) {
  dom.header.innerHTML = `<div class="header-bar"><h1 class="header-title">家計簿</h1></div>`;
  dom.fab.hidden = true;
  dom.bottomNav.hidden = true;
  dom.main.innerHTML = `
    <section class="error-screen">
      <div class="error-screen__icon">${renderUiIcon('alert', 'error-screen__svg')}</div>
      <h2 class="error-screen__title">データを保存できません</h2>
      <p class="error-screen__text">${escapeHtml(message)}</p>
      <ul class="error-screen__tips">
        <li>プライベートブラウジング / シークレットモードを解除して通常のタブで開いてください。</li>
        <li>ブラウザのサイトデータ・ストレージ許可が有効になっているか確認してください。</li>
        <li>端末のストレージ空き容量が十分にあるか確認してください。</li>
      </ul>
      <button type="button" class="btn btn--primary" id="db-retry-btn">再読み込み</button>
    </section>
  `;
  const retryBtn = document.getElementById('db-retry-btn');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => window.location.reload());
  }
}

/* ============================================================================
 * ルーティング & 画面遷移アニメーション
 * ========================================================================== */

function parseHashRoute(hashStr) {
  const clean = String(hashStr || '').replace(/^#/, '');

  const monthMatch = /^\/month\/(\d{4}-\d{2})$/.exec(clean);
  if (monthMatch) {
    const parsed = parseYearMonth(monthMatch[1]);
    if (parsed) {
      return {
        view: 'month',
        year: parsed.year,
        month: parsed.month,
        yearMonth: monthMatch[1],
        fiscalYear: getFiscalYear(parsed.year, parsed.month),
      };
    }
  }

  if (clean === '/folders' || clean === '/folders/') {
    return { view: 'folders' };
  }

  const folderYearMatch = /^\/folders\/(\d{4})$/.exec(clean);
  if (folderYearMatch) {
    const fy = Number(folderYearMatch[1]);
    if (fy >= 1900 && fy <= 2199) {
      return { view: 'folderYear', fiscalYear: fy };
    }
  }

  const annualMatch = /^\/annual\/(\d{4})$/.exec(clean);
  if (annualMatch) {
    const fy = Number(annualMatch[1]);
    if (fy >= 1900 && fy <= 2199) {
      return { view: 'annual', fiscalYear: fy };
    }
  }

  if (clean === '/settings' || clean === '/settings/') {
    return { view: 'settings' };
  }

  if (clean === '/settings/categories' || clean === '/settings/categories/') {
    return { view: 'categories' };
  }

  if (clean === '/settings/recurring' || clean === '/settings/recurring/') {
    return { view: 'recurring' };
  }

  if (clean === '/settings/backup' || clean === '/settings/backup/') {
    return { view: 'backup' };
  }

  if (clean === '/settings/guide' || clean === '/settings/guide/') {
    return { view: 'guide' };
  }

  if (clean === '/settings/changelog' || clean === '/settings/changelog/') {
    return { view: 'changelog' };
  }

  if (clean === '/settings/trash' || clean === '/settings/trash/') {
    return { view: 'trash' };
  }

  return null;
}

function navigateTo(hash, { replace = true } = {}) {
  if (window.location.hash === hash) {
    renderCurrentRoute('none');
    return;
  }
  if (replace) {
    const url = `${window.location.pathname}${window.location.search}${hash}`;
    window.history.replaceState(null, '', url);
    handleHashChange();
  } else {
    window.location.hash = hash;
  }
}

function getTransitionKind(prev, next) {
  if (!prev || !next) return 'fade';
  if (prev.view === 'month' && next.view === 'month') {
    if (prev.yearMonth === next.yearMonth) return 'none';
    return next.yearMonth > prev.yearMonth ? 'slide-next' : 'slide-prev';
  }
  if (prev.view === 'folders' && next.view === 'folderYear') return 'slide-forward';
  if (prev.view === 'folderYear' && next.view === 'folders') return 'slide-back';
  if (prev.view === 'folderYear' && next.view === 'month') return 'slide-forward';
  const settingsSubViews = new Set([
    'categories',
    'recurring',
    'backup',
    'trash',
    'guide',
    'changelog',
  ]);
  if (prev.view === 'settings' && settingsSubViews.has(next.view)) {
    return 'slide-forward';
  }
  if (settingsSubViews.has(prev.view) && next.view === 'settings') {
    return 'slide-back';
  }
  if (prev.view === 'annual' && next.view === 'annual') {
    if (prev.fiscalYear === next.fiscalYear) return 'none';
    return next.fiscalYear > prev.fiscalYear ? 'slide-next' : 'slide-prev';
  }
  return 'fade';
}

function handleHashChange() {
  const parsed = parseHashRoute(window.location.hash);
  if (!parsed) {
    consumePendingSwipe(null);
    const today = getTodayParts();
    navigateTo(`#/month/${today.yearMonth}`, { replace: true });
    return;
  }

  const pendingSwipe = consumePendingSwipe(window.location.hash);
  if (!pendingSwipe) {
    finishActiveTransition();
    if (swipeGesture.mode === 'dragging') abortSwipeDrag();
  }

  const prev = state.route;
  closeOpenSwipeRow({ immediate: true });
  abortCategoryReorder();
  let transition = pendingSwipe ? 'swipe' : getTransitionKind(prev, parsed);
  if (SLIDE_KINDS.has(transition) && !canAnimatePageSlides()) transition = 'fade';
  // 旧画面は描画前に保持（スクロール位置そのままの見た目）
  const oldSnapshot = SLIDE_KINDS.has(transition) ? captureCurrentPageSnapshot() : null;

  state.prevRoute = prev;
  state.route = parsed;

  // 画面切替時にグラフの一時選択をクリア
  if (!prev || prev.view !== parsed.view) {
    state.githubEditingConfig = false;
    state.githubTokenVisible = false;
    state.githubFormDraft = null;
  }
  if (!prev || prev.view !== parsed.view || prev.yearMonth !== parsed.yearMonth) {
    state.monthSelectedCategoryId = null;
    state.monthSelectedDate = null;
  }
  if (!prev || prev.view !== parsed.view || prev.fiscalYear !== parsed.fiscalYear) {
    state.annualSelectedMonth = null;
    state.annualSelectedCategoryId = null;
  }
  if (parsed.view === 'annual') {
    state.lastViewedAnnualFY = parsed.fiscalYear;
  }
  if (parsed.view === 'folderYear') {
    if (!state.extraFolderYears.has(parsed.fiscalYear)) {
      state.extraFolderYears.add(parsed.fiscalYear);
      saveCustomFolderYears(state.extraFolderYears);
    }
  }

  // 開いているシートがあれば閉じる
  if (!dom.sheetOverlay.hidden) {
    closeBottomSheet({ immediate: true });
  }

  renderCurrentRoute(transition);
  dom.main.scrollTop = 0;
  window.scrollTo(0, 0);

  if (pendingSwipe) completeSwipeTransition(pendingSwipe);
  else if (oldSnapshot) playPageSlide(transition, oldSnapshot);
}

function renderRouteContent(route) {
  switch (route.view) {
    case 'month':
      renderMonthView(route);
      break;
    case 'folders':
      renderFoldersView();
      break;
    case 'folderYear':
      renderFolderYearView(route.fiscalYear);
      break;
    case 'annual':
      renderAnnualView(route.fiscalYear);
      break;
    case 'settings':
      renderSettingsView();
      break;
    case 'categories':
      renderCategoriesView();
      break;
    case 'recurring':
      renderRecurringView();
      break;
    case 'backup':
      renderBackupView();
      break;
    case 'guide':
      renderGuideView();
      break;
    case 'changelog':
      renderChangelogView();
      break;
    case 'trash':
      renderTrashView();
      break;
  }
}

function renderCurrentRoute(transition = 'none') {
  if (!state.route) return;

  renderBottomNav();
  dom.fab.hidden = state.route.view !== 'month';
  document.body.classList.toggle('is-swipe-view', isSwipeableView());
  renderRouteContent(state.route);
  applyViewTransition(transition);
}

// 左右スライドはスナップショットレイヤーで行うため、ここではタブ切替のフェードのみ扱う
function applyViewTransition(transition) {
  dom.main.classList.remove('anim-fade');
  if (transition !== 'fade') return;
  void dom.main.offsetWidth;
  dom.main.classList.add('anim-fade');
}

/* ============================================================================
 * ボトムナビゲーション
 * ========================================================================== */

function renderBottomNav() {
  const today = getTodayParts();
  const activeView = state.route?.view || 'month';

  const tabs = [
    {
      id: 'month',
      label: '今月',
      icon: 'calendar',
      hash: `#/month/${today.yearMonth}`,
      active: activeView === 'month',
    },
    {
      id: 'folders',
      label: 'フォルダ',
      icon: 'folder',
      hash: '#/folders',
      active: activeView === 'folders' || activeView === 'folderYear',
    },
    {
      id: 'annual',
      label: '年度まとめ',
      icon: 'barChart',
      hash: `#/annual/${state.lastViewedAnnualFY || today.fiscalYear}`,
      active: activeView === 'annual',
    },
    {
      id: 'settings',
      label: '設定',
      icon: 'settings',
      hash: '#/settings',
      active:
        activeView === 'settings' ||
        activeView === 'categories' ||
        activeView === 'recurring' ||
        activeView === 'backup' ||
        activeView === 'trash' ||
        activeView === 'guide' ||
        activeView === 'changelog',
    },
  ];

  const hasSettingsDot =
    hasVersionNotification() || Boolean(state.githubPendingRemoteUpdate);

  dom.bottomNav.innerHTML = tabs
    .map(
      (tab) => `
      <a
        href="${tab.hash}"
        class="bottom-nav__item ${tab.active ? 'is-active' : ''}"
        aria-current="${tab.active ? 'page' : 'false'}"
        data-tab-id="${tab.id}"
      >
        <span class="bottom-nav__icon">
          ${renderUiIcon(tab.icon, 'bottom-nav__svg')}
          ${
            tab.id === 'settings' && hasSettingsDot
              ? '<span class="bottom-nav__dot" aria-label="通知あり"></span>'
              : ''
          }
        </span>
        <span class="bottom-nav__label">${tab.label}</span>
      </a>
    `
    )
    .join('');
}

/* ============================================================================
 * 集計ヘルパー
 * ========================================================================== */

function summarizeTransactions(list) {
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
function aggregateByCategory(list, type) {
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

/* ============================================================================
 * 1. 月別ページ（メイン画面）
 * ========================================================================== */

function renderMonthView(route) {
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

  // フィルター状態の整合性補正（存在しないカテゴリや種別不整合をリセット）
  if (state.monthFilterCategoryId !== 'all') {
    const selectedFilterCat = catMap.get(state.monthFilterCategoryId);
    if (
      !selectedFilterCat ||
      (state.monthFilterType !== 'all' &&
        selectedFilterCat.type !== state.monthFilterType)
    ) {
      state.monthFilterCategoryId = 'all';
    }
  }

  // カテゴリフィルター選択肢（種別フィルターに応じて絞り込み・お気に入りを★付き優先表示）
  const filterCatOptionsHtml = (() => {
    const opts = ['<option value="all">全カテゴリ</option>'];
    const orderFilterCats = (cats) =>
      state.favCatPinTop
        ? [...cats.filter((c) => c.favorite), ...cats.filter((c) => !c.favorite)]
        : cats;
    const expCats = orderFilterCats(getCategoriesByType('expense'));
    const incCats = orderFilterCats(getCategoriesByType('income'));
    const renderOpt = (c) =>
      `<option value="${escapeHtml(c.id)}" ${state.monthFilterCategoryId === c.id ? 'selected' : ''}>${c.favorite ? '★ ' : ''}${escapeHtml(c.name)}</option>`;
    if (state.monthFilterType === 'expense') {
      opts.push(...expCats.map(renderOpt));
    } else if (state.monthFilterType === 'income') {
      opts.push(...incCats.map(renderOpt));
    } else {
      if (expCats.length) {
        opts.push(`<optgroup label="支出">${expCats.map(renderOpt).join('')}</optgroup>`);
      }
      if (incCats.length) {
        opts.push(`<optgroup label="収入">${incCats.map(renderOpt).join('')}</optgroup>`);
      }
    }
    return opts.join('');
  })();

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

  const renderMonthTxSwipeRow = (tx, { showDateSub = false, showFullDate = false } = {}) => {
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
    const subParts = [];
    if (showFullDate) subParts.push(tx.date.replace(/-/g, '/'));
    else if (showDateSub) subParts.push(formatMonthDateLabel(tx.date));
    if (tx.memo) subParts.push(tx.memo);
    const subLine = subParts.join('・');

    return `
      <div
        class="swipe-row"
        data-swipe-scope="tx"
        data-swipe-id="${escapeHtml(tx.id)}"
      >
        <div class="swipe-row__actions" aria-hidden="true">
          <button
            type="button"
            class="swipe-row__btn swipe-row__btn--flag"
            data-swipe-action="secondary"
            aria-label="${isFlagged ? 'フラグを解除' : 'フラグを付ける'}"
          >
            ${renderUiIcon(isFlagged ? 'flagFilled' : 'flag', 'swipe-row__icon')}
            <span class="swipe-row__label">${isFlagged ? '解除' : 'フラグ'}</span>
          </button>
          <button
            type="button"
            class="swipe-row__btn swipe-row__btn--trash"
            data-swipe-action="primary"
            aria-label="ゴミ箱へ移動"
          >
            ${renderUiIcon('trash', 'swipe-row__icon')}
            <span class="swipe-row__label">ゴミ箱</span>
          </button>
        </div>
        <div class="swipe-row__content">
          <button
            type="button"
            class="tx-row"
            data-tx-id="${escapeHtml(tx.id)}"
          >
            <span
              class="cat-badge"
              style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
            >
              ${renderCategoryIcon(iconId, 'cat-badge__svg')}
            </span>
            <span class="tx-row__body">
              <span class="tx-row__title-row">
                <span class="tx-row__cat">${escapeHtml(displayTitle)}</span>
                ${
                  isFlagged
                    ? `<span class="tx-flag-badge" aria-label="フラグ付き">${renderUiIcon('flagFilled', 'tx-flag-badge__svg')}</span>`
                    : ''
                }
              </span>
              ${
                subLine
                  ? `<span class="tx-row__memo">${escapeHtml(subLine)}</span>`
                  : ''
              }
            </span>
            <span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tx.amount)}</span>
          </button>
        </div>
      </div>
    `;
  };

  // 選択日の整合性確認（別月の日付が残っていればクリア）
  if (state.monthSelectedDate && !state.monthSelectedDate.startsWith(yearMonth)) {
    state.monthSelectedDate = null;
  }

  const activeMonthTab = state.monthMainTab === 'chart' ? 'chart' : 'calendar';

  // カレンダー用：日別集計マップ（収入・支出・件数・フラグ有無）
  const daySummaryMap = new Map();
  for (const tx of monthTxs) {
    let entry = daySummaryMap.get(tx.date);
    if (!entry) {
      entry = { income: 0, expense: 0, count: 0, hasFlag: false };
      daySummaryMap.set(tx.date, entry);
    }
    if (tx.type === 'income') entry.income += tx.amount;
    else entry.expense += tx.amount;
    entry.count += 1;
    if (tx.flagged) entry.hasFlag = true;
  }

  const buildCalendarCardHtml = () => {
    const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
    const firstDow = new Date(year, month - 1, 1).getDay();
    const daysInMonth = getDaysInMonth(year, month);
    const trailingEmpty = (7 - ((firstDow + daysInMonth) % 7)) % 7;

    const cells = [];
    for (let i = 0; i < firstDow; i += 1) {
      cells.push('<span class="cal-cell cal-cell--empty" aria-hidden="true"></span>');
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = formatDateString(year, month, day);
      const dow = (firstDow + day - 1) % 7;
      const ds = daySummaryMap.get(dateStr);
      const isTodayCell = dateStr === today.dateStr;
      const isSelectedCell = state.monthSelectedDate === dateStr;
      const dowClass = dow === 0 ? 'is-sun' : dow === 6 ? 'is-sat' : '';
      const incText = ds && ds.income > 0 ? formatCalendarCompactAmount(ds.income) : '';
      const expText = ds && ds.expense > 0 ? formatCalendarCompactAmount(ds.expense) : '';
      const ariaParts = [`${month}月${day}日`];
      if (ds && ds.income > 0) ariaParts.push(`収入${formatCurrency(ds.income)}`);
      if (ds && ds.expense > 0) ariaParts.push(`支出${formatCurrency(ds.expense)}`);
      if (!ds) ariaParts.push('記録なし');

      cells.push(`
        <button
          type="button"
          class="cal-cell ${dowClass} ${isTodayCell ? 'is-today' : ''} ${isSelectedCell ? 'is-selected' : ''} ${ds ? 'has-records' : ''}"
          data-cal-date="${escapeHtml(dateStr)}"
          aria-pressed="${isSelectedCell}"
          aria-label="${escapeHtml(ariaParts.join(' '))}"
        >
          <span class="cal-cell__day tabular-nums">${day}</span>
          ${ds?.hasFlag ? '<span class="cal-cell__flag-dot" aria-hidden="true"></span>' : ''}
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

  const sortBy = state.monthSortBy;
  const sortDir = state.monthSortDir;

  const computeMonthTxListParts = () => {
    const isAllScope = state.monthSearchScope === 'all';
    const activeCalDate =
      activeMonthTab === 'calendar' && !isAllScope ? state.monthSelectedDate : null;
    const sourceTxs = isAllScope ? state.transactions : monthTxs;
    const rawQuery = (state.monthSearchQuery || '').trim();
    const searchTerms = rawQuery
      ? rawQuery.toLowerCase().split(/[\s\u3000]+/).filter(Boolean)
      : [];

    const filteredTxs = sourceTxs.filter((tx) => {
      if (activeCalDate && tx.date !== activeCalDate) {
        return false;
      }
      if (state.monthFilterType !== 'all' && tx.type !== state.monthFilterType) {
        return false;
      }
      if (state.monthFilterFlag === 'flagged' && !tx.flagged) {
        return false;
      }
      if (state.monthFilterFlag === 'unflagged' && tx.flagged) {
        return false;
      }
      if (
        state.monthFilterCategoryId !== 'all' &&
        tx.categoryId !== state.monthFilterCategoryId
      ) {
        return false;
      }
      if (!matchesSearch(tx, searchTerms)) {
        return false;
      }
      return true;
    });

    const sortedTxs = [...filteredTxs].sort((a, b) => {
      if (sortBy === 'amount') {
        const aVal = a.type === 'expense' ? a.amount : -a.amount;
        const bVal = b.type === 'expense' ? b.amount : -b.amount;
        const diff = sortDir === 'desc' ? bVal - aVal : aVal - bVal;
        if (diff !== 0) return diff;
        const dateTie =
          sortDir === 'desc'
            ? b.date.localeCompare(a.date)
            : a.date.localeCompare(b.date);
        if (dateTie !== 0) return dateTie;
        return sortDir === 'desc'
          ? b.createdAt - a.createdAt
          : a.createdAt - b.createdAt;
      }
      const dateCmp =
        sortDir === 'desc'
          ? b.date.localeCompare(a.date)
          : a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return sortDir === 'desc'
        ? b.createdAt - a.createdAt
        : a.createdAt - b.createdAt;
    });

    const hasOtherFilter =
      state.monthFilterType !== 'all' ||
      state.monthFilterFlag !== 'all' ||
      state.monthFilterCategoryId !== 'all' ||
      searchTerms.length > 0 ||
      isAllScope;

    const hasActiveFilter = hasOtherFilter || Boolean(activeCalDate);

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
    } else if (sortBy === 'amount' || activeCalDate) {
      txListHtml = `
        <div class="card card--list">
          ${sortedTxs
            .map((tx) =>
              renderMonthTxSwipeRow(tx, {
                showDateSub: !isAllScope && !activeCalDate,
                showFullDate: isAllScope,
              })
            )
            .join('')}
        </div>
      `;
    } else {
      const groupedDays = [];
      let currentGroup = null;
      for (const tx of sortedTxs) {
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
          return `
            <div class="tx-day-group">
              <h3 class="tx-day-header">${escapeHtml(dayLabel)}</h3>
              <div class="card card--list">
                ${group.items.map((tx) => renderMonthTxSwipeRow(tx)).join('')}
              </div>
            </div>
          `;
        })
        .join('');
    }

    const filteredSummary = hasActiveFilter ? summarizeTransactions(sortedTxs) : null;
    const summaryBarHtml =
      hasActiveFilter && filteredSummary && sortedTxs.length > 0 && !activeCalDate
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

    const countText = activeCalDate
      ? `${sortedTxs.length}件`
      : hasActiveFilter
        ? `${sortedTxs.length} / ${sourceTxs.length}件`
        : `${sourceTxs.length}件`;

    const headingText = activeCalDate
      ? `${formatMonthDateLabel(activeCalDate)}の明細`
      : '明細一覧';

    return {
      hasActiveFilter,
      countText,
      headingText,
      bodyHtml: `${summaryBarHtml}${txListHtml}`,
    };
  };

  const initialParts = computeMonthTxListParts();

  const sortDirLabel =
    sortBy === 'date'
      ? sortDir === 'desc'
        ? '日付：新しい順（降順）'
        : '日付：古い順（昇順）'
      : sortDir === 'desc'
        ? '金額：支出から順（降順）'
        : '金額：収入から順（昇順）';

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

        <div class="tx-filter-bar" aria-label="明細フィルター">
          <label class="tx-filter-pill ${state.monthFilterType !== 'all' ? 'is-active' : ''}">
            <span class="sr-only">収入・支出フィルター</span>
            <select id="tx-filter-type" class="tx-filter-pill__select" aria-label="収入・支出フィルター">
              <option value="all" ${state.monthFilterType === 'all' ? 'selected' : ''}>収支: すべて</option>
              <option value="expense" ${state.monthFilterType === 'expense' ? 'selected' : ''}>支出のみ</option>
              <option value="income" ${state.monthFilterType === 'income' ? 'selected' : ''}>収入のみ</option>
            </select>
          </label>

          <label class="tx-filter-pill tx-filter-pill--flag ${state.monthFilterFlag !== 'all' ? 'is-active' : ''}">
            <span class="tx-filter-pill__icon" aria-hidden="true">
              ${renderUiIcon(state.monthFilterFlag === 'flagged' ? 'flagFilled' : 'flag', 'tx-filter-pill__svg')}
            </span>
            <select id="tx-filter-flag" class="tx-filter-pill__select" aria-label="フラグフィルター">
              <option value="all" ${state.monthFilterFlag === 'all' ? 'selected' : ''}>フラグ: すべて</option>
              <option value="flagged" ${state.monthFilterFlag === 'flagged' ? 'selected' : ''}>フラグあり</option>
              <option value="unflagged" ${state.monthFilterFlag === 'unflagged' ? 'selected' : ''}>フラグなし</option>
            </select>
          </label>

          <label class="tx-filter-pill tx-filter-pill--cat ${state.monthFilterCategoryId !== 'all' ? 'is-active' : ''}">
            <span class="sr-only">カテゴリフィルター</span>
            <select id="tx-filter-category" class="tx-filter-pill__select" aria-label="カテゴリフィルター">
              ${filterCatOptionsHtml}
            </select>
          </label>

          <button
            type="button"
            class="tx-filter-reset-btn"
            id="tx-filter-reset-btn"
            ${initialParts.hasActiveFilter ? '' : 'hidden'}
          >解除</button>
        </div>

        <div id="month-tx-list-slot" class="tx-list-slot">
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

  // 円グラフ描画（グラフタブ表示時のみ）
  const donutSlot = document.getElementById('month-donut-slot');
  const syncMonthDonut = () => {
    if (!donutSlot) return;
    renderDonutChart(donutSlot, {
      items: agg.items,
      totalAmount: agg.totalAmount,
      type: chartType,
      selectedCategoryId: state.monthSelectedCategoryId,
      onSelect: (catId) => {
        state.monthSelectedCategoryId = catId;
        syncMonthDonut();
      },
    });
    dom.main.querySelectorAll('[data-breakdown-cat]').forEach((el) => {
      el.classList.toggle(
        'is-selected',
        el.getAttribute('data-breakdown-cat') === state.monthSelectedCategoryId
      );
    });
  };
  if (donutSlot) {
    syncMonthDonut();
  }

  const resetMonthFilters = () => {
    state.monthFilterType = 'all';
    state.monthFilterFlag = 'all';
    state.monthFilterCategoryId = 'all';
    state.monthSearchQuery = '';
    state.monthSearchScope = 'month';
    state.monthSelectedDate = null;
    renderMonthView(route);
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

  const bindMonthTxListInteractions = (slotEl) => {
    const emptyAddSelectedBtn = slotEl.querySelector('#empty-add-selected-date-btn');
    if (emptyAddSelectedBtn) {
      emptyAddSelectedBtn.addEventListener('click', () => openTransactionSheet(null));
    }
    const emptyResetBtn = slotEl.querySelector('#empty-reset-filter-btn');
    if (emptyResetBtn) emptyResetBtn.addEventListener('click', resetMonthFilters);
    const emptySearchAllBtn = slotEl.querySelector('#empty-search-all-btn');
    if (emptySearchAllBtn) {
      emptySearchAllBtn.addEventListener('click', () => {
        state.monthSearchScope = 'all';
        state.monthSelectedDate = null;
        renderMonthView(route);
      });
    }
    slotEl.querySelectorAll('[data-tx-id]').forEach((row) => {
      row.addEventListener('click', () => {
        const id = row.getAttribute('data-tx-id');
        const target = state.transactions.find((t) => t.id === id);
        if (target) openTransactionSheet(target);
      });
    });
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
    const slotEl = document.getElementById('month-tx-list-slot');
    if (slotEl) {
      slotEl.innerHTML = parts.bodyHtml;
      bindMonthTxListInteractions(slotEl);
    }
  };

  if (activeMonthTab === 'calendar') {
    syncCalendarSelectedUi();
    dom.main.querySelectorAll('[data-cal-date]').forEach((cell) => {
      let holdTimer = null;
      let holdStartX = 0;
      let holdStartY = 0;
      let holdTriggered = false;
      let lastTouchAt = 0;

      // 長押しでシートを開いた後、指／マウスを離した瞬間のゴーストクリックを 1 回だけ抑止
      const armPostHoldClickGuard = () => {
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

        const onRelease = (ev) => {
          holdTriggered = false;
          window.removeEventListener('touchend', onRelease, true);
          window.removeEventListener('touchcancel', onRelease, true);
          window.removeEventListener('mouseup', onRelease, true);
          armClickBlock(ev.type !== 'mouseup');
        };
        window.addEventListener('touchend', onRelease, true);
        window.addEventListener('touchcancel', onRelease, true);
        window.addEventListener('mouseup', onRelease, true);
      };

      const clearHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        cell.classList.remove('is-holding');
      };

      const startHold = (x, y) => {
        clearHold();
        holdTriggered = false;
        holdStartX = x;
        holdStartY = y;
        cell.classList.add('is-holding');
        holdTimer = window.setTimeout(() => {
          holdTimer = null;
          cell.classList.remove('is-holding');
          if (
            !cell.isConnected ||
            state.route?.view !== 'month' ||
            !dom.sheetOverlay.hidden ||
            swipeGesture.mode === 'dragging'
          ) {
            return;
          }
          const targetDate = cell.getAttribute('data-cal-date');
          if (!targetDate) return;
          holdTriggered = true;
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
            dom.main.querySelectorAll('[data-search-scope]').forEach((el) => {
              const active = el.getAttribute('data-search-scope') === 'month';
              el.classList.toggle('is-active', active);
              el.setAttribute('aria-selected', String(active));
            });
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

      cell.addEventListener(
        'touchstart',
        (e) => {
          lastTouchAt = Date.now();
          if (e.touches.length !== 1) {
            clearHold();
            return;
          }
          startHold(e.touches[0].clientX, e.touches[0].clientY);
        },
        { passive: true }
      );
      cell.addEventListener(
        'touchmove',
        (e) => {
          if (!holdTimer || e.touches.length !== 1) return;
          checkMove(e.touches[0].clientX, e.touches[0].clientY);
        },
        { passive: true }
      );
      cell.addEventListener('touchend', clearHold, { passive: true });
      cell.addEventListener('touchcancel', clearHold, { passive: true });

      cell.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || Date.now() - lastTouchAt < 600) return;
        startHold(e.clientX, e.clientY);
      });
      cell.addEventListener('mousemove', (e) => checkMove(e.clientX, e.clientY));
      cell.addEventListener('mouseup', clearHold);
      cell.addEventListener('mouseleave', clearHold);
      cell.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });

      cell.addEventListener('click', (e) => {
        if (holdTriggered) {
          holdTriggered = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const clickedDate = cell.getAttribute('data-cal-date');
        state.monthSelectedDate =
          state.monthSelectedDate === clickedDate ? null : clickedDate;
        if (state.monthSelectedDate && state.monthSearchScope === 'all') {
          state.monthSearchScope = 'month';
          dom.main.querySelectorAll('[data-search-scope]').forEach((el) => {
            const active = el.getAttribute('data-search-scope') === 'month';
            el.classList.toggle('is-active', active);
            el.setAttribute('aria-selected', String(active));
          });
        }
        syncCalendarSelectedUi();
        updateMonthTxListSection();
      });
    });
  }

  const listSlotEl = document.getElementById('month-tx-list-slot');
  if (listSlotEl) bindMonthTxListInteractions(listSlotEl);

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

  // カテゴリ集計リストタップで円グラフと連動ハイライト
  dom.main.querySelectorAll('[data-breakdown-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.getAttribute('data-breakdown-cat');
      state.monthSelectedCategoryId =
        state.monthSelectedCategoryId === catId ? null : catId;
      syncMonthDonut();
    });
  });

  // 明細並び替え基準切替
  dom.main.querySelectorAll('[data-tx-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSort = btn.getAttribute('data-tx-sort');
      if (nextSort !== state.monthSortBy) {
        state.monthSortBy = nextSort;
        state.monthSortDir = 'desc';
        renderMonthView(route);
      }
    });
  });

  // 明細昇順・降順トグル
  document.getElementById('month-sort-dir-btn').addEventListener('click', () => {
    state.monthSortDir = state.monthSortDir === 'desc' ? 'asc' : 'desc';
    renderMonthView(route);
  });

  // 名前検索（入力中は明細リストのみ部分更新し、キーボード・フォーカスを維持）
  const searchInputEl = document.getElementById('tx-search-input');
  if (searchInputEl) {
    searchInputEl.addEventListener('input', () => {
      state.monthSearchQuery = searchInputEl.value;
      updateMonthTxListSection();
    });
  }

  // 検索範囲切替（この月 / 全期間）
  dom.main.querySelectorAll('[data-search-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextScope = btn.getAttribute('data-search-scope');
      if (nextScope === state.monthSearchScope) return;
      state.monthSearchScope = nextScope;
      if (nextScope === 'all' && state.monthSelectedDate) {
        state.monthSelectedDate = null;
        syncCalendarSelectedUi();
      }
      dom.main.querySelectorAll('[data-search-scope]').forEach((el) => {
        const active = el.getAttribute('data-search-scope') === nextScope;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', String(active));
      });
      updateMonthTxListSection();
    });
  });

  // フィルター操作
  document.getElementById('tx-filter-type').addEventListener('change', (e) => {
    state.monthFilterType = e.target.value;
    if (state.monthFilterCategoryId !== 'all') {
      const c = getCategoryMap().get(state.monthFilterCategoryId);
      if (!c || (state.monthFilterType !== 'all' && c.type !== state.monthFilterType)) {
        state.monthFilterCategoryId = 'all';
      }
    }
    renderMonthView(route);
  });

  document.getElementById('tx-filter-flag').addEventListener('change', (e) => {
    state.monthFilterFlag = e.target.value;
    renderMonthView(route);
  });

  document.getElementById('tx-filter-category').addEventListener('change', (e) => {
    state.monthFilterCategoryId = e.target.value;
    renderMonthView(route);
  });

  const resetFilterBtn = document.getElementById('tx-filter-reset-btn');
  if (resetFilterBtn) resetFilterBtn.addEventListener('click', resetMonthFilters);
}

/* ============================================================================
 * iOSメール風 個別行左スワイプ（フラグ／定型登録／編集 ＋ 右端ゴミ箱＆引き切り削除）
 * ========================================================================== */

const SWIPE_ROW_ACTION_W = 76;
const SWIPE_ROW_REVEAL_W = SWIPE_ROW_ACTION_W * 2;
const SWIPE_ROW_LOCK_PX = 8;

const swipeRowState = {
  openRow: null,
  active: null,
  suppressClickTarget: null,
  suppressClickUntil: 0,
  lastTouchTime: 0,
};

function getSwipeRowParts(row) {
  return {
    content: row.querySelector('.swipe-row__content'),
    actions: row.querySelector('.swipe-row__actions'),
    secondaryBtn: row.querySelector('[data-swipe-action="secondary"]'),
    primaryBtn: row.querySelector('[data-swipe-action="primary"]'),
    dragHandle: row.querySelector('.cat-drag-handle, .drag-handle'),
  };
}

function applySwipeRowVisual(parts, offset, isFullSwipe) {
  const reveal = Math.max(0, -offset);
  parts.content.style.transform = offset === 0 ? '' : `translate3d(${offset}px, 0, 0)`;
  if (parts.dragHandle) {
    if (reveal > 0) {
      const handleOpacity = Math.max(0, 1 - reveal / 32);
      parts.dragHandle.style.opacity = String(handleOpacity);
      parts.dragHandle.style.visibility = handleOpacity <= 0 ? 'hidden' : '';
      parts.dragHandle.style.pointerEvents = 'none';
    } else {
      parts.dragHandle.style.opacity = '';
      parts.dragHandle.style.visibility = '';
      parts.dragHandle.style.pointerEvents = '';
    }
  }
  if (!parts.primaryBtn) {
    if (parts.secondaryBtn) {
      parts.secondaryBtn.style.width = reveal > 0 ? `${reveal}px` : '';
    }
    return;
  }
  if (isFullSwipe) {
    parts.primaryBtn.style.width = `${reveal}px`;
    parts.secondaryBtn.style.width = '0px';
  } else if (reveal > 0) {
    const half = reveal / 2;
    parts.secondaryBtn.style.width = `${half}px`;
    parts.primaryBtn.style.width = `${half}px`;
  } else {
    parts.secondaryBtn.style.width = '';
    parts.primaryBtn.style.width = '';
  }
}

function closeSwipeRow(row, { immediate = false } = {}) {
  if (!row || !row.isConnected) {
    if (swipeRowState.openRow === row) swipeRowState.openRow = null;
    return;
  }
  const parts = getSwipeRowParts(row);
  if (immediate) row.classList.add('is-dragging');
  else row.classList.remove('is-dragging');
  row.classList.remove('is-open', 'is-full-swipe');
  if (parts.actions) parts.actions.setAttribute('aria-hidden', 'true');
  if (parts.content && parts.secondaryBtn) {
    applySwipeRowVisual(parts, 0, false);
  }
  if (immediate) {
    void row.offsetWidth;
    row.classList.remove('is-dragging');
  }
  if (swipeRowState.openRow === row) {
    swipeRowState.openRow = null;
  }
}

function closeOpenSwipeRow(options) {
  if (swipeRowState.openRow) {
    closeSwipeRow(swipeRowState.openRow, options);
  }
}

function openSwipeRowSnap(row) {
  if (swipeRowState.openRow && swipeRowState.openRow !== row) {
    closeSwipeRow(swipeRowState.openRow);
  }
  const parts = getSwipeRowParts(row);
  const revealWidth = parts.primaryBtn ? SWIPE_ROW_REVEAL_W : SWIPE_ROW_ACTION_W;
  row.classList.remove('is-dragging', 'is-full-swipe');
  row.classList.add('is-open');
  if (parts.actions) parts.actions.setAttribute('aria-hidden', 'false');
  applySwipeRowVisual(parts, -revealWidth, false);
  swipeRowState.openRow = row;
}

function triggerSwipeRowDeleteAnimation(row, scope, id) {
  const parts = getSwipeRowParts(row);
  const rowWidth = row.offsetWidth || 360;
  row.classList.remove('is-dragging', 'is-open');
  row.classList.add('is-full-swipe', 'is-deleting');
  if (swipeRowState.openRow === row) swipeRowState.openRow = null;

  const h = row.offsetHeight;
  row.style.maxHeight = `${h}px`;
  void row.offsetHeight;

  applySwipeRowVisual(parts, -rowWidth, true);
  row.style.maxHeight = '0px';
  row.style.opacity = '0';

  const delay = prefersReducedMotion() ? 0 : 190;
  window.setTimeout(() => {
    handleSwipeRowAction(scope, id, 'primary');
  }, delay);
}

function setupSwipeRowGestures() {
  const startRowTracking = (row, clientX, clientY, isMouse) => {
    if (categoryReorderState.dragging) return;
    if (swipeRowState.openRow && swipeRowState.openRow !== row) {
      closeSwipeRow(swipeRowState.openRow);
    }
    const parts = getSwipeRowParts(row);
    if (!parts.content || !parts.secondaryBtn) return;
    const hasPrimary = Boolean(parts.primaryBtn);
    const revealWidth = hasPrimary ? SWIPE_ROW_REVEAL_W : SWIPE_ROW_ACTION_W;
    const isOpen = row.classList.contains('is-open');
    const rowWidth = row.offsetWidth || 360;
    const fullThreshold = Math.max(185, Math.min(240, Math.round(rowWidth * 0.56)));
    swipeRowState.active = {
      row,
      parts,
      scope: row.getAttribute('data-swipe-scope'),
      id: row.getAttribute('data-swipe-id'),
      hasPrimary,
      revealWidth,
      startX: clientX,
      startY: clientY,
      baseOffset: isOpen ? -revealWidth : 0,
      offset: isOpen ? -revealWidth : 0,
      rowWidth,
      fullThreshold,
      mode: 'pending',
      isFullSwipe: false,
      samples: [{ x: clientX, t: performance.now() }],
      isMouse,
    };
  };

  const moveRowTracking = (clientX, clientY, ev) => {
    if (categoryReorderState.dragging) {
      swipeRowState.active = null;
      return;
    }
    const a = swipeRowState.active;
    if (!a || a.mode === 'ignored') return;
    const dx = clientX - a.startX;
    const dy = clientY - a.startY;

    if (a.mode === 'pending') {
      if (Math.abs(dx) < SWIPE_ROW_LOCK_PX && Math.abs(dy) < SWIPE_ROW_LOCK_PX) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.15) {
        a.mode = 'ignored';
        return;
      }
      // 閉じている行を右方向へスワイプする場合は月別ページスワイプへ譲る
      if (a.baseOffset === 0 && dx > 0) {
        a.mode = 'ignored';
        return;
      }
      cancelCategoryReorderPending();
      a.mode = 'dragging';
      a.row.classList.add('is-dragging');
      if (a.parts.actions) a.parts.actions.setAttribute('aria-hidden', 'false');
    }

    if (ev && ev.cancelable) ev.preventDefault();

    const now = performance.now();
    a.samples.push({ x: clientX, t: now });
    while (a.samples.length > 2 && now - a.samples[0].t > 100) a.samples.shift();

    const raw = a.baseOffset + dx;
    let offset;
    if (a.hasPrimary) {
      offset = Math.max(-a.rowWidth, Math.min(0, raw));
    } else if (raw >= 0) {
      offset = 0;
    } else if (-raw <= a.revealWidth) {
      offset = raw;
    } else {
      offset = -(a.revealWidth + rubberBand(-raw - a.revealWidth, a.rowWidth) * 0.35);
    }
    a.offset = offset;
    const reveal = -offset;

    if (a.hasPrimary) {
      if (!a.isFullSwipe && reveal >= a.fullThreshold) {
        a.isFullSwipe = true;
        a.row.classList.add('is-full-swipe');
      } else if (a.isFullSwipe && reveal < a.fullThreshold - 18) {
        a.isFullSwipe = false;
        a.row.classList.remove('is-full-swipe');
      }
    }

    applySwipeRowVisual(a.parts, offset, a.isFullSwipe);
  };

  const finishRowTracking = ({ cancelled = false } = {}) => {
    const a = swipeRowState.active;
    swipeRowState.active = null;
    if (!a || a.mode !== 'dragging') return;

    swipeRowState.suppressClickTarget = a.parts.content;
    swipeRowState.suppressClickUntil = performance.now() + 450;
    const s = a.samples;
    let velocity = 0;
    if (s.length >= 2 && performance.now() - s[s.length - 1].t <= 100) {
      const dt = s[s.length - 1].t - s[0].t;
      if (dt > 0) velocity = (s[s.length - 1].x - s[0].x) / dt;
    }

    const reveal = -a.offset;
    if (!cancelled && a.hasPrimary && a.isFullSwipe) {
      triggerSwipeRowDeleteAnimation(a.row, a.scope, a.id);
      return;
    }

    if (
      !cancelled &&
      (reveal >= a.revealWidth * 0.45 ||
        (velocity < -0.35 && reveal > 24))
    ) {
      openSwipeRowSnap(a.row);
    } else {
      closeSwipeRow(a.row);
    }
  };

  const bindContainer = (container) => {
    container.addEventListener(
      'touchstart',
      (e) => {
        swipeRowState.lastTouchTime = Date.now();
        if (categoryReorderState.dragging) return;
        if (e.touches.length !== 1) return;
        const row = e.target.closest('.swipe-row');
        if (!row) {
          closeOpenSwipeRow();
          return;
        }
        if (e.target.closest('.swipe-row__actions')) return;
        const t = e.touches[0];
        const scope = row.getAttribute('data-swipe-scope');
        const rightEdgeGuard =
          scope === 'category' || scope === 'template' ? 4 : SWIPE_EDGE_GUARD_PX;
        if (
          container === dom.main &&
          (t.clientX <= SWIPE_EDGE_GUARD_PX ||
            t.clientX >= window.innerWidth - rightEdgeGuard)
        ) {
          return;
        }
        startRowTracking(row, t.clientX, t.clientY, false);
      },
      { passive: true }
    );

    container.addEventListener(
      'touchmove',
      (e) => {
        if (!swipeRowState.active || swipeRowState.active.isMouse) return;
        if (e.touches.length !== 1) {
          finishRowTracking({ cancelled: true });
          return;
        }
        const t = e.touches[0];
        moveRowTracking(t.clientX, t.clientY, e);
      },
      { passive: false }
    );

    container.addEventListener(
      'touchend',
      () => {
        swipeRowState.lastTouchTime = Date.now();
        if (swipeRowState.active && !swipeRowState.active.isMouse) {
          finishRowTracking({ cancelled: false });
        }
      },
      { passive: true }
    );

    container.addEventListener(
      'touchcancel',
      () => {
        if (swipeRowState.active && !swipeRowState.active.isMouse) {
          finishRowTracking({ cancelled: true });
        }
      },
      { passive: true }
    );

    // PCブラウザでもドラッグ検証・操作ができるようマウス操作にも対応
    container.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (Date.now() - swipeRowState.lastTouchTime < 600) return;
      const row = e.target.closest('.swipe-row');
      if (!row) {
        closeOpenSwipeRow();
        return;
      }
      if (e.target.closest('.swipe-row__actions')) return;
      startRowTracking(row, e.clientX, e.clientY, true);
    });

    // スワイプで露出したアクションボタンのクリック処理
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-swipe-action]');
      if (!btn) return;
      const row = btn.closest('.swipe-row');
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
      const scope = row.getAttribute('data-swipe-scope');
      const id = row.getAttribute('data-swipe-id');
      const action = btn.getAttribute('data-swipe-action');
      if (action === 'primary') {
        triggerSwipeRowDeleteAnimation(row, scope, id);
      } else {
        closeSwipeRow(row);
        handleSwipeRowAction(scope, id, action);
      }
    });
  };

  bindContainer(dom.main);
  bindContainer(dom.sheetContent);

  window.addEventListener('mousemove', (e) => {
    if (!swipeRowState.active || !swipeRowState.active.isMouse) return;
    moveRowTracking(e.clientX, e.clientY, e);
  });
  window.addEventListener('mouseup', () => {
    if (swipeRowState.active && swipeRowState.active.isMouse) {
      finishRowTracking({ cancelled: false });
    }
  });

  // ドラッグ直後の誤タップ防止（ドラッグした行本文のみ対象）＆ 開いている行のタップ閉じ
  document.addEventListener(
    'click',
    (e) => {
      const suppressTarget = swipeRowState.suppressClickTarget;
      if (
        suppressTarget &&
        performance.now() < swipeRowState.suppressClickUntil &&
        (e.target === suppressTarget || suppressTarget.contains(e.target))
      ) {
        swipeRowState.suppressClickTarget = null;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      swipeRowState.suppressClickTarget = null;

      const openRow = swipeRowState.openRow;
      if (openRow && !e.target.closest('.swipe-row__actions')) {
        const tappedOpenContent = openRow.contains(e.target);
        closeSwipeRow(openRow);
        if (tappedOpenContent) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    },
    true
  );
}

async function handleSwipeRowAction(scope, id, action) {
  if (scope === 'tx') {
    if (action === 'secondary') {
      await handleToggleTransactionFlag(id);
    } else if (action === 'primary') {
      await handleSwipeDeleteTransaction(id);
    }
    return;
  }

  if (scope === 'history') {
    if (action === 'secondary') {
      await handleRegisterTemplateFromHistory(id);
    } else if (action === 'primary') {
      await handleDeleteHistoryItem(id);
    }
    return;
  }

  if (scope === 'template') {
    if (action === 'secondary') {
      const tpl = state.templates.find((t) => t.id === id);
      if (tpl) {
        if (state.sheet?.mode === 'transaction') {
          openTemplateFormInSheet(tpl);
        } else {
          openTemplateSheet(tpl);
        }
      }
    } else if (action === 'primary') {
      await handleSwipeDeleteTemplate(id);
    }
    return;
  }

  if (scope === 'category') {
    if (action === 'secondary') {
      await handleToggleCategoryFavorite(id);
    } else if (action === 'primary') {
      await handleSwipeDeleteCategory(id);
    }
    return;
  }

  if (scope === 'recurring') {
    if (action === 'secondary') {
      const rule = state.recurringRules.find((r) => r.id === id);
      if (rule) openRecurringSheet(rule);
    } else if (action === 'primary') {
      await handleSwipeDeleteRecurringRule(id);
    }
  }
}

async function handleToggleTransactionFlag(txId) {
  const target = state.transactions.find((t) => t.id === txId);
  if (!target) return;
  const nextFlagged = !target.flagged;
  const snapshot = state.allTransactions;
  const scrollY = window.scrollY;
  const now = Date.now();

  state.allTransactions = state.allTransactions.map((t) => {
    if (t.id !== txId) return t;
    const updated = { ...t, updatedAt: now };
    if (nextFlagged) updated.flagged = true;
    else delete updated.flagged;
    return updated;
  });
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);
  showToast(nextFlagged ? 'フラグを付けました' : 'フラグを解除しました', 'info', 1800);

  try {
    await setTransactionFlagged(txId, nextFlagged);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('フラグの更新に失敗しました。', 'error');
  }
}

async function handleSwipeDeleteTransaction(txId) {
  const target = state.transactions.find((t) => t.id === txId);
  if (!target) return;

  const snapshot = state.allTransactions;
  const scrollY = window.scrollY;
  const now = Date.now();

  state.allTransactions = state.allTransactions.map((t) =>
    t.id === txId ? { ...t, deletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);

  showToast('明細をゴミ箱へ移動しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoTrashTransaction(txId),
  });

  try {
    await moveTransactionToTrash(txId);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('ゴミ箱への移動に失敗しました。', 'error');
  }
}

async function handleUndoTrashTransaction(txId) {
  const scrollY = window.scrollY;
  const snapshot = state.allTransactions;
  const target = state.allTransactions.find((t) => t.id === txId);
  if (target) {
    const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
    const validCat = state.categories.find(
      (c) => c.id === target.categoryId && c.type === target.type
    );
    state.allTransactions = state.allTransactions.map((t) => {
      if (t.id !== txId) return t;
      const next = { ...t, updatedAt: Date.now() };
      delete next.deletedAt;
      if (!validCat) next.categoryId = fallbackId;
      return next;
    });
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  }
  showToast('明細を元に戻しました', 'success', 2000);

  try {
    await restoreTransactionFromTrash(txId);
    await reloadMemoryState();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('元に戻せませんでした。', 'error');
  }
}

async function handleRegisterTemplateFromHistory(txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return;

  const validCat = state.categories.find(
    (c) => c.id === tx.categoryId && c.type === tx.type
  );
  const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tx.type];
  const now = Date.now();
  // 日付は保存せず、種別・金額・カテゴリ・名前・メモを定型として登録
  const template = {
    id: generateId('tpl'),
    type: tx.type,
    amount: tx.amount,
    categoryId,
    name: (tx.name || '').trim(),
    memo: (tx.memo || '').trim(),
    order: getNextTemplateTopOrder(),
    createdAt: now,
    updatedAt: now,
  };

  const snapshot = state.allTemplates;
  state.allTemplates = [template, ...state.allTemplates];
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    const scrollTop = dom.sheetContent.scrollTop;
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = scrollTop;
  }
  showToast('定型に登録しました', 'success', 2200);

  try {
    await putTemplate(template);
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
    }
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('定型への登録に失敗しました。', 'error');
    }
  }
}

async function handleDeleteHistoryItem(txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return;

  const snapshot = state.allTransactions;
  const now = Date.now();
  const sheetScrollTop = dom.sheetContent.scrollTop;

  // 履歴一覧からのみ除外（家計簿の月別・年度集計データ自体は保持）
  state.allTransactions = state.allTransactions.map((t) =>
    t.id === txId ? { ...t, historyDeletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = sheetScrollTop;
  }

  showToast('履歴から削除しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoDeleteHistoryItem(txId),
  });

  try {
    await setTransactionHistoryDeleted(txId, now);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    }
    showToast('履歴からの削除に失敗しました。', 'error');
  }
}

async function handleUndoDeleteHistoryItem(txId) {
  const sheetScrollTop = dom.sheetContent.scrollTop;
  const snapshot = state.allTransactions;
  state.allTransactions = state.allTransactions.map((t) => {
    if (t.id !== txId) return t;
    const next = { ...t, updatedAt: Date.now() };
    delete next.historyDeletedAt;
    return next;
  });
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = sheetScrollTop;
  }
  showToast('履歴を元に戻しました', 'success', 2000);

  try {
    await setTransactionHistoryDeleted(txId, null);
    await reloadMemoryState();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    }
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    }
    showToast('元に戻せませんでした。', 'error');
  }
}

async function handleSwipeDeleteTemplate(tplId) {
  const target = state.templates.find((t) => t.id === tplId);
  if (!target) return;

  const snapshot = state.allTemplates;
  const now = Date.now();
  const sheetScrollTop = dom.sheetContent.scrollTop;
  const pageScrollY = window.scrollY;

  state.allTemplates = state.allTemplates.map((t) =>
    t.id === tplId ? { ...t, deletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();
  if (state.sheet?.mode === 'transaction') {
    renderTransactionSheetContent();
    dom.sheetContent.scrollTop = sheetScrollTop;
  } else if (state.route?.view === 'recurring') {
    renderRecurringView();
    window.scrollTo(0, pageScrollY);
  }

  showToast('定型をゴミ箱へ移動しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoTrashTemplate(tplId),
  });

  try {
    await moveTemplateToTrash(tplId);
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    } else if (state.route?.view === 'recurring') {
      renderRecurringView();
      window.scrollTo(0, pageScrollY);
    }
    showToast('ゴミ箱への移動に失敗しました。', 'error');
  }
}

async function handleUndoTrashTemplate(tplId) {
  const sheetScrollTop = dom.sheetContent.scrollTop;
  const pageScrollY = window.scrollY;
  const snapshot = state.allTemplates;
  const target = state.allTemplates.find((t) => t.id === tplId);
  const rerenderAfterTemplateRestore = () => {
    if (state.sheet?.mode === 'transaction') {
      renderTransactionSheetContent();
      dom.sheetContent.scrollTop = sheetScrollTop;
    } else if (state.route?.view === 'trash') {
      renderTrashView();
    } else if (state.route?.view === 'recurring') {
      renderRecurringView();
      window.scrollTo(0, pageScrollY);
    }
  };
  if (target) {
    const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
    const validCat = state.categories.find(
      (c) => c.id === target.categoryId && c.type === target.type
    );
    state.allTemplates = state.allTemplates.map((t) => {
      if (t.id !== tplId) return t;
      const next = { ...t, updatedAt: Date.now() };
      delete next.deletedAt;
      if (!validCat) next.categoryId = fallbackId;
      return next;
    });
    syncDerivedLists();
    rerenderAfterTemplateRestore();
  }
  showToast('定型を元に戻しました', 'success', 2000);

  try {
    await restoreTemplateFromTrash(tplId);
    await reloadMemoryState();
    rerenderAfterTemplateRestore();
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    rerenderAfterTemplateRestore();
    showToast('元に戻せませんでした。', 'error');
  }
}

/* ============================================================================
 * ページスライド遷移（iOSホーム画面風：前の画面を保持したまま滑らかにスライド）
 * - 遷移中は旧画面・新画面のスナップショット（DOMクローン）を固定レイヤー上で動かす
 * - 月別・年度まとめは指に追従するインタラクティブスワイプ（左右端24pxはiOS戻る操作のため無視）
 * ========================================================================== */

const SLIDE_KINDS = new Set(['slide-next', 'slide-prev', 'slide-forward', 'slide-back']);
const SLIDE_DURATION_MS = 300;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const PUSH_PARALLAX_RATIO = 0.3;
const SWIPE_EDGE_GUARD_PX = 24;
const SWIPE_LOCK_SLOP_PX = 8;
const SWIPE_COMMIT_RATIO = 0.3;
const SWIPE_FLICK_VELOCITY = 0.35; // px/ms

const pageTransition = {
  layer: null,
  animations: [],
  cleanup: null,
  token: 0,
  pendingSwipe: null,
  pendingSwipeTimer: null,
  capturingPreview: false,
};

const swipeGesture = {
  mode: 'idle', // idle | pending | dragging | ignored
  isBackSwipe: false,
  startX: 0,
  startY: 0,
  offset: 0,
  samples: [],
  target: null,
  current: null,
  neighbors: { prev: undefined, next: undefined }, // undefined=未生成, null=隣なし
  neighborHashes: { prev: null, next: null },
  suppressClickTarget: null,
  suppressClickUntil: 0,
};

function prefersReducedMotion() {
  return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function canAnimatePageSlides() {
  return typeof Element.prototype.animate === 'function' && !prefersReducedMotion();
}
function getViewportWidth() {
  return document.documentElement.clientWidth || window.innerWidth;
}
function getTabBackHash(route = state.route) {
  if (!route) return null;
  if (route.view === 'folderYear') return '#/folders';
  const settingsSubViews = new Set([
    'categories',
    'recurring',
    'backup',
    'trash',
    'guide',
    'changelog',
  ]);
  if (settingsSubViews.has(route.view)) return '#/settings';
  return null;
}
function isBackSwipeableView() {
  return Boolean(getTabBackHash(state.route));
}
function isSwipeableView() {
  const view = state.route?.view;
  return view === 'month' || view === 'annual' || isBackSwipeableView();
}
function hasScrollableHorizontalAncestor(el) {
  let node = el;
  while (node && node !== dom.main && node !== document.body) {
    if (node.scrollWidth > node.clientWidth + 2 && node.scrollLeft > 0) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function ensureTransitionLayer() {
  if (!pageTransition.layer) {
    const layer = document.createElement('div');
    layer.className = 'page-transition-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
    dom.app.appendChild(layer);
    pageTransition.layer = layer;
  }
  return pageTransition.layer;
}
function clearTransitionLayer() {
  const layer = pageTransition.layer;
  if (!layer) return;
  layer.replaceChildren();
  layer.hidden = true;
}

function sanitizeSnapshotClone(clone) {
  clone.removeAttribute('id');
  clone.removeAttribute('tabindex');
  clone.classList.remove('anim-fade');
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  // radio のグループ共有などで本物のフォームに影響しないよう name も除去
  clone.querySelectorAll('[name]').forEach((el) => el.removeAttribute('name'));
}
function copyFormState(source, clone) {
  const src = source.querySelectorAll('input, select, textarea');
  const dst = clone.querySelectorAll('input, select, textarea');
  src.forEach((field, i) => {
    const target = dst[i];
    if (!target) return;
    if (field.type === 'checkbox' || field.type === 'radio') target.checked = field.checked;
    else if (field.type !== 'file') target.value = field.value;
  });
}
function buildPageSnapshot({ headerTop, mainTop }) {
  const page = document.createElement('div');
  page.className = 'page-snapshot';
  page.inert = true;

  const mainClone = dom.main.cloneNode(true);
  sanitizeSnapshotClone(mainClone);
  copyFormState(dom.main, mainClone);
  mainClone.classList.add('page-snapshot__main');
  mainClone.style.minHeight = '';
  mainClone.style.top = `${mainTop}px`;

  const headerClone = dom.header.cloneNode(true);
  sanitizeSnapshotClone(headerClone);
  headerClone.classList.add('page-snapshot__header');
  headerClone.style.top = `${headerTop}px`;

  const shade = document.createElement('div');
  shade.className = 'page-snapshot__shade';

  page.append(mainClone, headerClone, shade);
  return page;
}
// 現在のスクロール位置どおりの見た目
function captureCurrentPageSnapshot() {
  return buildPageSnapshot({
    headerTop: dom.header.getBoundingClientRect().top,
    mainTop: dom.main.getBoundingClientRect().top,
  });
}
// スクロール0の見た目（遷移後の新画面は常に先頭表示）。sticky ヘッダーの offsetTop は使わない
function getTopLayoutPositions() {
  const mainTop = dom.main.offsetTop;
  return { headerTop: Math.max(0, mainTop - dom.header.offsetHeight), mainTop };
}
// 隣の月/年度を、表示中の画面を壊さずに描画してクローンを得る
function captureRoutePreviewSnapshot(route) {
  const savedRoute = state.route;
  const savedSelection = {
    monthSelectedCategoryId: state.monthSelectedCategoryId,
    monthSelectedDate: state.monthSelectedDate,
    annualSelectedMonth: state.annualSelectedMonth,
    annualSelectedCategoryId: state.annualSelectedCategoryId,
  };
  const scrollY = window.scrollY;
  const headerFrag = document.createDocumentFragment();
  const mainFrag = document.createDocumentFragment();
  dom.main.style.minHeight = `${dom.main.offsetHeight}px`; // 文書高さ縮小によるスクロール位置クランプ防止
  headerFrag.append(...dom.header.childNodes);
  mainFrag.append(...dom.main.childNodes);
  pageTransition.capturingPreview = true;
  try {
    state.route = route;
    state.monthSelectedCategoryId = null;
    state.monthSelectedDate = null;
    state.annualSelectedMonth = null;
    state.annualSelectedCategoryId = null;
    renderRouteContent(route);
    return buildPageSnapshot(getTopLayoutPositions());
  } finally {
    pageTransition.capturingPreview = false;
    dom.header.replaceChildren(headerFrag);
    dom.main.replaceChildren(mainFrag);
    dom.main.style.minHeight = '';
    Object.assign(state, savedSelection);
    state.route = savedRoute;
    if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
  }
}

function setSnapshotX(el, x) {
  el.style.transform = `translate3d(${x}px, 0, 0)`;
}

function finishActiveTransition() {
  const anims = pageTransition.animations;
  pageTransition.animations = [];
  anims.forEach((anim) => {
    try { anim.finish(); } catch (_) { /* noop */ }
  });
  const cleanup = pageTransition.cleanup;
  pageTransition.cleanup = null;
  if (cleanup) cleanup();
}

// specs: [{ el, from, to, shadeFrom?, shadeTo? }]
function runSnapshotAnimations(specs, durationMs, onDone) {
  const token = ++pageTransition.token;
  const duration = canAnimatePageSlides() ? durationMs : 0;
  const anims = [];
  specs.forEach(({ el, from, to, shadeFrom, shadeTo }) => {
    setSnapshotX(el, to);
    if (duration > 0) {
      anims.push(el.animate(
        [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }],
        { duration, easing: SLIDE_EASING }
      ));
    }
    const shade = el.querySelector('.page-snapshot__shade');
    if (shade && shadeTo != null) {
      shade.style.opacity = String(shadeTo);
      if (duration > 0 && shadeFrom != null) {
        anims.push(shade.animate([{ opacity: shadeFrom }, { opacity: shadeTo }], { duration, easing: SLIDE_EASING }));
      }
    }
  });
  pageTransition.animations = anims;
  pageTransition.cleanup = onDone;
  if (!anims.length) {
    finishActiveTransition();
    return;
  }
  Promise.all(anims.map((a) => a.finished)).then(
    () => { if (token === pageTransition.token) finishActiveTransition(); },
    () => {}
  );
}

// ボタン操作・画面階層移動のスライド（旧画面スナップショット + 描画済み新画面のスナップショット）
function playPageSlide(kind, oldSnapshot) {
  const layer = ensureTransitionLayer();
  const W = getViewportWidth();
  const newSnapshot = buildPageSnapshot(getTopLayoutPositions());
  layer.replaceChildren();
  let specs;
  if (kind === 'slide-next') {
    layer.append(oldSnapshot, newSnapshot);
    specs = [{ el: oldSnapshot, from: 0, to: -W }, { el: newSnapshot, from: W, to: 0 }];
  } else if (kind === 'slide-prev') {
    layer.append(oldSnapshot, newSnapshot);
    specs = [{ el: oldSnapshot, from: 0, to: W }, { el: newSnapshot, from: -W, to: 0 }];
  } else if (kind === 'slide-forward') {
    newSnapshot.classList.add('page-snapshot--front');
    layer.append(oldSnapshot, newSnapshot);
    specs = [
      { el: oldSnapshot, from: 0, to: -W * PUSH_PARALLAX_RATIO, shadeFrom: 0, shadeTo: 1 },
      { el: newSnapshot, from: W, to: 0 },
    ];
  } else {
    oldSnapshot.classList.add('page-snapshot--front');
    layer.append(newSnapshot, oldSnapshot);
    specs = [
      { el: newSnapshot, from: -W * PUSH_PARALLAX_RATIO, to: 0, shadeFrom: 1, shadeTo: 0 },
      { el: oldSnapshot, from: 0, to: W },
    ];
  }
  layer.hidden = false;
  runSnapshotAnimations(specs, SLIDE_DURATION_MS, clearTransitionLayer);
}

function computeSettleDuration(distance, velocity) {
  const speed = Math.max(Math.abs(velocity), 0.5);
  return Math.round(Math.min(340, Math.max(180, (distance / speed) * 1.6)));
}
function rubberBand(dx, width) {
  const sign = Math.sign(dx);
  return sign * (1 - 1 / ((Math.abs(dx) * 0.55) / width + 1)) * width;
}
function getSwipeNeighborHash(direction) {
  const route = state.route;
  if (!route) return null;
  if (direction === 'prev') {
    const backHash = getTabBackHash(route);
    if (backHash) return backHash;
  }
  if (route.view === 'month') {
    const ym = direction === 'prev'
      ? getPrevYearMonth(route.year, route.month)
      : getNextYearMonth(route.year, route.month);
    return `#/month/${ym.yearMonth}`;
  }
  if (route.view === 'annual') {
    return `#/annual/${route.fiscalYear + (direction === 'prev' ? -1 : 1)}`;
  }
  return null;
}
function ensureSwipeNeighbor(direction) {
  if (swipeGesture.neighbors[direction] !== undefined) return swipeGesture.neighbors[direction];
  const hash = getSwipeNeighborHash(direction);
  const route = hash ? parseHashRoute(hash) : null; // 1900〜2199 年度の範囲外は null → ラバーバンド
  let el = null;
  if (route) {
    el = captureRoutePreviewSnapshot(route);
    el.style.visibility = 'hidden';
    if (swipeGesture.isBackSwipe && swipeGesture.current) {
      // 右スライド戻りでは前の画面を背面に配置（iOS ネイティブパララックス）
      pageTransition.layer.insertBefore(el, swipeGesture.current);
    } else {
      pageTransition.layer.appendChild(el);
    }
  }
  swipeGesture.neighbors[direction] = el;
  swipeGesture.neighborHashes[direction] = route ? hash : null;
  return el;
}

function beginSwipeDrag({ isBackSwipe = false } = {}) {
  closeOpenSwipeRow({ immediate: true });
  cancelCategoryReorderPending();
  finishActiveTransition();
  const layer = ensureTransitionLayer();
  layer.replaceChildren();
  swipeGesture.isBackSwipe = isBackSwipe;
  swipeGesture.current = captureCurrentPageSnapshot();
  if (isBackSwipe) {
    swipeGesture.current.classList.add('page-snapshot--front');
  }
  swipeGesture.neighbors = { prev: undefined, next: undefined };
  swipeGesture.neighborHashes = { prev: null, next: null };
  layer.appendChild(swipeGesture.current);
  layer.hidden = false;
  swipeGesture.mode = 'dragging';
}
function updateSwipeDrag(dx) {
  const W = getViewportWidth();
  if (swipeGesture.isBackSwipe) {
    const offset = Math.max(0, Math.min(W, dx));
    const progress = W > 0 ? offset / W : 0;
    const neighbor =
      swipeGesture.neighbors.prev || (offset > 0 ? ensureSwipeNeighbor('prev') : null);
    swipeGesture.offset = offset;
    setSnapshotX(swipeGesture.current, offset);
    if (neighbor) {
      neighbor.style.visibility = '';
      setSnapshotX(neighbor, -W * PUSH_PARALLAX_RATIO * (1 - progress));
      const shade = neighbor.querySelector('.page-snapshot__shade');
      if (shade) shade.style.opacity = String(Math.max(0, Math.min(1, 1 - progress)));
    }
    return;
  }

  const direction = dx < 0 ? 'next' : 'prev';
  const neighbor = dx === 0 ? null : ensureSwipeNeighbor(direction);
  const offset = neighbor ? Math.max(-W, Math.min(W, dx)) : rubberBand(dx, W);
  swipeGesture.offset = offset;
  setSnapshotX(swipeGesture.current, offset);
  ['prev', 'next'].forEach((dir) => {
    const el = swipeGesture.neighbors[dir];
    if (!el) return;
    if (dir === direction && offset !== 0) {
      el.style.visibility = '';
      setSnapshotX(el, dir === 'prev' ? offset - W : offset + W);
    } else {
      el.style.visibility = 'hidden';
    }
  });
}
function recordSwipeSample(x) {
  const t = performance.now();
  swipeGesture.samples.push({ x, t });
  while (swipeGesture.samples.length > 2 && t - swipeGesture.samples[0].t > 100) swipeGesture.samples.shift();
}
function computeSwipeVelocity() {
  const s = swipeGesture.samples;
  if (s.length < 2) return 0;
  const a = s[0];
  const b = s[s.length - 1];
  if (performance.now() - b.t > 100) return 0; // 指を止めてから離した
  const dt = b.t - a.t;
  return dt > 0 ? (b.x - a.x) / dt : 0;
}
function resetSwipeDragRefs() {
  swipeGesture.current = null;
  swipeGesture.neighbors = { prev: undefined, next: undefined };
  swipeGesture.neighborHashes = { prev: null, next: null };
}
function abortSwipeDrag() {
  swipeGesture.mode = 'ignored';
  resetSwipeDragRefs();
  clearTransitionLayer();
}
function endSwipeDrag({ cancelled }) {
  const W = getViewportWidth();
  const offset = swipeGesture.offset;
  const velocity = computeSwipeVelocity();
  const isBackSwipe = swipeGesture.isBackSwipe;
  const direction = isBackSwipe ? 'prev' : offset < 0 ? 'next' : 'prev';
  const neighbor = offset !== 0 ? swipeGesture.neighbors[direction] : null;
  const hash = neighbor ? swipeGesture.neighborHashes[direction] : null;
  const fast = Math.abs(velocity) >= SWIPE_FLICK_VELOCITY;
  const sameDirFlick = fast && Math.sign(velocity) === Math.sign(offset);
  const oppositeFlick = fast && Math.sign(velocity) === -Math.sign(offset);
  const commit = !cancelled && !!hash && !oppositeFlick
    && (Math.abs(offset) >= W * SWIPE_COMMIT_RATIO || (sameDirFlick && Math.abs(offset) > 20));

  swipeGesture.mode = 'idle';
  swipeGesture.isBackSwipe = false;
  swipeGesture.suppressClickTarget = swipeGesture.target;
  swipeGesture.suppressClickUntil = performance.now() + 500;
  ['prev', 'next'].forEach((dir) => {
    const el = swipeGesture.neighbors[dir];
    if (el && el !== neighbor) el.remove();
  });
  const current = swipeGesture.current;
  resetSwipeDragRefs();

  if (commit) {
    setPendingSwipe({ hash, direction, current, neighbor, offset, velocity, isBackSwipe });
    navigateTo(hash);
    return;
  }
  const specs = [{ el: current, from: offset, to: 0 }];
  if (neighbor) {
    if (isBackSwipe) {
      const progress = W > 0 ? offset / W : 0;
      specs.push({
        el: neighbor,
        from: -W * PUSH_PARALLAX_RATIO * (1 - progress),
        to: -W * PUSH_PARALLAX_RATIO,
        shadeFrom: Math.max(0, Math.min(1, 1 - progress)),
        shadeTo: 1,
      });
    } else {
      specs.push({
        el: neighbor,
        from: direction === 'prev' ? offset - W : offset + W,
        to: direction === 'prev' ? -W : W,
      });
    }
  }
  runSnapshotAnimations(specs, computeSettleDuration(Math.abs(offset), velocity), clearTransitionLayer);
}
function setPendingSwipe(data) {
  pageTransition.pendingSwipe = data;
  clearTimeout(pageTransition.pendingSwipeTimer);
  pageTransition.pendingSwipeTimer = window.setTimeout(() => {
    pageTransition.pendingSwipeTimer = null;
    if (pageTransition.pendingSwipe === data) {
      pageTransition.pendingSwipe = null;
      clearTransitionLayer();
    }
  }, 1000);
}
function consumePendingSwipe(hash) {
  const pending = pageTransition.pendingSwipe;
  pageTransition.pendingSwipe = null;
  clearTimeout(pageTransition.pendingSwipeTimer);
  pageTransition.pendingSwipeTimer = null;
  if (!pending) return null;
  if (pending.hash === hash) return pending;
  clearTransitionLayer();
  return null;
}
function completeSwipeTransition(pending) {
  const W = getViewportWidth();
  const { current, neighbor, offset, velocity, direction, isBackSwipe } = pending;
  if (isBackSwipe) {
    const progress = W > 0 ? offset / W : 0;
    runSnapshotAnimations(
      [
        {
          el: neighbor,
          from: -W * PUSH_PARALLAX_RATIO * (1 - progress),
          to: 0,
          shadeFrom: Math.max(0, Math.min(1, 1 - progress)),
          shadeTo: 0,
        },
        { el: current, from: offset, to: W },
      ],
      computeSettleDuration(W - Math.abs(offset), velocity),
      clearTransitionLayer
    );
    return;
  }
  runSnapshotAnimations(
    [
      { el: current, from: offset, to: direction === 'next' ? -W : W },
      { el: neighbor, from: direction === 'next' ? offset + W : offset - W, to: 0 },
    ],
    computeSettleDuration(W - Math.abs(offset), velocity),
    clearTransitionLayer
  );
}

function setupPageSwipeGesture() {
  const onTouchStart = (e) => {
    if (swipeGesture.mode === 'dragging') {
      if (e.touches.length > 1) endSwipeDrag({ cancelled: true });
      return;
    }
    swipeGesture.mode = 'idle';
    swipeGesture.isBackSwipe = false;
    if (!isSwipeableView()) return;
    if (categoryReorderState.dragging) return;
    if (!dom.sheetOverlay.hidden || !dom.dialogOverlay.hidden) return;
    if (e.touches.length !== 1 || pageTransition.pendingSwipe) return;

    const backMode = isBackSwipeableView();
    if (e.target.closest('input, textarea, select, .ios-switch')) {
      return;
    }

    const touch = e.touches[0];
    if (backMode) {
      // 同一タブ内の右スライド戻り：左端の極端な縁（8px）のみ避け、画面のどこからでも右スライド可能
      if (touch.clientX <= 8) return;
    } else if (
      touch.clientX <= SWIPE_EDGE_GUARD_PX ||
      touch.clientX >= window.innerWidth - SWIPE_EDGE_GUARD_PX
    ) {
      return;
    }

    finishActiveTransition(); // アニメーション中でも次のスワイプを受け付ける
    swipeGesture.mode = 'pending';
    swipeGesture.isBackSwipe = backMode;
    swipeGesture.startX = touch.clientX;
    swipeGesture.startY = touch.clientY;
    swipeGesture.offset = 0;
    swipeGesture.samples = [];
    swipeGesture.target = e.target;
    recordSwipeSample(touch.clientX);
  };
  const onTouchMove = (e) => {
    if (swipeGesture.mode !== 'pending' && swipeGesture.mode !== 'dragging') return;
    if (categoryReorderState.dragging) {
      if (swipeGesture.mode === 'dragging') abortSwipeDrag();
      else swipeGesture.mode = 'ignored';
      return;
    }
    if (e.touches.length !== 1) {
      if (swipeGesture.mode === 'dragging') endSwipeDrag({ cancelled: true });
      else swipeGesture.mode = 'ignored';
      return;
    }
    const touch = e.touches[0];
    const dx = touch.clientX - swipeGesture.startX;
    const dy = touch.clientY - swipeGesture.startY;
    if (swipeGesture.mode === 'pending') {
      if (Math.abs(dx) < SWIPE_LOCK_SLOP_PX && Math.abs(dy) < SWIPE_LOCK_SLOP_PX) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.2 || !e.cancelable) {
        swipeGesture.mode = 'ignored'; // 縦スクロールとして扱う
        return;
      }
      // 同一タブ内戻りは右方向のみ許可（左スワイプは個別行スワイプや横スクロールへ譲る）
      if (swipeGesture.isBackSwipe && dx <= 0) {
        swipeGesture.mode = 'ignored';
        return;
      }
      // 横スクロール可能な要素（ガイドもくじチップ等）が左へ戻せる状態ならそちらを優先
      if (swipeGesture.isBackSwipe && hasScrollableHorizontalAncestor(swipeGesture.target)) {
        swipeGesture.mode = 'ignored';
        return;
      }
      // 個別行上の左スワイプ／開いている行の右スワイプは個別行スワイプを優先
      const rowEl = swipeGesture.target?.closest?.('.swipe-row');
      if (
        swipeRowState.active?.mode === 'dragging' ||
        (rowEl && (dx < 0 || rowEl.classList.contains('is-open')))
      ) {
        swipeGesture.mode = 'ignored';
        return;
      }
      beginSwipeDrag({ isBackSwipe: swipeGesture.isBackSwipe });
    }
    e.preventDefault();
    recordSwipeSample(touch.clientX);
    updateSwipeDrag(dx);
  };
  const onTouchEnd = (e) => {
    if (swipeGesture.mode === 'dragging') {
      if (e.touches.length === 0) endSwipeDrag({ cancelled: false });
      return;
    }
    if (e.touches.length === 0) swipeGesture.mode = 'idle';
  };
  const onTouchCancel = () => {
    if (swipeGesture.mode === 'dragging') endSwipeDrag({ cancelled: true });
    swipeGesture.mode = 'idle';
  };
  [dom.main, dom.header].forEach((el) => {
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });
  });
  // ドラッグ直後に指を離した要素へ誤タップが飛ぶのを防止
  document.addEventListener('click', (e) => {
    const t = swipeGesture.suppressClickTarget;
    if (t && performance.now() < swipeGesture.suppressClickUntil && (e.target === t || t.contains?.(e.target))) {
      e.preventDefault();
      e.stopPropagation();
    }
    swipeGesture.suppressClickTarget = null;
  }, true);
}

/* ============================================================================
 * 2. フォルダ画面（年度一覧 → 月一覧）
 * ========================================================================== */

function getAvailableFiscalYears() {
  const today = getTodayParts();
  const years = new Set([today.fiscalYear, ...state.extraFolderYears]);
  for (const tx of state.transactions) {
    years.add(tx.fiscalYear);
  }
  return Array.from(years).sort((a, b) => b - a);
}

function renderFoldersView() {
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

  const yearCardsHtml = years
    .map((fy) => {
      const fyTxs = state.transactions.filter((t) => t.fiscalYear === fy);
      const summary = summarizeTransactions(fyTxs);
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
                <span class="folder-year-card__period">${fy}年4月〜${fy + 1}年3月・${fyTxs.length}件</span>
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
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }

  const today = getTodayParts();
  const existingYears = new Set(getAvailableFiscalYears());
  const quickCandidates = [
    today.fiscalYear + 1,
    today.fiscalYear - 1,
    today.fiscalYear - 2,
    today.fiscalYear - 3,
  ].filter((y) => !existingYears.has(y));

  state.dialogResolve = () => {};
  dom.dialogPanel.classList.remove('dialog-panel--danger');
  dom.dialogMessage.classList.remove('dialog-message--danger');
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

  dom.dialogOverlay.hidden = false;
  requestAnimationFrame(() => {
    dom.dialogOverlay.classList.add('is-open');
  });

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

async function handleDeleteFiscalYear(fiscalYear) {
  const today = getTodayParts();
  if (fiscalYear === today.fiscalYear) return;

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
}

function renderFolderYearView(fiscalYear) {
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

  const monthsHtml = months
    .map((m) => {
      const mTxs = state.transactions.filter((t) => t.yearMonth === m.yearMonth);
      const summary = summarizeTransactions(mTxs);
      const isEmpty = mTxs.length === 0;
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
            <span class="month-folder-row__sub">${m.year}年・${mTxs.length}件</span>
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

/* ============================================================================
 * 3. 年度まとめページ
 * ========================================================================== */

function renderAnnualView(fiscalYear) {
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

  // 月別集計（4月〜3月）
  const fiscalMonths = getFiscalMonths(fiscalYear);
  const monthsData = fiscalMonths.map((m) => {
    const mTxs = fyTxs.filter((t) => t.yearMonth === m.yearMonth);
    const s = summarizeTransactions(mTxs);
    return {
      ...m,
      income: s.income,
      expense: s.expense,
      balance: s.balance,
      count: mTxs.length,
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
        renderAnnualView(fiscalYear);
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

/* ============================================================================
 * 4. 設定画面（iOS設定風メニューハブ）＆サブ画面（バックアップ / 使い方 / バージョン履歴）
 * ========================================================================== */

function getAppShareUrl() {
  try {
    const { origin, pathname, href } = window.location;
    if (origin && origin !== 'null') {
      const cleanPath = (pathname || '/').replace(/\/index\.html$/i, '/');
      return `${origin}${cleanPath}`;
    }
    return href.split('#')[0].split('?')[0];
  } catch {
    return '';
  }
}

function renderSettingsView() {
  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <span class="header-spacer header-spacer--sm" aria-hidden="true"></span>
      <h1 class="header-title">設定</h1>
      <button type="button" class="icon-btn" id="settings-refresh-btn" aria-label="アプリを更新して再読み込み">
        ${renderUiIcon('refresh', 'icon-btn__svg')}
      </button>
    </div>
  `;

  document
    .getElementById('settings-refresh-btn')
    .addEventListener('click', (e) => {
      handleManualAppRefresh(e.currentTarget);
    });

  const lastBackupIso = getLastBackupAt();
  const daysElapsed = daysSinceIso(lastBackupIso);
  const shouldRecommendBackup =
    state.transactions.length > 0 && daysElapsed >= 30;

  const ghConfig = getGithubSyncConfig();
  const ghState = getGithubSyncState();
  const hasRemoteBackupUpdate = Boolean(state.githubPendingRemoteUpdate);
  let backupBadgeHtml = shouldRecommendBackup
    ? '<span class="badge-pill badge-pill--warn">推奨</span>'
    : '';
  let backupSubText = lastBackupIso
    ? `最終保存: ${formatDateTimeLabel(lastBackupIso)}`
    : '最終保存: まだありません';

  if (ghConfig) {
    if (state.githubSyncBusy) {
      backupBadgeHtml = '<span class="badge-pill">同期中</span>';
      backupSubText = `GitHub へバックアップ中（${ghConfig.owner}/${ghConfig.repo}）`;
    } else if (hasRemoteBackupUpdate) {
      backupBadgeHtml = '<span class="badge-pill badge-pill--warn">更新あり</span>';
      const remoteAt = state.githubPendingRemoteUpdate?.updatedAt;
      backupSubText = remoteAt
        ? `GitHub に未取得データあり（${formatDateTimeLabel(remoteAt)}）`
        : 'GitHub に未ダウンロードの更新データがあります';
    } else if (ghState.lastError) {
      backupBadgeHtml = '<span class="badge-pill badge-pill--danger">要確認</span>';
      backupSubText = 'GitHub バックアップでエラーが発生しています';
    } else if (ghConfig.autoSync && ghState.dirty) {
      backupBadgeHtml = '<span class="badge-pill badge-pill--warn">未同期</span>';
      backupSubText = 'GitHub 自動同期待機中（オンライン時に自動送信）';
    } else if (ghConfig.autoSync) {
      backupBadgeHtml = '<span class="badge-pill badge-pill--success">自動同期</span>';
      const syncedIso = ghState.lastSyncedAt || lastBackupIso;
      backupSubText = syncedIso
        ? `GitHub 自動同期ON・最終: ${formatDateTimeLabel(syncedIso)}`
        : 'GitHub 自動同期ON';
    } else {
      backupSubText = lastBackupIso
        ? `GitHub連携済（自動OFF）・最終: ${formatDateTimeLabel(lastBackupIso)}`
        : 'GitHub連携済（自動バックアップOFF）';
    }
  }

  const enabledRecurringCount = state.recurringRules.filter((r) => r.enabled).length;
  const tplActiveCount = state.templates.length;
  const recurringSubText =
    state.recurringRules.length > 0 || tplActiveCount > 0
      ? `固定費 ${enabledRecurringCount}件・定型 ${tplActiveCount}件`
      : '固定費の自動登録・定型明細の管理';

  const trashedTxCount = state.trashedTransactions.length;
  const trashedCatCount = state.trashedCategories.length;
  const trashedTplCount = state.trashedTemplates.length;
  const trashedTotal = trashedTxCount + trashedCatCount + trashedTplCount;
  const trashSubText =
    trashedTotal > 0
      ? `明細 ${trashedTxCount}件・カテゴリ ${trashedCatCount}件・定型 ${trashedTplCount}件`
      : 'ゴミ箱は空です';
  const appUrl = getAppShareUrl();
  const canWebShare = typeof navigator.share === 'function' && Boolean(appUrl);
  const pendingAppUpdate = hasPendingAppUpdate();
  const unreadChangelog = hasUnreadChangelog();
  const showVersionNotify = pendingAppUpdate || unreadChangelog;
  const changelogSubText = pendingAppUpdate
    ? '新しいバージョンの更新データがあります'
    : unreadChangelog
      ? `v${APP_VERSION} の新機能・改善点を確認できます`
      : '機能追加や改善の記録';

  dom.main.innerHTML = `
    <div class="page-container">
      ${
        shouldRecommendBackup
          ? `
          <button type="button" class="notice-banner notice-banner--clickable" id="settings-backup-notice">
            <span class="notice-banner__icon">${renderUiIcon('alert', 'notice-banner__svg')}</span>
            <span class="notice-banner__body">
              <span class="notice-banner__text">
                ${
                  lastBackupIso
                    ? '前回のバックアップから30日以上経過しています。'
                    : 'まだバックアップが作成されていません。'
                }JSONバックアップの保存をおすすめします。
              </span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>
        `
          : ''
      }

      <!-- 管理・データ -->
      <section class="settings-section">
        <h2 class="settings-section__title">管理・データ</h2>
        <div class="card card--list">
          <button type="button" class="settings-row" id="open-categories-btn">
            <span class="settings-row__icon settings-row__icon--blue">${renderCategoryIcon('tag', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label">カテゴリ管理</span>
              <span class="settings-row__sub">追加・編集・アイコン・カラー・並び替え（全${state.categories.length}件）</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-recurring-btn">
            <span class="settings-row__icon settings-row__icon--teal">${renderUiIcon('repeat', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">固定費・定型管理</span>
                ${
                  enabledRecurringCount + tplActiveCount > 0
                    ? `<span class="badge-pill badge-pill--muted tabular-nums">${enabledRecurringCount + tplActiveCount}件</span>`
                    : ''
                }
              </span>
              <span class="settings-row__sub tabular-nums">${escapeHtml(recurringSubText)}</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-backup-btn">
            <span class="settings-row__icon settings-row__icon--green">
              ${renderUiIcon('backup', 'settings-row__svg')}
              ${hasRemoteBackupUpdate ? '<span class="settings-row__dot" aria-label="未取得データあり"></span>' : ''}
            </span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">バックアップ・出力</span>
                ${backupBadgeHtml}
              </span>
              <span class="settings-row__sub tabular-nums">${escapeHtml(backupSubText)}</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-trash-btn">
            <span class="settings-row__icon settings-row__icon--rose">${renderUiIcon('trash', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">ゴミ箱</span>
                ${trashedTotal > 0 ? `<span class="badge-pill badge-pill--muted tabular-nums">${trashedTotal}件</span>` : ''}
              </span>
              <span class="settings-row__sub tabular-nums">${escapeHtml(trashSubText)}</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>
        </div>
      </section>

      <!-- 表示設定 -->
      <section class="settings-section">
        <h2 class="settings-section__title">表示設定</h2>
        <div class="card card--list">
          <div class="settings-row settings-row--static settings-row--stacked">
            <div class="settings-row__head">
              <span class="settings-row__icon settings-row__icon--blue">${renderUiIcon('calendar', 'settings-row__svg')}</span>
              <span class="settings-row__body">
                <span class="settings-row__label">今月画面の初期表示</span>
                <span class="settings-row__sub">アプリを開いたときに表示するタブを選択</span>
              </span>
            </div>
            <div class="segmented segmented--full settings-row__segmented" role="tablist" aria-label="今月画面の初期表示">
              <button
                type="button"
                role="tab"
                aria-selected="${state.monthDefaultView === 'calendar'}"
                class="segmented__btn ${state.monthDefaultView === 'calendar' ? 'is-active' : ''}"
                data-default-month-view="calendar"
              >カレンダー</button>
              <button
                type="button"
                role="tab"
                aria-selected="${state.monthDefaultView === 'chart'}"
                class="segmented__btn ${state.monthDefaultView === 'chart' ? 'is-active' : ''}"
                data-default-month-view="chart"
              >グラフ</button>
            </div>
          </div>
        </div>
      </section>

      <!-- サポート・情報 -->
      <section class="settings-section">
        <h2 class="settings-section__title">サポート・情報</h2>
        <div class="card card--list">
          <button type="button" class="settings-row" id="open-guide-btn">
            <span class="settings-row__icon settings-row__icon--amber">${renderUiIcon('bookHelp', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label">使い方ガイド</span>
              <span class="settings-row__sub">操作方法・スワイプ・検索・JSON/CSV/GitHubバックアップ</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-changelog-btn">
            <span class="settings-row__icon settings-row__icon--purple">
              ${renderUiIcon('history', 'settings-row__svg')}
              ${showVersionNotify ? '<span class="settings-row__dot" aria-label="バージョン更新通知あり"></span>' : ''}
            </span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">バージョン履歴</span>
                <span class="badge-pill badge-pill--muted tabular-nums">v${APP_VERSION}</span>
                ${
                  pendingAppUpdate
                    ? '<span class="badge-pill badge-pill--danger">更新あり</span>'
                    : unreadChangelog
                      ? '<span class="badge-pill badge-pill--danger">NEW</span>'
                      : ''
                }
              </span>
              <span class="settings-row__sub">${escapeHtml(changelogSubText)}</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          ${
            appUrl
              ? `
                <div class="settings-url-item">
                  <button type="button" class="settings-row" id="copy-app-url-btn" aria-label="アプリのURLをコピー">
                    <span class="settings-row__icon settings-row__icon--sky">${renderUiIcon('link', 'settings-row__svg')}</span>
                    <span class="settings-row__body">
                      <span class="settings-row__label">アプリのURL</span>
                      <span class="settings-row__sub settings-row__sub--url">${escapeHtml(appUrl)}</span>
                    </span>
                    <span class="settings-url-pill" id="copy-app-url-pill">
                      ${renderUiIcon('copy', 'settings-url-pill__svg')}
                      <span id="copy-app-url-label">コピー</span>
                    </span>
                  </button>
                  ${
                    canWebShare
                      ? `
                        <button type="button" class="settings-url-share-btn" id="share-app-url-btn" aria-label="アプリのURLを共有">
                          ${renderUiIcon('share', 'settings-url-share-btn__svg')}
                        </button>
                      `
                      : ''
                  }
                </div>
              `
              : ''
          }
        </div>
      </section>

      <!-- ローカルデータ情報 -->
      <section class="settings-section">
        <h2 class="settings-section__title">この端末のデータ</h2>
        <div class="card settings-card settings-card--compact">
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">保存済み明細</span>
            <span class="settings-meta-row__val tabular-nums">${state.transactions.length.toLocaleString('ja-JP')}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">データ容量</span>
            <span class="settings-meta-row__val tabular-nums">${escapeHtml(formatByteSize(getLocalDataByteSize()))}</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">保存先</span>
            <span class="settings-meta-row__val">${
              ghConfig && ghConfig.autoSync
                ? '端末内 ＋ GitHub（非公開）'
                : '端末内のみ（IndexedDB）'
            }</span>
          </div>
        </div>
      </section>

      <!-- 家計簿の初期化（まがまがしいオーラ枠・見出し表記なし） -->
      <section class="settings-section settings-section--danger" aria-label="家計簿の初期化">
        <div class="card danger-card danger-card--ominous">
          <div class="danger-card__body">
            <p class="danger-card__title">家計簿を初期化する</p>
            <p class="danger-card__desc">
              すべての収支記録とカテゴリ設定を削除し、アプリを最初の状態に戻します。この操作は元に戻せません。
            </p>
          </div>
          <button type="button" class="btn btn--danger-outline btn--full danger-card__btn" id="open-reset-btn">
            ${renderUiIcon('trash', 'btn__svg')}
            <span>家計簿を初期化する</span>
          </button>
        </div>
      </section>
    </div>
  `;

  const noticeBtn = document.getElementById('settings-backup-notice');
  if (noticeBtn) {
    noticeBtn.addEventListener('click', () => navigateTo('#/settings/backup'));
  }
  document.getElementById('open-categories-btn').addEventListener('click', () => {
    navigateTo('#/settings/categories');
  });
  document.getElementById('open-recurring-btn').addEventListener('click', () => {
    navigateTo('#/settings/recurring');
  });
  document.getElementById('open-backup-btn').addEventListener('click', () => {
    navigateTo('#/settings/backup');
  });
  document.getElementById('open-trash-btn').addEventListener('click', () => {
    navigateTo('#/settings/trash');
  });
  dom.main.querySelectorAll('[data-default-month-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-default-month-view');
      if (next === state.monthDefaultView) return;
      state.monthDefaultView = next;
      state.monthMainTab = next;
      saveStringPref(MONTH_DEFAULT_VIEW_KEY, next);
      renderSettingsView();
      showToast(
        `今月画面の初期表示を「${next === 'calendar' ? 'カレンダー' : 'グラフ'}」に変更しました`,
        'info',
        2000
      );
    });
  });
  document.getElementById('open-guide-btn').addEventListener('click', () => {
    navigateTo('#/settings/guide');
  });
  document.getElementById('open-changelog-btn').addEventListener('click', () => {
    navigateTo('#/settings/changelog');
  });

  const copyUrlBtn = document.getElementById('copy-app-url-btn');
  if (copyUrlBtn && appUrl) {
    let urlCopyTimer = null;
    copyUrlBtn.addEventListener('click', async () => {
      const ok = await copyTextToClipboard(appUrl);
      const pill = document.getElementById('copy-app-url-pill');
      const label = document.getElementById('copy-app-url-label');
      if (ok) {
        if (pill && label) {
          pill.classList.add('is-copied');
          pill.innerHTML = `${renderUiIcon('check', 'settings-url-pill__svg')}<span id="copy-app-url-label">コピー済</span>`;
          if (urlCopyTimer) clearTimeout(urlCopyTimer);
          urlCopyTimer = window.setTimeout(() => {
            const p = document.getElementById('copy-app-url-pill');
            if (p) {
              p.classList.remove('is-copied');
              p.innerHTML = `${renderUiIcon('copy', 'settings-url-pill__svg')}<span id="copy-app-url-label">コピー</span>`;
            }
          }, 2000);
        }
        showToast('アプリのURLをコピーしました', 'success', 2000);
      } else {
        showToast('URLのコピーに失敗しました', 'error');
      }
    });
  }

  const shareUrlBtn = document.getElementById('share-app-url-btn');
  if (shareUrlBtn && appUrl && canWebShare) {
    shareUrlBtn.addEventListener('click', async () => {
      try {
        await navigator.share({ title: '家計簿', url: appUrl });
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        const ok = await copyTextToClipboard(appUrl);
        if (ok) showToast('アプリのURLをコピーしました', 'success', 2000);
      }
    });
  }

  document.getElementById('open-reset-btn').addEventListener('click', () => {
    openResetFlowDialog();
  });
}

function waitForWorkerInstalled(worker, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!worker || worker.state === 'installed' || worker.state === 'activated') {
      resolve(true);
      return;
    }
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => done(false), timeoutMs);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' || worker.state === 'activated') {
        done(true);
      } else if (worker.state === 'redundant') {
        done(false);
      }
    });
  });
}

function requestSwForceRefresh(activeWorker, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!activeWorker) {
      resolve(false);
      return;
    }
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(false), timeoutMs);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(Boolean(event.data && event.data.ok));
    };
    try {
      activeWorker.postMessage({ type: 'FORCE_REFRESH' }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

async function handleManualAppRefresh(btnEl) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.classList.add('is-spinning');
  }

  try {
    if (state.waitingWorker) {
      state.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      return;
    }

    if ('serviceWorker' in navigator) {
      const reg =
        state.swRegistration ||
        (await navigator.serviceWorker.getRegistration('./'));

      if (reg) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          return;
        }

        if (navigator.onLine) {
          await reg.update().catch(() => {});

          if (reg.installing) {
            await waitForWorkerInstalled(reg.installing, 8000);
          }

          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            return;
          }

          // SW更新がなくても、現在キャッシュ中の全アセットをHTTPキャッシュ無視で最新化
          if (reg.active) {
            await requestSwForceRefresh(reg.active, 8000);
          }
        }
      }
    }
  } catch {
    // オフライン等でもそのまま通常リロードへフォールバック
  }

  window.location.reload();
}

/* ============================================================================
 * GitHub 非公開リポジトリ自動バックアップ・復元制御（v2.3.0）
 * ========================================================================== */

const GITHUB_AUTO_SYNC_DEBOUNCE_MS = 2500;
const GITHUB_REMOTE_CHECK_COOLDOWN_MS = 30000;
const githubSyncRuntime = {
  timer: null,
  inFlight: false,
  pendingRerun: false,
  checkingRemote: false,
  lastRemoteCheckAt: 0,
  promptedRemoteSha: null,
  remotePromptOpen: false,
};

function cancelGithubAutoSyncTimer() {
  if (githubSyncRuntime.timer) {
    clearTimeout(githubSyncRuntime.timer);
    githubSyncRuntime.timer = null;
  }
}

function refreshGithubUiIfVisible() {
  renderBottomNav();
  if (!state.route) return;
  if (state.route.view === 'backup' && !state.githubEditingConfig) {
    renderBackupView();
  } else if (state.route.view === 'settings') {
    renderSettingsView();
  }
}

function setupGithubSyncLifecycle() {
  setOnDataMutated(() => {
    scheduleGithubAutoBackup();
  });

  window.addEventListener('online', () => {
    checkGithubRemoteUpdate({ trigger: 'online' }).then((hasRemoteUpdate) => {
      if (!hasRemoteUpdate) {
        flushPendingGithubBackupIfNeeded();
      }
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkGithubRemoteUpdate({ trigger: 'visibility' }).then((hasRemoteUpdate) => {
        if (!hasRemoteUpdate) {
          flushPendingGithubBackupIfNeeded();
        }
      });
    }
  });
}

async function promptGithubRemoteUpdate(pending) {
  const config = getGithubSyncConfig();
  if (!config || !pending || !pending.sha) return;
  if (githubSyncRuntime.remotePromptOpen) return;
  if (githubSyncRuntime.promptedRemoteSha === pending.sha) return;

  // ボトムシートや他の確認ダイアログが開いている最中は割り込まず、トーストとバッジで通知
  if (!dom.sheetOverlay.hidden || !dom.dialogOverlay.hidden) {
    githubSyncRuntime.promptedRemoteSha = pending.sha;
    showToast('GitHub に新しいバックアップデータがあります', 'info', 5500, {
      label: '確認',
      onClick: () => navigateTo('#/settings/backup'),
    });
    return;
  }

  githubSyncRuntime.remotePromptOpen = true;
  githubSyncRuntime.promptedRemoteSha = pending.sha;
  try {
    const ghState = getGithubSyncState();
    const lines = [
      `GitHub（${config.owner}/${config.repo}）に、この端末へまだダウンロードされていない更新データがあります。`,
    ];
    if (pending.updatedAt) {
      lines.push(`更新日時: ${formatDateTimeLabel(pending.updatedAt)}`);
    }
    if (ghState.dirty) {
      lines.push('※この端末に未送信の変更があります。ダウンロードすると現在の端末データは上書きされます。');
    } else {
      lines.push('ダウンロードすると現在の端末データは GitHub の最新データで上書きされます。');
    }
    lines.push('\n今すぐダウンロードして反映しますか？');

    const confirmed = await showConfirmDialog({
      title: 'GitHub に新しいデータがあります',
      message: lines.join('\n'),
      confirmLabel: 'ダウンロードする',
      cancelLabel: 'あとで',
      destructive: false,
    });
    if (confirmed) {
      await handleGithubRestore({ skipConfirm: true });
    }
  } finally {
    githubSyncRuntime.remotePromptOpen = false;
  }
}

async function checkGithubRemoteUpdate({ trigger = 'launch', force = false } = {}) {
  const config = getGithubSyncConfig();
  if (!config) {
    state.githubPendingRemoteUpdate = null;
    return false;
  }
  if (!navigator.onLine || githubSyncRuntime.inFlight || githubSyncRuntime.checkingRemote) {
    return Boolean(state.githubPendingRemoteUpdate);
  }
  const now = Date.now();
  if (
    !force &&
    trigger === 'visibility' &&
    now - githubSyncRuntime.lastRemoteCheckAt < GITHUB_REMOTE_CHECK_COOLDOWN_MS
  ) {
    return Boolean(state.githubPendingRemoteUpdate);
  }

  githubSyncRuntime.checkingRemote = true;
  githubSyncRuntime.lastRemoteCheckAt = now;

  try {
    const ghState = getGithubSyncState();
    const result = await checkRemoteGithubBackup(config, {
      knownSha: ghState.lastSyncedSha,
      lastSyncedAt: ghState.lastSyncedAt,
    });

    if (result.shouldAdoptSha && result.sha) {
      updateGithubSyncState({ lastSyncedSha: result.sha });
    }

    if (result.hasUpdate && result.sha) {
      cancelGithubAutoSyncTimer();
      const pending = {
        sha: result.sha,
        updatedAt: result.updatedAt || null,
        size: result.size || 0,
      };
      state.githubPendingRemoteUpdate = pending;
      refreshGithubUiIfVisible();
      void promptGithubRemoteUpdate(pending);
      return true;
    }

    if (state.githubPendingRemoteUpdate) {
      state.githubPendingRemoteUpdate = null;
      refreshGithubUiIfVisible();
    }
    return false;
  } catch (err) {
    // 起動・復帰時の自動チェック失敗はサイレントにスキップ（手動操作時は通常通りエラー表示）
    console.warn('[GitHubRemoteCheck]', err);
    return Boolean(state.githubPendingRemoteUpdate);
  } finally {
    githubSyncRuntime.checkingRemote = false;
  }
}

function flushPendingGithubBackupIfNeeded() {
  const config = getGithubSyncConfig();
  if (!config || !config.autoSync) return;
  const syncState = getGithubSyncState();
  if (!syncState.dirty || !navigator.onLine) return;
  scheduleGithubAutoBackup({ immediate: true });
}

function scheduleGithubAutoBackup({ immediate = false } = {}) {
  const config = getGithubSyncConfig();
  if (!config || !config.autoSync) return;

  updateGithubSyncState({ dirty: true });
  cancelGithubAutoSyncTimer();

  if (!navigator.onLine || githubSyncRuntime.remotePromptOpen || githubSyncRuntime.checkingRemote) {
    refreshGithubUiIfVisible();
    return;
  }

  if (githubSyncRuntime.inFlight) {
    githubSyncRuntime.pendingRerun = true;
    return;
  }

  const delay = immediate ? 0 : GITHUB_AUTO_SYNC_DEBOUNCE_MS;
  githubSyncRuntime.timer = window.setTimeout(() => {
    githubSyncRuntime.timer = null;
    runGithubBackup({ manual: false });
  }, delay);
}

async function runGithubBackup({ manual = false, forceEmpty = false } = {}) {
  const config = getGithubSyncConfig();
  if (!config) return false;
  if (!manual && (githubSyncRuntime.remotePromptOpen || githubSyncRuntime.checkingRemote)) {
    return false;
  }

  if (githubSyncRuntime.inFlight) {
    if (manual) {
      showToast('現在 GitHub へバックアップ中です', 'info', 2000);
    } else {
      githubSyncRuntime.pendingRerun = true;
    }
    return false;
  }

  if (!navigator.onLine) {
    updateGithubSyncState({ dirty: true });
    if (manual) {
      showToast('オフラインのため送信できません。通信接続後に再度お試しください。', 'error', 3500);
    }
    refreshGithubUiIfVisible();
    return false;
  }

  cancelGithubAutoSyncTimer();

  // 手動実行時：ローカル明細0件で GitHub 側に既存バックアップがある場合は誤上書きを確認
  if (manual && !forceEmpty && state.transactions.length === 0) {
    try {
      const check = await testGithubConnection(config);
      if (check.fileExists) {
        const confirmed = await showConfirmDialog({
          title: '空データで上書き確認',
          message: `現在この端末には明細が0件です。\nGitHub（${config.owner}/${config.repo} の ${config.path}）上の既存バックアップを上書きしてよろしいですか？`,
          confirmLabel: '上書きする',
          destructive: true,
        });
        if (!confirmed) return false;
      }
    } catch (err) {
      updateGithubSyncState({ lastError: err.message || '接続確認に失敗しました。' });
      refreshGithubUiIfVisible();
      await showAlertDialog('GitHub バックアップ失敗', err.message || '接続確認に失敗しました。');
      return false;
    }
  }

  githubSyncRuntime.inFlight = true;
  githubSyncRuntime.pendingRerun = false;
  state.githubSyncBusy = true;
  refreshGithubUiIfVisible();

  try {
    const [categories, transactions, templates, recurring] = await Promise.all([
      getAllCategories(),
      getAllTransactions(),
      getAllTemplates(),
      getAllRecurringRules(),
    ]);
    const jsonText = buildBackupJson(categories, transactions, templates, recurring);
    const res = await uploadBackupToGithub(config, jsonText);

    setLastBackupAt(res.syncedAt);
    state.githubPendingRemoteUpdate = null;
    githubSyncRuntime.promptedRemoteSha = null;
    updateGithubSyncState({
      lastSyncedAt: res.syncedAt,
      lastSyncedSha: res.sha || getGithubSyncState().lastSyncedSha,
      dirty: githubSyncRuntime.pendingRerun,
      lastError: '',
    });

    if (manual) {
      showToast('GitHub にバックアップを上書き保存しました', 'success');
    }
    return true;
  } catch (err) {
    console.error('[GitHubSync]', err);
    if (err && err.isNetworkError && !manual) {
      // 自動バックアップ時のオフライン・一時的切断はサイレントで次回再試行
      updateGithubSyncState({ dirty: true });
    } else {
      const msg = err?.message || 'GitHub への保存に失敗しました。';
      updateGithubSyncState({ dirty: true, lastError: msg });
      if (manual) {
        await showAlertDialog('GitHub バックアップ失敗', msg);
      } else {
        showToast(`GitHub自動バックアップ失敗: ${msg}`, 'error', 5000);
      }
    }
    return false;
  } finally {
    githubSyncRuntime.inFlight = false;
    state.githubSyncBusy = false;
    const shouldRerun = githubSyncRuntime.pendingRerun;
    githubSyncRuntime.pendingRerun = false;
    refreshGithubUiIfVisible();
    if (shouldRerun) {
      scheduleGithubAutoBackup({ immediate: true });
    }
  }
}

async function handleGithubRestore({ skipConfirm = false } = {}) {
  const config = getGithubSyncConfig();
  if (!config) return;
  if (githubSyncRuntime.inFlight) {
    showToast('現在 GitHub と同期中です。少しお待ちください。', 'info', 2000);
    return;
  }
  if (!navigator.onLine) {
    showToast('オフラインのため GitHub から読み込めません。', 'error', 3500);
    return;
  }

  githubSyncRuntime.inFlight = true;
  state.githubSyncBusy = true;
  refreshGithubUiIfVisible();

  let downloaded;
  try {
    downloaded = await downloadBackupFromGithub(config);
  } catch (err) {
    console.error('[GitHubRestore]', err);
    const msg = err?.message || 'GitHub からの読み込みに失敗しました。';
    updateGithubSyncState({ lastError: msg });
    githubSyncRuntime.inFlight = false;
    state.githubSyncBusy = false;
    refreshGithubUiIfVisible();
    await showAlertDialog('GitHub 復元エラー', msg);
    return;
  }

  githubSyncRuntime.inFlight = false;
  state.githubSyncBusy = false;
  refreshGithubUiIfVisible();

  const result = validateBackupJson(downloaded.jsonText);
  if (!result.ok) {
    await showAlertDialog(
      '復元できません',
      `GitHub 上のファイル形式が不正です。\n${result.error}\n\n現在のデータは変更されていません。`
    );
    return;
  }

  const tplCount = result.templates ? result.templates.length : 0;
  const recCount = result.recurring ? result.recurring.length : 0;
  const extraMsg = [
    tplCount > 0 ? `定型 ${tplCount} 件` : '',
    recCount > 0 ? `固定費 ${recCount} 件` : '',
  ]
    .filter(Boolean)
    .join('、');
  const tplMsg = extraMsg ? `、${extraMsg}` : '';

  if (!skipConfirm) {
    const confirmed = await showConfirmDialog({
      title: 'GitHub から復元',
      message: `GitHub（${config.owner}/${config.repo}）のバックアップで現在のデータをすべて上書きします（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件${tplMsg}）。実行しますか？`,
      confirmLabel: '上書きして復元',
      destructive: true,
    });
    if (!confirmed) return;
  }

  try {
    cancelGithubAutoSyncTimer();
    await restoreAllData(
      result.categories,
      result.transactions,
      result.templates || [],
      result.recurring || []
    );
    await reloadMemoryState();
    const nowIso = new Date().toISOString();
    setLastBackupAt(nowIso);
    state.githubPendingRemoteUpdate = null;
    githubSyncRuntime.promptedRemoteSha = null;
    updateGithubSyncState({
      lastSyncedAt: nowIso,
      lastSyncedSha: downloaded.sha || null,
      dirty: false,
      lastError: '',
    });
    renderBottomNav();
    showToast(
      `GitHub から復元しました（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件${tplMsg}）`,
      'success'
    );
    renderCurrentRoute('none');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      await showAlertDialog(
        '復元に失敗しました',
        'データベースへの書き込み中にエラーが発生しました。既存データはロールバックにより保護されています。'
      );
    }
  }
}

function renderBackupView() {
  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="backup-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">バックアップ・出力</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('backup-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const lastBackupIso = getLastBackupAt();
  const daysElapsed = daysSinceIso(lastBackupIso);
  const shouldRecommendBackup =
    state.transactions.length > 0 && daysElapsed >= 30;

  const ghConfig = getGithubSyncConfig();
  const ghState = getGithubSyncState();
  const pendingRemote = state.githubPendingRemoteUpdate;
  const showGhForm = !ghConfig || state.githubEditingConfig;

  let ghStatusBadgeHtml = '<span class="badge-pill badge-pill--muted">未設定</span>';
  if (ghConfig) {
    if (state.githubSyncBusy) {
      ghStatusBadgeHtml = '<span class="badge-pill">同期中...</span>';
    } else if (pendingRemote) {
      ghStatusBadgeHtml = '<span class="badge-pill badge-pill--warn">更新あり</span>';
    } else if (ghState.lastError) {
      ghStatusBadgeHtml = '<span class="badge-pill badge-pill--danger">エラー</span>';
    } else if (ghConfig.autoSync && ghState.dirty) {
      ghStatusBadgeHtml = '<span class="badge-pill badge-pill--warn">未同期あり</span>';
    } else if (ghConfig.autoSync) {
      ghStatusBadgeHtml = '<span class="badge-pill badge-pill--success">自動同期ON</span>';
    } else {
      ghStatusBadgeHtml = '<span class="badge-pill badge-pill--muted">手動のみ</span>';
    }
  }

  const formDraft = state.githubFormDraft || {
    repoInput: ghConfig ? `${ghConfig.owner}/${ghConfig.repo}` : '',
    branch: ghConfig ? ghConfig.branch : 'main',
    path: ghConfig ? ghConfig.path : 'backup.json',
    token: ghConfig ? ghConfig.token : '',
    autoSync: ghConfig ? ghConfig.autoSync : true,
  };

  const githubGuideHtml = `
    <details class="github-guide">
      <summary class="github-guide__summary">初回セットアップ手順（Fine-grained トークン）</summary>
      <ol class="github-guide__steps">
        <li>GitHub でバックアップ専用の <strong>Private（非公開）</strong> リポジトリを作成します（例：<code>kakeibo-backup</code>／作成時に <em>Add a README file</em> を ON）。</li>
        <li>GitHub の <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong> で新しいトークンを作成します。</li>
        <li>Repository access で <strong>Only select repositories</strong> を選び、作成した非公開リポジトリだけを指定します。</li>
        <li>Permissions → Repository permissions → <strong>Contents</strong> を <strong>Read and write</strong> にして生成したトークンを下に入力します。</li>
      </ol>
      <button type="button" class="github-text-link github-guide__more-link" id="open-backup-guide-btn">
        図解付きの詳しいガイドを見る →
      </button>
    </details>
  `;

  const githubCardHtml = showGhForm
    ? `
      <div class="card settings-card">
        <div class="github-card-head">
          <span class="github-card-head__title">GitHub リポジトリ連携</span>
          ${ghStatusBadgeHtml}
        </div>
        <p class="settings-help">
          非公開リポジトリ上の同じ JSON ファイルへ毎回自動で上書き保存します。設定情報とトークンはこの端末内だけに保存され、バックアップデータには含まれません。
        </p>
        ${githubGuideHtml}
        <form id="github-config-form" class="github-form" novalidate>
          <div class="field-group">
            <label class="field-label" for="gh-repo-input">非公開リポジトリ（ユーザー名/リポジトリ名）</label>
            ${renderClearableInputHtml(
              'gh-repo-input',
              `<input
                type="text"
                id="gh-repo-input"
                class="text-input"
                placeholder="例: username/kakeibo-backup"
                autocomplete="off"
                autocapitalize="off"
                autocorrect="off"
                spellcheck="false"
                value="${escapeHtml(formDraft.repoInput)}"
              >`,
              Boolean(formDraft.repoInput)
            )}
          </div>
          <div class="github-form__row">
            <div class="field-group">
              <label class="field-label" for="gh-branch-input">ブランチ</label>
              ${renderClearableInputHtml(
                'gh-branch-input',
                `<input
                  type="text"
                  id="gh-branch-input"
                  class="text-input"
                  placeholder="main"
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck="false"
                  value="${escapeHtml(formDraft.branch)}"
                >`,
                Boolean(formDraft.branch)
              )}
            </div>
            <div class="field-group">
              <label class="field-label" for="gh-path-input">ファイル名</label>
              ${renderClearableInputHtml(
                'gh-path-input',
                `<input
                  type="text"
                  id="gh-path-input"
                  class="text-input"
                  placeholder="backup.json"
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck="false"
                  value="${escapeHtml(formDraft.path)}"
                >`,
                Boolean(formDraft.path)
              )}
            </div>
          </div>
          <div class="field-group">
            <label class="field-label" for="gh-token-input">Personal Access Token（Fine-grained）</label>
            <div class="password-input-wrap">
              <input
                type="${state.githubTokenVisible ? 'text' : 'password'}"
                id="gh-token-input"
                class="text-input password-input-wrap__field"
                placeholder="github_pat_..."
                autocomplete="off"
                autocapitalize="off"
                autocorrect="off"
                spellcheck="false"
                value="${escapeHtml(formDraft.token)}"
              >
              <button
                type="button"
                class="input-clear-btn input-clear-btn--before-toggle"
                data-clear-input="gh-token-input"
                aria-label="入力をクリア"
                ${formDraft.token ? '' : 'hidden'}
              >${renderUiIcon('close', 'input-clear-btn__svg')}</button>
              <button
                type="button"
                class="password-toggle-btn"
                id="gh-token-toggle-btn"
                aria-label="${state.githubTokenVisible ? 'トークンを隠す' : 'トークンを表示'}"
              >
                ${renderUiIcon(state.githubTokenVisible ? 'eyeOff' : 'eye', 'password-toggle-btn__svg')}
              </button>
            </div>
          </div>
          <label class="toggle-row" for="gh-auto-sync-checkbox">
            <span class="toggle-row__text">
              <span class="toggle-row__label">変更時に自動バックアップ</span>
              <span class="toggle-row__sub">記録やカテゴリを変更すると自動で上書き保存</span>
            </span>
            <span class="ios-switch">
              <input
                type="checkbox"
                id="gh-auto-sync-checkbox"
                class="ios-switch__input"
                ${formDraft.autoSync ? 'checked' : ''}
              >
              <span class="ios-switch__track" aria-hidden="true"></span>
            </span>
          </label>
          <p id="gh-form-error" class="field-error" role="alert"></p>
          <div class="settings-btn-stack">
            <button type="submit" class="btn btn--primary btn--full" id="gh-save-config-btn" ${state.githubSyncBusy ? 'disabled' : ''}>
              ${renderUiIcon('cloudUpload', 'btn__svg')}
              <span id="gh-save-config-label">接続テストして保存</span>
            </button>
            ${
              ghConfig
                ? '<button type="button" class="btn btn--secondary btn--full" id="gh-cancel-edit-btn">キャンセル</button>'
                : ''
            }
          </div>
        </form>
      </div>
    `
    : `
      <div class="card settings-card">
        <div class="github-card-head">
          <span class="github-card-head__title">GitHub リポジトリ連携</span>
          ${ghStatusBadgeHtml}
        </div>
        <div class="github-meta-list">
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">保存先</span>
            <span class="settings-meta-row__val github-meta-mono">${escapeHtml(ghConfig.owner)}/${escapeHtml(ghConfig.repo)}</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">対象ファイル</span>
            <span class="settings-meta-row__val github-meta-mono">${escapeHtml(ghConfig.branch)} : ${escapeHtml(ghConfig.path)}</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">最終同期</span>
            <span class="settings-meta-row__val tabular-nums">${escapeHtml(formatDateTimeLabel(ghState.lastSyncedAt))}</span>
          </div>
        </div>
        ${
          pendingRemote
            ? `
              <div class="github-remote-banner" role="status">
                <div class="github-remote-banner__body">
                  <span class="github-remote-banner__title">未ダウンロードの更新データがあります</span>
                  <span class="github-remote-banner__sub tabular-nums">
                    ${
                      pendingRemote.updatedAt
                        ? `GitHub 最終更新: ${escapeHtml(formatDateTimeLabel(pendingRemote.updatedAt))}`
                        : '別端末などから更新されたバックアップが保存されています'
                    }
                  </span>
                </div>
                <button type="button" class="btn btn--primary github-remote-banner__btn" id="gh-download-pending-btn" ${state.githubSyncBusy ? 'disabled' : ''}>
                  ${renderUiIcon('cloudDownload', 'btn__svg')}
                  <span>ダウンロード</span>
                </button>
              </div>
            `
            : ''
        }
        ${
          ghState.lastError
            ? `
              <div class="github-error-box" role="alert">
                <span class="github-error-box__icon">${renderUiIcon('alert', 'github-error-box__svg')}</span>
                <span class="github-error-box__text">${escapeHtml(ghState.lastError)}</span>
              </div>
            `
            : ''
        }
        <label class="toggle-row" for="gh-auto-sync-live">
          <span class="toggle-row__text">
            <span class="toggle-row__label">変更時に自動バックアップ</span>
            <span class="toggle-row__sub">オフライン中の変更もオンライン復帰時に自動送信</span>
          </span>
          <span class="ios-switch">
            <input
              type="checkbox"
              id="gh-auto-sync-live"
              class="ios-switch__input"
              ${ghConfig.autoSync ? 'checked' : ''}
            >
            <span class="ios-switch__track" aria-hidden="true"></span>
          </span>
        </label>
        <div class="settings-btn-stack">
          <button type="button" class="btn btn--primary btn--full" id="gh-backup-now-btn" ${state.githubSyncBusy ? 'disabled' : ''}>
            ${renderUiIcon('cloudUpload', 'btn__svg')}
            <span>${state.githubSyncBusy ? '同期中...' : '今すぐ GitHub にバックアップ'}</span>
          </button>
          <button type="button" class="btn btn--secondary btn--full" id="gh-restore-now-btn" ${state.githubSyncBusy ? 'disabled' : ''}>
            ${renderUiIcon('cloudDownload', 'btn__svg')}
            <span>GitHub から復元</span>
          </button>
        </div>
        <div class="github-footer-links">
          <button type="button" class="github-text-link" id="gh-edit-config-btn" ${state.githubSyncBusy ? 'disabled' : ''}>連携設定を編集</button>
          <button type="button" class="github-text-link github-text-link--danger" id="gh-disconnect-btn" ${state.githubSyncBusy ? 'disabled' : ''}>連携を解除</button>
        </div>
      </div>
    `;

  const availableYears = getAvailableFiscalYears();
  if (
    state.csvExportRange !== 'all' &&
    !availableYears.includes(Number(state.csvExportRange))
  ) {
    state.csvExportRange = 'all';
  }

  const csvOptionsHtml = [
    `<option value="all" ${state.csvExportRange === 'all' ? 'selected' : ''}>全期間（${state.transactions.length}件）</option>`,
    ...availableYears.map((fy) => {
      const cnt = state.transactions.filter((t) => t.fiscalYear === fy).length;
      const sel = String(state.csvExportRange) === String(fy) ? 'selected' : '';
      return `<option value="${fy}" ${sel}>${fy}年度（4月〜3月・${cnt}件）</option>`;
    }),
  ].join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <!-- GitHub 自動バックアップ -->
      <section class="settings-section">
        <h2 class="settings-section__title">GitHub 自動バックアップ</h2>
        ${githubCardHtml}
      </section>

      <!-- 手動 JSONバックアップ・復元 -->
      <section class="settings-section">
        <h2 class="settings-section__title">手動バックアップと復元（JSON）</h2>
        ${
          shouldRecommendBackup
            ? `
            <div class="notice-banner" role="status">
              <span class="notice-banner__icon">${renderUiIcon('alert', 'notice-banner__svg')}</span>
              <p class="notice-banner__text">
                ${
                  lastBackupIso
                    ? '前回のバックアップから30日以上経過しています。'
                    : 'まだバックアップが作成されていません。'
                }端末変更やブラウザ消去に備え、バックアップの保存をおすすめします。
              </p>
            </div>
          `
            : ''
        }
        <div class="card settings-card">
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">最終バックアップ</span>
            <span class="settings-meta-row__val tabular-nums">${escapeHtml(formatDateTimeLabel(lastBackupIso))}</span>
          </div>
          <div class="settings-btn-stack">
            <button type="button" class="btn btn--secondary btn--full" id="export-json-btn">
              ${renderUiIcon('download', 'btn__svg')}
              <span>JSONファイルをダウンロード</span>
            </button>
            <button type="button" class="btn btn--secondary btn--full" id="import-json-btn">
              ${renderUiIcon('upload', 'btn__svg')}
              <span>JSONファイルから復元</span>
            </button>
            <input type="file" id="import-json-input" accept=".json,application/json" hidden>
          </div>
          <p class="settings-help">
            カテゴリ設定と全期間の明細を1つのJSONファイルに保存します。復元時は現在のデータをすべて上書きします。
          </p>
        </div>
      </section>

      <!-- CSVエクスポート -->
      <section class="settings-section">
        <h2 class="settings-section__title">表計算ソフト向け出力（CSV）</h2>
        <div class="card settings-card">
          <label class="field-label" for="csv-range-select">出力範囲</label>
          <select id="csv-range-select" class="select-input">
            ${csvOptionsHtml}
          </select>
          <button type="button" class="btn btn--secondary btn--full" id="export-csv-btn">
            ${renderUiIcon('table', 'btn__svg')}
            <span>CSVをダウンロード（Excel対応）</span>
          </button>
          <p class="settings-help">
            Excel・Googleスプレッドシートで文字化けしない UTF-8（BOM付き）形式で出力します。
          </p>
        </div>
      </section>

      <!-- データ情報 -->
      <section class="settings-section">
        <h2 class="settings-section__title">ローカルデータ情報</h2>
        <div class="card settings-card">
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">保存済み明細</span>
            <span class="settings-meta-row__val tabular-nums">${state.transactions.length.toLocaleString('ja-JP')}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">定型明細数</span>
            <span class="settings-meta-row__val tabular-nums">${state.templates.length}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">固定費ルール数</span>
            <span class="settings-meta-row__val tabular-nums">${state.recurringRules.length}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">カテゴリ数</span>
            <span class="settings-meta-row__val tabular-nums">${state.categories.length}件</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">データ容量</span>
            <span class="settings-meta-row__val tabular-nums">${escapeHtml(formatByteSize(getLocalDataByteSize()))}</span>
          </div>
          <div class="settings-meta-row">
            <span class="settings-meta-row__label">データ保存先</span>
            <span class="settings-meta-row__val">${
              ghConfig && ghConfig.autoSync
                ? 'この端末 ＋ GitHub（非公開）'
                : 'この端末のみ（IndexedDB）'
            }</span>
          </div>
          <p class="settings-help">
            ${
              ghConfig
                ? '通常データはこの端末の IndexedDB に保存され、GitHub 連携時は指定したご自身の非公開リポジトリのみにバックアップが保存されます。'
                : 'すべての家計簿データはこの端末内だけに保存され、外部サーバーへ送信されることはありません。'
            }
          </p>
        </div>
      </section>
    </div>
  `;

  // GitHub 連携フォーム／ステータス操作のイベントバインド
  const openBackupGuideBtn = document.getElementById('open-backup-guide-btn');
  if (openBackupGuideBtn) {
    openBackupGuideBtn.addEventListener('click', () => {
      state.guideTab = 'backup';
      navigateTo('#/settings/guide');
    });
  }

  if (showGhForm) {
    const repoInput = document.getElementById('gh-repo-input');
    const branchInput = document.getElementById('gh-branch-input');
    const pathInput = document.getElementById('gh-path-input');
    const tokenInput = document.getElementById('gh-token-input');
    const autoSyncCheckbox = document.getElementById('gh-auto-sync-checkbox');
    const formErrorEl = document.getElementById('gh-form-error');
    const saveBtn = document.getElementById('gh-save-config-btn');
    const saveLabel = document.getElementById('gh-save-config-label');

    const snapshotDraft = () => ({
      repoInput: repoInput.value,
      branch: branchInput.value,
      path: pathInput.value,
      token: tokenInput.value,
      autoSync: autoSyncCheckbox.checked,
    });

    document.getElementById('gh-token-toggle-btn').addEventListener('click', () => {
      state.githubFormDraft = snapshotDraft();
      state.githubTokenVisible = !state.githubTokenVisible;
      renderBackupView();
    });

    const cancelEditBtn = document.getElementById('gh-cancel-edit-btn');
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener('click', () => {
        state.githubEditingConfig = false;
        state.githubTokenVisible = false;
        state.githubFormDraft = null;
        renderBackupView();
      });
    }

    document.getElementById('github-config-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      formErrorEl.textContent = '';

      const parsedRepo = parseRepoInput(repoInput.value);
      if (!parsedRepo.ok) {
        formErrorEl.textContent = parsedRepo.error;
        repoInput.focus();
        return;
      }
      const pathVal = validateRepoFilePath(pathInput.value);
      if (!pathVal.ok) {
        formErrorEl.textContent = pathVal.error;
        pathInput.focus();
        return;
      }
      const token = tokenInput.value.trim();
      if (!token) {
        formErrorEl.textContent = 'Personal Access Token を入力してください。';
        tokenInput.focus();
        return;
      }
      const branch = branchInput.value.trim() || 'main';
      const candidate = {
        owner: parsedRepo.owner,
        repo: parsedRepo.repo,
        branch,
        path: pathVal.path,
        token,
        autoSync: autoSyncCheckbox.checked,
      };

      saveBtn.disabled = true;
      saveLabel.textContent = '接続を確認中...';
      try {
        const check = await testGithubConnection(candidate);
        const saved = saveGithubSyncConfig({
          ...candidate,
          branch: check.branch,
        });
        const prevSha = getGithubSyncState().lastSyncedSha;
        const hasExistingRemoteDiff = Boolean(
          check.fileExists && check.fileSha && check.fileSha !== prevSha
        );
        updateGithubSyncState({ lastError: '', dirty: false });
        state.githubEditingConfig = false;
        state.githubTokenVisible = false;
        state.githubFormDraft = null;
        if (hasExistingRemoteDiff) {
          state.githubPendingRemoteUpdate = {
            sha: check.fileSha,
            updatedAt: null,
            size: check.fileSize || 0,
          };
          githubSyncRuntime.promptedRemoteSha = check.fileSha;
        } else {
          state.githubPendingRemoteUpdate = null;
        }
        renderBottomNav();
        renderBackupView();

        if (hasExistingRemoteDiff) {
          const wantsDownload = await showConfirmDialog({
            title: 'GitHub に既存データがあります',
            message: `GitHub（${saved.owner}/${saved.repo}）に保存済みのバックアップが見つかりました。\n今すぐダウンロードしてこの端末へ反映しますか？（現在の端末データは上書きされます）`,
            confirmLabel: 'ダウンロードする',
            cancelLabel: 'あとで',
          });
          if (wantsDownload) {
            await handleGithubRestore({ skipConfirm: true });
          } else {
            showToast(
              'GitHub に接続しました（あとから「GitHub から復元」で取り込めます）',
              'success',
              3600
            );
          }
        } else if (check.fileExists) {
          showToast('GitHub に接続しました', 'success');
        } else if (saved.autoSync && state.transactions.length > 0) {
          showToast('GitHub に接続しました。初回バックアップを保存します', 'success', 2600);
          runGithubBackup({ manual: false });
        } else {
          showToast('GitHub 連携を設定しました', 'success');
        }
      } catch (err) {
        formErrorEl.textContent = err?.message || '接続テストに失敗しました。';
        saveBtn.disabled = false;
        saveLabel.textContent = '接続テストして保存';
      }
    });
  } else {
    document.getElementById('gh-auto-sync-live').addEventListener('change', (e) => {
      const enabled = e.target.checked;
      saveGithubSyncConfig({ ...ghConfig, autoSync: enabled });
      if (!enabled) {
        cancelGithubAutoSyncTimer();
      } else {
        flushPendingGithubBackupIfNeeded();
      }
      renderBackupView();
      showToast(
        enabled ? '自動バックアップを ON にしました' : '自動バックアップを OFF にしました',
        'info',
        2000
      );
    });

    const downloadPendingBtn = document.getElementById('gh-download-pending-btn');
    if (downloadPendingBtn) {
      downloadPendingBtn.addEventListener('click', () => {
        handleGithubRestore({ skipConfirm: false });
      });
    }

    document.getElementById('gh-backup-now-btn').addEventListener('click', () => {
      runGithubBackup({ manual: true });
    });

    document.getElementById('gh-restore-now-btn').addEventListener('click', () => {
      handleGithubRestore();
    });

    document.getElementById('gh-edit-config-btn').addEventListener('click', () => {
      state.githubEditingConfig = true;
      state.githubTokenVisible = false;
      state.githubFormDraft = null;
      renderBackupView();
    });

    document.getElementById('gh-disconnect-btn').addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: 'GitHub 連携を解除',
        message: 'この端末から GitHub の接続設定とトークンを削除します。\n※GitHub 上に保存済みのバックアップファイル自体は削除されません。',
        confirmLabel: '連携を解除',
        destructive: true,
      });
      if (!confirmed) return;
      cancelGithubAutoSyncTimer();
      clearGithubSyncConfig();
      state.githubPendingRemoteUpdate = null;
      githubSyncRuntime.promptedRemoteSha = null;
      state.githubEditingConfig = false;
      state.githubTokenVisible = false;
      state.githubFormDraft = null;
      renderBottomNav();
      renderBackupView();
      showToast('GitHub 連携を解除しました', 'info');
    });
  }

  document.getElementById('export-json-btn').addEventListener('click', () => {
    try {
      const { filename } = downloadBackupJson(
        state.allCategories,
        state.allTransactions,
        state.allTemplates,
        state.allRecurringRules
      );
      showToast(`${filename} を保存しました`, 'success');
      renderBackupView();
    } catch (err) {
      console.error(err);
      showToast('JSONバックアップの出力に失敗しました。', 'error');
    }
  });

  const fileInput = document.getElementById('import-json-input');
  document.getElementById('import-json-btn').addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    await handleJsonImportFile(file);
  });

  const csvSelect = document.getElementById('csv-range-select');
  csvSelect.addEventListener('change', () => {
    state.csvExportRange = csvSelect.value;
  });

  document.getElementById('export-csv-btn').addEventListener('click', () => {
    try {
      const range =
        state.csvExportRange === 'all' ? 'all' : Number(state.csvExportRange);
      const { filename } = downloadCsv(
        state.transactions,
        state.categories,
        range
      );
      showToast(`${filename} を出力しました`, 'success');
    } catch (err) {
      console.error(err);
      showToast('CSVの出力に失敗しました。', 'error');
    }
  });
}

function renderGuideView() {
  const activeTab = state.guideTab === 'backup' ? 'backup' : 'usage';

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="guide-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">使い方ガイド</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('guide-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const navItems =
    activeTab === 'backup'
      ? [
          { id: 'guide-bk-overview', label: '保存・比較' },
          { id: 'guide-bk-github', label: 'GitHub仕組み' },
          { id: 'guide-bk-gh-setup', label: 'GitHub設定' },
          { id: 'guide-bk-gh-multi', label: '複数端末共有' },
          { id: 'guide-bk-json-csv', label: 'JSON・CSV' },
        ]
      : [
          { id: 'guide-add', label: '記録する' },
          { id: 'guide-shortcuts', label: '定型・履歴・固定費' },
          { id: 'guide-list', label: '検索・スワイプ' },
          { id: 'guide-charts', label: 'カレンダー・年間' },
          { id: 'guide-category', label: 'カテゴリ' },
          { id: 'guide-trash', label: 'ゴミ箱' },
          { id: 'guide-nav', label: '画面操作' },
          { id: 'guide-home', label: 'ホーム画面' },
        ];

  const usageBodyHtml = `
    <!-- 1. 記録をつける -->
    <article class="card guide-card" id="guide-add">
      <h2 class="guide-card__title">記録をつける（電卓・名前・同時定型登録）</h2>
      <figure class="guide-figure">
        <img
          src="./guide/step-add.png"
          alt="収支を追加する画面の操作手順"
          class="guide-figure__img"
          width="720"
          height="639"
        >
      </figure>
      <p class="guide-card__text">
        右下の <strong>＋</strong> ボタン（またはカレンダーの日付を <strong>長押し</strong>）から金額とカテゴリを選んで保存します。入力中の金額は <strong>3桁コンマ</strong> 付きで表示され、文字・数値入力欄の右端にある <strong>×</strong> で一括消去できます。
      </p>
      <div class="guide-feature-grid">
        <div class="guide-feature-pill">
          <span class="guide-feature-pill__icon">${renderUiIcon('calculator', 'guide-feature-pill__svg')}</span>
          <div class="guide-feature-pill__body">
            <strong>簡易電卓</strong>
            <span>金額欄右の電卓ボタンで <code>＋ − × ÷</code> をその場で計算して保存できます。</span>
          </div>
        </div>
        <div class="guide-feature-pill">
          <span class="guide-feature-pill__icon">${renderUiIcon('edit', 'guide-feature-pill__svg')}</span>
          <div class="guide-feature-pill__body">
            <strong>任意の名前＋メモ</strong>
            <span>名前を入れると一覧で「カテゴリ-名前」（例：食費-くら寿司）と表示されます。</span>
          </div>
        </div>
        <div class="guide-feature-pill">
          <span class="guide-feature-pill__icon">${renderUiIcon('bookmarkPlus', 'guide-feature-pill__svg')}</span>
          <div class="guide-feature-pill__body">
            <strong>定型へ同時追加</strong>
            <span>「今回の入力を定型にも追加」を ON にすると保存と同時に定型登録されます。</span>
          </div>
        </div>
      </div>
      <p class="guide-card__text">
        画面下部の共通バーで <strong>今日／昨日</strong> のワンタップ切替や <strong>フラグ</strong> 設定ができます。別の月の日付を選ぶと、その月に自動で振り分けられます。
      </p>
    </article>

    <!-- 2. 定型・履歴・固定費で時短入力 -->
    <article class="card guide-card" id="guide-shortcuts">
      <h2 class="guide-card__title">定型・履歴・固定費で時短入力</h2>
      <div class="guide-diagram" aria-label="3つの時短入力方法の図解">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon" aria-hidden="true">${renderUiIcon('bookmark', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">定型タブ</span>
            <span class="guide-flow__sub">よく使う収支</span>
          </div>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--amber" aria-hidden="true">${renderUiIcon('history', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">履歴タブ</span>
            <span class="guide-flow__sub">過去から参照</span>
          </div>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--teal" aria-hidden="true">${renderUiIcon('repeat', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">固定費管理</span>
            <span class="guide-flow__sub">毎月自動登録</span>
          </div>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>入力／定型／履歴の切替:</strong> 収支追加シート上部のタブ、または左右スワイプで切り替えられます。</li>
        <li><strong>定型タブ:</strong> タップするとタブ移動せずその場で金額やメモを調整して保存できます。右端の <strong>三本線長押し</strong> で並び替え、<strong>手動／登録／金額</strong> の昇順・降順切替に対応しています。</li>
        <li><strong>履歴タブ:</strong> 過去の明細をタップして再利用できます。<strong>日付順</strong> に加え、日付によらず端末に保存した順の <strong>記録順</strong> でも並べ替えられます。左スワイプで定型登録・履歴削除ができます。</li>
        <li><strong>固定費の毎月自動登録:</strong> 「設定 → 固定費・定型管理」で家賃・サブスク・給与などを毎月 1〜30 日・末日指定で登録すると、指定日以降の起動時に自動で明細へ追加されます（一時停止や当月一括登録にも対応）。</li>
      </ul>
    </article>

    <!-- 3. 明細の検索・絞り込み・スワイプ操作 -->
    <article class="card guide-card" id="guide-list">
      <h2 class="guide-card__title">明細の検索・絞り込み・スワイプ操作</h2>
      <div class="guide-diagram" aria-label="明細行の左スワイプ操作イメージ">
        <div class="guide-swipe-mock">
          <div class="guide-swipe-mock__card">
            <span class="guide-swipe-mock__title">食費-くら寿司</span>
            <span class="guide-swipe-mock__amount">-¥1,650</span>
          </div>
          <div class="guide-swipe-mock__actions">
            <span class="guide-swipe-mock__btn is-flag">${renderUiIcon('flag', 'guide-swipe-mock__svg')}<span>フラグ</span></span>
            <span class="guide-swipe-mock__btn is-trash">${renderUiIcon('trash', 'guide-swipe-mock__svg')}<span>ゴミ箱</span></span>
          </div>
        </div>
        <span class="guide-diagram__caption">← 左へスワイプでフラグ・ゴミ箱を表示（振り切ると即ゴミ箱へ移動）</span>
      </div>
      <ul class="info-list">
        <li><strong>名前検索:</strong> 明細一覧の検索ボックスで名前・カテゴリ名・メモをリアルタイム検索できます。右のタブで <strong>「この月」／「全期間」</strong> を切り替えられます。</li>
        <li><strong>並び替え・フィルター:</strong> 日付順／金額順（昇順・降順）および収支・フラグ・カテゴリで絞り込みできます。</li>
        <li><strong>編集と削除:</strong> 明細をタップで編集画面を開きます。左スワイプ削除後は <strong>3秒間の「元に戻す」トースト</strong> が表示され、<strong>下へフリック</strong> すると待たずにすぐ消せます。</li>
      </ul>
      <figure class="guide-figure">
        <img
          src="./guide/step-edit.png"
          alt="一覧から記録をタップして編集・削除する手順"
          class="guide-figure__img"
          width="720"
          height="460"
          loading="lazy"
        >
      </figure>
    </article>

    <!-- 4. カレンダー・グラフ・年度まとめ -->
    <article class="card guide-card" id="guide-charts">
      <h2 class="guide-card__title">カレンダー・グラフ・年度まとめ</h2>
      <ul class="info-list">
        <li><strong>カレンダー／グラフ切替:</strong> 月別ページ上部で「カレンダー」と「グラフ（円グラフ・カテゴリ別内訳）」を切り替えられます。初期表示は「設定 → 表示設定」で変更できます。</li>
        <li><strong>日付タップで明細表示:</strong> カレンダーの日付をタップすると下の明細一覧がその日だけに絞り込まれ、そのまま右下の <strong>＋</strong> からその日付の明細を追加できます。</li>
        <li><strong>日付長押しですぐ記録:</strong> カレンダーの日付を長押しすると、その日付が自動で入力された記録画面が直接開きます。</li>
      </ul>
      <figure class="guide-figure">
        <img
          src="./guide/step-month.png"
          alt="月別ページの操作方法"
          class="guide-figure__img"
          width="720"
          height="662"
          loading="lazy"
        >
      </figure>
      <p class="guide-card__text">
        画面を左右にスワイプするか、上の <strong>＜ ＞</strong> で前後の月へ移動できます。円グラフやカテゴリ行をタップすると、そのカテゴリの金額と割合が強調表示されます。
      </p>
      <figure class="guide-figure">
        <img
          src="./guide/step-annual.png"
          alt="年度まとめ画面の見方"
          class="guide-figure__img"
          width="720"
          height="605"
          loading="lazy"
        >
      </figure>
      <p class="guide-card__text">
        「フォルダ」や「年度まとめ」は <strong>4月〜翌年3月</strong> の 1 年度単位で集計されます。フォルダ画面では任意年度の追加・削除ができ、棒グラフをタップすると各月の収入・支出・収支を確認できます。
      </p>
    </article>

    <!-- 5. カテゴリのカスタマイズ -->
    <article class="card guide-card" id="guide-category">
      <h2 class="guide-card__title">カテゴリのカスタマイズ・長押し編集</h2>
      <figure class="guide-figure">
        <img
          src="./guide/step-category.png"
          alt="カテゴリの色やアイコンを変更する画面"
          class="guide-figure__img"
          width="720"
          height="647"
          loading="lazy"
        >
      </figure>
      <div class="guide-diagram" aria-label="入力画面からのカテゴリ長押し編集フロー">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('tag', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">カテゴリ長押し</span>
            <span class="guide-flow__sub">入力画面のまま</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--purple" aria-hidden="true">${renderUiIcon('edit', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">色・名前を編集</span>
            <span class="guide-flow__sub">保存ですぐ反映</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderUiIcon('check', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">入力へ戻る</span>
            <span class="guide-flow__sub">入力内容を保持</span>
          </div>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>入力画面から長押し編集:</strong> 明細作成・編集画面でカテゴリアイコンを長押しすると、入力中の金額やメモを消さずにそのままカテゴリを編集できます。</li>
        <li><strong>カテゴリ管理:</strong> 「設定 → カテゴリ管理」で左スワイプすると <strong>★お気に入り</strong>・<strong>ゴミ箱</strong> が表示され、右端の <strong>三本線長押し</strong> で並び替えできます。</li>
        <li><strong>お気に入り活用:</strong> ★を付けたカテゴリは入力時の <strong>「★先頭」「★のみ」</strong> ボタンで素早く呼び出せます。</li>
      </ul>
    </article>

    <!-- 6. ゴミ箱と 30 日自動削除 -->
    <article class="card guide-card" id="guide-trash">
      <h2 class="guide-card__title">ゴミ箱と 30 日後の自動削除</h2>
      <div class="guide-diagram" aria-label="ゴミ箱の保管と30日後の自動削除フロー">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--rose" aria-hidden="true">${renderUiIcon('trash', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">ゴミ箱へ移動</span>
            <span class="guide-flow__sub">明細・カテゴリ・定型</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderUiIcon('refresh', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">いつでも復元</span>
            <span class="guide-flow__sub">30日間は保管</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--amber" aria-hidden="true">${renderUiIcon('history', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">30日後に自動削除</span>
            <span class="guide-flow__sub">残り日数を表示</span>
          </div>
        </div>
      </div>
      <p class="guide-card__text">
        削除した明細・カテゴリ・定型は「設定 → ゴミ箱」に一時保管されます。カテゴリを復元すると、一時的に「未分類」へ移っていた記録も元のカテゴリへ戻ります。ゴミ箱へ移動してから <strong>30日経過</strong> したアイテムは自動で完全削除されます。
      </p>
    </article>

    <!-- 7. タブ内の右スライド戻りと更新通知 -->
    <article class="card guide-card" id="guide-nav">
      <h2 class="guide-card__title">画面の右スライド戻りとアプリ更新</h2>
      <ul class="info-list">
        <li><strong>右スライドで前の画面へ戻る:</strong> フォルダの年度別画面や設定のサブ画面では、左上の戻るボタンだけでなく <strong>画面を右へスライド</strong> してもアプリ内で前の画面に戻れます。</li>
        <li><strong>バージョン更新通知:</strong> 新しい更新データが届くと設定タブと「バージョン履歴」に <strong>赤い通知マーク</strong> が点灯し、データを保持したまま最新版へ更新できます。</li>
        <li><strong>データ容量の確認:</strong> 設定画面の「この端末のデータ」およびバックアップ画面で現在の保存容量を確認できます。</li>
      </ul>
    </article>

    <!-- 8. ホーム画面追加とアプリURL共有 -->
    <article class="card guide-card" id="guide-home">
      <h2 class="guide-card__title">ホーム画面に追加・アプリ URL 共有</h2>
      <div class="guide-diagram" aria-label="iPhoneとAndroidでのホーム画面追加手順">
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">iPhone（Safari）</span>
          <div class="guide-flow">
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderUiIcon('share', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">下の共有ボタン</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7"/><path d="M8.5 12h7"/>
                </svg>
              </span>
              <span class="guide-flow__label">ホーム画面に追加</span>
            </div>
          </div>
        </div>
        <div class="guide-diagram__divider" aria-hidden="true"></div>
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">Android（Chrome）</span>
          <div class="guide-flow">
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <circle cx="12" cy="5.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="18.5" r="1.2" fill="currentColor"/>
                </svg>
              </span>
              <span class="guide-flow__label">右上のメニュー</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 8v5"/><path d="M9.5 11l2.5 2.5L14.5 11"/>
                </svg>
              </span>
              <span class="guide-flow__label">アプリをインストール</span>
            </div>
          </div>
        </div>
      </div>
      <p class="guide-card__text">
        ホーム画面に追加すると通常のアプリのように素早く起動でき、オフラインでも利用できます。「設定 → アプリのURL」からいつでも URL を確認・コピー・共有できます。
      </p>
    </article>
  `;

  const githubOctoSvg = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="guide-flow__svg" aria-hidden="true">
      <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>
    </svg>
  `;

  const backupBodyHtml = `
    <!-- 1. 保存の仕組みと 3 方式の比較 -->
    <article class="card guide-card" id="guide-bk-overview">
      <h2 class="guide-card__title">データの保存先と 3 つのバックアップ方法</h2>
      <p class="guide-card__text">
        このアプリのデータは通常 <strong>お使いの端末内（IndexedDB）だけ</strong> に保存されます。端末の故障・機種変更・ブラウザ履歴消去に備えて、用途に合わせて次の 3 つの方法を使えます。
      </p>
      <div class="guide-compare-table" role="table" aria-label="バックアップ方法の比較">
        <div class="guide-compare-row guide-compare-row--head" role="row">
          <span role="columnheader">方法</span>
          <span role="columnheader">自動化</span>
          <span role="columnheader">復元</span>
          <span role="columnheader">向いている用途</span>
        </div>
        <div class="guide-compare-row" role="row">
          <span role="cell"><strong>GitHub連携</strong></span>
          <span role="cell"><span class="badge-pill badge-pill--success">自動</span></span>
          <span role="cell">○</span>
          <span role="cell">日々の自動保管・別端末共有</span>
        </div>
        <div class="guide-compare-row" role="row">
          <span role="cell"><strong>JSON出力</strong></span>
          <span role="cell"><span class="badge-pill badge-pill--muted">手動</span></span>
          <span role="cell">○</span>
          <span role="cell">端末内保管・機種変更の移行</span>
        </div>
        <div class="guide-compare-row" role="row">
          <span role="cell"><strong>CSV出力</strong></span>
          <span role="cell"><span class="badge-pill badge-pill--muted">手動</span></span>
          <span role="cell">×</span>
          <span role="cell">Excel・スプレッドシート集計</span>
        </div>
      </div>
    </article>

    <!-- 2. GitHub 自動バックアップの仕組み -->
    <article class="card guide-card" id="guide-bk-github">
      <h2 class="guide-card__title">GitHub 自動バックアップの仕組み</h2>
      <div class="guide-diagram guide-diagram--arch" aria-label="スマホとGitHub非公開リポジトリの自動同期図解">
        <div class="guide-arch-row">
          <div class="guide-arch-node">
            <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('smartphone', 'guide-flow__svg')}</span>
            <strong class="guide-arch-node__title">この端末</strong>
            <span class="guide-arch-node__sub">IndexedDB</span>
          </div>
          <div class="guide-arch-bridge">
            <div class="guide-arch-arrow is-up">
              <span>変更後 自動上書き</span>
              <span class="guide-arch-arrow__line" aria-hidden="true">───▶</span>
            </div>
            <div class="guide-arch-arrow is-down">
              <span class="guide-arch-arrow__line" aria-hidden="true">◀───</span>
              <span>通知・復元取得</span>
            </div>
          </div>
          <div class="guide-arch-node guide-arch-node--gh">
            <span class="guide-flow__icon guide-flow__icon--dark" aria-hidden="true">${githubOctoSvg}</span>
            <strong class="guide-arch-node__title">GitHub（非公開）</strong>
            <span class="guide-arch-node__sub">backup.json</span>
          </div>
        </div>
        <div class="guide-security-chips">
          <span class="guide-sec-chip">${renderUiIcon('lock', 'guide-sec-chip__svg')}<span>Public（公開）リポジトリは自動拒否</span></span>
          <span class="guide-sec-chip">${renderUiIcon('check', 'guide-sec-chip__svg')}<span>トークンは端末内のみ保存</span></span>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>自動で同じファイルへ上書き:</strong> 明細・カテゴリ・定型・固定費を変更すると約 2.5 秒後に <code>backup.json</code> へ自動で上書き保存します（毎回ファイルを手動保存する手間が不要）。</li>
        <li><strong>オフライン耐性:</strong> 電波がない場所での入力も「未同期」として記憶し、オンライン復帰時・アプリ再表示時に自動で送信します。</li>
        <li><strong>安全設計:</strong> 公開リポジトリへの誤保存をブロックし、トークンはバックアップ JSON には一切含まれません。また家計簿初期化時は空データで上書きしないよう自動同期を自動で OFF にします。</li>
      </ul>
    </article>

    <!-- 3. GitHub 連携の初回セットアップ手順 -->
    <article class="card guide-card" id="guide-bk-gh-setup">
      <h2 class="guide-card__title">GitHub 連携の初回セットアップ手順</h2>
      <div class="guide-steps" aria-label="GitHub連携の4ステップ手順">
        <div class="guide-step-item">
          <span class="guide-step-num">1</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">バックアップ専用の非公開リポジトリを作成</strong>
            <p class="guide-step-desc">
              GitHub で新規リポジトリを作成します（例：<code>kakeibo-backup</code>）。必ず <strong>Private（非公開）</strong> を選び、<strong>Add a README file</strong> を <strong>ON</strong> にして作成してください。
            </p>
          </div>
        </div>

        <div class="guide-step-item">
          <span class="guide-step-num">2</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">Fine-grained トークン発行画面を開く</strong>
            <p class="guide-step-desc">
              GitHub 右上アイコン → <strong>Settings</strong> → 左下の <strong>Developer settings</strong> → <strong>Personal access tokens</strong> → <strong>Fine-grained tokens</strong> → <strong>Generate new token</strong> を開きます。
            </p>
          </div>
        </div>

        <div class="guide-step-item">
          <span class="guide-step-num">3</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">対象リポジトリと権限を設定してトークン生成</strong>
            <div class="guide-mock-box" aria-label="GitHubトークン設定項目の目安">
              <div class="guide-mock-row">
                <span class="guide-mock-key">Expiration（有効期限）</span>
                <span class="guide-mock-val">任意（期限切れ時は再発行して更新）</span>
              </div>
              <div class="guide-mock-row">
                <span class="guide-mock-key">Repository access</span>
                <span class="guide-mock-val is-accent">Only select repositories → STEP 1 のみ</span>
              </div>
              <div class="guide-mock-row">
                <span class="guide-mock-key">Permissions → Contents</span>
                <span class="guide-mock-val is-accent">Read and write</span>
              </div>
            </div>
            <p class="guide-step-desc">
              最後に <strong>Generate token</strong> を押し、表示された <code>github_pat_...</code> をコピーします（画面を閉じると再表示できません）。
            </p>
          </div>
        </div>

        <div class="guide-step-item">
          <span class="guide-step-num">4</span>
          <div class="guide-step-body">
            <strong class="guide-step-title">アプリに入力して「接続テストして保存」</strong>
            <p class="guide-step-desc">
              アプリの「設定 → バックアップ・出力」で <code>ユーザー名/リポジトリ名</code>・ブランチ（通常 <code>main</code>）・ファイル名（通常 <code>backup.json</code>）・トークンを入力し、<strong>接続テストして保存</strong> をタップすれば完了です。
            </p>
          </div>
        </div>
      </div>

      <button type="button" class="btn btn--primary btn--full" id="guide-open-backup-settings-btn">
        ${renderUiIcon('cloudUpload', 'btn__svg')}
        <span>バックアップ・GitHub設定画面を開く</span>
      </button>
    </article>

    <!-- 4. 複数端末での共有と起動時通知 -->
    <article class="card guide-card" id="guide-bk-gh-multi">
      <h2 class="guide-card__title">別デバイスでの共有と起動時ダウンロード通知</h2>
      <div class="guide-diagram" aria-label="メイン端末とサブ端末のGitHub経由共有図解">
        <div class="guide-flow guide-flow--triple">
          <div class="guide-flow__step">
            <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('smartphone', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">メイン端末</span>
            <span class="guide-flow__sub">自動同期 ON</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--dark" aria-hidden="true">${githubOctoSvg}</span>
            <span class="guide-flow__label">GitHub</span>
            <span class="guide-flow__sub">最新を保管</span>
          </div>
          <span class="guide-flow__arrow" aria-hidden="true">→</span>
          <div class="guide-flow__step">
            <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderCategoryIcon('laptop', 'guide-flow__svg')}</span>
            <span class="guide-flow__label">別端末を開く</span>
            <span class="guide-flow__sub">通知から復元</span>
          </div>
        </div>
        <div class="guide-notify-preview" aria-label="起動時ダウンロード通知のイメージ">
          <span class="guide-notify-preview__badge">起動時に自動検知</span>
          <span class="guide-notify-preview__text">「GitHub に新しいデータがあります」→ <strong>ダウンロードする</strong> で最新を反映</span>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>起動時・復帰時の自動チェック:</strong> 別端末でも同じリポジトリ・トークンを設定しておくと、アプリを開いたときに未ダウンロードの更新を自動検知して通知します。</li>
        <li><strong>「あとで」を選んだ場合:</strong> 設定タブとバックアップ画面に「更新あり」マークが残り、好きなタイミングでワンタップ取得できます。</li>
      </ul>
      <div class="guide-callout guide-callout--warn">
        <strong>複数端末で使うときの注意点</strong>
        <p>差分マージではなくファイル全体を上書きする仕組みのため、同時入力すると後から保存した端末のデータで上書きされます。メイン端末のみ <strong>自動同期 ON</strong> にし、サブ端末は <strong>自動同期 OFF</strong> にして閲覧時に取り込む運用が安全です。</p>
      </div>
    </article>

    <!-- 5. 手動バックアップ（JSON）と CSV 出力 -->
    <article class="card guide-card" id="guide-bk-json-csv">
      <h2 class="guide-card__title">手動バックアップ（JSON）と表計算出力（CSV）</h2>
      <div class="guide-diagram" aria-label="JSONバックアップと復元の流れ">
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">JSON 完全バックアップ＆復元</span>
          <div class="guide-flow guide-flow--triple">
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('smartphone', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">全データ</span>
              <span class="guide-flow__sub">明細・設定・ゴミ箱</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon guide-flow__icon--green" aria-hidden="true">${renderUiIcon('download', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">JSON保存</span>
              <span class="guide-flow__sub">ファイルに保管</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderUiIcon('upload', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">安全に復元</span>
              <span class="guide-flow__sub">検証後に一括反映</span>
            </div>
          </div>
        </div>
        <div class="guide-diagram__divider" aria-hidden="true"></div>
        <div class="guide-diagram__block">
          <span class="guide-diagram__os">CSV 出力（Excel・Googleスプレッドシート用）</span>
          <div class="guide-flow guide-flow--triple">
            <div class="guide-flow__step">
              <span class="guide-flow__icon guide-flow__icon--amber" aria-hidden="true">${renderUiIcon('calendar', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">範囲を選択</span>
              <span class="guide-flow__sub">全期間 / 年度別</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon guide-flow__icon--teal" aria-hidden="true">${renderUiIcon('table', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">CSV書き出し</span>
              <span class="guide-flow__sub">UTF-8 BOM付き</span>
            </div>
            <span class="guide-flow__arrow" aria-hidden="true">→</span>
            <div class="guide-flow__step">
              <span class="guide-flow__icon" aria-hidden="true">${renderCategoryIcon('laptop', 'guide-flow__svg')}</span>
              <span class="guide-flow__label">表計算で分析</span>
              <span class="guide-flow__sub">文字化けなし</span>
            </div>
          </div>
        </div>
      </div>
      <ul class="info-list">
        <li><strong>JSON（復元用）:</strong> 全期間の明細・カテゴリ（色・アイコン・お気に入り・並び順）・定型明細・固定費ルール・ゴミ箱を含みます。復元時は事前検証を行い、破損ファイルの場合は既存データを一切変更せず停止します。</li>
        <li><strong>CSV（閲覧・集計用）:</strong> <code>日付, 年度, 月, 種別, カテゴリ名, 名前, 金額, メモ</code> の 8 列で出力されます。Excel でも文字化けせず開けます（※CSV からのアプリ復元には非対応です）。</li>
      </ul>
    </article>
  `;

  dom.main.innerHTML = `
    <!-- スクロール時も上部に固定されるタブ＆もくじバー -->
    <nav class="guide-toc-sticky" id="guide-sticky-nav" aria-label="使い方ガイドの切替ともくじ">
      <div class="guide-toc-sticky__inner">
        <div class="segmented segmented--full guide-main-tabs" role="tablist" aria-label="ガイドのカテゴリ切替">
          <button
            type="button"
            role="tab"
            aria-selected="${activeTab === 'usage'}"
            class="segmented__btn ${activeTab === 'usage' ? 'is-active' : ''}"
            data-guide-tab="usage"
          >操作方法</button>
          <button
            type="button"
            role="tab"
            aria-selected="${activeTab === 'backup'}"
            class="segmented__btn ${activeTab === 'backup' ? 'is-active' : ''}"
            data-guide-tab="backup"
          >バックアップ</button>
        </div>
        <div class="filter-chip-row guide-toc">
          ${navItems
            .map(
              (item, idx) => `
              <button type="button" class="filter-chip guide-toc__chip ${idx === 0 ? 'is-active' : ''}" data-guide-jump="${item.id}">
                ${item.label}
              </button>
            `
            )
            .join('')}
        </div>
      </div>
    </nav>

    <div class="page-container">
      ${activeTab === 'backup' ? backupBodyHtml : usageBodyHtml}
    </div>
  `;

  dom.main.querySelectorAll('[data-guide-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-guide-tab');
      if (next !== state.guideTab) {
        state.guideTab = next;
        renderGuideView();
        window.scrollTo(0, 0);
      }
    });
  });

  const openBackupSettingsBtn = document.getElementById('guide-open-backup-settings-btn');
  if (openBackupSettingsBtn) {
    openBackupSettingsBtn.addEventListener('click', () => {
      navigateTo('#/settings/backup');
    });
  }

  dom.main.querySelectorAll('[data-guide-jump]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const targetId = chip.getAttribute('data-guide-jump');
      const targetEl = document.getElementById(targetId);
      dom.main.querySelectorAll('[data-guide-jump]').forEach((el) => {
        el.classList.toggle('is-active', el === chip);
      });
      if (targetEl) {
        const stickyEl = document.getElementById('guide-sticky-nav');
        const offset =
          (dom.header ? dom.header.offsetHeight : 56) +
          (stickyEl ? stickyEl.offsetHeight : 92) +
          12;
        const y = targetEl.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    });
  });
}

function getMajorVersionKey(versionStr) {
  const major = String(versionStr || '1').split('.')[0];
  return `v${major}`;
}

function renderChangelogView() {
  // バージョン履歴を開いた時点で現在バージョンを既読化（プレビュー描画中は除く）
  if (!pageTransition.capturingPreview && hasUnreadChangelog()) {
    markChangelogSeen();
    renderBottomNav();
  }

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="changelog-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">バージョン履歴</h1>
      <span class="header-spacer" aria-hidden="true"></span>
    </div>
  `;

  document.getElementById('changelog-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const pendingAppUpdate = hasPendingAppUpdate();
  const pendingUpdateCardHtml = pendingAppUpdate
    ? `
      <div class="card changelog-update-card" role="status">
        <div class="changelog-update-card__head">
          <span class="badge-pill badge-pill--danger">更新あり</span>
          <span class="changelog-update-card__title">新しいバージョンの更新データがあります</span>
        </div>
        <p class="changelog-update-card__desc">
          再読み込みすると最新バージョンが適用されます（家計簿データはそのまま保持されます）。
        </p>
        <button type="button" class="btn btn--primary btn--full" id="changelog-apply-update-btn">
          ${renderUiIcon('refresh', 'btn__svg')}
          <span>今すぐ更新して再読み込み</span>
        </button>
      </div>
    `
    : '';

  // メジャーバージョン別（v2, v1 ...）に自動グループ化
  const majorGroups = [];
  const majorMap = new Map();
  for (const entry of CHANGELOG_ENTRIES) {
    const key = getMajorVersionKey(entry.version);
    if (!majorMap.has(key)) {
      const group = { key, entries: [] };
      majorMap.set(key, group);
      majorGroups.push(group);
    }
    majorMap.get(key).entries.push(entry);
  }

  if (!state.changelogMajorTab || !majorMap.has(state.changelogMajorTab)) {
    state.changelogMajorTab = majorGroups[0]?.key || 'v1';
  }

  const activeEntries = majorMap.get(state.changelogMajorTab)?.entries || [];

  const tabsHtml = majorGroups
    .map((grp) => {
      const active = grp.key === state.changelogMajorTab;
      return `
        <button
          type="button"
          role="tab"
          aria-selected="${active}"
          class="version-tabs__btn ${active ? 'is-active' : ''}"
          data-changelog-major="${escapeHtml(grp.key)}"
        >${escapeHtml(grp.key)}</button>
      `;
    })
    .join('');

  const entriesHtml = activeEntries
    .map(
      (entry) => `
        <article class="card changelog-card">
          <div class="changelog-card__head">
            <div class="changelog-card__ver-wrap">
              <span class="changelog-card__version tabular-nums">v${escapeHtml(entry.version)}</span>
              ${
                entry.tag
                  ? `<span class="badge-pill ${entry.tag === '最新' ? '' : 'badge-pill--muted'}">${escapeHtml(entry.tag)}</span>`
                  : ''
              }
            </div>
            <time class="changelog-card__date tabular-nums" datetime="${escapeHtml(entry.date)}">${escapeHtml(entry.date.replace(/-/g, '/'))}</time>
          </div>
          <h2 class="changelog-card__title">${escapeHtml(entry.title)}</h2>
          <ul class="info-list">
            ${entry.items.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
          </ul>
        </article>
      `
    )
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      ${pendingUpdateCardHtml}
      <div class="version-tabs" role="tablist" aria-label="メジャーバージョン切替">
        ${tabsHtml}
      </div>
      <div class="stack-list">
        ${entriesHtml}
      </div>
      <p class="settings-help settings-help--page">
        バージョンアップ後も端末内の家計簿データ（IndexedDB）はそのまま保持される。
      </p>
    </div>
  `;

  const applyUpdateBtn = document.getElementById('changelog-apply-update-btn');
  if (applyUpdateBtn) {
    applyUpdateBtn.addEventListener('click', () => {
      applyUpdateBtn.disabled = true;
      applyUpdateBtn.textContent = '更新中...';
      if (!applyWaitingAppUpdate()) {
        handleManualAppRefresh(applyUpdateBtn);
      }
    });
  }

  dom.main.querySelectorAll('[data-changelog-major]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMajor = btn.getAttribute('data-changelog-major');
      if (nextMajor !== state.changelogMajorTab) {
        state.changelogMajorTab = nextMajor;
        renderChangelogView();
      }
    });
  });
}

function renderTrashView() {
  const txList = state.trashedTransactions;
  const catList = state.trashedCategories;
  const tplList = state.trashedTemplates;
  const totalCount = txList.length + catList.length + tplList.length;
  const activeTab = state.trashTab;

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="trash-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">ゴミ箱</h1>
      ${
        totalCount > 0
          ? '<button type="button" class="header-text-btn header-text-btn--danger" id="trash-empty-btn">空にする</button>'
          : '<span class="header-spacer" aria-hidden="true"></span>'
      }
    </div>
  `;

  document.getElementById('trash-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });

  const emptyBtn = document.getElementById('trash-empty-btn');
  if (emptyBtn) {
    emptyBtn.addEventListener('click', handleEmptyTrashAll);
  }

  const allCatMap = new Map(state.allCategories.map((c) => [c.id, c]));

  let listHtml = '';
  if (activeTab === 'transactions') {
    if (txList.length === 0) {
      listHtml = `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">ゴミ箱に明細はありません。</p>
        </div>
      `;
    } else {
      listHtml = `
        <div class="card card--list">
          ${txList
            .map((tx) => {
              const cat =
                allCatMap.get(tx.categoryId) ||
                allCatMap.get(SYSTEM_CATEGORY_IDS[tx.type]);
              const color = cat ? cat.color : '#64748B';
              const iconId = cat ? cat.iconId : 'tag';
              const catName = cat ? cat.name : '未分類';
              const displayTitle = formatTransactionDisplayTitle(catName, tx.name);
              const amountClass =
                tx.type === 'income' ? 'is-income' : 'is-expense';
              const amountPrefix = tx.type === 'income' ? '+' : '-';
              const deletedLabel = formatDateTimeLabel(
                new Date(tx.deletedAt).toISOString()
              );
              const remainMeta = formatTrashRemainingMeta(tx.deletedAt);

              return `
                <div class="trash-item" data-trash-tx="${escapeHtml(tx.id)}">
                  <div class="trash-item__top">
                    <span
                      class="cat-badge"
                      style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                    >
                      ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                    </span>
                    <div class="trash-item__body">
                      <div class="trash-item__title-row">
                        <span class="trash-item__title">${escapeHtml(displayTitle)}</span>
                        <span class="trash-item__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tx.amount)}</span>
                      </div>
                      <span class="trash-item__sub tabular-nums">
                        ${escapeHtml(tx.date)}${tx.memo ? `・${escapeHtml(tx.memo)}` : ''}
                      </span>
                      <span class="trash-item__meta tabular-nums">
                        削除: ${escapeHtml(deletedLabel)}・<span class="trash-item__expire ${remainMeta.soon ? 'is-soon' : ''}">${escapeHtml(remainMeta.text)}</span>
                      </span>
                    </div>
                  </div>
                  <div class="trash-item__actions">
                    <button
                      type="button"
                      class="btn btn--secondary trash-action-btn"
                      data-restore-tx="${escapeHtml(tx.id)}"
                    >復元</button>
                    <button
                      type="button"
                      class="btn btn--danger-outline trash-action-btn"
                      data-purge-tx="${escapeHtml(tx.id)}"
                    >完全削除</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }
  } else if (activeTab === 'categories') {
    if (catList.length === 0) {
      listHtml = `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">ゴミ箱にカテゴリはありません。</p>
        </div>
      `;
    } else {
      listHtml = `
        <div class="card card--list">
          ${catList
            .map((cat) => {
              const typeLabel = cat.type === 'expense' ? '支出' : '収入';
              const deletedLabel = formatDateTimeLabel(
                new Date(cat.deletedAt).toISOString()
              );
              const remainMeta = formatTrashRemainingMeta(cat.deletedAt);
              return `
                <div class="trash-item" data-trash-cat="${escapeHtml(cat.id)}">
                  <div class="trash-item__top">
                    <span
                      class="cat-badge"
                      style="background:${hexToRgba(cat.color, 0.16)}; color:${escapeHtml(cat.color)}"
                    >
                      ${renderCategoryIcon(cat.iconId, 'cat-badge__svg')}
                    </span>
                    <div class="trash-item__body">
                      <div class="trash-item__title-row">
                        <span class="trash-item__title">${escapeHtml(cat.name)}</span>
                        <span class="badge-pill badge-pill--muted">${typeLabel}</span>
                      </div>
                      <span class="trash-item__meta tabular-nums">
                        <span class="color-dot" style="background:${escapeHtml(cat.color)}"></span>
                        ${escapeHtml(cat.color)}・削除: ${escapeHtml(deletedLabel)}・<span class="trash-item__expire ${remainMeta.soon ? 'is-soon' : ''}">${escapeHtml(remainMeta.text)}</span>
                      </span>
                    </div>
                  </div>
                  <div class="trash-item__actions">
                    <button
                      type="button"
                      class="btn btn--secondary trash-action-btn"
                      data-restore-cat="${escapeHtml(cat.id)}"
                    >復元</button>
                    <button
                      type="button"
                      class="btn btn--danger-outline trash-action-btn"
                      data-purge-cat="${escapeHtml(cat.id)}"
                    >完全削除</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }
  } else if (tplList.length === 0) {
    listHtml = `
      <div class="card empty-state-card">
        <p class="empty-state-card__text">ゴミ箱に定型明細はありません。</p>
      </div>
    `;
  } else {
    listHtml = `
      <div class="card card--list">
        ${tplList
          .map((tpl) => {
            const cat =
              allCatMap.get(tpl.categoryId) ||
              allCatMap.get(SYSTEM_CATEGORY_IDS[tpl.type]);
            const color = cat ? cat.color : '#64748B';
            const iconId = cat ? cat.iconId : 'tag';
            const catName = cat ? cat.name : '未分類';
            const displayTitle = formatTransactionDisplayTitle(catName, tpl.name);
            const amountClass = tpl.type === 'income' ? 'is-income' : 'is-expense';
            const amountPrefix = tpl.type === 'income' ? '+' : '-';
            const deletedLabel = formatDateTimeLabel(
              new Date(tpl.deletedAt).toISOString()
            );
            const remainMeta = formatTrashRemainingMeta(tpl.deletedAt);

            return `
              <div class="trash-item" data-trash-tpl="${escapeHtml(tpl.id)}">
                <div class="trash-item__top">
                  <span
                    class="cat-badge"
                    style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                  >
                    ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                  </span>
                  <div class="trash-item__body">
                    <div class="trash-item__title-row">
                      <span class="trash-item__title">${escapeHtml(displayTitle)}</span>
                      <span class="trash-item__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tpl.amount)}</span>
                    </div>
                    ${
                      tpl.memo
                        ? `<span class="trash-item__sub">${escapeHtml(tpl.memo)}</span>`
                        : ''
                    }
                    <span class="trash-item__meta tabular-nums">
                      削除: ${escapeHtml(deletedLabel)}・<span class="trash-item__expire ${remainMeta.soon ? 'is-soon' : ''}">${escapeHtml(remainMeta.text)}</span>
                    </span>
                  </div>
                </div>
                <div class="trash-item__actions">
                  <button
                    type="button"
                    class="btn btn--secondary trash-action-btn"
                    data-restore-tpl="${escapeHtml(tpl.id)}"
                  >復元</button>
                  <button
                    type="button"
                    class="btn btn--danger-outline trash-action-btn"
                    data-purge-tpl="${escapeHtml(tpl.id)}"
                  >完全削除</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  dom.main.innerHTML = `
    <div class="page-container">
      <div class="segmented segmented--full" role="tablist" aria-label="ゴミ箱の種別切替">
        <button
          type="button"
          role="tab"
          aria-selected="${activeTab === 'transactions'}"
          class="segmented__btn ${activeTab === 'transactions' ? 'is-active' : ''}"
          data-trash-tab="transactions"
        >明細 (${txList.length})</button>
        <button
          type="button"
          role="tab"
          aria-selected="${activeTab === 'categories'}"
          class="segmented__btn ${activeTab === 'categories' ? 'is-active' : ''}"
          data-trash-tab="categories"
        >カテゴリ (${catList.length})</button>
        <button
          type="button"
          role="tab"
          aria-selected="${activeTab === 'templates'}"
          class="segmented__btn ${activeTab === 'templates' ? 'is-active' : ''}"
          data-trash-tab="templates"
        >定型 (${tplList.length})</button>
      </div>

      ${listHtml}

      <p class="settings-help settings-help--page">
        ゴミ箱内のアイテムは復元または完全削除できます。ゴミ箱へ移動してから ${TRASH_RETENTION_DAYS} 日が経過したアイテムは自動的に完全削除されます。カテゴリを復元すると、一時的に「未分類」へ移っていた記録も元のカテゴリへ戻ります。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-trash-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-trash-tab');
      if (next !== state.trashTab) {
        state.trashTab = next;
        renderTrashView();
      }
    });
  });

  dom.main.querySelectorAll('[data-restore-tx]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleRestoreTransaction(btn.getAttribute('data-restore-tx'))
    );
  });

  dom.main.querySelectorAll('[data-purge-tx]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handlePurgeTransaction(btn.getAttribute('data-purge-tx'))
    );
  });

  dom.main.querySelectorAll('[data-restore-cat]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleRestoreCategory(btn.getAttribute('data-restore-cat'))
    );
  });

  dom.main.querySelectorAll('[data-purge-cat]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handlePurgeCategory(btn.getAttribute('data-purge-cat'))
    );
  });

  dom.main.querySelectorAll('[data-restore-tpl]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handleRestoreTemplate(btn.getAttribute('data-restore-tpl'))
    );
  });

  dom.main.querySelectorAll('[data-purge-tpl]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handlePurgeTemplate(btn.getAttribute('data-purge-tpl'))
    );
  });
}

async function handleRestoreTemplate(tplId) {
  try {
    await restoreTemplateFromTrash(tplId);
    await reloadMemoryState();
    renderTrashView();
    showToast('定型明細を復元しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('定型明細の復元に失敗しました。', 'error');
  }
}

async function handlePurgeTemplate(tplId) {
  const confirmed = await showConfirmDialog({
    title: '定型明細を完全に削除',
    message: 'この定型明細を完全に削除しますか？\nこの操作は元に戻せません。',
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  try {
    await removeTemplate(tplId);
    await reloadMemoryState();
    renderTrashView();
    showToast('定型明細を完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('完全削除に失敗しました。', 'error');
  }
}

async function handleRestoreTransaction(txId) {
  try {
    await restoreTransactionFromTrash(txId);
    await reloadMemoryState();
    renderTrashView();
    showToast('記録を復元しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('記録の復元に失敗しました。', 'error');
  }
}

async function handlePurgeTransaction(txId) {
  const confirmed = await showConfirmDialog({
    title: '記録を完全に削除',
    message: 'この記録を完全に削除しますか？\nこの操作は元に戻せません。',
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  try {
    await removeTransaction(txId);
    await reloadMemoryState();
    renderTrashView();
    showToast('記録を完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('完全削除に失敗しました。', 'error');
  }
}

async function handleRestoreCategory(catId) {
  try {
    const res = await restoreCategoryFromTrash(catId);
    await reloadMemoryState();
    renderTrashView();
    showToast(
      res.restoredTxCount > 0
        ? `カテゴリを復元しました（${res.restoredTxCount}件の記録も戻しました）`
        : 'カテゴリを復元しました',
      'success'
    );
  } catch (err) {
    console.error(err);
    showToast('カテゴリの復元に失敗しました。', 'error');
  }
}

async function handlePurgeCategory(catId) {
  const cat = state.trashedCategories.find((c) => c.id === catId);
  const confirmed = await showConfirmDialog({
    title: 'カテゴリを完全に削除',
    message: `カテゴリ「${cat ? cat.name : ''}」を完全に削除しますか？\nこの操作は元に戻せません。`,
    confirmLabel: '完全に削除',
    destructive: true,
  });
  if (!confirmed) return;

  try {
    await permanentlyDeleteCategory(catId);
    await reloadMemoryState();
    renderTrashView();
    showToast('カテゴリを完全に削除しました', 'success');
  } catch (err) {
    console.error(err);
    showToast('完全削除に失敗しました。', 'error');
  }
}

async function handleEmptyTrashAll() {
  const total =
    state.trashedTransactions.length +
    state.trashedCategories.length +
    state.trashedTemplates.length;
  const confirmed = await showConfirmDialog({
    title: 'ゴミ箱を空にする',
    message: `ゴミ箱内の ${total} 件をすべて完全に削除しますか？\nこの操作は元に戻せません。`,
    confirmLabel: 'すべて完全削除',
    destructive: true,
  });
  if (!confirmed) return;

  try {
    await emptyTrashAll();
    await reloadMemoryState();
    renderTrashView();
    showToast('ゴミ箱を空にしました', 'success');
  } catch (err) {
    console.error(err);
    showToast('ゴミ箱の削除に失敗しました。', 'error');
  }
}

async function handleJsonImportFile(file) {
  let text;
  try {
    text = await file.text();
  } catch {
    await showAlertDialog(
      '読み込みエラー',
      '選択されたファイルを読み込めませんでした。'
    );
    return;
  }

  const result = validateBackupJson(text);
  if (!result.ok) {
    await showAlertDialog(
      'インポートできません',
      `${result.error}\n\n現在のデータは変更されていません。`
    );
    return;
  }

  const tplCount = result.templates ? result.templates.length : 0;
  const recCount = result.recurring ? result.recurring.length : 0;
  const extraMsg = [
    tplCount > 0 ? `定型 ${tplCount} 件` : '',
    recCount > 0 ? `固定費 ${recCount} 件` : '',
  ]
    .filter(Boolean)
    .join('、');
  const tplMsg = extraMsg ? `、${extraMsg}` : '';
  const confirmed = await showConfirmDialog({
    title: 'バックアップから復元',
    message: `現在のデータはすべて上書きされます（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件${tplMsg}を復元）。実行しますか？`,
    confirmLabel: '上書きして復元',
    destructive: true,
  });

  if (!confirmed) return;

  try {
    await restoreAllData(
      result.categories,
      result.transactions,
      result.templates || [],
      result.recurring || []
    );
    await reloadMemoryState();
    scheduleGithubAutoBackup();
    showToast(
      `復元しました（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件${tplMsg}）`,
      'success'
    );
    renderCurrentRoute('none');
  } catch (err) {
    console.error(err);
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      await showAlertDialog(
        '復元に失敗しました',
        'データベースへの書き込み中にエラーが発生しました。既存データはロールバックにより保護されています。'
      );
    }
  }
}

/* ============================================================================
 * 5. カテゴリ管理画面（設定サブ画面）
 * - 左スワイプでお気に入りスター（左）・ゴミ箱（右）／左へ振り切りで即削除＆5秒元に戻すトースト
 * - 右端の三本線マーク長押しドラッグで滑らかな並び替え（左スライド時は三本線マーク非表示）
 * ========================================================================== */

const CATEGORY_REORDER_HOLD_MS = 260;
const CATEGORY_REORDER_MOVE_TOLERANCE_PX = 10;

const categoryReorderState = {
  pending: null,
  dragging: null,
  suppressClickTarget: null,
  suppressClickUntil: 0,
  lastTouchTime: 0,
};

function cancelCategoryReorderPending() {
  const p = categoryReorderState.pending;
  if (!p) return;
  clearTimeout(p.timer);
  categoryReorderState.pending = null;
}

function abortCategoryReorder() {
  cancelCategoryReorderPending();
  const d = categoryReorderState.dragging;
  if (!d) return;
  categoryReorderState.dragging = null;
  if (d.autoScrollRaf) cancelAnimationFrame(d.autoScrollRaf);
  document.body.classList.remove('is-cat-reordering');
  if (d.listEl) d.listEl.classList.remove('is-reordering');
  d.items.forEach((item) => {
    item.el.classList.remove('is-reordering-item', 'is-dropping');
    item.el.style.transform = '';
  });
}

function setupCategoryDragReorder() {
  const getScrollOffset = (scrollEl) => (scrollEl ? scrollEl.scrollTop : window.scrollY);
  const scrollByOffset = (scrollEl, delta) => {
    if (scrollEl) {
      const before = scrollEl.scrollTop;
      scrollEl.scrollTop += delta;
      return scrollEl.scrollTop !== before;
    }
    const before = window.scrollY;
    window.scrollBy(0, delta);
    return window.scrollY !== before;
  };

  const applyShiftForTarget = (d, nextTargetIdx) => {
    d.targetIdx = nextTargetIdx;
    const shiftPx = d.draggedHeight;
    d.items.forEach((item, idx) => {
      if (idx === d.draggedIdx) return;
      let shift = 0;
      if (d.draggedIdx < nextTargetIdx && idx > d.draggedIdx && idx <= nextTargetIdx) {
        shift = -shiftPx;
      } else if (d.draggedIdx > nextTargetIdx && idx >= nextTargetIdx && idx < d.draggedIdx) {
        shift = shiftPx;
      }
      item.el.style.transform = shift === 0 ? '' : `translate3d(0, ${shift}px, 0)`;
    });
  };

  const updateDragPosition = (clientY) => {
    const d = categoryReorderState.dragging;
    if (!d) return;
    d.currentClientY = clientY;
    const rawDy = (clientY - d.startY) + (getScrollOffset(d.scrollEl) - d.startScrollY);
    const draggedItem = d.items[d.draggedIdx];
    const firstItem = d.items[0];
    const lastItem = d.items[d.items.length - 1];
    const minDy = firstItem.topDoc - draggedItem.topDoc - 14;
    const maxDy = lastItem.bottomDoc - draggedItem.bottomDoc + 14;
    const dy = Math.max(minDy, Math.min(maxDy, rawDy));
    d.lastDy = dy;

    draggedItem.el.style.transform = `translate3d(0, ${dy}px, 0) scale(1.02)`;

    const currentMidDoc = draggedItem.midDoc + dy;
    let nextTargetIdx = d.draggedIdx;
    if (dy < 0) {
      for (let i = d.draggedIdx - 1; i >= 0; i -= 1) {
        if (currentMidDoc < d.items[i].midDoc) nextTargetIdx = i;
      }
    } else if (dy > 0) {
      for (let i = d.draggedIdx + 1; i < d.items.length; i += 1) {
        if (currentMidDoc > d.items[i].midDoc) nextTargetIdx = i;
      }
    }

    if (nextTargetIdx !== d.targetIdx) {
      applyShiftForTarget(d, nextTargetIdx);
      if (typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(6); } catch { /* ignore */ }
      }
    }
  };

  const tickAutoScroll = () => {
    const d = categoryReorderState.dragging;
    if (!d) return;
    let topEdge = 96;
    let bottomEdge = window.innerHeight - 104;
    if (d.scrollEl) {
      const sr = d.scrollEl.getBoundingClientRect();
      topEdge = sr.top + 56;
      bottomEdge = sr.bottom - 56;
    }
    let delta = 0;
    if (d.currentClientY < topEdge) {
      delta = -Math.ceil(((topEdge - d.currentClientY) / 56) * 10);
    } else if (d.currentClientY > bottomEdge) {
      delta = Math.ceil(((d.currentClientY - bottomEdge) / 56) * 10);
    }
    if (delta !== 0 && scrollByOffset(d.scrollEl, delta)) {
      updateDragPosition(d.currentClientY);
    }
    d.autoScrollRaf = requestAnimationFrame(tickAutoScroll);
  };

  const beginDrag = (pending) => {
    categoryReorderState.pending = null;
    if (!pending.row.isConnected || !pending.listEl.isConnected) return;
    if (pending.row.classList.contains('is-open') || pending.row.classList.contains('is-full-swipe')) return;

    // 進行中のスワイプ・ページャー待機を解除し、ドラッグ並び替えを優先
    swipeRowState.active = null;
    sheetPagerState.active = null;
    closeOpenSwipeRow({ immediate: true });

    const scope = pending.scope;
    const rowEls = Array.from(
      pending.listEl.querySelectorAll(`.swipe-row[data-swipe-scope="${scope}"]`)
    );
    const draggedIdx = rowEls.indexOf(pending.row);
    if (draggedIdx < 0 || rowEls.length < 2) return;

    const scrollEl = pending.listEl.closest('.sheet-pager__pane') || null;
    const scrollY = getScrollOffset(scrollEl);
    const items = rowEls.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-swipe-id'),
        el,
        height: r.height,
        topDoc: r.top + scrollY,
        bottomDoc: r.bottom + scrollY,
        midDoc: r.top + r.height / 2 + scrollY,
      };
    });

    const d = {
      scope,
      listEl: pending.listEl,
      scrollEl,
      items,
      draggedIdx,
      targetIdx: draggedIdx,
      draggedHeight: items[draggedIdx].height,
      startY: pending.currentY,
      startScrollY: scrollY,
      currentClientY: pending.currentY,
      lastDy: 0,
      autoScrollRaf: null,
      isMouse: pending.isMouse,
    };

    categoryReorderState.dragging = d;
    document.body.classList.add('is-cat-reordering');
    d.listEl.classList.add('is-reordering');
    items[draggedIdx].el.classList.add('is-reordering-item');
    items[draggedIdx].el.style.transform = 'translate3d(0, 0, 0) scale(1.02)';

    if (typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(14); } catch { /* ignore */ }
    }

    d.autoScrollRaf = requestAnimationFrame(tickAutoScroll);
  };

  const finishDrag = ({ cancelled = false } = {}) => {
    const d = categoryReorderState.dragging;
    if (!d) return;
    categoryReorderState.dragging = null;
    if (d.autoScrollRaf) cancelAnimationFrame(d.autoScrollRaf);
    document.body.classList.remove('is-cat-reordering');
    categoryReorderState.suppressClickTarget = d.items[d.draggedIdx].el;
    categoryReorderState.suppressClickUntil = performance.now() + 450;

    const draggedItem = d.items[d.draggedIdx];
    const targetItem = d.items[d.targetIdx];
    const moved = !cancelled && d.targetIdx !== d.draggedIdx;

    let finalOffsetY = 0;
    if (moved) {
      finalOffsetY =
        d.targetIdx > d.draggedIdx
          ? targetItem.bottomDoc - draggedItem.bottomDoc
          : targetItem.topDoc - draggedItem.topDoc;
    }

    draggedItem.el.classList.add('is-dropping');
    draggedItem.el.style.transform = `translate3d(0, ${finalOffsetY}px, 0) scale(1)`;

    const delay = prefersReducedMotion() ? 0 : 165;
    window.setTimeout(() => {
      if (d.listEl.isConnected) d.listEl.classList.remove('is-reordering');
      d.items.forEach((item) => {
        if (!item.el.isConnected) return;
        item.el.classList.remove('is-reordering-item', 'is-dropping');
        item.el.style.transform = '';
      });

      if (moved) {
        const orderedIds = d.items.map((it) => it.id);
        const [movedId] = orderedIds.splice(d.draggedIdx, 1);
        orderedIds.splice(d.targetIdx, 0, movedId);
        if (d.scope === 'category') {
          handleReorderCategories(orderedIds);
        } else if (d.scope === 'template') {
          handleReorderTemplates(orderedIds);
        }
      }
    }, delay);
  };

  const startHold = (target, clientX, clientY, isMouse) => {
    const handle = target.closest('[data-cat-drag-handle], [data-drag-handle]');
    if (!handle) return;
    const row = handle.closest('.swipe-row');
    const listEl = row?.closest('.reorderable-list');
    if (!row || !listEl) return;
    const scope = listEl.getAttribute('data-reorder-scope');
    if (!scope || row.getAttribute('data-swipe-scope') !== scope) return;
    if (row.classList.contains('is-open') || row.classList.contains('is-full-swipe')) return;

    cancelCategoryReorderPending();
    const pending = {
      scope,
      handle,
      row,
      listEl,
      startX: clientX,
      startY: clientY,
      currentY: clientY,
      isMouse,
      timer: null,
    };
    pending.timer = window.setTimeout(() => beginDrag(pending), CATEGORY_REORDER_HOLD_MS);
    categoryReorderState.pending = pending;
  };

  const handleMove = (clientX, clientY, ev, isMouse) => {
    const d = categoryReorderState.dragging;
    if (d && d.isMouse === isMouse) {
      if (ev && ev.cancelable) ev.preventDefault();
      updateDragPosition(clientY);
      return;
    }
    const p = categoryReorderState.pending;
    if (p && p.isMouse === isMouse) {
      p.currentY = clientY;
      if (
        Math.hypot(clientX - p.startX, clientY - p.startY) >
        CATEGORY_REORDER_MOVE_TOLERANCE_PX
      ) {
        cancelCategoryReorderPending();
      }
    }
  };

  const handleEnd = (isMouse, cancelled) => {
    if (categoryReorderState.pending?.isMouse === isMouse) {
      cancelCategoryReorderPending();
    }
    if (categoryReorderState.dragging?.isMouse === isMouse) {
      finishDrag({ cancelled });
    }
  };

  const bindReorderContainer = (container) => {
    container.addEventListener(
      'touchstart',
      (e) => {
        categoryReorderState.lastTouchTime = Date.now();
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        startHold(e.target, t.clientX, t.clientY, false);
      },
      { passive: true }
    );

    container.addEventListener(
      'touchmove',
      (e) => {
        if (!categoryReorderState.pending && !categoryReorderState.dragging) return;
        if (e.touches.length !== 1) {
          handleEnd(false, true);
          return;
        }
        const t = e.touches[0];
        handleMove(t.clientX, t.clientY, e, false);
      },
      { passive: false }
    );

    container.addEventListener(
      'touchend',
      () => {
        categoryReorderState.lastTouchTime = Date.now();
        handleEnd(false, false);
      },
      { passive: true }
    );

    container.addEventListener(
      'touchcancel',
      () => {
        handleEnd(false, true);
      },
      { passive: true }
    );

    container.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (Date.now() - categoryReorderState.lastTouchTime < 600) return;
      startHold(e.target, e.clientX, e.clientY, true);
    });

    container.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[data-cat-drag-handle], [data-drag-handle]')) {
        e.preventDefault();
      }
    });
  };

  bindReorderContainer(dom.main);
  bindReorderContainer(dom.sheetContent);

  window.addEventListener('mousemove', (e) => {
    if (!categoryReorderState.pending && !categoryReorderState.dragging) return;
    handleMove(e.clientX, e.clientY, e, true);
  });

  window.addEventListener('mouseup', () => {
    handleEnd(true, false);
  });

  document.addEventListener(
    'click',
    (e) => {
      const target = categoryReorderState.suppressClickTarget;
      if (
        target &&
        performance.now() < categoryReorderState.suppressClickUntil &&
        (e.target === target || target.contains(e.target))
      ) {
        categoryReorderState.suppressClickTarget = null;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      categoryReorderState.suppressClickTarget = null;
    },
    true
  );
}

function renderCategoriesView() {
  const activeType = state.categoryManageType;
  const list = getCategoriesByType(activeType);

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="cat-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">カテゴリ管理</h1>
      <button type="button" class="header-text-btn" id="cat-add-btn">＋ 追加</button>
    </div>
  `;

  document.getElementById('cat-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });
  document.getElementById('cat-add-btn').addEventListener('click', () => {
    openCategorySheet(null, activeType);
  });

  const rowsHtml = list
    .map((cat) => {
      const txCount = state.transactions.filter((t) => t.categoryId === cat.id).length;
      const isFav = Boolean(cat.favorite);

      return `
        <div
          class="swipe-row swipe-row--category"
          data-swipe-scope="category"
          data-swipe-id="${escapeHtml(cat.id)}"
        >
          <div class="swipe-row__actions" aria-hidden="true">
            <button
              type="button"
              class="swipe-row__btn swipe-row__btn--star"
              data-swipe-action="secondary"
              aria-label="${isFav ? 'お気に入りを解除' : 'お気に入りに登録'}"
            >
              ${renderUiIcon(isFav ? 'starFilled' : 'star', 'swipe-row__icon')}
              <span class="swipe-row__label">${isFav ? '解除' : 'お気に入り'}</span>
            </button>
            ${
              cat.isSystem
                ? ''
                : `<button
                    type="button"
                    class="swipe-row__btn swipe-row__btn--trash"
                    data-swipe-action="primary"
                    aria-label="ゴミ箱へ移動"
                  >
                    ${renderUiIcon('trash', 'swipe-row__icon')}
                    <span class="swipe-row__label">ゴミ箱</span>
                  </button>`
            }
          </div>
          <div class="swipe-row__content">
            <div class="cat-manage-row" data-cat-row="${escapeHtml(cat.id)}">
              <button
                type="button"
                class="cat-manage-row__main"
                data-cat-edit="${escapeHtml(cat.id)}"
                aria-label="${escapeHtml(cat.name)}を編集"
              >
                <span
                  class="cat-badge"
                  style="background:${hexToRgba(cat.color, 0.16)}; color:${escapeHtml(cat.color)}"
                >
                  ${renderCategoryIcon(cat.iconId, 'cat-badge__svg')}
                </span>
                <span class="cat-manage-row__info">
                  <span class="cat-manage-row__name-row">
                    <span class="cat-manage-row__name">${escapeHtml(cat.name)}</span>
                    ${
                      isFav
                        ? `<span class="cat-star-badge" aria-label="お気に入り">${renderUiIcon('starFilled', 'cat-star-badge__svg')}</span>`
                        : ''
                    }
                    ${cat.isSystem ? '<span class="badge-pill badge-pill--muted">固定</span>' : ''}
                  </span>
                  <span class="cat-manage-row__meta tabular-nums">
                    <span class="color-dot" style="background:${escapeHtml(cat.color)}"></span>
                    ${escapeHtml(cat.color)}・記録 ${txCount}件
                  </span>
                </span>
              </button>
              <button
                type="button"
                class="cat-drag-handle"
                data-cat-drag-handle="${escapeHtml(cat.id)}"
                aria-label="${escapeHtml(cat.name)}を長押しして並び替え"
              >
                ${renderUiIcon('grip', 'cat-drag-handle__svg')}
              </button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  dom.main.innerHTML = `
    <div class="page-container">
      <div class="segmented segmented--full" role="tablist" aria-label="カテゴリ種別切替">
        <button
          type="button"
          role="tab"
          aria-selected="${activeType === 'expense'}"
          class="segmented__btn ${activeType === 'expense' ? 'is-active' : ''}"
          data-cat-manage-type="expense"
        >支出カテゴリ</button>
        <button
          type="button"
          role="tab"
          aria-selected="${activeType === 'income'}"
          class="segmented__btn ${activeType === 'income' ? 'is-active' : ''}"
          data-cat-manage-type="income"
        >収入カテゴリ</button>
      </div>

      <div class="card card--list reorderable-list" id="cat-manage-list" data-reorder-scope="category">
        ${rowsHtml}
      </div>

      <p class="settings-help settings-help--page">
        行をタップで編集、右端の三本線を長押しで並び替えできます。左スワイプでお気に入り登録・削除ができ、お気に入りカテゴリは収支入力時に優先表示・絞り込みできます。「未分類」は削除や名称変更ができません。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-cat-manage-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-cat-manage-type');
      if (next !== state.categoryManageType) {
        closeOpenSwipeRow({ immediate: true });
        abortCategoryReorder();
        state.categoryManageType = next;
        renderCategoriesView();
      }
    });
  });

  dom.main.querySelectorAll('[data-cat-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = state.categories.find(
        (c) => c.id === btn.getAttribute('data-cat-edit')
      );
      if (cat) openCategorySheet(cat, cat.type);
    });
  });
}

async function handleReorderCategories(orderedIds) {
  const list = getCategoriesByType(state.categoryManageType);
  const byId = new Map(list.map((c) => [c.id, c]));
  const updatedSameType = [];

  for (const id of orderedIds) {
    const cat = byId.get(id);
    if (cat) {
      updatedSameType.push({ ...cat, order: updatedSameType.length + 1 });
      byId.delete(id);
    }
  }
  for (const rest of byId.values()) {
    updatedSameType.push({ ...rest, order: updatedSameType.length + 1 });
  }

  const snapshot = state.allCategories;
  const scrollY = window.scrollY;
  const updatedMap = new Map(updatedSameType.map((c) => [c.id, c]));
  state.allCategories = sortCategories(
    state.allCategories.map((c) => updatedMap.get(c.id) || c)
  );
  syncDerivedLists();
  renderCategoriesView();
  window.scrollTo(0, scrollY);

  try {
    await putCategoriesBatch(updatedSameType);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    renderCategoriesView();
    window.scrollTo(0, scrollY);
    showToast('並び替えの保存に失敗しました。', 'error');
  }
}

async function handleToggleCategoryFavorite(categoryId) {
  const target = state.categories.find((c) => c.id === categoryId);
  if (!target) return;
  const nextFav = !target.favorite;
  const snapshot = state.allCategories;
  const scrollY = window.scrollY;

  state.allCategories = sortCategories(
    state.allCategories.map((c) => {
      if (c.id !== categoryId) return c;
      const updated = { ...c };
      if (nextFav) updated.favorite = true;
      else delete updated.favorite;
      return updated;
    })
  );
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);
  showToast(
    nextFav ? 'お気に入りに登録しました' : 'お気に入りを解除しました',
    'info',
    1800
  );

  try {
    await setCategoryFavorite(categoryId, nextFav);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('お気に入りの更新に失敗しました。', 'error');
  }
}

async function handleSwipeDeleteCategory(categoryId) {
  const target = state.categories.find((c) => c.id === categoryId);
  if (!target || target.isSystem) return;

  const prevAllCategories = state.allCategories;
  const prevAllTransactions = state.allTransactions;
  const prevAllTemplates = state.allTemplates;
  const prevAllRecurring = state.allRecurringRules;
  const scrollY = window.scrollY;
  const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
  const now = Date.now();
  const linkedCount = state.transactions.filter(
    (t) => t.categoryId === categoryId
  ).length;

  // 楽観的更新（ゴミ箱へ移動＋紐付き記録・定型・固定費を一時的に未分類へ）
  state.allCategories = state.allCategories.map((c) =>
    c.id === categoryId ? { ...c, deletedAt: now } : c
  );
  state.allTransactions = state.allTransactions.map((t) =>
    t.categoryId === categoryId
      ? { ...t, categoryId: fallbackId, previousCategoryId: categoryId, updatedAt: now }
      : t
  );
  state.allTemplates = state.allTemplates.map((t) =>
    t.categoryId === categoryId
      ? { ...t, categoryId: fallbackId, previousCategoryId: categoryId, updatedAt: now }
      : t
  );
  state.allRecurringRules = state.allRecurringRules.map((r) =>
    r.categoryId === categoryId
      ? { ...r, categoryId: fallbackId, previousCategoryId: categoryId, updatedAt: now }
      : r
  );
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);

  const toastMsg =
    linkedCount > 0
      ? `カテゴリをゴミ箱へ移動しました（${linkedCount}件を未分類へ移動）`
      : 'カテゴリをゴミ箱へ移動しました';
  showToast(toastMsg, 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoTrashCategory(categoryId),
  });

  try {
    await moveCategoryToTrash(categoryId);
  } catch (err) {
    console.error(err);
    state.allCategories = prevAllCategories;
    state.allTransactions = prevAllTransactions;
    state.allTemplates = prevAllTemplates;
    state.allRecurringRules = prevAllRecurring;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('ゴミ箱への移動に失敗しました。', 'error');
  }
}

async function handleUndoTrashCategory(categoryId) {
  const scrollY = window.scrollY;
  const prevAllCategories = state.allCategories;
  const prevAllTransactions = state.allTransactions;
  const prevAllTemplates = state.allTemplates;
  const prevAllRecurring = state.allRecurringRules;
  const target = state.allCategories.find((c) => c.id === categoryId);

  if (target) {
    const fallbackId = SYSTEM_CATEGORY_IDS[target.type];
    const now = Date.now();
    state.allCategories = sortCategories(
      state.allCategories.map((c) => {
        if (c.id !== categoryId) return c;
        const restored = { ...c };
        delete restored.deletedAt;
        return restored;
      })
    );
    state.allTransactions = state.allTransactions.map((t) => {
      if (
        t.previousCategoryId === categoryId &&
        t.categoryId === fallbackId &&
        t.type === target.type
      ) {
        const next = { ...t, categoryId, updatedAt: now };
        delete next.previousCategoryId;
        return next;
      }
      return t;
    });
    state.allTemplates = state.allTemplates.map((t) => {
      if (
        t.previousCategoryId === categoryId &&
        t.categoryId === fallbackId &&
        t.type === target.type
      ) {
        const next = { ...t, categoryId, updatedAt: now };
        delete next.previousCategoryId;
        return next;
      }
      return t;
    });
    state.allRecurringRules = state.allRecurringRules.map((r) => {
      if (
        r.previousCategoryId === categoryId &&
        r.categoryId === fallbackId &&
        r.type === target.type
      ) {
        const next = { ...r, categoryId, updatedAt: now };
        delete next.previousCategoryId;
        return next;
      }
      return r;
    });
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  }

  showToast('カテゴリを元に戻しました', 'success', 2000);

  try {
    await restoreCategoryFromTrash(categoryId);
    await reloadMemoryState();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  } catch (err) {
    console.error(err);
    state.allCategories = prevAllCategories;
    state.allTransactions = prevAllTransactions;
    state.allTemplates = prevAllTemplates;
    state.allRecurringRules = prevAllRecurring;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('元に戻せませんでした。', 'error');
  }
}

/* ============================================================================
 * 5.5 固定費・定期収支（毎月自動登録エンジン・管理画面・追加/編集シート）
 * ========================================================================== */

let recurringProcessing = false;

function hasRecurringTransactionForMonth(ruleId, yearMonth) {
  return state.allTransactions.some(
    (t) => t.recurringId === ruleId && t.recurringYearMonth === yearMonth
  );
}

/**
 * 適用開始月〜今月までの未登録な固定費ルールを自動登録する
 * - 重複防止：lastGeneratedYearMonth と既存明細の recurringId+recurringYearMonth の二重チェック
 * - forceMonth 指定時は、今月の指定日前でも指定月の未反映分を一括登録する
 */
async function processDueRecurringRules({ showNotification = false, forceMonth = null } = {}) {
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

function getPendingCurrentMonthRecurringCount() {
  const today = getTodayParts();
  return state.recurringRules.filter((r) => {
    if (!r.enabled) return false;
    if (r.lastGeneratedYearMonth && r.lastGeneratedYearMonth >= today.yearMonth) {
      return false;
    }
    return !hasRecurringTransactionForMonth(r.id, today.yearMonth);
  }).length;
}

function renderTemplateSortControlsHtml() {
  const sortBy = state.templateSortBy;
  const sortDir = state.templateSortDir;
  const sortDirLabel =
    sortBy === 'custom'
      ? sortDir === 'asc'
        ? '手動順（昇順）'
        : '手動順（逆順）'
      : sortBy === 'date'
        ? sortDir === 'desc'
          ? '登録日：新しい順（降順）'
          : '登録日：古い順（昇順）'
        : sortDir === 'desc'
          ? '金額：支出から順（降順）'
          : '金額：収入から順（昇順）';

  return `
    <div class="tx-sort-controls" aria-label="定型の並び替え">
      <div class="segmented segmented--xs" role="tablist" aria-label="並び替え基準">
        <button
          type="button"
          role="tab"
          aria-selected="${sortBy === 'custom'}"
          class="segmented__btn ${sortBy === 'custom' ? 'is-active' : ''}"
          data-tpl-sort="custom"
        >手動</button>
        <button
          type="button"
          role="tab"
          aria-selected="${sortBy === 'date'}"
          class="segmented__btn ${sortBy === 'date' ? 'is-active' : ''}"
          data-tpl-sort="date"
        >登録</button>
        <button
          type="button"
          role="tab"
          aria-selected="${sortBy === 'amount'}"
          class="segmented__btn ${sortBy === 'amount' ? 'is-active' : ''}"
          data-tpl-sort="amount"
        >金額</button>
      </div>
      <button
        type="button"
        class="sort-dir-btn"
        data-tpl-sort-dir="toggle"
        aria-label="${escapeHtml(sortDirLabel)}（タップで昇順・降順を切替）"
        title="${escapeHtml(sortDirLabel)}"
      >
        ${renderUiIcon(sortDir === 'desc' ? 'arrowDown' : 'arrowUp', 'sort-dir-btn__svg')}
      </button>
    </div>
  `;
}

function bindTemplateSortControls(scopeEl, onChange) {
  scopeEl.querySelectorAll('[data-tpl-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSort = btn.getAttribute('data-tpl-sort');
      if (nextSort === state.templateSortBy) {
        state.templateSortDir = state.templateSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.templateSortBy = nextSort;
        state.templateSortDir = nextSort === 'custom' ? 'asc' : 'desc';
      }
      saveStringPref(TEMPLATE_SORT_BY_KEY, state.templateSortBy);
      saveStringPref(TEMPLATE_SORT_DIR_KEY, state.templateSortDir);
      onChange();
    });
  });

  const dirBtn = scopeEl.querySelector('[data-tpl-sort-dir="toggle"]');
  if (dirBtn) {
    dirBtn.addEventListener('click', () => {
      state.templateSortDir = state.templateSortDir === 'desc' ? 'asc' : 'desc';
      saveStringPref(TEMPLATE_SORT_DIR_KEY, state.templateSortDir);
      onChange();
    });
  }
}

async function handleReorderTemplates(orderedIds) {
  const byId = new Map(state.templates.map((t) => [t.id, t]));
  const updatedTemplates = [];
  const now = Date.now();

  for (const id of orderedIds) {
    const tpl = byId.get(id);
    if (tpl) {
      updatedTemplates.push({ ...tpl, order: updatedTemplates.length + 1, updatedAt: now });
      byId.delete(id);
    }
  }
  for (const rest of byId.values()) {
    updatedTemplates.push({ ...rest, order: updatedTemplates.length + 1, updatedAt: now });
  }

  // ドラッグ確定時は手動順（昇順）へ自動切替して見た目の並び順をそのまま保持
  state.templateSortBy = 'custom';
  state.templateSortDir = 'asc';
  saveStringPref(TEMPLATE_SORT_BY_KEY, 'custom');
  saveStringPref(TEMPLATE_SORT_DIR_KEY, 'asc');

  const snapshot = state.allTemplates;
  const pageScrollY = window.scrollY;
  const sheetPane = dom.sheetContent.querySelector('[data-pager-pane="templates"]');
  const paneScrollTop = sheetPane ? sheetPane.scrollTop : 0;

  const updatedMap = new Map(updatedTemplates.map((t) => [t.id, t]));
  state.allTemplates = state.allTemplates.map((t) => updatedMap.get(t.id) || t);
  syncDerivedLists();

  const rerenderTemplateViews = () => {
    if (state.sheet?.mode === 'transaction' && !state.sheet.isEdit) {
      renderAddSheetPane('templates', { preserveScroll: true });
      const p = dom.sheetContent.querySelector('[data-pager-pane="templates"]');
      if (p) p.scrollTop = paneScrollTop;
    } else if (state.route?.view === 'recurring') {
      renderRecurringView();
      window.scrollTo(0, pageScrollY);
    }
  };
  rerenderTemplateViews();

  try {
    await putTemplatesBatch(updatedTemplates);
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    rerenderTemplateViews();
    showToast('定型の並び替え保存に失敗しました。', 'error');
  }
}

function renderRecurringView() {
  const activeTab = state.recurringManageTab === 'templates' ? 'templates' : 'recurring';

  dom.header.innerHTML = `
    <div class="header-bar header-bar--sub">
      <button type="button" class="back-btn" id="rec-back-btn">
        ${renderUiIcon('chevronLeft', 'back-btn__svg')}
        <span>設定</span>
      </button>
      <h1 class="header-title">固定費・定型管理</h1>
      <button type="button" class="header-text-btn" id="rec-add-btn">＋ 追加</button>
    </div>
  `;

  document.getElementById('rec-back-btn').addEventListener('click', () => {
    navigateTo('#/settings');
  });
  document.getElementById('rec-add-btn').addEventListener('click', () => {
    if (activeTab === 'templates') openTemplateSheet(null);
    else openRecurringSheet(null);
  });

  const today = getTodayParts();
  const catMap = getCategoryMap();

  const tabsHtml = `
    <div class="segmented segmented--full" role="tablist" aria-label="固定費・定型の切替">
      <button
        type="button"
        role="tab"
        aria-selected="${activeTab === 'recurring'}"
        class="segmented__btn ${activeTab === 'recurring' ? 'is-active' : ''}"
        data-rec-manage-tab="recurring"
      >固定費 (${state.recurringRules.length})</button>
      <button
        type="button"
        role="tab"
        aria-selected="${activeTab === 'templates'}"
        class="segmented__btn ${activeTab === 'templates' ? 'is-active' : ''}"
        data-rec-manage-tab="templates"
      >定型 (${state.templates.length})</button>
    </div>
  `;

  if (activeTab === 'templates') {
    const sortedTpls = getSortedTemplates();
    const tplListHtml = sortedTpls.length
      ? `
        <div class="tpl-sort-row">
          <span class="tpl-sort-row__count tabular-nums">全 ${sortedTpls.length}件</span>
          ${renderTemplateSortControlsHtml()}
        </div>
        <div
          class="card card--list reorderable-list"
          id="tpl-manage-list"
          data-reorder-scope="template"
        >
          ${sortedTpls
            .map((tpl) => {
              const cat =
                catMap.get(tpl.categoryId) ||
                catMap.get(SYSTEM_CATEGORY_IDS[tpl.type]);
              const color = cat ? cat.color : '#64748B';
              const iconId = cat ? cat.iconId : 'tag';
              const catName = cat ? cat.name : '未分類';
              const displayTitle = formatTransactionDisplayTitle(catName, tpl.name);
              const amountClass = tpl.type === 'income' ? 'is-income' : 'is-expense';
              const amountPrefix = tpl.type === 'income' ? '+' : '-';

              return `
                <div
                  class="swipe-row swipe-row--template"
                  data-swipe-scope="template"
                  data-swipe-id="${escapeHtml(tpl.id)}"
                >
                  <div class="swipe-row__actions" aria-hidden="true">
                    <button
                      type="button"
                      class="swipe-row__btn swipe-row__btn--template"
                      data-swipe-action="secondary"
                      aria-label="定型を編集"
                    >
                      ${renderUiIcon('edit', 'swipe-row__icon')}
                      <span class="swipe-row__label">編集</span>
                    </button>
                    <button
                      type="button"
                      class="swipe-row__btn swipe-row__btn--trash"
                      data-swipe-action="primary"
                      aria-label="ゴミ箱へ移動"
                    >
                      ${renderUiIcon('trash', 'swipe-row__icon')}
                      <span class="swipe-row__label">ゴミ箱</span>
                    </button>
                  </div>
                  <div class="swipe-row__content">
                    <div class="tpl-manage-row">
                      <button
                        type="button"
                        class="tpl-manage-row__main"
                        data-tpl-manage-edit="${escapeHtml(tpl.id)}"
                        aria-label="${escapeHtml(displayTitle)}を編集"
                      >
                        <span
                          class="cat-badge"
                          style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                        >
                          ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                        </span>
                        <span class="tx-row__body">
                          <span class="tx-row__cat">${escapeHtml(displayTitle)}</span>
                          ${
                            tpl.memo
                              ? `<span class="tx-row__memo">${escapeHtml(tpl.memo)}</span>`
                              : ''
                          }
                        </span>
                        <span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tpl.amount)}</span>
                      </button>
                      <button
                        type="button"
                        class="drag-handle"
                        data-drag-handle="${escapeHtml(tpl.id)}"
                        aria-label="${escapeHtml(displayTitle)}を長押しして並び替え"
                      >
                        ${renderUiIcon('grip', 'drag-handle__svg')}
                      </button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : `
        <div class="card empty-state-card">
          <p class="empty-state-card__text">
            よく使う収支を定型明細として登録しておくと、収支追加の「定型」タブから素早く入力できます。
          </p>
          <button type="button" class="btn btn--primary empty-state-card__btn" id="empty-add-tpl-manage-btn">
            ＋ 定型を追加する
          </button>
        </div>
      `;

    dom.main.innerHTML = `
      <div class="page-container">
        ${tabsHtml}
        ${tplListHtml}
        <p class="settings-help settings-help--page">
          行をタップで編集、右端の三本線を長押しで並び替えできます（並び順は収支追加画面の「定型」タブにも反映されます）。左スワイプで編集・ゴミ箱移動ができます。
        </p>
      </div>
    `;

    dom.main.querySelectorAll('[data-rec-manage-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-rec-manage-tab');
        if (next !== state.recurringManageTab) {
          closeOpenSwipeRow({ immediate: true });
          abortCategoryReorder();
          state.recurringManageTab = next;
          renderRecurringView();
        }
      });
    });

    bindTemplateSortControls(dom.main, () => renderRecurringView());

    const emptyAddTplBtn = document.getElementById('empty-add-tpl-manage-btn');
    if (emptyAddTplBtn) {
      emptyAddTplBtn.addEventListener('click', () => openTemplateSheet(null));
    }

    dom.main.querySelectorAll('[data-tpl-manage-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = state.templates.find(
          (t) => t.id === btn.getAttribute('data-tpl-manage-edit')
        );
        if (tpl) openTemplateSheet(tpl);
      });
    });
    return;
  }

  const enabledRules = state.recurringRules.filter((r) => r.enabled);
  const monthlyExpense = enabledRules
    .filter((r) => r.type === 'expense')
    .reduce((sum, r) => sum + r.amount, 0);
  const monthlyIncome = enabledRules
    .filter((r) => r.type === 'income')
    .reduce((sum, r) => sum + r.amount, 0);
  const monthlyBalance = monthlyIncome - monthlyExpense;
  const pendingCount = getPendingCurrentMonthRecurringCount();

  const listHtml = state.recurringRules.length
    ? `
      <div class="card card--list">
        ${state.recurringRules
          .map((rule) => {
            const cat =
              catMap.get(rule.categoryId) ||
              catMap.get(SYSTEM_CATEGORY_IDS[rule.type]);
            const color = cat ? cat.color : '#64748B';
            const iconId = cat ? cat.iconId : 'tag';
            const catName = cat ? cat.name : '未分類';
            const displayTitle = formatTransactionDisplayTitle(catName, rule.name);
            const amountClass = rule.type === 'income' ? 'is-income' : 'is-expense';
            const amountPrefix = rule.type === 'income' ? '+' : '-';
            const dayLabel = formatRecurringDayLabel(rule.dayOfMonth);
            const isRegisteredThisMonth =
              (rule.lastGeneratedYearMonth &&
                rule.lastGeneratedYearMonth >= today.yearMonth) ||
              hasRecurringTransactionForMonth(rule.id, today.yearMonth);
            const statusText = !rule.enabled
              ? '一時停止中'
              : isRegisteredThisMonth
                ? `${today.month}月反映済`
                : `${today.month}月未反映`;

            return `
              <div
                class="swipe-row swipe-row--recurring"
                data-swipe-scope="recurring"
                data-swipe-id="${escapeHtml(rule.id)}"
              >
                <div class="swipe-row__actions" aria-hidden="true">
                  <button
                    type="button"
                    class="swipe-row__btn swipe-row__btn--template"
                    data-swipe-action="secondary"
                    aria-label="固定費を編集"
                  >
                    ${renderUiIcon('edit', 'swipe-row__icon')}
                    <span class="swipe-row__label">編集</span>
                  </button>
                  <button
                    type="button"
                    class="swipe-row__btn swipe-row__btn--trash"
                    data-swipe-action="primary"
                    aria-label="固定費を削除"
                  >
                    ${renderUiIcon('trash', 'swipe-row__icon')}
                    <span class="swipe-row__label">削除</span>
                  </button>
                </div>
                <div class="swipe-row__content">
                  <div class="rec-row ${rule.enabled ? '' : 'is-disabled'}">
                    <button
                      type="button"
                      class="rec-row__main"
                      data-rec-edit="${escapeHtml(rule.id)}"
                      aria-label="${escapeHtml(displayTitle)}を編集"
                    >
                      <span
                        class="cat-badge"
                        style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                      >
                        ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                      </span>
                      <span class="rec-row__body">
                        <span class="rec-row__title-row">
                          <span class="rec-row__title">${escapeHtml(displayTitle)}</span>
                        </span>
                        <span class="rec-row__meta">
                          <span class="rec-day-pill">${escapeHtml(dayLabel)}</span>
                          <span class="rec-status-text ${isRegisteredThisMonth && rule.enabled ? 'is-done' : ''}">${escapeHtml(statusText)}</span>
                        </span>
                        ${
                          rule.memo
                            ? `<span class="rec-row__memo">${escapeHtml(rule.memo)}</span>`
                            : ''
                        }
                      </span>
                      <span class="rec-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(rule.amount)}</span>
                    </button>
                    <label class="ios-switch rec-row__switch" aria-label="${escapeHtml(displayTitle)}の自動登録を切り替え">
                      <input
                        type="checkbox"
                        class="ios-switch__input"
                        data-rec-toggle="${escapeHtml(rule.id)}"
                        ${rule.enabled ? 'checked' : ''}
                      >
                      <span class="ios-switch__track" aria-hidden="true"></span>
                    </label>
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `
    : `
      <div class="card empty-state-card">
        <p class="empty-state-card__text">
          家賃・サブスク・通信費・給与などの毎月の固定収支を登録しておくと、指定日を迎えた際に自動で明細へ登録されます。
        </p>
        <button type="button" class="btn btn--primary empty-state-card__btn" id="empty-add-rec-btn">
          ＋ 固定費を追加する
        </button>
      </div>
    `;

  dom.main.innerHTML = `
    <div class="page-container">
      ${tabsHtml}

      <section class="card summary-card" aria-label="毎月の固定収支サマリー">
        <div class="summary-card__balance-row">
          <span class="summary-card__label">毎月の固定収支（有効 ${enabledRules.length}件）</span>
          <span class="summary-card__balance ${monthlyBalance < 0 ? 'is-negative' : ''} tabular-nums">
            ${formatCurrency(monthlyBalance)}
          </span>
        </div>
        <div class="summary-card__split">
          <div class="summary-card__col">
            <span class="summary-card__sublabel">毎月の固定収入</span>
            <span class="summary-card__val is-income tabular-nums">${formatCurrency(monthlyIncome)}</span>
          </div>
          <div class="summary-card__divider" aria-hidden="true"></div>
          <div class="summary-card__col">
            <span class="summary-card__sublabel">毎月の固定支出</span>
            <span class="summary-card__val is-expense tabular-nums">${formatCurrency(monthlyExpense)}</span>
          </div>
        </div>
      </section>

      ${
        pendingCount > 0
          ? `
            <button type="button" class="btn btn--secondary btn--full rec-apply-btn" id="rec-apply-month-btn">
              ${renderUiIcon('repeat', 'btn__svg')}
              <span>${today.month}月分の未反映（${pendingCount}件）を今すぐまとめて登録</span>
            </button>
          `
          : ''
      }

      ${listHtml}

      <p class="settings-help settings-help--page">
        指定日を迎えた起動時に自動で1回だけ明細へ登録されます（「毎月末日」指定時は28〜31日へ自動調整）。行の左スワイプで編集・削除ができ、右のスイッチで一時停止できます。
      </p>
    </div>
  `;

  dom.main.querySelectorAll('[data-rec-manage-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-rec-manage-tab');
      if (next !== state.recurringManageTab) {
        closeOpenSwipeRow({ immediate: true });
        abortCategoryReorder();
        state.recurringManageTab = next;
        renderRecurringView();
      }
    });
  });

  const emptyAddBtn = document.getElementById('empty-add-rec-btn');
  if (emptyAddBtn) {
    emptyAddBtn.addEventListener('click', () => openRecurringSheet(null));
  }

  const applyMonthBtn = document.getElementById('rec-apply-month-btn');
  if (applyMonthBtn) {
    applyMonthBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: `${today.month}月分を一括登録`,
        message: `${today.year}年${today.month}月分の未反映の固定費（${pendingCount}件）を、指定日を待たずに今すぐ明細へ登録しますか？`,
        confirmLabel: '登録する',
      });
      if (!confirmed) return;
      const count = await processDueRecurringRules({
        showNotification: false,
        forceMonth: today.yearMonth,
      });
      if (count > 0) {
        showToast(`${today.month}月分の固定費 ${count}件を登録しました`, 'success');
      } else {
        showToast('未反映の固定費はありませんでした', 'info');
      }
      renderRecurringView();
    });
  }

  dom.main.querySelectorAll('[data-rec-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rule = state.recurringRules.find(
        (r) => r.id === btn.getAttribute('data-rec-edit')
      );
      if (rule) openRecurringSheet(rule);
    });
  });

  dom.main.querySelectorAll('[data-rec-toggle]').forEach((input) => {
    input.addEventListener('change', () => {
      const id = input.getAttribute('data-rec-toggle');
      handleToggleRecurringEnabled(id, input.checked);
    });
  });
}

/* --- 定型明細の新規追加・編集ボトムシート（設定の固定費・定型管理から起動） --- */
function openTemplateSheet(existingTemplate = null) {
  closeOpenSwipeRow({ immediate: true });
  const isEdit = Boolean(existingTemplate);
  const type = isEdit ? existingTemplate.type : 'expense';
  const defaultCats = getDisplayCategoriesForPicker(type);
  const validCat =
    isEdit &&
    state.categories.some((c) => c.id === existingTemplate.categoryId && c.type === type)
      ? existingTemplate.categoryId
      : defaultCats[0]?.id || SYSTEM_CATEGORY_IDS[type];

  const form = {
    isEdit,
    id: isEdit ? existingTemplate.id : null,
    createdAt: isEdit ? existingTemplate.createdAt : null,
    order: isEdit ? existingTemplate.order : undefined,
    type,
    amountRaw: isEdit ? String(existingTemplate.amount) : '',
    calcOpen: false,
    categoryId: validCat,
    name: isEdit ? existingTemplate.name || '' : '',
    memo: isEdit ? existingTemplate.memo || '' : '',
  };

  state.sheet = { mode: 'template', form };
  renderTemplateSheetContent();
  openBottomSheet();

  if (!isEdit) {
    requestAnimationFrame(() => {
      const amountEl = document.getElementById('tx-amount-input-tplsheet');
      focusWithoutScroll(amountEl);
    });
  }
}

function renderTemplateSheetContent() {
  if (!state.sheet || state.sheet.mode !== 'template') return;
  const { form } = state.sheet;
  const av = validateAmount(form.amountRaw);
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  const canSave = av.valid && nv.valid && mv.valid;

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">${form.isEdit ? '定型を編集' : '定型を追加'}</h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="tpl-sheet-form" class="sheet-form" novalidate>
      <div class="segmented segmented--full" role="tablist" aria-label="定型の収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${form.type === 'expense' ? 'is-active' : ''}"
          data-tpl-sheet-type="expense"
        >支出</button>
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'income'}"
          class="segmented__btn segmented__btn--income ${form.type === 'income' ? 'is-active' : ''}"
          data-tpl-sheet-type="income"
        >収入</button>
      </div>

      ${renderAmountFieldWithCalcHtml({
        key: 'tplsheet',
        type: form.type,
        amountRaw: form.amountRaw,
        calcOpen: Boolean(form.calcOpen),
        showInitialError: Boolean(form.amountRaw),
      })}

      ${renderCategoryPickerSectionHtml({
        key: 'tplsheet',
        type: form.type,
        selectedCategoryId: form.categoryId,
        attrName: 'data-tpl-sheet-cat',
        preserveSelected: form.isEdit,
      })}

      <div class="sheet-row-fields">
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tpl-sheet-name-input">名前（任意）</label>
            <span id="tpl-sheet-name-count" class="char-count tabular-nums">${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tpl-sheet-name-input',
            `<input
              type="text"
              id="tpl-sheet-name-input"
              class="text-input"
              maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
              placeholder="例：くら寿司、ランチ、定期代など"
              value="${escapeHtml(form.name)}"
            >`,
            Boolean(form.name)
          )}
          <p id="tpl-sheet-name-error" class="field-error">${escapeHtml(nv.error)}</p>
        </div>

        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tpl-sheet-memo-input">メモ（任意）</label>
            <span id="tpl-sheet-memo-count" class="char-count tabular-nums">${form.memo.length}/${MAX_MEMO_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tpl-sheet-memo-input',
            `<input
              type="text"
              id="tpl-sheet-memo-input"
              class="text-input"
              maxlength="${MAX_MEMO_LENGTH}"
              placeholder="例：外食、スーパーなど"
              value="${escapeHtml(form.memo)}"
            >`,
            Boolean(form.memo)
          )}
          <p id="tpl-sheet-memo-error" class="field-error">${escapeHtml(mv.error)}</p>
        </div>
      </div>

      <div class="sheet-footer">
        ${
          form.isEdit
            ? '<button type="button" class="btn btn--danger-outline" id="tpl-sheet-delete-btn">削除</button>'
            : ''
        }
        <button type="submit" class="btn btn--primary btn--grow" id="tpl-sheet-save-btn" ${canSave ? '' : 'disabled'}>
          ${form.isEdit ? '更新する' : '定型を登録'}
        </button>
      </div>
    </form>
  `;

  const catBackBtn = document.getElementById('cat-sheet-back-btn');
  if (catBackBtn) {
    catBackBtn.addEventListener('click', () => {
      closeBottomSheet();
    });
  }
  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const saveBtn = document.getElementById('tpl-sheet-save-btn');
  const syncValidation = () => {
    const curAv = validateAmount(form.amountRaw);
    const curNv = validateTransactionName(form.name);
    const curMv = validateMemo(form.memo);
    const nameErrEl = document.getElementById('tpl-sheet-name-error');
    if (nameErrEl) nameErrEl.textContent = curNv.error;
    const memoErrEl = document.getElementById('tpl-sheet-memo-error');
    if (memoErrEl) memoErrEl.textContent = curMv.error;
    saveBtn.disabled = !(curAv.valid && curNv.valid && curMv.valid);
  };

  dom.sheetContent.querySelectorAll('[data-tpl-sheet-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-tpl-sheet-type');
      if (nextType === form.type) return;
      form.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      form.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      renderTemplateSheetContent();
    });
  });

  bindAmountFieldWithCalc(dom.sheetContent, {
    key: 'tplsheet',
    getValue: () => form.amountRaw,
    setValue: (val) => {
      form.amountRaw = val;
    },
    getCalcOpen: () => Boolean(form.calcOpen),
    setCalcOpen: (open) => {
      form.calcOpen = open;
    },
    onChange: syncValidation,
  });

  bindCategoryPickerSection(dom.sheetContent, {
    key: 'tplsheet',
    type: form.type,
    attrName: 'data-tpl-sheet-cat',
    preserveSelected: form.isEdit,
    getSelectedId: () => form.categoryId,
    onSelectId: (nextCatId) => {
      form.categoryId = nextCatId;
    },
    onRerender: () => renderTemplateSheetContent(),
  });

  const nameInput = document.getElementById('tpl-sheet-name-input');
  const nameCount = document.getElementById('tpl-sheet-name-count');
  nameInput.addEventListener('input', () => {
    form.name = nameInput.value;
    nameCount.textContent = `${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
    syncValidation();
  });

  const memoInput = document.getElementById('tpl-sheet-memo-input');
  const memoCount = document.getElementById('tpl-sheet-memo-count');
  memoInput.addEventListener('input', () => {
    form.memo = memoInput.value;
    memoCount.textContent = `${form.memo.length}/${MAX_MEMO_LENGTH}`;
    syncValidation();
  });

  const deleteBtn = document.getElementById('tpl-sheet-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: 'ゴミ箱へ移動',
        message: 'この定型明細をゴミ箱へ移動しますか？\n設定の「ゴミ箱」からいつでも復元できます。',
        confirmLabel: 'ゴミ箱へ移動',
        destructive: true,
      });
      if (!confirmed) return;
      closeBottomSheet();
      await handleSwipeDeleteTemplate(form.id);
    });
  }

  document.getElementById('tpl-sheet-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveTemplate(form);
  });
}

async function handleToggleRecurringEnabled(ruleId, enabled) {
  const target = state.allRecurringRules.find((r) => r.id === ruleId);
  if (!target) return;

  const snapshot = state.allRecurringRules;
  const scrollY = window.scrollY;
  const updated = { ...target, enabled: Boolean(enabled), updatedAt: Date.now() };
  state.allRecurringRules = state.allRecurringRules.map((r) =>
    r.id === ruleId ? updated : r
  );
  syncDerivedLists();
  renderRecurringView();
  window.scrollTo(0, scrollY);
  showToast(
    enabled ? '固定費の自動登録を有効にしました' : '固定費の自動登録を一時停止しました',
    'info',
    1800
  );

  try {
    await putRecurringRule(updated);
    if (enabled) {
      await processDueRecurringRules({ showNotification: true });
    }
  } catch (err) {
    console.error(err);
    state.allRecurringRules = snapshot;
    syncDerivedLists();
    renderRecurringView();
    window.scrollTo(0, scrollY);
    showToast('設定の更新に失敗しました。', 'error');
  }
}

async function handleSwipeDeleteRecurringRule(ruleId) {
  const target = state.allRecurringRules.find((r) => r.id === ruleId);
  if (!target) return;

  const snapshot = state.allRecurringRules;
  const scrollY = window.scrollY;
  state.allRecurringRules = state.allRecurringRules.filter((r) => r.id !== ruleId);
  syncDerivedLists();
  renderCurrentRoute('none');
  window.scrollTo(0, scrollY);

  showToast('固定費ルールを削除しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoDeleteRecurringRule(target),
  });

  try {
    await removeRecurringRule(ruleId);
  } catch (err) {
    console.error(err);
    state.allRecurringRules = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('固定費の削除に失敗しました。', 'error');
  }
}

async function handleUndoDeleteRecurringRule(ruleRecord) {
  const scrollY = window.scrollY;
  const snapshot = state.allRecurringRules;
  if (!state.allRecurringRules.some((r) => r.id === ruleRecord.id)) {
    state.allRecurringRules = [ruleRecord, ...state.allRecurringRules];
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
  }
  showToast('固定費ルールを元に戻しました', 'success', 2000);

  try {
    await putRecurringRule(ruleRecord);
  } catch (err) {
    console.error(err);
    state.allRecurringRules = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    window.scrollTo(0, scrollY);
    showToast('元に戻せませんでした。', 'error');
  }
}

function openRecurringSheet(existingRule = null) {
  closeOpenSwipeRow({ immediate: true });
  const isEdit = Boolean(existingRule);
  const type = isEdit ? existingRule.type : 'expense';
  const defaultCats = getDisplayCategoriesForPicker(type);
  const validCat =
    isEdit &&
    state.categories.some((c) => c.id === existingRule.categoryId && c.type === type)
      ? existingRule.categoryId
      : defaultCats[0]?.id || SYSTEM_CATEGORY_IDS[type];

  const today = getTodayParts();
  const form = {
    isEdit,
    id: isEdit ? existingRule.id : null,
    createdAt: isEdit ? existingRule.createdAt : null,
    startYearMonth: isEdit ? existingRule.startYearMonth : today.yearMonth,
    lastGeneratedYearMonth: isEdit ? existingRule.lastGeneratedYearMonth ?? null : null,
    type,
    amountRaw: isEdit ? String(existingRule.amount) : '',
    calcOpen: false,
    categoryId: validCat,
    name: isEdit ? existingRule.name || '' : '',
    memo: isEdit ? existingRule.memo || '' : '',
    dayOfMonth: isEdit ? existingRule.dayOfMonth : Math.min(today.day, 28),
    enabled: isEdit ? Boolean(existingRule.enabled) : true,
  };

  state.sheet = { mode: 'recurring', form };
  renderRecurringSheetContent();
  openBottomSheet();

  if (!isEdit) {
    requestAnimationFrame(() => {
      const amountEl = document.getElementById('tx-amount-input-recurring');
      focusWithoutScroll(amountEl);
    });
  }
}

function renderRecurringSheetContent() {
  if (!state.sheet || state.sheet.mode !== 'recurring') return;
  const { form } = state.sheet;
  const av = validateAmount(form.amountRaw);
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  const canSave = av.valid && nv.valid && mv.valid;

  const dayOptionsHtml = [];
  for (let d = 1; d <= 30; d += 1) {
    dayOptionsHtml.push(
      `<option value="${d}" ${form.dayOfMonth === d ? 'selected' : ''}>毎月 ${d}日</option>`
    );
  }
  dayOptionsHtml.push(
    `<option value="31" ${form.dayOfMonth === 31 ? 'selected' : ''}>毎月末日（28〜31日に自動調整）</option>`
  );

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">${form.isEdit ? '固定費を編集' : '固定費を追加'}</h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="rec-form" class="sheet-form" novalidate>
      <div class="segmented segmented--full" role="tablist" aria-label="固定費の収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${form.type === 'expense' ? 'is-active' : ''}"
          data-rec-type="expense"
        >支出</button>
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'income'}"
          class="segmented__btn segmented__btn--income ${form.type === 'income' ? 'is-active' : ''}"
          data-rec-type="income"
        >収入</button>
      </div>

      ${renderAmountFieldWithCalcHtml({
        key: 'recurring',
        type: form.type,
        amountRaw: form.amountRaw,
        calcOpen: Boolean(form.calcOpen),
        showInitialError: Boolean(form.amountRaw),
      })}

      ${renderCategoryPickerSectionHtml({
        key: 'recurring',
        type: form.type,
        selectedCategoryId: form.categoryId,
        attrName: 'data-rec-cat',
        preserveSelected: form.isEdit,
      })}

      <div class="sheet-row-fields">
        <div class="field-group">
          <label class="field-label" for="rec-day-select">毎月の計上日</label>
          <select id="rec-day-select" class="select-input">
            ${dayOptionsHtml.join('')}
          </select>
        </div>

        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="rec-name-input">名前（任意）</label>
            <span id="rec-name-count" class="char-count tabular-nums">${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'rec-name-input',
            `<input
              type="text"
              id="rec-name-input"
              class="text-input"
              maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
              placeholder="例：家賃、Netflix、定期代、給与"
              value="${escapeHtml(form.name)}"
            >`,
            Boolean(form.name)
          )}
          <p id="rec-name-error" class="field-error">${escapeHtml(nv.error)}</p>
        </div>

        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="rec-memo-input">メモ（任意）</label>
            <span id="rec-memo-count" class="char-count tabular-nums">${form.memo.length}/${MAX_MEMO_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'rec-memo-input',
            `<input
              type="text"
              id="rec-memo-input"
              class="text-input"
              maxlength="${MAX_MEMO_LENGTH}"
              placeholder="例：自動引き落としなど"
              value="${escapeHtml(form.memo)}"
            >`,
            Boolean(form.memo)
          )}
          <p id="rec-memo-error" class="field-error">${escapeHtml(mv.error)}</p>
        </div>
      </div>

      <label class="toggle-row" for="rec-enabled-checkbox">
        <span class="toggle-row__text">
          <span class="toggle-row__label">毎月の自動登録を有効にする</span>
          <span class="toggle-row__sub">OFFにするとルールを残したまま一時停止できます</span>
        </span>
        <span class="ios-switch">
          <input
            type="checkbox"
            id="rec-enabled-checkbox"
            class="ios-switch__input"
            ${form.enabled ? 'checked' : ''}
          >
          <span class="ios-switch__track" aria-hidden="true"></span>
        </span>
      </label>

      <div class="sheet-footer">
        ${
          form.isEdit
            ? '<button type="button" class="btn btn--danger-outline" id="rec-delete-btn">削除</button>'
            : ''
        }
        <button type="submit" class="btn btn--primary btn--grow" id="rec-save-btn" ${canSave ? '' : 'disabled'}>
          ${form.isEdit ? '更新する' : '固定費を登録'}
        </button>
      </div>
    </form>
  `;

  const catBackBtn = document.getElementById('cat-sheet-back-btn');
  if (catBackBtn) {
    catBackBtn.addEventListener('click', () => {
      closeBottomSheet();
    });
  }
  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const saveBtn = document.getElementById('rec-save-btn');
  const syncRecValidation = () => {
    const curAv = validateAmount(form.amountRaw);
    const curNv = validateTransactionName(form.name);
    const curMv = validateMemo(form.memo);
    const nameErrEl = document.getElementById('rec-name-error');
    if (nameErrEl) nameErrEl.textContent = curNv.error;
    const memoErrEl = document.getElementById('rec-memo-error');
    if (memoErrEl) memoErrEl.textContent = curMv.error;
    saveBtn.disabled = !(curAv.valid && curNv.valid && curMv.valid);
  };

  dom.sheetContent.querySelectorAll('[data-rec-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-rec-type');
      if (nextType === form.type) return;
      form.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      form.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      renderRecurringSheetContent();
    });
  });

  bindAmountFieldWithCalc(dom.sheetContent, {
    key: 'recurring',
    getValue: () => form.amountRaw,
    setValue: (val) => {
      form.amountRaw = val;
    },
    getCalcOpen: () => Boolean(form.calcOpen),
    setCalcOpen: (open) => {
      form.calcOpen = open;
    },
    onChange: syncRecValidation,
  });

  bindCategoryPickerSection(dom.sheetContent, {
    key: 'recurring',
    type: form.type,
    attrName: 'data-rec-cat',
    preserveSelected: form.isEdit,
    getSelectedId: () => form.categoryId,
    onSelectId: (nextCatId) => {
      form.categoryId = nextCatId;
    },
    onRerender: () => renderRecurringSheetContent(),
  });

  document.getElementById('rec-day-select').addEventListener('change', (e) => {
    form.dayOfMonth = Number(e.target.value) || 1;
  });

  const nameInput = document.getElementById('rec-name-input');
  const nameCount = document.getElementById('rec-name-count');
  nameInput.addEventListener('input', () => {
    form.name = nameInput.value;
    nameCount.textContent = `${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
    syncRecValidation();
  });

  const memoInput = document.getElementById('rec-memo-input');
  const memoCount = document.getElementById('rec-memo-count');
  memoInput.addEventListener('input', () => {
    form.memo = memoInput.value;
    memoCount.textContent = `${form.memo.length}/${MAX_MEMO_LENGTH}`;
    syncRecValidation();
  });

  document.getElementById('rec-enabled-checkbox').addEventListener('change', (e) => {
    form.enabled = e.target.checked;
  });

  const deleteBtn = document.getElementById('rec-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: '固定費を削除',
        message: 'この固定費ルールを削除しますか？\n※これまでに登録済みの明細自体は削除されません。',
        confirmLabel: '削除する',
        destructive: true,
      });
      if (!confirmed) return;
      closeBottomSheet();
      await handleSwipeDeleteRecurringRule(form.id);
    });
  }

  document.getElementById('rec-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveRecurringRule(form);
  });
}

async function handleSaveRecurringRule(form) {
  const av = validateAmount(form.amountRaw);
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  if (!av.valid || !nv.valid || !mv.valid) return;

  const today = getTodayParts();
  const now = Date.now();
  const validCat = state.categories.find(
    (c) => c.id === form.categoryId && c.type === form.type
  );
  const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[form.type];
  const dayOfMonth = Math.max(1, Math.min(31, Number(form.dayOfMonth) || 1));

  let lastGeneratedYearMonth = form.isEdit ? form.lastGeneratedYearMonth : null;
  let shouldGenerateCurrentMonthNow = false;

  if (!form.isEdit && form.enabled) {
    const thisMonthDateStr = resolveRecurringDateInMonth(
      today.year,
      today.month,
      dayOfMonth
    );
    const actualDay = Number(thisMonthDateStr.slice(8, 10));
    if (today.day >= actualDay) {
      const registerNow = await showConfirmDialog({
        title: `${today.month}月分の登録`,
        message: `今月の計上日（${today.month}月${actualDay}日）はすでに到来しています。\n今月分も今すぐ明細に登録しますか？\n（「来月から」を選ぶと翌月から自動登録されます）`,
        confirmLabel: '今月分も登録',
        cancelLabel: '来月から',
      });
      if (registerNow) {
        shouldGenerateCurrentMonthNow = true;
      } else {
        lastGeneratedYearMonth = today.yearMonth;
      }
    }
  }

  const record = {
    id: form.isEdit ? form.id : generateId('rec'),
    type: form.type,
    amount: av.value,
    categoryId,
    name: nv.value,
    memo: mv.value,
    dayOfMonth,
    enabled: Boolean(form.enabled),
    startYearMonth: form.isEdit ? form.startYearMonth : today.yearMonth,
    lastGeneratedYearMonth,
    createdAt: form.isEdit && form.createdAt ? form.createdAt : now,
    updatedAt: now,
  };

  const snapshot = state.allRecurringRules;
  if (form.isEdit) {
    state.allRecurringRules = state.allRecurringRules.map((r) =>
      r.id === record.id ? record : r
    );
  } else {
    state.allRecurringRules = [record, ...state.allRecurringRules];
  }
  syncDerivedLists();

  closeBottomSheet();
  renderCurrentRoute('none');
  showToast(
    form.isEdit ? '固定費を更新しました' : '固定費を登録しました',
    'success'
  );

  try {
    await putRecurringRule(record);
    if (shouldGenerateCurrentMonthNow) {
      await processDueRecurringRules({ showNotification: true });
    }
  } catch (err) {
    console.error(err);
    state.allRecurringRules = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('固定費の保存に失敗しました。', 'error');
    }
  }
}

/* ============================================================================
 * 収支入力・編集ボトムシート
 * - 新規追加：統一高さの3タブ（入力 / 定型 / 履歴）を左右スワイプで滑らかに切替
 * - 定型・履歴を選択してもタブ移動せず、そのタブ内で金額・カテゴリ・メモを直接編集可能
 * - 日付入力と保存ボタンはタブ外の同一画面下部に常設（定型・履歴には日付を保存／引き継ぎしない）
 * ========================================================================== */

const ADD_SHEET_TABS = ['manual', 'templates', 'history'];

const sheetPagerState = {
  active: null,
  suppressClickTarget: null,
  suppressClickUntil: 0,
  lastTouchTime: 0,
};

function getOffsetLocalDateString(daysOffset) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysOffset);
  return formatDateString(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * 収支入力・編集のカテゴリ選択向けに表示リストを生成（お気に入り優先／絞り込み対応）
 */
function getDisplayCategoriesForPicker(type, selectedCategoryId = null, { preserveSelected = false } = {}) {
  const all = getCategoriesByType(type);
  const favs = all.filter((c) => c.favorite);
  if (favs.length === 0) return all;

  if (state.favCatOnly) {
    if (
      preserveSelected &&
      selectedCategoryId &&
      !favs.some((c) => c.id === selectedCategoryId)
    ) {
      const selCat = all.find((c) => c.id === selectedCategoryId);
      return selCat ? [selCat, ...favs] : favs;
    }
    return favs;
  }

  if (state.favCatPinTop) {
    const others = all.filter((c) => !c.favorite);
    return [...favs, ...others];
  }

  return all;
}

function renderCategoryPickerSectionHtml({
  key,
  type,
  selectedCategoryId,
  attrName,
  preserveSelected = false,
}) {
  const all = getCategoriesByType(type);
  const favCount = all.filter((c) => c.favorite).length;
  const visibleCats = getDisplayCategoriesForPicker(type, selectedCategoryId, {
    preserveSelected,
  });

  const favControlsHtml =
    favCount > 0
      ? `
        <div class="cat-fav-controls" role="group" aria-label="お気に入りカテゴリ表示切替">
          <button
            type="button"
            class="cat-fav-chip ${state.favCatPinTop && !state.favCatOnly ? 'is-active' : ''}"
            data-cat-fav-pin="${escapeHtml(key)}"
            aria-pressed="${state.favCatPinTop && !state.favCatOnly}"
          >${renderUiIcon('starFilled', 'cat-fav-chip__svg')}<span>先頭</span></button>
          <button
            type="button"
            class="cat-fav-chip ${state.favCatOnly ? 'is-active' : ''}"
            data-cat-fav-only="${escapeHtml(key)}"
            aria-pressed="${state.favCatOnly}"
          >${renderUiIcon('starFilled', 'cat-fav-chip__svg')}<span>のみ (${favCount})</span></button>
        </div>
      `
      : '';

  return `
    <div class="sheet-section" data-cat-picker-section="${escapeHtml(key)}">
      <div class="field-label-row cat-picker-head">
        <span class="field-label-group">
          <span class="field-label">カテゴリ</span>
          <span class="cat-picker-hint">長押しで編集</span>
        </span>
        ${favControlsHtml}
      </div>
      <div class="cat-grid" role="radiogroup" aria-label="カテゴリ選択（長押しで編集）">
        ${renderCategoryGridButtons(visibleCats, selectedCategoryId, attrName)}
      </div>
    </div>
  `;
}

function bindCategoryPickerSection(
  scopeEl,
  { key, type, attrName, preserveSelected = false, getSelectedId, onSelectId, onRerender }
) {
  const sectionEl =
    scopeEl.querySelector(`[data-cat-picker-section="${key}"]`) || scopeEl;

  bindCategoryGridSelection(sectionEl, attrName, onSelectId);

  const pinBtn = sectionEl.querySelector(`[data-cat-fav-pin="${key}"]`);
  if (pinBtn) {
    pinBtn.addEventListener('click', () => {
      if (state.favCatOnly) {
        state.favCatOnly = false;
        state.favCatPinTop = true;
      } else {
        state.favCatPinTop = !state.favCatPinTop;
      }
      saveBoolPref(CAT_FAV_PIN_TOP_KEY, state.favCatPinTop);
      saveBoolPref(CAT_FAV_ONLY_KEY, state.favCatOnly);
      onRerender();
    });
  }

  const onlyBtn = sectionEl.querySelector(`[data-cat-fav-only="${key}"]`);
  if (onlyBtn) {
    onlyBtn.addEventListener('click', () => {
      state.favCatOnly = !state.favCatOnly;
      saveBoolPref(CAT_FAV_ONLY_KEY, state.favCatOnly);
      if (state.favCatOnly && !preserveSelected) {
        const visible = getDisplayCategoriesForPicker(type, getSelectedId(), {
          preserveSelected: false,
        });
        if (visible.length > 0 && !visible.some((c) => c.id === getSelectedId())) {
          onSelectId(visible[0].id);
        }
      }
      onRerender();
    });
  }
}

/**
 * 簡易電卓付き金額入力フィールド（全フォーム共通コンポーネント）
 */
function renderAmountFieldWithCalcHtml({
  key,
  type,
  amountRaw,
  calcOpen = false,
  showInitialError = false,
}) {
  const av = validateAmount(amountRaw);
  const formattedVal = formatAmountInputDisplay(amountRaw);
  const showPreview = av.isExpression && av.valid;
  const inputId = `tx-amount-input-${key}`;
  const errorId = `tx-amount-error-${key}`;
  const previewId = `tx-amount-preview-${key}`;

  return `
    <div class="amount-field-wrap" data-amount-wrap="${escapeHtml(key)}">
      <div class="amount-box ${type === 'income' ? 'is-income' : 'is-expense'}">
        <label class="sr-only" for="${inputId}">金額（円）</label>
        <span class="amount-box__yen" aria-hidden="true">¥</span>
        <input
          type="text"
          id="${inputId}"
          class="amount-box__input tabular-nums"
          inputmode="${calcOpen ? 'decimal' : 'numeric'}"
          autocomplete="off"
          placeholder="0"
          value="${escapeHtml(formattedVal)}"
          aria-invalid="${!av.valid}"
          aria-describedby="${errorId}"
        >
        <button
          type="button"
          class="input-clear-btn amount-clear-btn"
          data-amount-clear="${escapeHtml(key)}"
          aria-label="金額をクリア"
          ${formattedVal ? '' : 'hidden'}
        >${renderUiIcon('close', 'input-clear-btn__svg')}</button>
        <button
          type="button"
          class="amount-calc-toggle ${calcOpen ? 'is-active' : ''}"
          data-calc-toggle="${escapeHtml(key)}"
          aria-expanded="${calcOpen}"
          aria-label="${calcOpen ? '簡易電卓を閉じる' : '簡易電卓を開く'}"
          title="簡易電卓（足し算・引き算・割り勘）"
        >
          ${renderUiIcon('calculator', 'amount-calc-toggle__svg')}
        </button>
      </div>
      <div class="amount-calc-preview tabular-nums" id="${previewId}" ${showPreview ? '' : 'hidden'}>
        ${showPreview ? `= ${formatCurrency(av.value)}` : ''}
      </div>
      <div class="amount-calc-bar" data-calc-bar="${escapeHtml(key)}" ${calcOpen ? '' : 'hidden'}>
        <button type="button" class="calc-key calc-key--op" data-calc-key="+" aria-label="足す">＋</button>
        <button type="button" class="calc-key calc-key--op" data-calc-key="-" aria-label="引く">−</button>
        <button type="button" class="calc-key calc-key--op" data-calc-key="×" aria-label="掛ける">×</button>
        <button type="button" class="calc-key calc-key--op" data-calc-key="÷" aria-label="割る">÷</button>
        <button type="button" class="calc-key calc-key--eq" data-calc-key="=" aria-label="計算を確定">＝</button>
        <button type="button" class="calc-key calc-key--util" data-calc-key="back" aria-label="1文字消す">${renderUiIcon('backspace', 'calc-key__svg')}</button>
        <button type="button" class="calc-key calc-key--util" data-calc-key="clear" aria-label="クリア">C</button>
      </div>
      <p id="${errorId}" class="field-error amount-field-error" role="alert">${escapeHtml(showInitialError ? av.error : '')}</p>
    </div>
  `;
}

function bindAmountFieldWithCalc(
  scopeEl,
  { key, getValue, setValue, getCalcOpen, setCalcOpen, onChange }
) {
  const wrapEl = scopeEl.querySelector(`[data-amount-wrap="${key}"]`);
  if (!wrapEl) return;

  const inputEl = document.getElementById(`tx-amount-input-${key}`);
  const errorEl = document.getElementById(`tx-amount-error-${key}`);
  const previewEl = document.getElementById(`tx-amount-preview-${key}`);
  const clearBtn = wrapEl.querySelector(`[data-amount-clear="${key}"]`);
  const toggleBtn = wrapEl.querySelector(`[data-calc-toggle="${key}"]`);
  const barEl = wrapEl.querySelector(`[data-calc-bar="${key}"]`);

  const setDisplayValue = (rawExpr, { preserveCaretFrom = null } = {}) => {
    if (!inputEl) return;
    const formatted = formatAmountInputDisplay(rawExpr);
    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
    }
    if (preserveCaretFrom !== null) {
      let count = 0;
      let nextPos = formatted.length;
      if (preserveCaretFrom <= 0) {
        nextPos = 0;
      } else {
        for (let i = 0; i < formatted.length; i += 1) {
          if (formatted[i] !== ',') {
            count += 1;
            if (count === preserveCaretFrom) {
              nextPos = i + 1;
              break;
            }
          }
        }
      }
      try {
        inputEl.setSelectionRange(nextPos, nextPos);
      } catch {
        // 非対応環境は無視
      }
    }
  };

  const syncVisual = (showErrorWhenEmpty = false) => {
    const raw = getValue();
    const av = validateAmount(raw);
    if (clearBtn) {
      clearBtn.hidden = !raw;
    }
    if (previewEl) {
      if (av.isExpression && av.valid) {
        previewEl.textContent = `= ${formatCurrency(av.value)}`;
        previewEl.hidden = false;
      } else {
        previewEl.textContent = '';
        previewEl.hidden = true;
      }
    }
    if (errorEl) {
      errorEl.textContent = raw || showErrorWhenEmpty ? av.error : '';
    }
    if (inputEl) {
      inputEl.setAttribute('aria-invalid', String(!av.valid));
    }
    if (onChange) onChange();
  };

  if (inputEl) {
    inputEl.addEventListener('input', () => {
      const prevVal = inputEl.value;
      const selStart =
        typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : prevVal.length;
      const validCharsBeforeCaret = normalizeAmountExpression(
        prevVal.slice(0, selStart)
      ).length;
      const cleaned = normalizeAmountExpression(prevVal);
      setValue(cleaned);
      setDisplayValue(cleaned, { preserveCaretFrom: validCharsBeforeCaret });
      syncVisual(false);
    });

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && hasAmountOperator(getValue())) {
        e.preventDefault();
        const res = evaluateAmountExpression(getValue());
        if (res.ok && res.value > 0) {
          const next = String(res.value);
          setValue(next);
          setDisplayValue(next);
        }
        syncVisual(true);
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      setValue('');
      setDisplayValue('');
      syncVisual(false);
      focusWithoutScroll(inputEl);
    });
  }

  if (toggleBtn && barEl) {
    toggleBtn.addEventListener('click', () => {
      const nextOpen = !getCalcOpen();
      setCalcOpen(nextOpen);
      barEl.hidden = !nextOpen;
      toggleBtn.classList.toggle('is-active', nextOpen);
      toggleBtn.setAttribute('aria-expanded', String(nextOpen));
      toggleBtn.setAttribute(
        'aria-label',
        nextOpen ? '簡易電卓を閉じる' : '簡易電卓を開く'
      );
      if (inputEl) {
        inputEl.setAttribute('inputmode', nextOpen ? 'decimal' : 'numeric');
        focusWithoutScroll(inputEl);
      }
    });
  }

  if (barEl) {
    barEl.querySelectorAll('[data-calc-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-calc-key');
        let cur = normalizeAmountExpression(getValue());

        if (k === 'clear') {
          cur = '';
          setValue(cur);
          setDisplayValue(cur);
          syncVisual(false);
          focusWithoutScroll(inputEl);
          return;
        }

        if (k === 'back') {
          cur = cur.slice(0, -1);
          setValue(cur);
          setDisplayValue(cur);
          syncVisual(false);
          focusWithoutScroll(inputEl);
          return;
        }

        if (k === '=') {
          if (!cur) return;
          const res = evaluateAmountExpression(cur);
          if (res.ok) {
            if (res.value < 1) {
              if (errorEl) errorEl.textContent = '1円以上の金額になるように計算してください';
            } else {
              cur = String(res.value);
              setValue(cur);
              setDisplayValue(cur);
              syncVisual(true);
            }
          } else {
            syncVisual(true);
          }
          focusWithoutScroll(inputEl);
          return;
        }

        // 演算子（+ - × ÷）
        if (!cur) {
          focusWithoutScroll(inputEl);
          return;
        }
        if (/[+\-×÷.]$/.test(cur)) {
          cur = cur.slice(0, -1) + k;
        } else {
          cur += k;
        }
        setValue(cur);
        setDisplayValue(cur);
        if (inputEl) {
          focusWithoutScroll(inputEl);
          const len = inputEl.value.length;
          try {
            inputEl.setSelectionRange(len, len);
          } catch {
            // 非対応環境は無視
          }
        }
        syncVisual(false);
      });
    });
  }
}

function createEmptyAddDraft(type = 'expense') {
  const cats = getDisplayCategoriesForPicker(type);
  return {
    type,
    amountRaw: '',
    calcOpen: false,
    categoryId: cats[0]?.id || SYSTEM_CATEGORY_IDS[type],
    name: '',
    memo: '',
    saveAsTemplate: false,
  };
}

function openTransactionSheet(existingTx) {
  closeOpenSwipeRow({ immediate: true });
  const isEdit = Boolean(existingTx);
  const today = getTodayParts();

  // 新規作成時のデフォルト日付：カレンダーで選択中の日付があれば優先、なければ今月は今日／他月は1日
  let defaultDate = today.dateStr;
  if (isEdit) {
    defaultDate = existingTx.date;
  } else if (state.route?.view === 'month') {
    if (
      state.monthMainTab === 'calendar' &&
      state.monthSelectedDate &&
      state.monthSelectedDate.startsWith(state.route.yearMonth)
    ) {
      defaultDate = state.monthSelectedDate;
    } else if (state.route.yearMonth === today.yearMonth) {
      defaultDate = today.dateStr;
    } else {
      defaultDate = formatDateString(state.route.year, state.route.month, 1);
    }
  }

  const targetFiscalYear =
    state.route?.view === 'month'
      ? state.route.fiscalYear
      : state.route?.view === 'annual'
        ? state.route.fiscalYear
        : today.fiscalYear;

  if (isEdit) {
    const initialType = existingTx.type;
    const form = {
      isEdit: true,
      id: existingTx.id,
      createdAt: existingTx.createdAt,
      historyDeletedAt: existingTx.historyDeletedAt,
      recurringId: existingTx.recurringId,
      recurringYearMonth: existingTx.recurringYearMonth,
      type: initialType,
      amountRaw: String(existingTx.amount),
      calcOpen: false,
      categoryId: existingTx.categoryId,
      date: defaultDate,
      name: existingTx.name || '',
      memo: existingTx.memo || '',
      flagged: Boolean(existingTx.flagged),
      saveAsTemplate: false,
    };
    state.sheet = { mode: 'transaction', isEdit: true, form };
  } else {
    state.sheet = {
      mode: 'transaction',
      isEdit: false,
      tab: 'manual',           // 'manual' | 'templates' | 'history'
      historySortDir: 'desc',  // 'desc' (新しい順) | 'asc' (古い順)
      targetFiscalYear,
      defaultDate,
      date: defaultDate,       // 3タブ共通の日付（定型・履歴選択でも上書きしない）
      flagged: false,
      manualForm: createEmptyAddDraft('expense'),
      templateMode: 'list',    // 'list' | 'pick' | 'create' | 'edit'
      templatePick: null,
      templateForm: null,
      historyPick: null,
    };
  }

  renderTransactionSheetContent();
  openBottomSheet();

  // 新規作成時は入力タブの金額入力へ素早くフォーカス
  if (!isEdit) {
    requestAnimationFrame(() => {
      const amountEl = document.getElementById('tx-amount-input-manual');
      focusWithoutScroll(amountEl);
    });
  }
}

function openTemplateFormInSheet(existingTemplate = null) {
  if (!state.sheet || state.sheet.mode !== 'transaction' || state.sheet.isEdit) return;
  closeOpenSwipeRow({ immediate: true });
  const isEdit = Boolean(existingTemplate);
  const type = isEdit ? existingTemplate.type : 'expense';
  const cats = getDisplayCategoriesForPicker(type);
  const validCat =
    isEdit && state.categories.some((c) => c.id === existingTemplate.categoryId && c.type === type)
      ? existingTemplate.categoryId
      : cats[0]?.id || SYSTEM_CATEGORY_IDS[type];

  state.sheet.tab = 'templates';
  state.sheet.templateMode = isEdit ? 'edit' : 'create';
  state.sheet.templateForm = {
    isEdit,
    id: isEdit ? existingTemplate.id : null,
    createdAt: isEdit ? existingTemplate.createdAt : null,
    order: isEdit ? existingTemplate.order : undefined,
    type,
    amountRaw: isEdit ? String(existingTemplate.amount) : '',
    calcOpen: false,
    categoryId: validCat,
    name: isEdit ? existingTemplate.name || '' : '',
    memo: isEdit ? existingTemplate.memo || '' : '',
  };

  setAddSheetTab('templates', { animate: true });
  renderAddSheetPane('templates', { resetScroll: true });
  requestAnimationFrame(() => {
    const amountEl = document.getElementById('tx-amount-input-tplform');
    focusWithoutScroll(amountEl);
  });
}

function getActiveAddDraft(sheet) {
  if (sheet.tab === 'manual') return sheet.manualForm;
  if (sheet.tab === 'templates') {
    return sheet.templateMode === 'pick' ? sheet.templatePick : null;
  }
  if (sheet.tab === 'history') return sheet.historyPick;
  return null;
}

function renderCategoryGridButtons(cats, selectedCategoryId, attrName) {
  return cats
    .map((cat) => {
      const selected = cat.id === selectedCategoryId;
      const iconColor = selected ? getContrastIconColor(cat.color) : cat.color;
      const bgStyle = selected
        ? `background:${escapeHtml(cat.color)}; color:${iconColor}; border-color:${escapeHtml(cat.color)}`
        : `background:${hexToRgba(cat.color, 0.12)}; color:${escapeHtml(cat.color)}; border-color:transparent`;
      return `
        <button
          type="button"
          role="radio"
          aria-checked="${selected}"
          class="cat-grid__item ${selected ? 'is-selected' : ''}"
          ${attrName}="${escapeHtml(cat.id)}"
        >
          ${
            cat.favorite
              ? `<span class="cat-grid__star" aria-label="お気に入り">${renderUiIcon('starFilled', 'cat-grid__star-svg')}</span>`
              : ''
          }
          <span class="cat-grid__icon" style="${bgStyle}">
            ${renderCategoryIcon(cat.iconId, 'cat-grid__svg')}
          </span>
          <span class="cat-grid__name">${escapeHtml(cat.name)}</span>
        </button>
      `;
    })
    .join('');
}

function bindCategoryGridSelection(scopeEl, attrName, onSelectId) {
  scopeEl.querySelectorAll(`[${attrName}]`).forEach((btn) => {
    let holdTimer = null;
    let holdStartX = 0;
    let holdStartY = 0;
    let holdTriggered = false;
    let lastTouchAt = 0;

    const clearHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      btn.classList.remove('is-holding');
    };

    const startHold = (x, y) => {
      clearHold();
      holdTriggered = false;
      holdStartX = x;
      holdStartY = y;
      btn.classList.add('is-holding');
      holdTimer = window.setTimeout(() => {
        holdTimer = null;
        btn.classList.remove('is-holding');
        if (!btn.isConnected) return;
        const catId = btn.getAttribute(attrName);
        const cat = state.categories.find((c) => c.id === catId);
        if (!cat || !state.sheet) return;
        holdTriggered = true;
        sheetPagerState.active = null;
        if (typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(14); } catch { /* ignore */ }
        }
        openCategorySheet(cat, cat.type, { returnSheet: state.sheet });
      }, CAT_PICKER_HOLD_MS);
    };

    const checkMove = (x, y) => {
      if (!holdTimer) return;
      if (Math.hypot(x - holdStartX, y - holdStartY) > 10) {
        clearHold();
      }
    };

    btn.addEventListener(
      'touchstart',
      (e) => {
        lastTouchAt = Date.now();
        if (e.touches.length !== 1) {
          clearHold();
          return;
        }
        startHold(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    btn.addEventListener(
      'touchmove',
      (e) => {
        if (!holdTimer || e.touches.length !== 1) return;
        checkMove(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    btn.addEventListener('touchend', clearHold, { passive: true });
    btn.addEventListener('touchcancel', clearHold, { passive: true });

    btn.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || Date.now() - lastTouchAt < 600) return;
      startHold(e.clientX, e.clientY);
    });
    btn.addEventListener('mousemove', (e) => checkMove(e.clientX, e.clientY));
    btn.addEventListener('mouseup', clearHold);
    btn.addEventListener('mouseleave', clearHold);
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    btn.addEventListener('click', (e) => {
      if (holdTriggered) {
        holdTriggered = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const nextCatId = btn.getAttribute(attrName);
      onSelectId(nextCatId);
      const catMap = getCategoryMap();
      scopeEl.querySelectorAll(`[${attrName}]`).forEach((el) => {
        const id = el.getAttribute(attrName);
        const sel = id === nextCatId;
        el.classList.toggle('is-selected', sel);
        el.setAttribute('aria-checked', String(sel));
        const cat = catMap.get(id);
        const iconBox = el.querySelector('.cat-grid__icon');
        if (cat && iconBox) {
          if (sel) {
            iconBox.style.background = cat.color;
            iconBox.style.color = getContrastIconColor(cat.color);
            iconBox.style.borderColor = cat.color;
          } else {
            iconBox.style.background = hexToRgba(cat.color, 0.12);
            iconBox.style.color = cat.color;
            iconBox.style.borderColor = 'transparent';
          }
        }
      });
    });
  });
}

function renderTransactionSheetContent() {
  if (!state.sheet || state.sheet.mode !== 'transaction') return;
  closeOpenSwipeRow({ immediate: true });
  const sheet = state.sheet;

  if (sheet.isEdit) {
    renderEditTransactionSheet(sheet);
    return;
  }

  // 既に3タブシェルが構築済みなら各ペインとフッターのみ差分更新（スワイプ位置・スクロール維持）
  if (dom.sheetContent.querySelector('.sheet-add-shell')) {
    updateAddSheetTabCounts();
    ADD_SHEET_TABS.forEach((tabKey) => {
      renderAddSheetPane(tabKey, { preserveScroll: true });
    });
    setAddSheetTab(sheet.tab, { animate: false });
    syncAddSheetFooter();
    return;
  }

  renderAddTransactionShell(sheet);
}

/* --- 新規追加シート骨格（ヘッダー＋タブ＋統一高さ3ペインページャー＋共通日付＆保存バー） --- */
function renderAddTransactionShell(sheet) {
  const activeIdx = Math.max(0, ADD_SHEET_TABS.indexOf(sheet.tab));

  dom.sheetContent.innerHTML = `
    <div class="sheet-add-shell">
      <div class="sheet-add-top">
        <div class="sheet-header">
          <h2 id="sheet-title" class="sheet-title">収支を追加</h2>
          <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
            ${renderUiIcon('close', 'sheet-close-btn__svg')}
          </button>
        </div>

        <div class="segmented segmented--full sheet-mode-tabs" role="tablist" aria-label="収支追加の方法">
          <button
            type="button"
            role="tab"
            aria-selected="${sheet.tab === 'manual'}"
            class="segmented__btn ${sheet.tab === 'manual' ? 'is-active' : ''}"
            data-add-tab="manual"
          >入力</button>
          <button
            type="button"
            role="tab"
            aria-selected="${sheet.tab === 'templates'}"
            class="segmented__btn ${sheet.tab === 'templates' ? 'is-active' : ''}"
            data-add-tab="templates"
          >定型${state.templates.length > 0 ? ` (${state.templates.length})` : ''}</button>
          <button
            type="button"
            role="tab"
            aria-selected="${sheet.tab === 'history'}"
            class="segmented__btn ${sheet.tab === 'history' ? 'is-active' : ''}"
            data-add-tab="history"
          >履歴</button>
        </div>
      </div>

      <div class="sheet-pager" id="sheet-pager">
        <div
          class="sheet-pager__track"
          id="sheet-pager-track"
          style="transform: translate3d(${-activeIdx * 100}%, 0, 0)"
        >
          <div class="sheet-pager__pane ${sheet.tab === 'manual' ? 'is-active' : ''}" data-pager-pane="manual"></div>
          <div class="sheet-pager__pane ${sheet.tab === 'templates' ? 'is-active' : ''}" data-pager-pane="templates"></div>
          <div class="sheet-pager__pane ${sheet.tab === 'history' ? 'is-active' : ''}" data-pager-pane="history"></div>
        </div>
      </div>

      <div class="sheet-dock" id="sheet-dock"></div>
    </div>
  `;

  const catBackBtn = document.getElementById('cat-sheet-back-btn');
  if (catBackBtn) {
    catBackBtn.addEventListener('click', () => {
      closeBottomSheet();
    });
  }
  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  dom.sheetContent.querySelectorAll('[data-add-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.getAttribute('data-add-tab');
      setAddSheetTab(nextTab, { animate: true });
    });
  });

  ADD_SHEET_TABS.forEach((tabKey) => {
    renderAddSheetPane(tabKey, { resetScroll: true });
  });
  syncAddSheetFooter();
}

function updateAddSheetTabCounts() {
  const tplTabBtn = dom.sheetContent.querySelector('[data-add-tab="templates"]');
  if (tplTabBtn) {
    tplTabBtn.textContent =
      state.templates.length > 0 ? `定型 (${state.templates.length})` : '定型';
  }
}

function setAddSheetTab(nextTab, { animate = true } = {}) {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
  const idx = ADD_SHEET_TABS.indexOf(nextTab);
  if (idx < 0) return;

  closeOpenSwipeRow({ immediate: true });
  abortCategoryReorder();
  sheet.tab = nextTab;

  const track = document.getElementById('sheet-pager-track');
  if (track) {
    if (!animate) track.classList.add('is-dragging');
    else track.classList.remove('is-dragging');
    track.style.transform = `translate3d(${-idx * 100}%, 0, 0)`;
    if (!animate) {
      void track.offsetWidth;
      track.classList.remove('is-dragging');
    }
  }

  dom.sheetContent.querySelectorAll('[data-add-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-add-tab') === nextTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  dom.sheetContent.querySelectorAll('[data-pager-pane]').forEach((pane) => {
    pane.classList.toggle('is-active', pane.getAttribute('data-pager-pane') === nextTab);
  });

  syncAddSheetFooter();
}

/* --- 共通：金額・種別・カテゴリ・名前・メモの編集フォーム（入力／定型選択後／履歴選択後で共用） --- */
function renderInlineTxEditorHtml(draft, key, topBannerHtml = '') {
  const nameValidation = validateTransactionName(draft.name);
  const memoValidation = validateMemo(draft.memo);

  return `
    <div class="sheet-form sheet-form--pane" data-inline-editor="${key}">
      ${topBannerHtml}
      <div class="segmented segmented--full" role="tablist" aria-label="収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${draft.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${draft.type === 'expense' ? 'is-active' : ''}"
          data-editor-type="${key}:expense"
        >支出</button>
        <button
          type="button"
          role="tab"
          aria-selected="${draft.type === 'income'}"
          class="segmented__btn segmented__btn--income ${draft.type === 'income' ? 'is-active' : ''}"
          data-editor-type="${key}:income"
        >収入</button>
      </div>

      ${renderAmountFieldWithCalcHtml({
        key,
        type: draft.type,
        amountRaw: draft.amountRaw,
        calcOpen: Boolean(draft.calcOpen),
        showInitialError: Boolean(draft.amountRaw),
      })}

      ${renderCategoryPickerSectionHtml({
        key,
        type: draft.type,
        selectedCategoryId: draft.categoryId,
        attrName: `data-editor-cat-${key}`,
        preserveSelected: key !== 'manual',
      })}

      <div class="field-group">
        <div class="field-label-row">
          <label class="field-label" for="tx-name-input-${key}">名前（任意）</label>
          <span id="tx-name-count-${key}" class="char-count tabular-nums">${draft.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
        </div>
        ${renderClearableInputHtml(
          `tx-name-input-${key}`,
          `<input
            type="text"
            id="tx-name-input-${key}"
            class="text-input"
            maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
            placeholder="例：くら寿司、定期代など"
            value="${escapeHtml(draft.name)}"
          >`,
          Boolean(draft.name)
        )}
        <p id="tx-name-error-${key}" class="field-error">${escapeHtml(nameValidation.error)}</p>
      </div>

      <div class="field-group">
        <div class="field-label-row">
          <label class="field-label" for="tx-memo-input-${key}">メモ（任意）</label>
          <span id="tx-memo-count-${key}" class="char-count tabular-nums">${draft.memo.length}/${MAX_MEMO_LENGTH}</span>
        </div>
        ${renderClearableInputHtml(
          `tx-memo-input-${key}`,
          `<input
            type="text"
            id="tx-memo-input-${key}"
            class="text-input"
            maxlength="${MAX_MEMO_LENGTH}"
            placeholder="例：ランチ、スーパーなど"
            value="${escapeHtml(draft.memo)}"
          >`,
          Boolean(draft.memo)
        )}
        <p id="tx-memo-error-${key}" class="field-error">${escapeHtml(memoValidation.error)}</p>
      </div>
      ${
        key === 'manual' || key === 'history'
          ? `
            <button
              type="button"
              class="template-toggle-row ${draft.saveAsTemplate ? 'is-active' : ''}"
              id="tx-save-tpl-btn-${key}"
              aria-pressed="${Boolean(draft.saveAsTemplate)}"
            >
              <span class="template-toggle-row__icon">
                ${renderUiIcon('bookmarkPlus', 'template-toggle-row__svg')}
              </span>
              <span class="template-toggle-row__label">今回の入力を定型にも追加</span>
              <span class="template-toggle-row__state">${draft.saveAsTemplate ? 'ON' : 'OFF'}</span>
            </button>
          `
          : ''
      }
    </div>
  `;
}

function bindInlineTxEditor(paneEl, draft, key, onTypeChange) {
  paneEl.querySelectorAll(`[data-editor-type^="${key}:"]`).forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-editor-type').split(':')[1];
      if (nextType === draft.type) return;
      draft.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      draft.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      onTypeChange();
    });
  });

  bindAmountFieldWithCalc(paneEl, {
    key,
    getValue: () => draft.amountRaw,
    setValue: (val) => {
      draft.amountRaw = val;
    },
    getCalcOpen: () => Boolean(draft.calcOpen),
    setCalcOpen: (open) => {
      draft.calcOpen = open;
    },
    onChange: () => syncAddSheetSaveButtonState(),
  });

  bindCategoryPickerSection(paneEl, {
    key,
    type: draft.type,
    attrName: `data-editor-cat-${key}`,
    preserveSelected: key !== 'manual',
    getSelectedId: () => draft.categoryId,
    onSelectId: (nextCatId) => {
      draft.categoryId = nextCatId;
      syncAddSheetSaveButtonState();
    },
    onRerender: () => onTypeChange(),
  });

  const nameInput = document.getElementById(`tx-name-input-${key}`);
  const nameCount = document.getElementById(`tx-name-count-${key}`);
  const nameErrEl = document.getElementById(`tx-name-error-${key}`);
  const memoInput = document.getElementById(`tx-memo-input-${key}`);
  const memoCount = document.getElementById(`tx-memo-count-${key}`);
  const memoErrEl = document.getElementById(`tx-memo-error-${key}`);
  const saveTplBtn = document.getElementById(`tx-save-tpl-btn-${key}`);

  if (nameInput) {
    nameInput.addEventListener('input', () => {
      draft.name = nameInput.value;
      nameCount.textContent = `${draft.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
      const nv = validateTransactionName(draft.name);
      nameErrEl.textContent = nv.error;
      syncAddSheetSaveButtonState();
    });
  }

  if (memoInput) {
    memoInput.addEventListener('input', () => {
      draft.memo = memoInput.value;
      memoCount.textContent = `${draft.memo.length}/${MAX_MEMO_LENGTH}`;
      const mv = validateMemo(draft.memo);
      memoErrEl.textContent = mv.error;
      syncAddSheetSaveButtonState();
    });
  }

  if (saveTplBtn) {
    saveTplBtn.addEventListener('click', () => {
      draft.saveAsTemplate = !draft.saveAsTemplate;
      saveTplBtn.classList.toggle('is-active', draft.saveAsTemplate);
      saveTplBtn.setAttribute('aria-pressed', String(draft.saveAsTemplate));
      const stateEl = saveTplBtn.querySelector('.template-toggle-row__state');
      if (stateEl) stateEl.textContent = draft.saveAsTemplate ? 'ON' : 'OFF';
      syncAddSheetFooter();
    });
  }
}

/* --- 各タブペインの描画（manual / templates / history） --- */
function renderAddSheetPane(tabKey, { preserveScroll = false, resetScroll = false } = {}) {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
  const paneEl = dom.sheetContent.querySelector(`[data-pager-pane="${tabKey}"]`);
  if (!paneEl) return;

  const prevScrollTop = preserveScroll ? paneEl.scrollTop : 0;
  const catMap = getCategoryMap();

  if (tabKey === 'manual') {
    paneEl.innerHTML = renderInlineTxEditorHtml(sheet.manualForm, 'manual');
    bindInlineTxEditor(paneEl, sheet.manualForm, 'manual', () => {
      renderAddSheetPane('manual', { preserveScroll: true });
      syncAddSheetFooter();
    });
  } else if (tabKey === 'templates') {
    if (sheet.templateMode === 'create' || sheet.templateMode === 'edit') {
      const tf = sheet.templateForm;
      const nv = validateTransactionName(tf.name);
      const mv = validateMemo(tf.memo);

      paneEl.innerHTML = `
        <div class="sheet-form sheet-form--pane">
          <div class="pane-sub-bar">
            <button type="button" class="pane-back-btn" id="tpl-form-back-btn">
              ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
              <span>定型一覧へ</span>
            </button>
            <span class="badge-pill">${tf.isEdit ? '定型を編集' : '定型を新規登録'}</span>
          </div>

          <div class="segmented segmented--full" role="tablist" aria-label="定型の収支種別">
            <button
              type="button"
              role="tab"
              aria-selected="${tf.type === 'expense'}"
              class="segmented__btn segmented__btn--expense ${tf.type === 'expense' ? 'is-active' : ''}"
              data-tpl-type="expense"
            >支出</button>
            <button
              type="button"
              role="tab"
              aria-selected="${tf.type === 'income'}"
              class="segmented__btn segmented__btn--income ${tf.type === 'income' ? 'is-active' : ''}"
              data-tpl-type="income"
            >収入</button>
          </div>

          ${renderAmountFieldWithCalcHtml({
            key: 'tplform',
            type: tf.type,
            amountRaw: tf.amountRaw,
            calcOpen: Boolean(tf.calcOpen),
            showInitialError: Boolean(tf.amountRaw),
          })}

          ${renderCategoryPickerSectionHtml({
            key: 'tplform',
            type: tf.type,
            selectedCategoryId: tf.categoryId,
            attrName: 'data-tpl-cat',
            preserveSelected: tf.isEdit,
          })}

          <div class="field-group">
            <div class="field-label-row">
              <label class="field-label" for="tpl-name-input">名前（任意・定型に保存）</label>
              <span id="tpl-name-count" class="char-count tabular-nums">${tf.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
            </div>
            ${renderClearableInputHtml(
              'tpl-name-input',
              `<input
                type="text"
                id="tpl-name-input"
                class="text-input"
                maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
                placeholder="例：家賃、定期代、くら寿司など"
                value="${escapeHtml(tf.name)}"
              >`,
              Boolean(tf.name)
            )}
            <p id="tpl-name-error" class="field-error">${escapeHtml(nv.error)}</p>
          </div>

          <div class="field-group">
            <div class="field-label-row">
              <label class="field-label" for="tpl-memo-input">メモ（任意・定型に保存）</label>
              <span id="tpl-memo-count" class="char-count tabular-nums">${tf.memo.length}/${MAX_MEMO_LENGTH}</span>
            </div>
            ${renderClearableInputHtml(
              'tpl-memo-input',
              `<input
                type="text"
                id="tpl-memo-input"
                class="text-input"
                maxlength="${MAX_MEMO_LENGTH}"
                placeholder="例：家賃、定期代、毎月の給与など"
                value="${escapeHtml(tf.memo)}"
              >`,
              Boolean(tf.memo)
            )}
            <p id="tpl-memo-error" class="field-error">${escapeHtml(mv.error)}</p>
          </div>
        </div>
      `;

      document.getElementById('tpl-form-back-btn').addEventListener('click', () => {
        sheet.templateMode = 'list';
        sheet.templateForm = null;
        renderAddSheetPane('templates', { resetScroll: true });
        syncAddSheetFooter();
      });

      paneEl.querySelectorAll('[data-tpl-type]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextType = btn.getAttribute('data-tpl-type');
          if (nextType === tf.type) return;
          tf.type = nextType;
          const nextCats = getDisplayCategoriesForPicker(nextType);
          tf.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
          renderAddSheetPane('templates', { preserveScroll: true });
          syncAddSheetFooter();
        });
      });

      bindAmountFieldWithCalc(paneEl, {
        key: 'tplform',
        getValue: () => tf.amountRaw,
        setValue: (val) => {
          tf.amountRaw = val;
        },
        getCalcOpen: () => Boolean(tf.calcOpen),
        setCalcOpen: (open) => {
          tf.calcOpen = open;
        },
        onChange: () => syncAddSheetSaveButtonState(),
      });

      bindCategoryPickerSection(paneEl, {
        key: 'tplform',
        type: tf.type,
        attrName: 'data-tpl-cat',
        preserveSelected: tf.isEdit,
        getSelectedId: () => tf.categoryId,
        onSelectId: (nextCatId) => {
          tf.categoryId = nextCatId;
          syncAddSheetSaveButtonState();
        },
        onRerender: () => {
          renderAddSheetPane('templates', { preserveScroll: true });
          syncAddSheetFooter();
        },
      });

      const nameInput = document.getElementById('tpl-name-input');
      const nameCount = document.getElementById('tpl-name-count');
      const nameErrEl = document.getElementById('tpl-name-error');
      const memoInput = document.getElementById('tpl-memo-input');
      const memoCount = document.getElementById('tpl-memo-count');
      const memoErrEl = document.getElementById('tpl-memo-error');

      nameInput.addEventListener('input', () => {
        tf.name = nameInput.value;
        nameCount.textContent = `${tf.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
        const v = validateTransactionName(tf.name);
        nameErrEl.textContent = v.error;
        syncAddSheetSaveButtonState();
      });

      memoInput.addEventListener('input', () => {
        tf.memo = memoInput.value;
        memoCount.textContent = `${tf.memo.length}/${MAX_MEMO_LENGTH}`;
        const v = validateMemo(tf.memo);
        memoErrEl.textContent = v.error;
        syncAddSheetSaveButtonState();
      });
    } else if (sheet.templateMode === 'pick' && sheet.templatePick) {
      const bannerHtml = `
        <div class="pane-sub-bar">
          <button type="button" class="pane-back-btn" id="tpl-pick-back-btn">
            ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
            <span>定型一覧へ</span>
          </button>
          <span class="badge-pill badge-pill--muted">定型から入力中</span>
        </div>
      `;
      paneEl.innerHTML = renderInlineTxEditorHtml(sheet.templatePick, 'template', bannerHtml);
      document.getElementById('tpl-pick-back-btn').addEventListener('click', () => {
        sheet.templateMode = 'list';
        sheet.templatePick = null;
        renderAddSheetPane('templates', { resetScroll: true });
        syncAddSheetFooter();
      });
      bindInlineTxEditor(paneEl, sheet.templatePick, 'template', () => {
        renderAddSheetPane('templates', { preserveScroll: true });
        syncAddSheetFooter();
      });
    } else {
      const sortedTpls = getSortedTemplates();
      const listHtml = sortedTpls.length
        ? `
          <div class="sheet-tpl-sort-bar">
            ${renderTemplateSortControlsHtml()}
          </div>
          <div
            class="card card--list sheet-picker-list reorderable-list"
            data-reorder-scope="template"
          >
            ${sortedTpls
              .map((tpl) => {
                const cat =
                  catMap.get(tpl.categoryId) ||
                  catMap.get(SYSTEM_CATEGORY_IDS[tpl.type]);
                const color = cat ? cat.color : '#64748B';
                const iconId = cat ? cat.iconId : 'tag';
                const catName = cat ? cat.name : '未分類';
                const displayTitle = formatTransactionDisplayTitle(catName, tpl.name);
                const amountClass = tpl.type === 'income' ? 'is-income' : 'is-expense';
                const amountPrefix = tpl.type === 'income' ? '+' : '-';

                return `
                  <div
                    class="swipe-row swipe-row--template"
                    data-swipe-scope="template"
                    data-swipe-id="${escapeHtml(tpl.id)}"
                  >
                    <div class="swipe-row__actions" aria-hidden="true">
                      <button
                        type="button"
                        class="swipe-row__btn swipe-row__btn--template"
                        data-swipe-action="secondary"
                        aria-label="定型を編集"
                      >
                        ${renderUiIcon('edit', 'swipe-row__icon')}
                        <span class="swipe-row__label">編集</span>
                      </button>
                      <button
                        type="button"
                        class="swipe-row__btn swipe-row__btn--trash"
                        data-swipe-action="primary"
                        aria-label="ゴミ箱へ移動"
                      >
                        ${renderUiIcon('trash', 'swipe-row__icon')}
                        <span class="swipe-row__label">ゴミ箱</span>
                      </button>
                    </div>
                    <div class="swipe-row__content">
                      <div class="tpl-manage-row tpl-manage-row--sheet">
                        <button
                          type="button"
                          class="tpl-manage-row__main sheet-pick-row"
                          data-pick-template="${escapeHtml(tpl.id)}"
                        >
                          <span
                            class="cat-badge"
                            style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                          >
                            ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                          </span>
                          <span class="tx-row__body">
                            <span class="tx-row__cat">${escapeHtml(displayTitle)}</span>
                            ${
                              tpl.memo
                                ? `<span class="tx-row__memo">${escapeHtml(tpl.memo)}</span>`
                                : ''
                            }
                          </span>
                          <span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tpl.amount)}</span>
                        </button>
                        <button
                          type="button"
                          class="drag-handle"
                          data-drag-handle="${escapeHtml(tpl.id)}"
                          aria-label="${escapeHtml(displayTitle)}を長押しして並び替え"
                        >
                          ${renderUiIcon('grip', 'drag-handle__svg')}
                        </button>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        : `
          <div class="card empty-state-card sheet-empty-card">
            <p class="empty-state-card__text">
              よく使う収支を定型として登録できます。<br>タップするとタブ移動せずその場で金額やカテゴリを調整して保存できます。
            </p>
            <button type="button" class="btn btn--primary empty-state-card__btn" id="empty-create-tpl-btn">
              ＋ 定型を新規登録
            </button>
          </div>
        `;

      paneEl.innerHTML = `
        <div class="sheet-tab-panel">
          <div class="sheet-tab-toolbar">
            <span class="sheet-tab-toolbar__title">登録済みの定型（${state.templates.length}件）</span>
            <div class="sheet-tab-toolbar__btns">
              <button type="button" class="sheet-mini-btn" id="open-recurring-from-sheet-btn">
                ${renderUiIcon('repeat', 'sheet-mini-btn__svg')}
                <span>固定費・管理</span>
              </button>
              <button type="button" class="sheet-mini-btn sheet-mini-btn--primary" id="open-template-create-btn">
                ${renderUiIcon('plus', 'sheet-mini-btn__svg')}
                <span>新規登録</span>
              </button>
            </div>
          </div>
          ${listHtml}
        </div>
      `;

      bindTemplateSortControls(paneEl, () => {
        renderAddSheetPane('templates', { resetScroll: true });
      });

      const openRecBtn = paneEl.querySelector('#open-recurring-from-sheet-btn');
      if (openRecBtn) {
        openRecBtn.addEventListener('click', () => {
          closeBottomSheet({ immediate: true });
          state.recurringManageTab = 'recurring';
          navigateTo('#/settings/recurring');
        });
      }
      const createBtn = paneEl.querySelector('#open-template-create-btn');
      if (createBtn) createBtn.addEventListener('click', () => openTemplateFormInSheet(null));
      const emptyCreateBtn = paneEl.querySelector('#empty-create-tpl-btn');
      if (emptyCreateBtn) emptyCreateBtn.addEventListener('click', () => openTemplateFormInSheet(null));

      paneEl.querySelectorAll('[data-pick-template]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-pick-template');
          const tpl = state.templates.find((t) => t.id === id);
          if (!tpl) return;
          const validCat = state.categories.find(
            (c) => c.id === tpl.categoryId && c.type === tpl.type
          );
          // タブは遷移せず、定型タブ内でそのまま編集可能な入力フォームへ切替
          sheet.templateMode = 'pick';
          sheet.templatePick = {
            sourceId: tpl.id,
            type: tpl.type,
            amountRaw: String(tpl.amount),
            calcOpen: false,
            categoryId: validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tpl.type],
            name: tpl.name || '',
            memo: tpl.memo || '',
          };
          renderAddSheetPane('templates', { resetScroll: true });
          syncAddSheetFooter();
        });
      });
    }
  } else {
    // 履歴タブ（history）
    if (sheet.historyPick) {
      const bannerHtml = `
        <div class="pane-sub-bar">
          <button type="button" class="pane-back-btn" id="hist-pick-back-btn">
            ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
            <span>履歴一覧へ</span>
          </button>
          <span class="badge-pill badge-pill--muted tabular-nums">履歴から入力中（元: ${escapeHtml(sheet.historyPick.displayDate)}）</span>
        </div>
      `;
      paneEl.innerHTML = renderInlineTxEditorHtml(sheet.historyPick, 'history', bannerHtml);
      document.getElementById('hist-pick-back-btn').addEventListener('click', () => {
        sheet.historyPick = null;
        renderAddSheetPane('history', { resetScroll: true });
        syncAddSheetFooter();
      });
      bindInlineTxEditor(paneEl, sheet.historyPick, 'history', () => {
        renderAddSheetPane('history', { preserveScroll: true });
        syncAddSheetFooter();
      });
    } else {
      const fy = sheet.targetFiscalYear;
      const sortBy = state.historySortBy === 'created' ? 'created' : 'date';
      const dir = state.historySortDir === 'asc' ? 'asc' : 'desc';
      const historyItems = state.transactions
        .filter((tx) => !tx.historyDeletedAt && (sortBy === 'created' || tx.fiscalYear === fy))
        .sort((a, b) => {
          if (sortBy === 'created') {
            return dir === 'desc'
              ? (b.createdAt || 0) - (a.createdAt || 0)
              : (a.createdAt || 0) - (b.createdAt || 0);
          }
          const cmp =
            dir === 'desc'
              ? b.date.localeCompare(a.date)
              : a.date.localeCompare(b.date);
          if (cmp !== 0) return cmp;
          return dir === 'desc'
            ? (b.createdAt || 0) - (a.createdAt || 0)
            : (a.createdAt || 0) - (b.createdAt || 0);
        });

      const listHtml = historyItems.length
        ? `
          <div class="card card--list sheet-picker-list">
            ${historyItems
              .map((tx) => {
                const cat =
                  catMap.get(tx.categoryId) ||
                  catMap.get(SYSTEM_CATEGORY_IDS[tx.type]);
                const color = cat ? cat.color : '#64748B';
                const iconId = cat ? cat.iconId : 'tag';
                const catName = cat ? cat.name : '未分類';
                const displayTitle = formatTransactionDisplayTitle(catName, tx.name);
                const amountClass = tx.type === 'income' ? 'is-income' : 'is-expense';
                const amountPrefix = tx.type === 'income' ? '+' : '-';
                const displayDate = tx.date.replace(/-/g, '/');
                let subLine = tx.memo || '';
                if (sortBy === 'created' && tx.createdAt) {
                  const savedAt = new Date(tx.createdAt);
                  if (!Number.isNaN(savedAt.getTime())) {
                    const savedLabel = `記録 ${savedAt.getMonth() + 1}/${savedAt.getDate()} ${String(savedAt.getHours()).padStart(2, '0')}:${String(savedAt.getMinutes()).padStart(2, '0')}`;
                    subLine = subLine ? `${savedLabel}・${subLine}` : savedLabel;
                  }
                }

                return `
                  <div
                    class="swipe-row"
                    data-swipe-scope="history"
                    data-swipe-id="${escapeHtml(tx.id)}"
                  >
                    <div class="swipe-row__actions" aria-hidden="true">
                      <button
                        type="button"
                        class="swipe-row__btn swipe-row__btn--template"
                        data-swipe-action="secondary"
                        aria-label="定型に登録"
                      >
                        ${renderUiIcon('bookmarkPlus', 'swipe-row__icon')}
                        <span class="swipe-row__label">定型登録</span>
                      </button>
                      <button
                        type="button"
                        class="swipe-row__btn swipe-row__btn--trash"
                        data-swipe-action="primary"
                        aria-label="履歴から削除"
                      >
                        ${renderUiIcon('trash', 'swipe-row__icon')}
                        <span class="swipe-row__label">ゴミ箱</span>
                      </button>
                    </div>
                    <div class="swipe-row__content">
                      <button
                        type="button"
                        class="tx-row sheet-pick-row"
                        data-pick-history="${escapeHtml(tx.id)}"
                      >
                        <span
                          class="cat-badge"
                          style="background:${hexToRgba(color, 0.14)}; color:${escapeHtml(color)}"
                        >
                          ${renderCategoryIcon(iconId, 'cat-badge__svg')}
                        </span>
                        <span class="tx-row__body">
                          <span class="tx-row__title-row">
                            <span class="tx-row__cat">${escapeHtml(displayTitle)}</span>
                            <span class="history-date-tag tabular-nums">${escapeHtml(displayDate)}</span>
                          </span>
                          ${
                            subLine
                              ? `<span class="tx-row__memo">${escapeHtml(subLine)}</span>`
                              : ''
                          }
                        </span>
                        <span class="tx-row__amount ${amountClass} tabular-nums">${amountPrefix}${formatCurrency(tx.amount)}</span>
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        : `
          <div class="card empty-state-card sheet-empty-card">
            <p class="empty-state-card__text">${
              sortBy === 'created'
                ? '記録された履歴はまだありません。'
                : `${fy}年度の履歴はまだありません。`
            }</p>
          </div>
        `;

      const histDirLabel =
        sortBy === 'created'
          ? dir === 'desc'
            ? '記録順：新しい順（降順）'
            : '記録順：古い順（昇順）'
          : dir === 'desc'
            ? '日付順：新しい順（降順）'
            : '日付順：古い順（昇順）';

      paneEl.innerHTML = `
        <div class="sheet-tab-panel">
          <div class="sheet-tab-toolbar">
            <span class="sheet-tab-toolbar__title">${
              sortBy === 'created'
                ? `記録順の履歴（${historyItems.length}件）`
                : `${fy}年度の履歴（${historyItems.length}件）`
            }</span>
            <div class="tx-sort-controls" aria-label="履歴の並び替え">
              <div class="segmented segmented--xs" role="tablist" aria-label="履歴の並び替え基準">
                <button
                  type="button"
                  role="tab"
                  aria-selected="${sortBy === 'date'}"
                  class="segmented__btn ${sortBy === 'date' ? 'is-active' : ''}"
                  data-hist-sort="date"
                >日付</button>
                <button
                  type="button"
                  role="tab"
                  aria-selected="${sortBy === 'created'}"
                  class="segmented__btn ${sortBy === 'created' ? 'is-active' : ''}"
                  data-hist-sort="created"
                >記録</button>
              </div>
              <button
                type="button"
                class="sort-dir-btn"
                id="history-sort-dir-btn"
                aria-label="${escapeHtml(histDirLabel)}（タップで昇順・降順を切替）"
                title="${escapeHtml(histDirLabel)}"
              >
                ${renderUiIcon(dir === 'desc' ? 'arrowDown' : 'arrowUp', 'sort-dir-btn__svg')}
              </button>
            </div>
          </div>
          ${listHtml}
        </div>
      `;

      paneEl.querySelectorAll('[data-hist-sort]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextSort = btn.getAttribute('data-hist-sort');
          if (nextSort === state.historySortBy) {
            state.historySortDir = state.historySortDir === 'desc' ? 'asc' : 'desc';
          } else {
            state.historySortBy = nextSort;
            state.historySortDir = 'desc';
          }
          saveStringPref(HISTORY_SORT_BY_KEY, state.historySortBy);
          saveStringPref(HISTORY_SORT_DIR_KEY, state.historySortDir);
          renderAddSheetPane('history', { resetScroll: true });
        });
      });

      const sortBtn = paneEl.querySelector('#history-sort-dir-btn');
      if (sortBtn) {
        sortBtn.addEventListener('click', () => {
          state.historySortDir = state.historySortDir === 'desc' ? 'asc' : 'desc';
          saveStringPref(HISTORY_SORT_DIR_KEY, state.historySortDir);
          renderAddSheetPane('history', { resetScroll: true });
        });
      }

      paneEl.querySelectorAll('[data-pick-history]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-pick-history');
          const tx = state.transactions.find((t) => t.id === id);
          if (!tx) return;
          const validCat = state.categories.find(
            (c) => c.id === tx.categoryId && c.type === tx.type
          );
          // タブは遷移せず、履歴タブ内でそのまま編集可能フォームへ（日付は引き継がない）
          sheet.historyPick = {
            sourceId: tx.id,
            displayDate: tx.date.replace(/-/g, '/'),
            type: tx.type,
            amountRaw: String(tx.amount),
            calcOpen: false,
            categoryId: validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tx.type],
            name: tx.name || '',
            memo: tx.memo || '',
            saveAsTemplate: false,
          };
          renderAddSheetPane('history', { resetScroll: true });
          syncAddSheetFooter();
        });
      });
    }
  }

  if (resetScroll) paneEl.scrollTop = 0;
  else if (preserveScroll) paneEl.scrollTop = prevScrollTop;
}

/* --- 同一画面下部：共通の日付入力・フラグ・保存バー（定型登録中は定型保存バー） --- */
function syncAddSheetSaveButtonState() {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;

  if (
    sheet.tab === 'templates' &&
    (sheet.templateMode === 'create' || sheet.templateMode === 'edit')
  ) {
    const tf = sheet.templateForm;
    const btn = document.getElementById('tpl-save-btn');
    if (btn && tf) {
      btn.disabled = !(
        validateAmount(tf.amountRaw).valid &&
        validateTransactionName(tf.name).valid &&
        validateMemo(tf.memo).valid
      );
    }
    return;
  }

  const saveBtn = document.getElementById('tx-save-btn');
  if (!saveBtn) return;
  const draft = getActiveAddDraft(sheet);
  if (!draft) {
    saveBtn.disabled = true;
    return;
  }
  const canSave =
    validateAmount(draft.amountRaw).valid &&
    validateTransactionName(draft.name).valid &&
    validateMemo(draft.memo).valid &&
    Boolean(parseDateString(sheet.date));
  saveBtn.disabled = !canSave;
}

function syncAddSheetFooter() {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
  const dock = document.getElementById('sheet-dock');
  if (!dock) return;

  // 定型の新規登録／編集中は日付欄を出さず定型保存バーを表示（DOMはモード切替時のみ構築）
  if (
    sheet.tab === 'templates' &&
    (sheet.templateMode === 'create' || sheet.templateMode === 'edit') &&
    sheet.templateForm
  ) {
    const tf = sheet.templateForm;
    const canSaveTpl =
      validateAmount(tf.amountRaw).valid &&
      validateTransactionName(tf.name).valid &&
      validateMemo(tf.memo).valid;
    const tplSaveLabel = tf.isEdit ? '定型を更新' : '定型を登録';

    if (dock.getAttribute('data-dock-mode') !== 'tpl') {
      dock.setAttribute('data-dock-mode', 'tpl');
      dock.innerHTML = `
        <div class="sheet-dock__tpl-actions">
          <button type="button" class="btn btn--secondary" id="tpl-cancel-btn">キャンセル</button>
          <button type="button" class="btn btn--primary btn--grow" id="tpl-save-btn"></button>
        </div>
      `;
      document.getElementById('tpl-cancel-btn').addEventListener('click', () => {
        const cur = state.sheet;
        if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
        cur.templateMode = 'list';
        cur.templateForm = null;
        renderAddSheetPane('templates', { resetScroll: true });
        syncAddSheetFooter();
      });
      document.getElementById('tpl-save-btn').addEventListener('click', () => {
        const cur = state.sheet;
        if (!cur || cur.mode !== 'transaction' || cur.isEdit || !cur.templateForm) return;
        handleSaveTemplate(cur.templateForm);
      });
    }

    const tplSaveBtn = document.getElementById('tpl-save-btn');
    if (tplSaveBtn) {
      tplSaveBtn.textContent = tplSaveLabel;
      tplSaveBtn.disabled = !canSaveTpl;
    }
    return;
  }

  const draft = getActiveAddDraft(sheet);
  const dateParsed = parseDateString(sheet.date);
  const todayStr = getTodayString();
  const yesterdayStr = getOffsetLocalDateString(-1);

  let hintText = '';
  let hintIsError = false;
  if (!dateParsed) {
    hintText = '有効な日付を選択してください';
    hintIsError = true;
  } else if (state.route?.view === 'month') {
    const targetYM = sheet.date.slice(0, 7);
    if (targetYM !== state.route.yearMonth) {
      hintText = `${dateParsed.year}年${dateParsed.month}月として保存されます`;
    }
  }

  const canSave =
    Boolean(draft) &&
    validateAmount(draft.amountRaw).valid &&
    validateTransactionName(draft.name).valid &&
    validateMemo(draft.memo).valid &&
    Boolean(dateParsed);

  const saveLabel = draft
    ? draft.saveAsTemplate
      ? '保存して定型にも追加'
      : '保存する'
    : sheet.tab === 'templates'
      ? '定型を選択してください'
      : '履歴を選択してください';

  // 初回のみ DOM を構築し、以降は既存ボタン要素を破棄せず差分更新（タップ空振り防止）
  if (dock.getAttribute('data-dock-mode') !== 'tx') {
    dock.setAttribute('data-dock-mode', 'tx');
    dock.innerHTML = `
      <div class="sheet-dock__date-row">
        <div class="sheet-dock__date-wrap">
          <label class="sheet-dock__date-label" for="tx-date-input">日付</label>
          <input
            type="date"
            id="tx-date-input"
            class="text-input sheet-dock__date-input tabular-nums"
            required
          >
        </div>
        <div class="sheet-dock__quick">
          <button
            type="button"
            class="dock-chip"
            id="dock-date-today-btn"
            data-dock-date="${escapeHtml(todayStr)}"
          >今日</button>
          <button
            type="button"
            class="dock-chip"
            id="dock-date-yesterday-btn"
            data-dock-date="${escapeHtml(yesterdayStr)}"
          >昨日</button>
        </div>
        <button
          type="button"
          class="dock-flag-btn"
          id="tx-flag-toggle-btn"
          aria-pressed="false"
          aria-label="フラグを切り替え"
          title="フラグ"
        ></button>
      </div>
      <p id="tx-dock-hint" class="field-hint sheet-dock__hint" hidden></p>
      <button
        type="button"
        class="btn btn--primary btn--full"
        id="tx-save-btn"
      ></button>
    `;

    const handleDateUpdate = (e) => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
      cur.date = e.target.value;
      syncAddSheetFooter();
    };
    const dateEl = document.getElementById('tx-date-input');
    dateEl.addEventListener('change', handleDateUpdate);
    dateEl.addEventListener('input', handleDateUpdate);

    dock.querySelectorAll('[data-dock-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = state.sheet;
        if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
        cur.date = btn.getAttribute('data-dock-date');
        syncAddSheetFooter();
      });
    });

    document.getElementById('tx-flag-toggle-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
      cur.flagged = !cur.flagged;
      syncAddSheetFooter();
    });

    document.getElementById('tx-save-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
      const activeDraft = getActiveAddDraft(cur);
      if (!activeDraft) return;
      handleSaveTransaction({
        isEdit: false,
        type: activeDraft.type,
        amountRaw: activeDraft.amountRaw,
        categoryId: activeDraft.categoryId,
        name: activeDraft.name,
        memo: activeDraft.memo,
        date: cur.date,
        flagged: cur.flagged,
        saveAsTemplate: Boolean(activeDraft.saveAsTemplate),
      });
    });
  }

  const dateInput = document.getElementById('tx-date-input');
  if (dateInput && dateInput.value !== sheet.date) {
    dateInput.value = sheet.date;
  }

  const todayBtn = document.getElementById('dock-date-today-btn');
  if (todayBtn) {
    todayBtn.setAttribute('data-dock-date', todayStr);
    todayBtn.classList.toggle('is-active', sheet.date === todayStr);
  }
  const yesterdayBtn = document.getElementById('dock-date-yesterday-btn');
  if (yesterdayBtn) {
    yesterdayBtn.setAttribute('data-dock-date', yesterdayStr);
    yesterdayBtn.classList.toggle('is-active', sheet.date === yesterdayStr);
  }

  const flagBtn = document.getElementById('tx-flag-toggle-btn');
  if (flagBtn) {
    const flagStr = String(Boolean(sheet.flagged));
    flagBtn.classList.toggle('is-active', Boolean(sheet.flagged));
    flagBtn.setAttribute('aria-pressed', flagStr);
    if (flagBtn.getAttribute('data-flag-rendered') !== flagStr) {
      flagBtn.setAttribute('data-flag-rendered', flagStr);
      flagBtn.innerHTML = renderUiIcon(
        sheet.flagged ? 'flagFilled' : 'flag',
        'dock-flag-btn__svg'
      );
    }
  }

  const hintEl = document.getElementById('tx-dock-hint');
  if (hintEl) {
    if (hintText) {
      hintEl.hidden = false;
      hintEl.className = `${hintIsError ? 'field-error' : 'field-hint'} sheet-dock__hint`;
      hintEl.textContent = hintText;
    } else {
      hintEl.hidden = true;
      hintEl.textContent = '';
    }
  }

  const saveBtn = document.getElementById('tx-save-btn');
  if (saveBtn) {
    saveBtn.textContent = saveLabel;
    saveBtn.disabled = !canSave;
  }
}

/* --- 新規追加シート：入力 / 定型 / 履歴 タブ間の左右スワイプページャー --- */
function setupSheetPagerGestures() {
  const startPager = (target, clientX, clientY, isMouse) => {
    if (categoryReorderState.dragging) return;
    const sheet = state.sheet;
    if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
    if (!target.closest('.sheet-pager, .sheet-mode-tabs')) return;
    if (target.closest('.swipe-row__actions')) return;
    const track = document.getElementById('sheet-pager-track');
    const pager = document.getElementById('sheet-pager');
    if (!track || !pager) return;

    const startIndex = Math.max(0, ADD_SHEET_TABS.indexOf(sheet.tab));
    sheetPagerState.active = {
      track,
      width: pager.clientWidth || 360,
      startIndex,
      startX: clientX,
      startY: clientY,
      dx: 0,
      target,
      mode: 'pending',
      samples: [{ x: clientX, t: performance.now() }],
      isMouse,
    };
  };

  const movePager = (clientX, clientY, ev) => {
    if (categoryReorderState.dragging) {
      sheetPagerState.active = null;
      return;
    }
    const a = sheetPagerState.active;
    if (!a || a.mode === 'ignored') return;
    const dx = clientX - a.startX;
    const dy = clientY - a.startY;

    if (a.mode === 'pending') {
      if (Math.abs(dx) < SWIPE_LOCK_SLOP_PX && Math.abs(dy) < SWIPE_LOCK_SLOP_PX) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.15) {
        a.mode = 'ignored';
        return;
      }
      // スワイプ行上の左スワイプ／開いている行の右スワイプは個別行スワイプを優先
      const rowEl = a.target?.closest?.('.swipe-row');
      if (
        swipeRowState.active?.mode === 'dragging' ||
        (rowEl && (dx < 0 || rowEl.classList.contains('is-open')))
      ) {
        a.mode = 'ignored';
        return;
      }
      cancelCategoryReorderPending();
      closeOpenSwipeRow({ immediate: true });
      if (document.activeElement && dom.sheetContent.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      a.mode = 'dragging';
      a.track.classList.add('is-dragging');
    }

    if (ev && ev.cancelable) ev.preventDefault();
    a.dx = dx;

    const now = performance.now();
    a.samples.push({ x: clientX, t: now });
    while (a.samples.length > 2 && now - a.samples[0].t > 100) a.samples.shift();

    const base = -a.startIndex * a.width;
    let delta = dx;
    if ((a.startIndex === 0 && dx > 0) || (a.startIndex === ADD_SHEET_TABS.length - 1 && dx < 0)) {
      delta = rubberBand(dx, a.width) * 0.45;
    } else {
      delta = Math.max(-a.width, Math.min(a.width, dx));
    }
    a.track.style.transform = `translate3d(${base + delta}px, 0, 0)`;
  };

  const endPager = ({ cancelled = false } = {}) => {
    const a = sheetPagerState.active;
    sheetPagerState.active = null;
    if (!a || a.mode !== 'dragging') return;

    sheetPagerState.suppressClickTarget = a.target;
    sheetPagerState.suppressClickUntil = performance.now() + 400;
    a.track.classList.remove('is-dragging');

    let velocity = 0;
    const s = a.samples;
    if (s.length >= 2 && performance.now() - s[s.length - 1].t <= 100) {
      const dt = s[s.length - 1].t - s[0].t;
      if (dt > 0) velocity = (s[s.length - 1].x - s[0].x) / dt;
    }

    let nextIndex = a.startIndex;
    if (!cancelled) {
      const commitDist = a.width * 0.25;
      const fast = Math.abs(velocity) >= 0.35;
      if ((a.dx <= -commitDist || (fast && velocity < 0 && a.dx < -16)) && a.startIndex < ADD_SHEET_TABS.length - 1) {
        nextIndex = a.startIndex + 1;
      } else if ((a.dx >= commitDist || (fast && velocity > 0 && a.dx > 16)) && a.startIndex > 0) {
        nextIndex = a.startIndex - 1;
      }
    }
    setAddSheetTab(ADD_SHEET_TABS[nextIndex], { animate: true });
  };

  dom.sheetContent.addEventListener(
    'touchstart',
    (e) => {
      sheetPagerState.lastTouchTime = Date.now();
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      startPager(e.target, t.clientX, t.clientY, false);
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchmove',
    (e) => {
      if (!sheetPagerState.active || sheetPagerState.active.isMouse) return;
      if (e.touches.length !== 1) {
        endPager({ cancelled: true });
        return;
      }
      const t = e.touches[0];
      movePager(t.clientX, t.clientY, e);
    },
    { passive: false }
  );

  dom.sheetContent.addEventListener(
    'touchend',
    () => {
      sheetPagerState.lastTouchTime = Date.now();
      if (sheetPagerState.active && !sheetPagerState.active.isMouse) {
        endPager({ cancelled: false });
      }
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchcancel',
    () => {
      if (sheetPagerState.active && !sheetPagerState.active.isMouse) {
        endPager({ cancelled: true });
      }
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (Date.now() - sheetPagerState.lastTouchTime < 600) return;
    if (e.target.closest('input, textarea, select')) return;
    startPager(e.target, e.clientX, e.clientY, true);
  });

  window.addEventListener('mousemove', (e) => {
    if (!sheetPagerState.active || !sheetPagerState.active.isMouse) return;
    movePager(e.clientX, e.clientY, e);
  });

  window.addEventListener('mouseup', () => {
    if (sheetPagerState.active && sheetPagerState.active.isMouse) {
      endPager({ cancelled: false });
    }
  });

  document.addEventListener(
    'click',
    (e) => {
      const t = sheetPagerState.suppressClickTarget;
      if (
        t &&
        performance.now() < sheetPagerState.suppressClickUntil &&
        (e.target === t || t.contains?.(e.target))
      ) {
        sheetPagerState.suppressClickTarget = null;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      sheetPagerState.suppressClickTarget = null;
    },
    true
  );
}

async function handleSaveTemplate(tf) {
  const av = validateAmount(tf.amountRaw);
  const nv = validateTransactionName(tf.name);
  const mv = validateMemo(tf.memo);
  if (!av.valid || !nv.valid || !mv.valid) return;

  const now = Date.now();
  const validCat = state.categories.find(
    (c) => c.id === tf.categoryId && c.type === tf.type
  );
  const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tf.type];

  // 日付は保存しない（種別・金額・カテゴリ・名前・メモ・並び順）
  const record = {
    id: tf.isEdit ? tf.id : generateId('tpl'),
    type: tf.type,
    amount: av.value,
    categoryId,
    name: nv.value,
    memo: mv.value,
    order:
      tf.isEdit && typeof tf.order === 'number' && Number.isFinite(tf.order)
        ? tf.order
        : getNextTemplateTopOrder(),
    createdAt: tf.isEdit && tf.createdAt ? tf.createdAt : now,
    updatedAt: now,
  };

  const snapshot = state.allTemplates;
  if (tf.isEdit) {
    state.allTemplates = state.allTemplates.map((t) =>
      t.id === record.id ? record : t
    );
  } else {
    state.allTemplates = [record, ...state.allTemplates];
  }
  syncDerivedLists();

  const fromStandaloneSheet = state.sheet?.mode === 'template';
  if (state.sheet?.mode === 'transaction' && !state.sheet.isEdit) {
    state.sheet.templateMode = 'list';
    state.sheet.templateForm = null;
    updateAddSheetTabCounts();
    renderAddSheetPane('templates', { resetScroll: true });
    syncAddSheetFooter();
  } else if (fromStandaloneSheet) {
    closeBottomSheet();
    renderCurrentRoute('none');
  }
  showToast(tf.isEdit ? '定型を更新しました' : '定型を登録しました', 'success');

  try {
    await putTemplate(record);
  } catch (err) {
    console.error(err);
    state.allTemplates = snapshot;
    syncDerivedLists();
    if (state.sheet?.mode === 'transaction' && !state.sheet.isEdit) {
      updateAddSheetTabCounts();
      renderAddSheetPane('templates', { preserveScroll: true });
      syncAddSheetFooter();
    } else if (fromStandaloneSheet) {
      renderCurrentRoute('none');
    }
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('定型の保存に失敗しました。', 'error');
    }
  }
}

/* --- 4. 既存明細の編集シート --- */
function renderEditTransactionSheet(sheet) {
  const { form } = sheet;
  const amountValidation = validateAmount(form.amountRaw);
  const nameValidation = validateTransactionName(form.name);
  const memoValidation = validateMemo(form.memo);
  const dateParsed = parseDateString(form.date);
  const canSave =
    amountValidation.valid &&
    nameValidation.valid &&
    memoValidation.valid &&
    Boolean(dateParsed);

  let differentMonthHint = '';
  if (dateParsed && state.route?.view === 'month') {
    const targetYM = form.date.slice(0, 7);
    if (targetYM !== state.route.yearMonth) {
      differentMonthHint = `<p class="field-hint">${dateParsed.year}年${dateParsed.month}月として保存されます</p>`;
    }
  }

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      <h2 id="sheet-title" class="sheet-title">記録を編集</h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="閉じる">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="tx-form" class="sheet-form" novalidate>
      <!-- 種別切替 -->
      <div class="segmented segmented--full" role="tablist" aria-label="収支種別">
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'expense'}"
          class="segmented__btn segmented__btn--expense ${form.type === 'expense' ? 'is-active' : ''}"
          data-tx-type="expense"
        >支出</button>
        <button
          type="button"
          role="tab"
          aria-selected="${form.type === 'income'}"
          class="segmented__btn segmented__btn--income ${form.type === 'income' ? 'is-active' : ''}"
          data-tx-type="income"
        >収入</button>
      </div>

      <!-- 金額入力（簡易電卓付き） -->
      ${renderAmountFieldWithCalcHtml({
        key: 'edit',
        type: form.type,
        amountRaw: form.amountRaw,
        calcOpen: Boolean(form.calcOpen),
        showInitialError: Boolean(form.amountRaw),
      })}

      <!-- カテゴリグリッド（お気に入り優先／絞り込み付き） -->
      ${renderCategoryPickerSectionHtml({
        key: 'edit',
        type: form.type,
        selectedCategoryId: form.categoryId,
        attrName: 'data-tx-cat',
        preserveSelected: true,
      })}

      <!-- 名前 & 日付 & メモ -->
      <div class="sheet-row-fields">
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tx-name-input">名前（任意）</label>
            <span id="tx-name-count" class="char-count tabular-nums">${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tx-name-input',
            `<input
              type="text"
              id="tx-name-input"
              class="text-input"
              maxlength="${MAX_TRANSACTION_NAME_LENGTH}"
              placeholder="例：くら寿司、定期代など"
              value="${escapeHtml(form.name)}"
            >`,
            Boolean(form.name)
          )}
          <p id="tx-name-error" class="field-error">${escapeHtml(nameValidation.error)}</p>
        </div>
        <div class="field-group">
          <label class="field-label" for="tx-date-input">日付</label>
          <input
            type="date"
            id="tx-date-input"
            class="text-input"
            value="${escapeHtml(form.date)}"
            required
          >
          ${!dateParsed ? '<p class="field-error">有効な日付を選択してください</p>' : differentMonthHint}
        </div>
        <div class="field-group">
          <div class="field-label-row">
            <label class="field-label" for="tx-memo-input">メモ（任意）</label>
            <span id="tx-memo-count" class="char-count tabular-nums">${form.memo.length}/${MAX_MEMO_LENGTH}</span>
          </div>
          ${renderClearableInputHtml(
            'tx-memo-input',
            `<input
              type="text"
              id="tx-memo-input"
              class="text-input"
              maxlength="${MAX_MEMO_LENGTH}"
              placeholder="例：ランチ、スーパーなど"
              value="${escapeHtml(form.memo)}"
            >`,
            Boolean(form.memo)
          )}
          <p id="tx-memo-error" class="field-error">${escapeHtml(memoValidation.error)}</p>
        </div>
      </div>

      <!-- フラグ設定 -->
      <button
        type="button"
        class="flag-toggle-row ${form.flagged ? 'is-active' : ''}"
        id="tx-flag-toggle-btn"
        aria-pressed="${form.flagged}"
      >
        <span class="flag-toggle-row__icon">
          ${renderUiIcon(form.flagged ? 'flagFilled' : 'flag', 'flag-toggle-row__svg')}
        </span>
        <span class="flag-toggle-row__label">フラグを付ける</span>
        <span class="flag-toggle-row__state">${form.flagged ? 'ON' : 'OFF'}</span>
      </button>

      <!-- 定型にも追加 -->
      <button
        type="button"
        class="template-toggle-row ${form.saveAsTemplate ? 'is-active' : ''}"
        id="tx-edit-save-tpl-btn"
        aria-pressed="${Boolean(form.saveAsTemplate)}"
      >
        <span class="template-toggle-row__icon">
          ${renderUiIcon('bookmarkPlus', 'template-toggle-row__svg')}
        </span>
        <span class="template-toggle-row__label">この内容を定型にも追加</span>
        <span class="template-toggle-row__state">${form.saveAsTemplate ? 'ON' : 'OFF'}</span>
      </button>

      <!-- 下部アクションボタン（親指領域） -->
      <div class="sheet-footer">
        <button type="button" class="btn btn--danger-outline" id="tx-delete-btn">削除</button>
        <button type="submit" class="btn btn--primary btn--grow" id="tx-save-btn" ${canSave ? '' : 'disabled'}>
          ${form.saveAsTemplate ? '保存して定型にも追加' : '保存する'}
        </button>
      </div>
    </form>
  `;

  const catBackBtn = document.getElementById('cat-sheet-back-btn');
  if (catBackBtn) {
    catBackBtn.addEventListener('click', () => {
      closeBottomSheet();
    });
  }
  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  dom.sheetContent.querySelectorAll('[data-tx-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextType = btn.getAttribute('data-tx-type');
      if (nextType === form.type) return;
      form.type = nextType;
      const nextCats = getDisplayCategoriesForPicker(nextType);
      form.categoryId = nextCats[0]?.id || SYSTEM_CATEGORY_IDS[nextType];
      renderTransactionSheetContent();
    });
  });

  const saveBtn = document.getElementById('tx-save-btn');

  const syncValidationState = () => {
    const av = validateAmount(form.amountRaw);
    const nv = validateTransactionName(form.name);
    const mv = validateMemo(form.memo);
    const dp = parseDateString(form.date);
    const nameErrEl = document.getElementById('tx-name-error');
    if (nameErrEl) nameErrEl.textContent = nv.error;
    const memoErrEl = document.getElementById('tx-memo-error');
    if (memoErrEl) memoErrEl.textContent = mv.error;
    saveBtn.disabled = !(av.valid && nv.valid && mv.valid && Boolean(dp));
  };

  bindAmountFieldWithCalc(dom.sheetContent, {
    key: 'edit',
    getValue: () => form.amountRaw,
    setValue: (val) => {
      form.amountRaw = val;
    },
    getCalcOpen: () => Boolean(form.calcOpen),
    setCalcOpen: (open) => {
      form.calcOpen = open;
    },
    onChange: syncValidationState,
  });

  bindCategoryPickerSection(dom.sheetContent, {
    key: 'edit',
    type: form.type,
    attrName: 'data-tx-cat',
    preserveSelected: true,
    getSelectedId: () => form.categoryId,
    onSelectId: (nextCatId) => {
      form.categoryId = nextCatId;
    },
    onRerender: () => renderTransactionSheetContent(),
  });

  const nameInput = document.getElementById('tx-name-input');
  const nameCount = document.getElementById('tx-name-count');
  nameInput.addEventListener('input', () => {
    form.name = nameInput.value;
    nameCount.textContent = `${form.name.length}/${MAX_TRANSACTION_NAME_LENGTH}`;
    syncValidationState();
  });

  const dateInput = document.getElementById('tx-date-input');
  dateInput.addEventListener('change', () => {
    form.date = dateInput.value;
    renderTransactionSheetContent();
  });

  const memoInput = document.getElementById('tx-memo-input');
  const memoCount = document.getElementById('tx-memo-count');
  memoInput.addEventListener('input', () => {
    form.memo = memoInput.value;
    memoCount.textContent = `${form.memo.length}/${MAX_MEMO_LENGTH}`;
    syncValidationState();
  });

  document.getElementById('tx-flag-toggle-btn').addEventListener('click', () => {
    form.flagged = !form.flagged;
    renderTransactionSheetContent();
  });

  const editSaveTplBtn = document.getElementById('tx-edit-save-tpl-btn');
  if (editSaveTplBtn) {
    editSaveTplBtn.addEventListener('click', () => {
      form.saveAsTemplate = !form.saveAsTemplate;
      editSaveTplBtn.classList.toggle('is-active', form.saveAsTemplate);
      editSaveTplBtn.setAttribute('aria-pressed', String(form.saveAsTemplate));
      const stateEl = editSaveTplBtn.querySelector('.template-toggle-row__state');
      if (stateEl) stateEl.textContent = form.saveAsTemplate ? 'ON' : 'OFF';
      saveBtn.textContent = form.saveAsTemplate ? '保存して定型にも追加' : '保存する';
    });
  }

  const deleteBtn = document.getElementById('tx-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => handleDeleteTransaction(form.id));
  }

  document.getElementById('tx-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveTransaction(form);
  });
}

async function handleSaveTransaction(form) {
  const av = validateAmount(form.amountRaw);
  const nv = validateTransactionName(form.name);
  const mv = validateMemo(form.memo);
  const parsedDate = parseDateString(form.date);
  if (!av.valid || !nv.valid || !mv.valid || !parsedDate) return;

  const now = Date.now();
  const yearMonth = form.date.slice(0, 7);
  const fiscalYear = getFiscalYear(parsedDate.year, parsedDate.month);

  // 念のためカテゴリ存在・種別整合確認
  const validCat = state.categories.find(
    (c) => c.id === form.categoryId && c.type === form.type
  );
  const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[form.type];

  const record = {
    id: form.isEdit ? form.id : generateId('tx'),
    type: form.type,
    amount: av.value,
    categoryId,
    date: form.date,
    yearMonth,
    fiscalYear,
    name: nv.value,
    memo: mv.value,
    createdAt: form.isEdit && form.createdAt ? form.createdAt : now,
    updatedAt: now,
  };
  if (form.flagged) {
    record.flagged = true;
  }
  if (form.isEdit && form.historyDeletedAt !== undefined) {
    record.historyDeletedAt = form.historyDeletedAt;
  }
  if (form.isEdit && form.recurringId !== undefined) {
    record.recurringId = form.recurringId;
  }
  if (form.isEdit && form.recurringYearMonth !== undefined) {
    record.recurringYearMonth = form.recurringYearMonth;
  }

  const shouldAddTemplate = Boolean(form.saveAsTemplate);
  const templateRecord = shouldAddTemplate
    ? {
        id: generateId('tpl'),
        type: form.type,
        amount: av.value,
        categoryId,
        name: nv.value,
        memo: mv.value,
        order: getNextTemplateTopOrder(),
        createdAt: now,
        updatedAt: now,
      }
    : null;

  // 楽観的更新
  const snapshotTxs = state.allTransactions;
  const snapshotTpls = state.allTemplates;
  if (form.isEdit) {
    state.allTransactions = state.allTransactions.map((t) =>
      t.id === record.id ? record : t
    );
  } else {
    state.allTransactions = [record, ...state.allTransactions];
  }
  if (templateRecord) {
    state.allTemplates = [templateRecord, ...state.allTemplates];
  }
  syncDerivedLists();

  const viewingYM = state.route?.view === 'month' ? state.route.yearMonth : null;
  closeBottomSheet();
  renderCurrentRoute('none');

  if (viewingYM && viewingYM !== yearMonth) {
    showToast(
      templateRecord
        ? `${parsedDate.year}年${parsedDate.month}月に保存し、定型にも追加しました`
        : `${parsedDate.year}年${parsedDate.month}月に保存しました`,
      'success'
    );
  } else if (templateRecord) {
    showToast(
      form.isEdit
        ? '記録を更新し、定型にも追加しました'
        : '記録を保存し、定型にも追加しました',
      'success'
    );
  } else {
    showToast(form.isEdit ? '記録を更新しました' : '記録を保存しました', 'success');
  }

  let txSaved = false;
  try {
    await putTransaction(record);
    txSaved = true;
    if (templateRecord) {
      await putTemplate(templateRecord);
    }
  } catch (err) {
    console.error(err);
    // 失敗時はロールバック
    if (!txSaved) {
      state.allTransactions = snapshotTxs;
    }
    if (templateRecord) {
      state.allTemplates = snapshotTpls;
    }
    syncDerivedLists();
    renderCurrentRoute('none');
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else if (txSaved && templateRecord) {
      showToast('記録は保存しましたが、定型への追加に失敗しました。', 'error');
    } else {
      showToast('保存に失敗しました。もう一度お試しください。', 'error');
    }
  }
}

async function handleDeleteTransaction(txId) {
  const confirmed = await showConfirmDialog({
    title: 'ゴミ箱へ移動',
    message: 'この記録をゴミ箱に移動しますか？\n設定の「ゴミ箱」からいつでも復元できます。',
    confirmLabel: 'ゴミ箱へ移動',
    destructive: true,
  });
  if (!confirmed) return;

  const snapshot = state.allTransactions;
  const now = Date.now();
  state.allTransactions = state.allTransactions.map((t) =>
    t.id === txId ? { ...t, deletedAt: now, updatedAt: now } : t
  );
  syncDerivedLists();

  closeBottomSheet();
  renderCurrentRoute('none');
  showToast('明細をゴミ箱へ移動しました', 'info', UNDO_TOAST_DURATION_MS, {
    label: '元に戻す',
    onClick: () => handleUndoTrashTransaction(txId),
  });

  try {
    await moveTransactionToTrash(txId);
  } catch (err) {
    console.error(err);
    state.allTransactions = snapshot;
    syncDerivedLists();
    renderCurrentRoute('none');
    showToast('ゴミ箱への移動に失敗しました。', 'error');
  }
}

/* ============================================================================
 * カテゴリ作成・編集ボトムシート（PowerPoint風パレット＋ピッカー＋HEX同期）
 * ========================================================================== */

function openCategorySheet(existingCat, type, { returnSheet = null } = {}) {
  const isEdit = Boolean(existingCat);
  const form = {
    isEdit,
    id: isEdit ? existingCat.id : null,
    type: isEdit ? existingCat.type : type,
    isSystem: isEdit ? Boolean(existingCat.isSystem) : false,
    favorite: isEdit ? Boolean(existingCat.favorite) : false,
    order: isEdit ? existingCat.order : null,
    name: isEdit ? existingCat.name : '',
    color: isEdit ? existingCat.color.toUpperCase() : '#3B82F6',
    hexInput: isEdit ? existingCat.color.toUpperCase() : '#3B82F6',
    iconId: isEdit ? existingCat.iconId : 'tag',
    iconGroup: 'all',
  };

  state.sheet = { mode: 'category', form, returnSheet };
  dom.sheetPanel.classList.remove('sheet-panel--add');
  renderCategorySheetContent();
  dom.sheetContent.scrollTop = 0;
  if (dom.sheetOverlay.hidden || !dom.sheetOverlay.classList.contains('is-open')) {
    openBottomSheet();
  }
}

function restoreReturnSheet(returnSheet) {
  if (!returnSheet) {
    closeBottomSheet({ force: true });
    return;
  }
  closeOpenSwipeRow({ immediate: true });
  abortCategoryReorder();
  sheetPagerState.active = null;
  state.sheet = returnSheet;
  dom.sheetPanel.classList.toggle(
    'sheet-panel--add',
    Boolean(returnSheet.mode === 'transaction' && !returnSheet.isEdit)
  );
  if (returnSheet.mode === 'transaction') {
    renderTransactionSheetContent();
  } else if (returnSheet.mode === 'template') {
    renderTemplateSheetContent();
  } else if (returnSheet.mode === 'recurring') {
    renderRecurringSheetContent();
  } else {
    closeBottomSheet({ force: true });
    return;
  }
  dom.sheetContent.scrollTop = 0;
}

function renderCategorySheetContent() {
  const { form } = state.sheet;
  const nameVal = form.isSystem
    ? { valid: true, value: form.name, error: '' }
    : validateCategoryName(form.name);
  const normalizedHex = normalizeHexColor(form.hexInput);
  const hexValid = isValidHexColor(normalizedHex);
  const previewColor = hexValid ? normalizedHex : form.color;
  const canSave = nameVal.valid && hexValid;

  const paletteHtml = COLOR_PALETTE_ROWS.map(
    (row) => `
      <div class="color-palette__row">
        ${row
          .map((hex) => {
            const active = previewColor.toUpperCase() === hex;
            return `
              <button
                type="button"
                class="color-swatch ${active ? 'is-selected' : ''}"
                style="background:${hex}"
                data-palette-color="${hex}"
                aria-label="色 ${hex}"
                aria-pressed="${active}"
              ></button>
            `;
          })
          .join('')}
      </div>
    `
  ).join('');

  const renderFilteredIconsHtml = () => {
    const filtered =
      form.iconGroup === 'all'
        ? CATEGORY_ICONS
        : CATEGORY_ICONS.filter((ic) => ic.group === form.iconGroup);
    return filtered
      .map((ic) => {
        const selected = ic.id === form.iconId;
        return `
          <button
            type="button"
            class="icon-picker__item ${selected ? 'is-selected' : ''}"
            data-pick-icon="${escapeHtml(ic.id)}"
            aria-label="${escapeHtml(ic.label)}"
            aria-pressed="${selected}"
            title="${escapeHtml(ic.label)}"
          >
            ${renderCategoryIcon(ic.id, 'icon-picker__svg')}
            <span class="icon-picker__label">${escapeHtml(ic.label)}</span>
          </button>
        `;
      })
      .join('');
  };

  const iconGroupsHtml = ICON_GROUPS.map((grp) => {
    const active = grp.id === form.iconGroup;
    return `
      <button
        type="button"
        class="filter-chip ${active ? 'is-active' : ''}"
        data-icon-group="${escapeHtml(grp.id)}"
        aria-pressed="${active}"
      >${escapeHtml(grp.label)}</button>
    `;
  }).join('');

  const selectedIconLabel = ICON_MAP.get(form.iconId)?.label || 'その他';

  const hasReturnSheet = Boolean(state.sheet?.returnSheet);

  dom.sheetContent.innerHTML = `
    <div class="sheet-header">
      ${
        hasReturnSheet
          ? `<button type="button" class="pane-back-btn" id="cat-sheet-back-btn">
              ${renderUiIcon('chevronLeft', 'pane-back-btn__svg')}
              <span>入力に戻る</span>
            </button>`
          : ''
      }
      <h2 id="sheet-title" class="sheet-title">
        ${form.isEdit ? 'カテゴリを編集' : `${form.type === 'expense' ? '支出' : '収入'}カテゴリを追加`}
      </h2>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="${hasReturnSheet ? '入力画面へ戻る' : '閉じる'}">
        ${renderUiIcon('close', 'sheet-close-btn__svg')}
      </button>
    </div>

    <form id="cat-form" class="sheet-form" novalidate>
      <!-- ライブプレビュー -->
      <div class="cat-preview-card">
        <span
          id="cat-preview-badge"
          class="cat-badge cat-badge--lg"
          style="background:${hexToRgba(previewColor, 0.16)}; color:${escapeHtml(previewColor)}"
        >
          ${renderCategoryIcon(form.iconId, 'cat-badge__svg')}
        </span>
        <div class="cat-preview-card__text">
          <span id="cat-preview-name" class="cat-preview-card__name">${escapeHtml(form.name.trim() || 'カテゴリ名')}</span>
          <span class="cat-preview-card__sub">${form.type === 'expense' ? '支出カテゴリ' : '収入カテゴリ'}</span>
        </div>
      </div>

      <!-- カテゴリ名 -->
      <div class="field-group">
        <div class="field-label-row">
          <label class="field-label" for="cat-name-input">カテゴリ名</label>
          <span id="cat-name-count" class="char-count tabular-nums">${form.name.trim().length}/${MAX_CATEGORY_NAME_LENGTH}</span>
        </div>
        ${
          form.isSystem
            ? `<input
                type="text"
                id="cat-name-input"
                class="text-input"
                maxlength="${MAX_CATEGORY_NAME_LENGTH}"
                placeholder="例：食費、カフェ、サブスク"
                value="${escapeHtml(form.name)}"
                disabled
              >`
            : renderClearableInputHtml(
                'cat-name-input',
                `<input
                  type="text"
                  id="cat-name-input"
                  class="text-input"
                  maxlength="${MAX_CATEGORY_NAME_LENGTH}"
                  placeholder="例：食費、カフェ、サブスク"
                  value="${escapeHtml(form.name)}"
                >`,
                Boolean(form.name)
              )
        }
        ${
          form.isSystem
            ? '<p class="field-hint">「未分類」は名称・種別を変更できません。色とアイコンのみ変更できます。</p>'
            : `<p id="cat-name-error" class="field-error">${escapeHtml(nameVal.error)}</p>`
        }
      </div>

      <!-- カラー選択（PowerPoint風パレット ＋ ピッカー ＋ HEXコード双方向同期） -->
      <div class="field-group">
        <span class="field-label">カラー</span>
        <div class="color-palette" id="cat-color-palette">
          ${paletteHtml}
        </div>
        <div class="color-custom-row">
          <label class="color-picker-wrap" for="cat-color-picker">
            <input
              type="color"
              id="cat-color-picker"
              class="color-picker-input"
              value="${escapeHtml(previewColor)}"
              aria-label="カラーピッカーで任意の色を選択"
            >
            <span class="color-picker-label">カスタム色</span>
          </label>
          <div class="hex-input-wrap">
            <label class="sr-only" for="cat-hex-input">HEXカラーコード</label>
            ${renderClearableInputHtml(
              'cat-hex-input',
              `<input
                type="text"
                id="cat-hex-input"
                class="text-input hex-input tabular-nums"
                value="${escapeHtml(form.hexInput)}"
                maxlength="7"
                spellcheck="false"
                autocomplete="off"
                placeholder="#3B82F6"
                aria-invalid="${!hexValid}"
              >`,
              Boolean(form.hexInput)
            )}
          </div>
        </div>
        <p id="cat-color-error" class="field-error">${
          hexValid ? '' : '#RRGGBB形式（例: #FF6B6B）で入力してください'
        }</p>
      </div>

      <!-- SVGアイコン選択（全100種＋ジャンルフィルタ） -->
      <div class="field-group">
        <div class="field-label-row">
          <span class="field-label">アイコン（全${CATEGORY_ICONS.length}種）</span>
          <span id="cat-icon-selected-label" class="char-count">${escapeHtml(selectedIconLabel)}</span>
        </div>
        <div class="filter-chip-row" id="cat-icon-groups" role="group" aria-label="アイコンジャンル絞込">
          ${iconGroupsHtml}
        </div>
        <div class="icon-picker-grid" id="cat-icon-grid">
          ${renderFilteredIconsHtml()}
        </div>
      </div>

      <div class="sheet-footer">
        <button type="submit" class="btn btn--primary btn--grow" id="cat-save-btn" ${canSave ? '' : 'disabled'}>
          保存する
        </button>
      </div>
    </form>
  `;

  const catBackBtn = document.getElementById('cat-sheet-back-btn');
  if (catBackBtn) {
    catBackBtn.addEventListener('click', () => {
      closeBottomSheet();
    });
  }
  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  const nameInput = document.getElementById('cat-name-input');
  const nameCount = document.getElementById('cat-name-count');
  const nameErrorEl = document.getElementById('cat-name-error');
  const previewName = document.getElementById('cat-preview-name');
  const previewBadge = document.getElementById('cat-preview-badge');
  const colorPicker = document.getElementById('cat-color-picker');
  const hexInput = document.getElementById('cat-hex-input');
  const colorErrorEl = document.getElementById('cat-color-error');
  const saveBtn = document.getElementById('cat-save-btn');

  const syncCategoryUi = () => {
    syncInputClearButton(hexInput);
    const nv = form.isSystem
      ? { valid: true, value: form.name, error: '' }
      : validateCategoryName(form.name);
    const normHex = normalizeHexColor(form.hexInput);
    const hv = isValidHexColor(normHex);

    if (nameErrorEl) nameErrorEl.textContent = nv.error;
    nameCount.textContent = `${form.name.trim().length}/${MAX_CATEGORY_NAME_LENGTH}`;
    previewName.textContent = form.name.trim() || 'カテゴリ名';

    if (hv) {
      form.color = normHex;
      colorPicker.value = normHex;
      colorErrorEl.textContent = '';
      hexInput.setAttribute('aria-invalid', 'false');
      previewBadge.style.background = hexToRgba(normHex, 0.16);
      previewBadge.style.color = normHex;
      dom.sheetContent.querySelectorAll('[data-palette-color]').forEach((sw) => {
        const match = sw.getAttribute('data-palette-color') === normHex;
        sw.classList.toggle('is-selected', match);
        sw.setAttribute('aria-pressed', String(match));
      });
    } else {
      colorErrorEl.textContent = '#RRGGBB形式（例: #FF6B6B）で入力してください';
      hexInput.setAttribute('aria-invalid', 'true');
    }

    saveBtn.disabled = !(nv.valid && hv);
  };

  if (!form.isSystem) {
    nameInput.addEventListener('input', () => {
      form.name = nameInput.value;
      syncCategoryUi();
    });
  }

  // パレットクリック → ピッカー & HEX 同期
  dom.sheetContent.querySelectorAll('[data-palette-color]').forEach((sw) => {
    sw.addEventListener('click', () => {
      const hex = sw.getAttribute('data-palette-color');
      form.color = hex;
      form.hexInput = hex;
      hexInput.value = hex;
      syncCategoryUi();
    });
  });

  // ネイティブカラーピッカー → パレット & HEX 同期
  colorPicker.addEventListener('input', () => {
    const hex = colorPicker.value.toUpperCase();
    form.color = hex;
    form.hexInput = hex;
    hexInput.value = hex;
    syncCategoryUi();
  });

  // HEXテキスト入力 → パレット & ピッカー 同期
  hexInput.addEventListener('input', () => {
    form.hexInput = hexInput.value;
    syncCategoryUi();
  });
  hexInput.addEventListener('blur', () => {
    const norm = normalizeHexColor(hexInput.value);
    if (isValidHexColor(norm)) {
      form.hexInput = norm;
      hexInput.value = norm;
      syncCategoryUi();
    }
  });

  // アイコン選択＆ジャンルフィルタ（スクロール位置を保ちつつ部分更新）
  const iconGridEl = document.getElementById('cat-icon-grid');
  const iconSelectedLabelEl = document.getElementById('cat-icon-selected-label');

  const bindIconButtons = () => {
    iconGridEl.querySelectorAll('[data-pick-icon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.iconId = btn.getAttribute('data-pick-icon');
        previewBadge.innerHTML = renderCategoryIcon(form.iconId, 'cat-badge__svg');
        if (iconSelectedLabelEl) {
          iconSelectedLabelEl.textContent = ICON_MAP.get(form.iconId)?.label || '';
        }
        iconGridEl.querySelectorAll('[data-pick-icon]').forEach((el) => {
          const sel = el.getAttribute('data-pick-icon') === form.iconId;
          el.classList.toggle('is-selected', sel);
          el.setAttribute('aria-pressed', String(sel));
        });
      });
    });
  };
  bindIconButtons();

  dom.sheetContent.querySelectorAll('[data-icon-group]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const nextGroup = chip.getAttribute('data-icon-group');
      if (nextGroup === form.iconGroup) return;
      form.iconGroup = nextGroup;
      dom.sheetContent.querySelectorAll('[data-icon-group]').forEach((el) => {
        const active = el.getAttribute('data-icon-group') === nextGroup;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-pressed', String(active));
      });
      iconGridEl.innerHTML = renderFilteredIconsHtml();
      iconGridEl.scrollTop = 0;
      bindIconButtons();
    });
  });

  document.getElementById('cat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveCategory(form);
  });
}

async function handleSaveCategory(form) {
  const nv = form.isSystem
    ? { valid: true, value: form.name }
    : validateCategoryName(form.name);
  const normHex = normalizeHexColor(form.hexInput);
  if (!nv.valid || !isValidHexColor(normHex)) return;

  let order = form.order;
  if (!form.isEdit) {
    // 新規作成時は「未分類」の直前（または既存通常カテゴリの末尾）に配置
    const sameType = getCategoriesByType(form.type);
    const nonSystem = sameType.filter((c) => !c.isSystem);
    const maxNonSysOrder = nonSystem.reduce((m, c) => Math.max(m, c.order), 0);
    order = maxNonSysOrder + 1;
  }

  const category = {
    id: form.isEdit ? form.id : generateId('cat'),
    name: form.isSystem ? form.name : nv.value,
    type: form.type,
    color: normHex,
    iconId: form.iconId,
    order,
    isSystem: form.isSystem,
  };
  if (form.favorite) {
    category.favorite = true;
  }

  const returnSheet =
    state.sheet?.mode === 'category' ? state.sheet.returnSheet : null;

  const snapshot = state.allCategories;
  if (form.isEdit) {
    state.allCategories = sortCategories(
      state.allCategories.map((c) => (c.id === category.id ? category : c))
    );
  } else {
    state.allCategories = sortCategories([...state.allCategories, category]);
  }
  syncDerivedLists();

  if (returnSheet) {
    restoreReturnSheet(returnSheet);
    renderCurrentRoute('none');
  } else {
    closeBottomSheet({ force: true });
    renderCategoriesView();
  }
  showToast(
    form.isEdit ? 'カテゴリを更新しました' : 'カテゴリを追加しました',
    'success'
  );

  try {
    await putCategory(category);
  } catch (err) {
    console.error(err);
    state.allCategories = snapshot;
    syncDerivedLists();
    if (returnSheet && state.sheet === returnSheet) {
      restoreReturnSheet(returnSheet);
    }
    if (state.route?.view === 'categories') {
      renderCategoriesView();
    } else {
      renderCurrentRoute('none');
    }
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else {
      showToast('カテゴリの保存に失敗しました。', 'error');
    }
  }
}

/* ============================================================================
 * ボトムシート開閉 & 下スワイプ閉じジェスチャー
 * ========================================================================== */

function scheduleSheetSettle() {
  if (state.sheetSettleTimer) {
    clearTimeout(state.sheetSettleTimer);
    state.sheetSettleTimer = null;
  }
  const settle = () => {
    state.sheetSettleTimer = null;
    if (
      dom.sheetOverlay.classList.contains('is-open') &&
      !dom.sheetPanel.classList.contains('is-dragging')
    ) {
      dom.sheetPanel.classList.remove('is-animating');
      dom.sheetPanel.classList.add('is-settled');
    }
  };
  if (prefersReducedMotion()) {
    settle();
    return;
  }
  state.sheetSettleTimer = window.setTimeout(settle, 300);
}

function openBottomSheet() {
  if (state.sheetCloseTimer) {
    clearTimeout(state.sheetCloseTimer);
    state.sheetCloseTimer = null;
  }
  if (state.sheetSettleTimer) {
    clearTimeout(state.sheetSettleTimer);
    state.sheetSettleTimer = null;
  }
  dom.sheetPanel.classList.toggle(
    'sheet-panel--add',
    Boolean(state.sheet?.mode === 'transaction' && !state.sheet.isEdit)
  );
  dom.sheetPanel.classList.remove('is-settled', 'is-dragging');
  dom.sheetPanel.classList.add('is-animating');
  dom.sheetPanel.style.transform = '';
  dom.sheetPanel.style.transition = '';
  dom.sheetOverlay.hidden = false;
  document.body.classList.add('is-modal-open');
  requestAnimationFrame(() => {
    dom.sheetOverlay.classList.add('is-open');
    scheduleSheetSettle();
  });
}

function closeBottomSheet({ immediate = false, force = false } = {}) {
  // 明細作成画面等からカテゴリ編集へ遷移していた場合は、シートを閉じず元の入力画面へ戻す
  if (
    !immediate &&
    !force &&
    state.sheet?.mode === 'category' &&
    state.sheet.returnSheet
  ) {
    restoreReturnSheet(state.sheet.returnSheet);
    return;
  }
  closeOpenSwipeRow({ immediate: true });
  abortCategoryReorder();
  sheetPagerState.active = null;
  if (state.sheetCloseTimer) {
    clearTimeout(state.sheetCloseTimer);
    state.sheetCloseTimer = null;
  }
  if (state.sheetSettleTimer) {
    clearTimeout(state.sheetSettleTimer);
    state.sheetSettleTimer = null;
  }
  // シート内の入力欄にフォーカスが残っている場合は閉じてキーボード残像を防止
  if (
    document.activeElement &&
    dom.sheetPanel.contains(document.activeElement) &&
    typeof document.activeElement.blur === 'function'
  ) {
    document.activeElement.blur();
  }
  state.sheet = null;
  if (!immediate && dom.sheetPanel.classList.contains('is-settled')) {
    dom.sheetPanel.classList.remove('is-settled');
    void dom.sheetPanel.offsetWidth;
  } else {
    dom.sheetPanel.classList.remove('is-settled');
  }
  dom.sheetPanel.classList.remove('is-dragging');
  if (!immediate) {
    dom.sheetPanel.classList.add('is-animating');
  } else {
    dom.sheetPanel.classList.remove('is-animating');
  }
  dom.sheetOverlay.classList.remove('is-open');
  document.body.classList.remove('is-modal-open');
  dom.sheetPanel.style.transform = '';
  dom.sheetPanel.style.transition = '';

  if (immediate) {
    dom.sheetPanel.classList.remove('sheet-panel--add');
    dom.sheetOverlay.hidden = true;
    dom.sheetContent.innerHTML = '';
    return;
  }

  state.sheetCloseTimer = window.setTimeout(() => {
    state.sheetCloseTimer = null;
    if (!dom.sheetOverlay.classList.contains('is-open') && !state.sheet) {
      dom.sheetPanel.classList.remove('sheet-panel--add', 'is-animating', 'is-settled');
      dom.sheetOverlay.hidden = true;
      dom.sheetContent.innerHTML = '';
    }
  }, 260);
}

/* --- 旧世代 iOS でのキーボード表示中・保存ボタン 1 回目タップ空振り防止 --- */
function setupReliableSheetSaveTap() {
  const SAVE_BTN_SELECTOR =
    '#tx-save-btn, #tpl-save-btn, #tpl-sheet-save-btn, #rec-save-btn, #cat-save-btn';
  const MAX_TAP_MOVE_PX = 16;

  let activeTap = null;
  let dispatching = false;
  let lastHandledBtn = null;
  let lastHandledUntil = 0;

  dom.sheetContent.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) {
        activeTap = null;
        return;
      }
      const btn = e.target.closest(SAVE_BTN_SELECTOR);
      if (!btn || btn.disabled) {
        activeTap = null;
        return;
      }
      const t = e.touches[0];
      activeTap = {
        btn,
        startX: t.clientX,
        startY: t.clientY,
      };
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchmove',
    (e) => {
      if (!activeTap) return;
      if (e.touches.length !== 1) {
        activeTap = null;
        return;
      }
      const t = e.touches[0];
      if (Math.hypot(t.clientX - activeTap.startX, t.clientY - activeTap.startY) > MAX_TAP_MOVE_PX) {
        activeTap = null;
      }
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchcancel',
    () => {
      activeTap = null;
    },
    { passive: true }
  );

  dom.sheetContent.addEventListener(
    'touchend',
    (e) => {
      const tap = activeTap;
      activeTap = null;
      if (!tap || e.touches.length > 0 || !e.changedTouches.length) return;
      const { btn, startX, startY } = tap;
      if (!btn.isConnected || btn.disabled) return;
      const t = e.changedTouches[0];
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > MAX_TAP_MOVE_PX) return;

      // iOS でキーボード収納によるレイアウト移動に click が吸われるのを防ぎ、確実に 1 回だけ発火
      if (e.cancelable) e.preventDefault();
      dispatching = true;
      lastHandledBtn = btn;
      lastHandledUntil = performance.now() + 450;
      try {
        btn.click();
      } finally {
        dispatching = false;
      }
    },
    { passive: false }
  );

  // touchend で即時発火した直後にブラウザ由来の重複 click が届いた場合は抑止
  dom.sheetContent.addEventListener(
    'click',
    (e) => {
      if (dispatching) return;
      const btn = e.target.closest(SAVE_BTN_SELECTOR);
      if (
        btn &&
        btn === lastHandledBtn &&
        performance.now() < lastHandledUntil
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
}

function setupBottomSheetGestures() {
  let startX = 0;
  let startY = 0;
  let currentY = 0;
  let dragging = false;
  let lockedAxis = null;
  let startTime = 0;

  const beginDrag = (clientX, clientY, fromHandle) => {
    if (dom.sheetOverlay.hidden) return;
    // シート内スクロールと競合しないよう、ハンドル領域またはアクティブペインの scrollTop === 0 のみ許可
    const activePane = dom.sheetContent.querySelector('.sheet-pager__pane.is-active');
    const scrollEl = activePane || dom.sheetContent;
    if (!fromHandle && scrollEl.scrollTop > 0) return;
    dragging = true;
    lockedAxis = null;
    startX = clientX;
    startY = clientY;
    currentY = clientY;
    startTime = Date.now();
  };

  dom.sheetPanel.addEventListener(
    'touchstart',
    (e) => {
      if (categoryReorderState.dragging) return;
      if (e.touches.length !== 1) return;
      const fromHandle = Boolean(e.target.closest('#sheet-handle-area'));
      // テキスト入力・カラーピッカー・スワイプ行アクション・並び替えハンドル・下部保存バー操作中の誤爆を防止
      if (
        !fromHandle &&
        e.target.closest(
          'input, textarea, select, .input-clear-btn, .swipe-row__actions, [data-drag-handle], .sheet-dock, .sheet-footer'
        )
      ) {
        return;
      }
      beginDrag(e.touches[0].clientX, e.touches[0].clientY, fromHandle);
    },
    { passive: true }
  );

  dom.sheetPanel.addEventListener(
    'touchmove',
    (e) => {
      if (!dragging) return;
      if (
        categoryReorderState.dragging ||
        swipeRowState.active?.mode === 'dragging' ||
        sheetPagerState.active?.mode === 'dragging'
      ) {
        dragging = false;
        dom.sheetPanel.classList.remove('is-dragging');
        dom.sheetPanel.style.transform = '';
        dom.sheetPanel.style.transition = '';
        return;
      }
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!lockedAxis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (dy <= 0 || Math.abs(dx) >= dy) {
          // 上方向スクロールまたは横スワイプ（定型・履歴行のスワイプ等）へ委譲
          dragging = false;
          dom.sheetPanel.style.transform = '';
          dom.sheetPanel.style.transition = '';
          return;
        }
        cancelCategoryReorderPending();
        lockedAxis = 'y';
        if (state.sheetSettleTimer) {
          clearTimeout(state.sheetSettleTimer);
          state.sheetSettleTimer = null;
        }
        dom.sheetPanel.classList.remove('is-settled');
        dom.sheetPanel.classList.add('is-dragging');
        dom.sheetPanel.style.transition = 'none';
      }
      if (dy < 0) {
        dragging = false;
        dom.sheetPanel.classList.remove('is-dragging');
        dom.sheetPanel.style.transform = '';
        dom.sheetPanel.style.transition = '';
        scheduleSheetSettle();
        return;
      }
      if (dy > 6) {
        currentY = e.touches[0].clientY;
        dom.sheetPanel.style.transform = `translateY(${dy}px)`;
        if (e.cancelable) e.preventDefault();
      }
    },
    { passive: false }
  );

  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    const wasLockedY = lockedAxis === 'y';
    lockedAxis = null;
    if (!wasLockedY) return;
    const dy = currentY - startY;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = dy / elapsed;

    dom.sheetPanel.classList.remove('is-dragging');
    dom.sheetPanel.style.transition = '';
    if (dy > 95 || (dy > 40 && velocity > 0.5)) {
      closeBottomSheet();
    } else {
      dom.sheetPanel.classList.add('is-animating');
      dom.sheetPanel.style.transform = '';
      scheduleSheetSettle();
    }
  };

  dom.sheetPanel.addEventListener('touchend', finishDrag, { passive: true });
  dom.sheetPanel.addEventListener('touchcancel', finishDrag, { passive: true });
}

/* ============================================================================
 * カスタム確認・アラートダイアログ & トースト通知
 * ========================================================================== */

function showConfirmDialog({
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel = 'キャンセル',
  destructive = false,
}) {
  return new Promise((resolve) => {
    if (state.dialogCloseTimer) {
      clearTimeout(state.dialogCloseTimer);
      state.dialogCloseTimer = null;
    }
    state.dialogResolve = resolve;
    dom.dialogPanel.classList.remove('dialog-panel--danger');
    dom.dialogMessage.classList.remove('dialog-message--danger');
    dom.dialogExtra.hidden = true;
    dom.dialogExtra.innerHTML = '';

    dom.dialogTitle.textContent = title;
    dom.dialogMessage.textContent = message;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--secondary" id="dialog-cancel-btn">${escapeHtml(cancelLabel)}</button>
      <button type="button" class="btn ${destructive ? 'btn--danger' : 'btn--primary'}" id="dialog-confirm-btn">${escapeHtml(confirmLabel)}</button>
    `;

    dom.dialogOverlay.hidden = false;
    requestAnimationFrame(() => {
      dom.dialogOverlay.classList.add('is-open');
    });

    document.getElementById('dialog-cancel-btn').addEventListener('click', () => {
      resolveDialog(false);
    });
    document.getElementById('dialog-confirm-btn').addEventListener('click', () => {
      resolveDialog(true);
    });
  });
}

function showAlertDialog(title, message) {
  return new Promise((resolve) => {
    if (state.dialogCloseTimer) {
      clearTimeout(state.dialogCloseTimer);
      state.dialogCloseTimer = null;
    }
    state.dialogResolve = resolve;
    dom.dialogPanel.classList.remove('dialog-panel--danger');
    dom.dialogMessage.classList.remove('dialog-message--danger');
    dom.dialogExtra.hidden = true;
    dom.dialogExtra.innerHTML = '';

    dom.dialogTitle.textContent = title;
    dom.dialogMessage.textContent = message;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--primary btn--full" id="dialog-ok-btn">閉じる</button>
    `;
    dom.dialogOverlay.hidden = false;
    requestAnimationFrame(() => {
      dom.dialogOverlay.classList.add('is-open');
    });
    document.getElementById('dialog-ok-btn').addEventListener('click', () => {
      resolveDialog(true);
    });
  });
}

function resolveDialog(value) {
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }
  const resolver = state.dialogResolve;
  state.dialogResolve = null;
  dom.dialogOverlay.classList.remove('is-open');
  state.dialogCloseTimer = window.setTimeout(() => {
    state.dialogCloseTimer = null;
    if (!dom.dialogOverlay.classList.contains('is-open') && !state.dialogResolve) {
      dom.dialogOverlay.hidden = true;
      dom.dialogPanel.classList.remove('dialog-panel--danger');
      dom.dialogMessage.classList.remove('dialog-message--danger');
      dom.dialogExtra.hidden = true;
      dom.dialogExtra.innerHTML = '';
    }
  }, 180);
  if (resolver) resolver(value);
}

/**
 * 視認しやすいランダムなアルファベット列を生成（紛らわしい I, l, O を除外）
 */
function generateRandomAlphaCode(length = 10) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const chars = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint32Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) {
      chars.push(alphabet[bytes[i] % alphabet.length]);
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      chars.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
    }
  }
  return chars.join('');
}

function copyTextFallbackSync(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.fontSize = '16px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function copyTextToClipboard(text) {
  if (
    window.isSecureContext &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return copyTextFallbackSync(text);
    }
  }
  return copyTextFallbackSync(text);
}

/**
 * 家計簿初期化フロー（GitHubリポジトリ削除風）
 * 赤文字による3回の確認 → 最後にランダムなアルファベット列（コピー可能）の入力で初期化実行
 */
function openResetFlowDialog() {
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }

  let step = 1;
  const confirmCode = generateRandomAlphaCode(10);
  const txCount = state.transactions.length;
  let copyTimer = null;

  const closeFlow = () => {
    if (copyTimer) clearTimeout(copyTimer);
    resolveDialog(false);
  };

  // Escapeキーで閉じられるよう解決ハンドラを登録
  state.dialogResolve = () => {
    if (copyTimer) clearTimeout(copyTimer);
  };

  const renderStepDots = (current) => {
    const labels = ['確認1', '確認2', '確認3', '文字列入力'];
    return `
      <div class="reset-steps" aria-label="初期化確認 ステップ ${current} / 4">
        ${labels
          .map(
            (lbl, idx) => `
            <span class="reset-steps__item ${idx + 1 <= current ? 'is-active' : ''} ${idx + 1 === current ? 'is-current' : ''}">
              <span class="reset-steps__dot"></span>
              <span class="reset-steps__label">${lbl}</span>
            </span>
          `
          )
          .join('')}
      </div>
    `;
  };

  const renderStep = () => {
    dom.dialogPanel.classList.add('dialog-panel--danger');
    dom.dialogMessage.classList.add('dialog-message--danger');
    dom.dialogExtra.hidden = false;

    if (step === 1) {
      dom.dialogTitle.textContent = '家計簿の初期化（確認 1/3）';
      dom.dialogMessage.textContent =
        '本当に家計簿を初期化しますか？\nこれまでのすべての収支記録とカスタマイズしたカテゴリが完全に削除されます。';
      dom.dialogExtra.innerHTML = renderStepDots(1);
      // ステップ1：左=キャンセル / 右=次へ
      dom.dialogActions.innerHTML = `
        <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
        <button type="button" class="btn btn--danger" id="reset-next-btn">次へ（1/3）</button>
      `;
      document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);
      document.getElementById('reset-next-btn').addEventListener('click', () => {
        step = 2;
        renderStep();
      });
      return;
    }

    if (step === 2) {
      dom.dialogTitle.textContent = '家計簿の初期化（確認 2/3）';
      dom.dialogMessage.textContent =
        '削除されたデータは二度と元に戻せません。\n必要な場合は、先に「バックアップ・出力」からJSONバックアップを保存してください。';
      dom.dialogExtra.innerHTML = renderStepDots(2);
      // ステップ2：左右交互（左=次へ / 右=キャンセル）
      dom.dialogActions.innerHTML = `
        <button type="button" class="btn btn--danger" id="reset-next-btn">次へ（2/3）</button>
        <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
      `;
      document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);
      document.getElementById('reset-next-btn').addEventListener('click', () => {
        step = 3;
        renderStep();
      });
      return;
    }

    if (step === 3) {
      dom.dialogTitle.textContent = '家計簿の初期化（確認 3/3）';
      dom.dialogMessage.textContent = `本当に初期化を続行しますか？\n現在保存されている ${txCount.toLocaleString('ja-JP')} 件の記録とカテゴリ設定がすべて消去され、最初の状態に戻ります。`;
      dom.dialogExtra.innerHTML = renderStepDots(3);
      // ステップ3：左右交互（左=キャンセル / 右=次へ）
      dom.dialogActions.innerHTML = `
        <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
        <button type="button" class="btn btn--danger" id="reset-next-btn">次へ（3/3）</button>
      `;
      document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);
      document.getElementById('reset-next-btn').addEventListener('click', () => {
        step = 4;
        renderStep();
      });
      return;
    }

    // ステップ4：左右交互（左=初期化する / 右=キャンセル）＋ ランダムアルファベット列入力
    dom.dialogTitle.textContent = '最終確認：確認用文字列を入力';
    dom.dialogMessage.textContent =
      '初期化を実行するには、以下のアルファベット列をそのまま入力してください。';
    dom.dialogExtra.innerHTML = `
      ${renderStepDots(4)}
      <div class="reset-code-box">
        <code id="reset-target-code" class="reset-code-text">${escapeHtml(confirmCode)}</code>
        <button type="button" class="reset-copy-btn" id="reset-copy-btn" aria-label="確認用文字列をコピー">
          ${renderUiIcon('copy', 'reset-copy-btn__svg')}
          <span id="reset-copy-label">コピー</span>
        </button>
      </div>
      <div class="reset-input-wrap">
        <label class="sr-only" for="reset-confirm-input">確認用アルファベット列</label>
        ${renderClearableInputHtml(
          'reset-confirm-input',
          `<input
            type="text"
            id="reset-confirm-input"
            class="text-input reset-confirm-input"
            placeholder="上の文字列を入力"
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
          >`,
          false
        )}
        <p id="reset-input-error" class="field-error" role="alert"></p>
      </div>
    `;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--danger" id="reset-execute-btn" disabled>初期化する</button>
      <button type="button" class="btn btn--secondary" id="reset-cancel-btn">キャンセル</button>
    `;

    const copyBtn = document.getElementById('reset-copy-btn');
    const copyLabel = document.getElementById('reset-copy-label');
    const inputEl = document.getElementById('reset-confirm-input');
    const errorEl = document.getElementById('reset-input-error');
    const execBtn = document.getElementById('reset-execute-btn');

    document.getElementById('reset-cancel-btn').addEventListener('click', closeFlow);

    copyBtn.addEventListener('click', async () => {
      const ok = await copyTextToClipboard(confirmCode);
      if (ok) {
        copyBtn.classList.add('is-copied');
        copyLabel.textContent = 'コピー済';
        showToast('確認用文字列をコピーしました', 'info', 2000);
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = window.setTimeout(() => {
          copyBtn.classList.remove('is-copied');
          copyLabel.textContent = 'コピー';
        }, 2000);
      } else {
        showToast('コピーに失敗しました。手動で入力してください。', 'error');
      }
    });

    inputEl.addEventListener('input', () => {
      const val = inputEl.value;
      const matched = val === confirmCode;
      execBtn.disabled = !matched;
      if (!val || matched) {
        errorEl.textContent = '';
      } else {
        errorEl.textContent = '文字列が一致しません（大文字・小文字を区別します）';
      }
    });

    execBtn.addEventListener('click', async () => {
      if (inputEl.value !== confirmCode) return;
      execBtn.disabled = true;
      execBtn.textContent = '初期化中...';
      try {
        cancelGithubAutoSyncTimer();
        await resetAllData();
        clearLastBackupAt();
        // 初期化後の空データで GitHub 上のバックアップが自動上書きされないよう自動同期を一時 OFF にする
        const existingGh = getGithubSyncConfig();
        if (existingGh && existingGh.autoSync) {
          saveGithubSyncConfig({ ...existingGh, autoSync: false });
        }
        updateGithubSyncState({ dirty: false, lastError: '' });
        await reloadMemoryState();
        state.extraFolderYears.clear();
        saveCustomFolderYears(state.extraFolderYears);
        state.csvExportRange = 'all';
        state.monthSelectedCategoryId = null;
        state.monthSelectedDate = null;
        state.monthFilterType = 'all';
        state.monthFilterFlag = 'all';
        state.monthFilterCategoryId = 'all';
        state.monthSearchQuery = '';
        state.monthSearchScope = 'month';
        state.monthSortBy = 'date';
        state.monthSortDir = 'desc';
        state.annualSelectedMonth = null;
        state.annualSelectedCategoryId = null;
        closeFlow();
        renderCurrentRoute('none');
        showToast('家計簿を初期化しました', 'success');
      } catch (err) {
        console.error(err);
        execBtn.disabled = false;
        execBtn.textContent = '初期化する';
        showToast('初期化に失敗しました。もう一度お試しください。', 'error');
      }
    });

    requestAnimationFrame(() => {
      focusWithoutScroll(inputEl);
    });
  };

  renderStep();
  dom.dialogOverlay.hidden = false;
  requestAnimationFrame(() => {
    dom.dialogOverlay.classList.add('is-open');
  });
}

function dismissToast({ animate = false } = {}) {
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }
  const toastEl = dom.toastRegion.querySelector('.toast');
  if (!toastEl || !animate || prefersReducedMotion()) {
    dom.toastRegion.innerHTML = '';
    return;
  }
  toastEl.classList.remove('is-dragging');
  toastEl.classList.add('is-dismissing');
  toastEl.style.transform = 'translate3d(0, 68px, 0)';
  toastEl.style.opacity = '0';
  window.setTimeout(() => {
    if (toastEl.isConnected) {
      dom.toastRegion.innerHTML = '';
    }
  }, 170);
}

function showToast(message, variant = 'info', durationMs = 3000, action = null) {
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }

  const hasAction = Boolean(action && action.label && typeof action.onClick === 'function');
  dom.toastRegion.innerHTML = `
    <div class="toast toast--${variant} ${hasAction ? 'toast--with-action' : ''}">
      <span class="toast__text">${escapeHtml(message)}</span>
      ${
        hasAction
          ? `<button type="button" class="toast__action" id="toast-action-btn">${escapeHtml(action.label)}</button>`
          : ''
      }
      ${
        hasAction
          ? `<span class="toast__progress" style="animation-duration:${durationMs}ms" aria-hidden="true"></span>`
          : ''
      }
    </div>
  `;

  const toastEl = dom.toastRegion.querySelector('.toast');
  let suppressActionClickUntil = 0;

  if (toastEl) {
    let startX = 0;
    let startY = 0;
    let currentDy = 0;
    let startTime = 0;
    let tracking = false;
    let dragging = false;

    const begin = (x, y) => {
      tracking = true;
      dragging = false;
      startX = x;
      startY = y;
      currentDy = 0;
      startTime = performance.now();
    };

    const move = (x, y, ev) => {
      if (!tracking) return;
      const dx = x - startX;
      const dy = y - startY;
      if (!dragging) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (dy <= 0 || dy <= Math.abs(dx) * 1.1) {
          tracking = false;
          return;
        }
        dragging = true;
        toastEl.classList.add('is-dragging');
      }
      if (ev && ev.cancelable) ev.preventDefault();
      currentDy = Math.max(0, dy);
      toastEl.style.transform = `translate3d(0, ${currentDy}px, 0)`;
      toastEl.style.opacity = String(Math.max(0.2, 1 - currentDy / 90));
    };

    const finish = (cancelled) => {
      if (!tracking) return;
      const wasDragging = dragging;
      tracking = false;
      dragging = false;
      if (!wasDragging) return;

      suppressActionClickUntil = performance.now() + 350;
      const elapsed = Math.max(1, performance.now() - startTime);
      const velocity = currentDy / elapsed;
      if (!cancelled && (currentDy >= 24 || (currentDy >= 10 && velocity >= 0.25))) {
        dismissToast({ animate: true });
      } else {
        toastEl.classList.remove('is-dragging');
        toastEl.style.transform = '';
        toastEl.style.opacity = '';
      }
    };

    toastEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        begin(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    toastEl.addEventListener(
      'touchmove',
      (e) => {
        if (!tracking || e.touches.length !== 1) return;
        move(e.touches[0].clientX, e.touches[0].clientY, e);
      },
      { passive: false }
    );
    toastEl.addEventListener('touchend', () => finish(false), { passive: true });
    toastEl.addEventListener('touchcancel', () => finish(true), { passive: true });

    // PC ブラウザでも下ドラッグで消せるようマウス操作にも対応
    toastEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      begin(e.clientX, e.clientY);
      const onMouseMove = (me) => move(me.clientX, me.clientY, me);
      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        finish(false);
      };
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });
  }

  if (hasAction) {
    let clicked = false;
    const actionBtn = document.getElementById('toast-action-btn');
    if (actionBtn) {
      actionBtn.addEventListener('click', (e) => {
        if (performance.now() < suppressActionClickUntil) {
          e.preventDefault();
          return;
        }
        if (clicked) return;
        clicked = true;
        dismissToast({ animate: false });
        action.onClick();
      });
    }
  }

  state.toastTimer = window.setTimeout(() => {
    dom.toastRegion.innerHTML = '';
    state.toastTimer = null;
  }, durationMs);
}

bootstrap();
