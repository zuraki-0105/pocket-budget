/**
 * 収支追加シート本体（シェル・タブ切替・フッター・スワイプページャー・定型保存）
 */

import { SYSTEM_CATEGORY_IDS, isQuotaExceededError, putTemplate } from '../db.js';
import { renderTagIcon, renderUiIcon } from '../icons.js';
import {
  escapeHtml,
  formatDateString,
  generateId,
  getTodayParts,
  hasAmountValue,
  isTransactionFixedCost,
  parseDateString,
  shiftDateString,
  validateAmount,
  validateMemo,
  validateTransactionName,
} from '../utils.js';
import { closeBottomSheet, openBottomSheet } from '../core/bottom-sheet.js';
import { HISTORY_PAGE_SIZE } from '../core/constants.js';
import { SWIPE_LOCK_SLOP_PX, rubberBand } from '../core/page-transition.js';
import { renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getCustomTagConfig,
  getFixedCostTagConfig,
  getFlagTagConfig,
  getNextTemplateTopOrder,
  state,
  syncDerivedLists,
} from '../core/state.js';
import { closeOpenSwipeRow, swipeRowState } from '../core/swipe-row.js';
import { focusWithoutScroll, showQuotaErrorToast, showToast } from '../core/ui-feedback.js';
import { renderAddSheetPane } from './tx-add-panes.js';
import { handleSaveTransaction, renderEditTransactionSheet } from './tx-edit-sheet.js';
import {
  ADD_SHEET_TABS,
  buildTagStyleAttr,
  closeAmountKeypadPopup,
  createEmptyAddDraft,
  getActiveAddDraft,
  getDisplayCategoriesForPicker,
  revokeDraftReceiptUrls,
  revokeSheetReceiptUrls,
  sheetPagerState,
} from './tx-form-helpers.js';
import {
  abortCategoryReorder,
  cancelCategoryReorderPending,
  categoryReorderState,
} from '../views/categories.js';

export function openTransactionSheet(existingTx) {
  closeOpenSwipeRow({ immediate: true });
  closeAmountKeypadPopup({ immediate: true });
  if (state.sheet) {
    revokeSheetReceiptUrls(state.sheet);
  }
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
      previousCategoryId: existingTx.previousCategoryId,
      recurringId: existingTx.recurringId,
      recurringYearMonth: existingTx.recurringYearMonth,
      dayOrder: existingTx.dayOrder,
      originalDate: existingTx.date,
      type: initialType,
      amountRaw: String(existingTx.amount),
      calcOpen: false,
      categoryId: existingTx.categoryId,
      date: defaultDate,
      name: existingTx.name || '',
      memo: existingTx.memo || '',
      flagged: Boolean(existingTx.flagged),
      fixedCost: isTransactionFixedCost(existingTx),
      customTag: Boolean(existingTx.customTag),
      saveAsTemplate: false,
      receiptIds: Array.isArray(existingTx.receiptIds) ? [...existingTx.receiptIds] : [],
      pendingReceipts: [],
      removedReceiptIds: [],
      loadedReceiptMap: new Map(),
    };
    state.sheet = { mode: 'transaction', isEdit: true, form };
  } else {
    state.sheet = {
      mode: 'transaction',
      isEdit: false,
      tab: 'manual',           // 'manual' | 'templates' | 'history'
      renderedPanes: new Set(),
      historyLimit: HISTORY_PAGE_SIZE,
      targetFiscalYear,
      defaultDate,
      date: defaultDate,       // 3タブ共通の日付（定型・履歴選択でも上書きしない）
      continuousMode: false,
      flagged: false,
      fixedCost: false,
      customTag: false,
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

export function openTemplateFormInSheet(existingTemplate = null) {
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
    previousCategoryId: isEdit ? existingTemplate.previousCategoryId : undefined,
    type,
    amountRaw:
      isEdit && hasAmountValue(existingTemplate.amount)
        ? String(existingTemplate.amount)
        : '',
    calcOpen: !isEdit,
    categoryId: validCat,
    name: isEdit ? existingTemplate.name || '' : '',
    memo: isEdit ? existingTemplate.memo || '' : '',
    flagged: isEdit ? Boolean(existingTemplate.flagged) : false,
    fixedCost: isEdit ? Boolean(existingTemplate.fixedCost) : false,
    customTag: isEdit ? Boolean(existingTemplate.customTag) : false,
  };

  setAddSheetTab('templates', { animate: true });
  renderAddSheetPane('templates', { resetScroll: true });
  requestAnimationFrame(() => {
    const amountEl = document.getElementById('tx-amount-input-tplform');
    focusWithoutScroll(amountEl);
  });
}

export function renderTransactionSheetContent() {
  if (!state.sheet || state.sheet.mode !== 'transaction') return;
  closeOpenSwipeRow({ immediate: true });
  const sheet = state.sheet;

  if (sheet.isEdit) {
    renderEditTransactionSheet(sheet);
    return;
  }

  // 既に3タブシェルが構築済みなら描画済みペインとフッターのみ差分更新（未開ペインは遅延維持）
  if (dom.sheetContent.querySelector('.sheet-add-shell')) {
    if (!sheet.renderedPanes) sheet.renderedPanes = new Set();
    sheet.renderedPanes.add(sheet.tab);
    for (const tabKey of sheet.renderedPanes) {
      renderAddSheetPane(tabKey, { preserveScroll: true });
    }
    setAddSheetTab(sheet.tab, { animate: false });
    syncAddSheetFooter();
    return;
  }

  renderAddTransactionShell(sheet);
}

function ensureAddSheetPaneRendered(tabKey) {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
  if (!sheet.renderedPanes) sheet.renderedPanes = new Set();
  if (sheet.renderedPanes.has(tabKey)) return;
  sheet.renderedPanes.add(tabKey);
  renderAddSheetPane(tabKey, { resetScroll: true });
}

/* --- 新規追加シート骨格（ヘッダー＋タブ＋統一高さ3ペインページャー＋共通日付＆保存バー） --- */
function renderAddTransactionShell(sheet) {
  const activeIdx = Math.max(0, ADD_SHEET_TABS.indexOf(sheet.tab));

  dom.sheetContent.innerHTML = `
    <div class="sheet-add-shell">
      <div class="sheet-add-top">
        <div class="sheet-header sheet-header--with-save">
          <div class="sheet-header__left">
            <button type="button" class="sheet-close-btn sheet-close-btn--left" id="sheet-close-btn" aria-label="閉じる">
              ${renderUiIcon('close', 'sheet-close-btn__svg')}
            </button>
            <div class="sheet-header__title-row">
              <h2 id="sheet-title" class="sheet-title">収支を追加</h2>
              <label class="sheet-continuous-toggle" for="tx-continuous-toggle">
                <span class="sheet-continuous-toggle__label">連続</span>
                <span class="ios-switch ios-switch--sm">
                  <input
                    type="checkbox"
                    id="tx-continuous-toggle"
                    class="ios-switch__input"
                    ${sheet.continuousMode ? 'checked' : ''}
                  >
                  <span class="ios-switch__track" aria-hidden="true"></span>
                </span>
              </label>
            </div>
          </div>
          <button
            type="button"
            class="sheet-top-save-btn"
            id="tx-top-save-btn"
            disabled
          >保存</button>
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
          >${renderUiIcon('bookmark', 'segmented__icon')}<span>定型</span></button>
          <button
            type="button"
            role="tab"
            aria-selected="${sheet.tab === 'history'}"
            class="segmented__btn ${sheet.tab === 'history' ? 'is-active' : ''}"
            data-add-tab="history"
          >${renderUiIcon('history', 'segmented__icon')}<span>履歴</span></button>
        </div>
      </div>

      <div class="sheet-pager" id="sheet-pager">
        <div
          class="sheet-pager__track"
          id="sheet-pager-track"
          style="transform: translate3d(${-activeIdx * 100}%, 0, 0)"
        >
          <div class="sheet-pager__pane ${sheet.tab === 'manual' ? 'is-active' : ''}" data-pager-pane="manual" ${sheet.tab === 'manual' ? '' : 'inert'}></div>
          <div class="sheet-pager__pane ${sheet.tab === 'templates' ? 'is-active' : ''}" data-pager-pane="templates" ${sheet.tab === 'templates' ? '' : 'inert'}></div>
          <div class="sheet-pager__pane ${sheet.tab === 'history' ? 'is-active' : ''}" data-pager-pane="history" ${sheet.tab === 'history' ? '' : 'inert'}></div>
        </div>
      </div>

      <div class="sheet-dock" id="sheet-dock"></div>
    </div>
  `;

  document.getElementById('sheet-close-btn').addEventListener('click', () => {
    closeBottomSheet();
  });

  document.getElementById('tx-top-save-btn')?.addEventListener('click', () => {
    submitActiveAddSheet();
  });

  const continuousToggleEl = document.getElementById('tx-continuous-toggle');
  if (continuousToggleEl) {
    continuousToggleEl.addEventListener('change', (e) => {
      if (state.sheet?.mode === 'transaction' && !state.sheet.isEdit) {
        state.sheet.continuousMode = e.target.checked;
      }
    });
  }

  dom.sheetContent.querySelectorAll('[data-add-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.getAttribute('data-add-tab');
      setAddSheetTab(nextTab, { animate: true });
    });
  });

  // 初回表示はアクティブタブのみ同期描画し、定型・履歴は切替またはスワイプ時に遅延描画する
  sheet.renderedPanes = new Set([sheet.tab]);
  renderAddSheetPane(sheet.tab, { resetScroll: true });
  syncAddSheetFooter();
}

function setAddSheetTab(nextTab, { animate = true } = {}) {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
  const idx = ADD_SHEET_TABS.indexOf(nextTab);
  if (idx < 0) return;

  closeOpenSwipeRow({ immediate: true });
  abortCategoryReorder();
  if (sheet.tab !== nextTab) {
    closeAmountKeypadPopup();
    if (
      document.activeElement instanceof HTMLElement &&
      dom.sheetPanel.contains(document.activeElement) &&
      typeof document.activeElement.blur === 'function'
    ) {
      document.activeElement.blur();
    }
  }
  sheet.tab = nextTab;
  ensureAddSheetPaneRendered(nextTab);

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
    const isActive = pane.getAttribute('data-pager-pane') === nextTab;
    pane.classList.toggle('is-active', isActive);
    if (isActive) pane.removeAttribute('inert');
    else pane.setAttribute('inert', '');
  });

  syncAddSheetFooter();
}

function submitActiveAddSheet() {
  const cur = state.sheet;
  if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
  if (
    cur.tab === 'templates' &&
    (cur.templateMode === 'create' || cur.templateMode === 'edit') &&
    cur.templateForm
  ) {
    handleSaveTemplate(cur.templateForm);
    return;
  }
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
    fixedCost: cur.fixedCost,
    customTag: cur.customTag,
    saveAsTemplate: Boolean(activeDraft.saveAsTemplate),
    receiptIds: activeDraft.receiptIds || [],
    pendingReceipts: activeDraft.pendingReceipts || [],
    removedReceiptIds: activeDraft.removedReceiptIds || [],
    receiptOrder: activeDraft.receiptOrder || [],
  });
}

/* --- 同一画面下部：共通の日付入力・フラグ・保存バー（定型登録中は定型保存バー） --- */
export function syncAddSheetSaveButtonState() {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
  const topSaveBtn = document.getElementById('tx-top-save-btn');

  if (
    sheet.tab === 'templates' &&
    (sheet.templateMode === 'create' || sheet.templateMode === 'edit')
  ) {
    const tf = sheet.templateForm;
    const canSaveTpl = Boolean(
      tf &&
        validateAmount(tf.amountRaw, { allowEmpty: true }).valid &&
        validateTransactionName(tf.name).valid &&
        validateMemo(tf.memo).valid
    );
    const btn = document.getElementById('tpl-save-btn');
    if (btn) btn.disabled = !canSaveTpl;
    if (topSaveBtn) {
      topSaveBtn.textContent = tf?.isEdit ? '更新' : '登録';
      topSaveBtn.disabled = !canSaveTpl;
    }
    return;
  }

  const saveBtn = document.getElementById('tx-save-btn');
  const draft = getActiveAddDraft(sheet);
  if (!draft) {
    if (saveBtn) saveBtn.disabled = true;
    if (topSaveBtn) {
      topSaveBtn.textContent = '保存';
      topSaveBtn.disabled = true;
    }
    return;
  }
  const canSave =
    validateAmount(draft.amountRaw).valid &&
    validateTransactionName(draft.name).valid &&
    validateMemo(draft.memo).valid &&
    Boolean(parseDateString(sheet.date));
  if (saveBtn) saveBtn.disabled = !canSave;
  if (topSaveBtn) {
    topSaveBtn.textContent = '保存';
    topSaveBtn.disabled = !canSave;
  }
}

export function syncAddSheetFooter() {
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
      validateAmount(tf.amountRaw, { allowEmpty: true }).valid &&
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
        closeAmountKeypadPopup();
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
    const topSaveBtn = document.getElementById('tx-top-save-btn');
    if (topSaveBtn) {
      topSaveBtn.textContent = tf.isEdit ? '更新' : '登録';
      topSaveBtn.disabled = !canSaveTpl;
    }
    return;
  }

  const draft = getActiveAddDraft(sheet);
  const dateParsed = parseDateString(sheet.date);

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

  const flagCfg = getFlagTagConfig();
  const fixedCfg = getFixedCostTagConfig();
  const customCfg = getCustomTagConfig();
  const dockTagKey = `${flagCfg.name}|${flagCfg.iconId}|${flagCfg.color}|${fixedCfg.iconId}|${customCfg ? `${customCfg.name}|${customCfg.iconId}|${customCfg.color}` : 'none'}`;

  // 初回またはタグ設定変更時のみ DOM を構築し、以降は既存ボタン要素を破棄せず差分更新（タップ空振り防止）
  if (
    dock.getAttribute('data-dock-mode') !== 'tx' ||
    dock.getAttribute('data-dock-tags') !== dockTagKey
  ) {
    dock.setAttribute('data-dock-mode', 'tx');
    dock.setAttribute('data-dock-tags', dockTagKey);
    dock.innerHTML = `
      <div class="sheet-dock__date-row">
        <div class="sheet-dock__date-wrap">
          <div class="date-stepper">
            <button
              type="button"
              class="date-stepper__btn"
              id="tx-date-prev-btn"
              data-date-step="-1"
              aria-label="前の日"
              title="前の日"
            >${renderUiIcon('chevronLeft', 'date-stepper__svg')}</button>
            <input
              type="date"
              id="tx-date-input"
              class="date-stepper__input tabular-nums"
              aria-label="日付"
              required
            >
            <button
              type="button"
              class="date-stepper__btn"
              id="tx-date-next-btn"
              data-date-step="1"
              aria-label="次の日"
              title="次の日"
            >${renderUiIcon('chevronRight', 'date-stepper__svg')}</button>
          </div>
        </div>
        <div class="sheet-dock__marks">
          ${
            customCfg
              ? `<button
                  type="button"
                  class="dock-tag-btn dock-custom-tag-btn"
                  id="tx-custom-tag-toggle-btn"
                  style="${buildTagStyleAttr(customCfg.color)}"
                  aria-pressed="false"
                  aria-label="${escapeHtml(customCfg.name)}を切り替え"
                  title="${escapeHtml(customCfg.name)}"
                ></button>`
              : ''
          }
          <button
            type="button"
            class="dock-tag-btn dock-flag-btn"
            id="tx-flag-toggle-btn"
            style="${buildTagStyleAttr(flagCfg.color)}"
            aria-pressed="false"
            aria-label="${escapeHtml(flagCfg.name)}を切り替え"
            title="${escapeHtml(flagCfg.name)}"
          ></button>
          <button
            type="button"
            class="dock-tag-btn dock-fixed-btn"
            id="tx-fixed-toggle-btn"
            aria-pressed="false"
            aria-label="${escapeHtml(fixedCfg.name)}を切り替え"
            title="${escapeHtml(fixedCfg.name)}"
          ></button>
        </div>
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

    dock.querySelectorAll('[data-date-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = state.sheet;
        if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
        const step = Number(btn.getAttribute('data-date-step')) || 0;
        const nextDate = shiftDateString(cur.date, step);
        if (!nextDate) return;
        cur.date = nextDate;
        syncAddSheetFooter();
      });
    });

    const customTagBtnInit = document.getElementById('tx-custom-tag-toggle-btn');
    if (customTagBtnInit) {
      customTagBtnInit.addEventListener('click', () => {
        const cur = state.sheet;
        if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
        cur.customTag = !cur.customTag;
        syncAddSheetFooter();
      });
    }

    document.getElementById('tx-flag-toggle-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
      cur.flagged = !cur.flagged;
      syncAddSheetFooter();
    });

    document.getElementById('tx-fixed-toggle-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || cur.isEdit) return;
      cur.fixedCost = !cur.fixedCost;
      syncAddSheetFooter();
    });

    document.getElementById('tx-save-btn').addEventListener('click', () => {
      submitActiveAddSheet();
    });
  }

  const dateInput = document.getElementById('tx-date-input');
  if (dateInput && dateInput.value !== sheet.date) {
    dateInput.value = sheet.date;
  }

  const customTagBtn = document.getElementById('tx-custom-tag-toggle-btn');
  if (customTagBtn && customCfg) {
    const customActive = Boolean(sheet.customTag);
    const customStr = `${customActive}:${customCfg.iconId}`;
    customTagBtn.classList.toggle('is-active', customActive);
    customTagBtn.setAttribute('aria-pressed', String(customActive));
    if (customTagBtn.getAttribute('data-custom-rendered') !== customStr) {
      customTagBtn.setAttribute('data-custom-rendered', customStr);
      customTagBtn.innerHTML = renderTagIcon(
        customCfg.iconId,
        'dock-flag-btn__svg',
        { filled: customActive }
      );
    }
  }

  const flagBtn = document.getElementById('tx-flag-toggle-btn');
  if (flagBtn) {
    const flagActive = Boolean(sheet.flagged);
    const flagStr = `${flagActive}:${flagCfg.iconId}`;
    flagBtn.classList.toggle('is-active', flagActive);
    flagBtn.setAttribute('aria-pressed', String(flagActive));
    if (flagBtn.getAttribute('data-flag-rendered') !== flagStr) {
      flagBtn.setAttribute('data-flag-rendered', flagStr);
      flagBtn.innerHTML = renderTagIcon(flagCfg.iconId, 'dock-flag-btn__svg', {
        filled: flagActive,
      });
    }
  }

  const fixedBtn = document.getElementById('tx-fixed-toggle-btn');
  if (fixedBtn) {
    const fixedActive = Boolean(sheet.fixedCost);
    const fixedStr = `${fixedActive}:${fixedCfg.iconId}`;
    fixedBtn.classList.toggle('is-active', fixedActive);
    fixedBtn.setAttribute('aria-pressed', String(fixedActive));
    if (fixedBtn.getAttribute('data-fixed-rendered') !== fixedStr) {
      fixedBtn.setAttribute('data-fixed-rendered', fixedStr);
      fixedBtn.innerHTML = renderTagIcon(fixedCfg.iconId, 'dock-fixed-btn__svg');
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
  const topSaveBtn = document.getElementById('tx-top-save-btn');
  if (topSaveBtn) {
    topSaveBtn.textContent = '保存';
    topSaveBtn.disabled = !canSave;
  }
}

/**
 * 連続入力モードで保存後、シートを閉じずに入力内容をリセットして次の記録へ備える
 */
export function resetAddSheetForContinuousEntry(savedForm, { createdTemplate = false } = {}) {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;

  sheet.flagged = false;
  sheet.fixedCost = false;
  sheet.customTag = false;

  if (sheet.tab === 'manual') {
    revokeDraftReceiptUrls(sheet.manualForm);
    if (state.continuousKeepCategory && savedForm) {
      const keepType = savedForm.type === 'income' ? 'income' : 'expense';
      const validCat = state.categories.find(
        (c) => c.id === savedForm.categoryId && c.type === keepType
      );
      const nextCats = getDisplayCategoriesForPicker(keepType);
      sheet.manualForm = {
        type: keepType,
        amountRaw: '',
        calcOpen: true,
        categoryId: validCat
          ? validCat.id
          : nextCats[0]?.id || SYSTEM_CATEGORY_IDS[keepType],
        name: '',
        memo: '',
        saveAsTemplate: false,
        receiptIds: [],
        pendingReceipts: [],
        removedReceiptIds: [],
        loadedReceiptMap: new Map(),
      };
    } else {
      sheet.manualForm = createEmptyAddDraft('expense');
    }
    renderAddSheetPane('manual', { resetScroll: true });
    if (createdTemplate && sheet.renderedPanes?.has('templates')) {
      renderAddSheetPane('templates', { preserveScroll: true });
    }
    if (sheet.renderedPanes?.has('history')) {
      renderAddSheetPane('history', { preserveScroll: true });
    }
    syncAddSheetFooter();
    requestAnimationFrame(() => {
      const amountEl = document.getElementById('tx-amount-input-manual');
      focusWithoutScroll(amountEl);
    });
    return;
  }

  if (sheet.tab === 'templates') {
    revokeDraftReceiptUrls(sheet.templatePick);
    sheet.templateMode = 'list';
    sheet.templatePick = null;
    renderAddSheetPane('templates', { resetScroll: true });
    if (sheet.renderedPanes?.has('history')) {
      renderAddSheetPane('history', { preserveScroll: true });
    }
    syncAddSheetFooter();
    return;
  }

  if (sheet.tab === 'history') {
    revokeDraftReceiptUrls(sheet.historyPick);
    sheet.historyPick = null;
    renderAddSheetPane('history', { resetScroll: true });
    if (createdTemplate && sheet.renderedPanes?.has('templates')) {
      renderAddSheetPane('templates', { preserveScroll: true });
    }
    syncAddSheetFooter();
  }
}

/* --- 新規追加シート：入力 / 定型 / 履歴 タブ間の左右スワイプページャー --- */
export function setupSheetPagerGestures() {
  const startPager = (target, clientX, clientY, isMouse) => {
    if (categoryReorderState.dragging) return;
    const sheet = state.sheet;
    if (!sheet || sheet.mode !== 'transaction' || sheet.isEdit) return;
    if (!target.closest('.sheet-pager, .sheet-mode-tabs')) return;
    if (
      document.body.classList.contains('is-os-keyboard-open') &&
      target.closest('.sheet-mode-tabs')
    ) {
      return;
    }
    if (target.closest('.swipe-row__actions')) return;
    const thumbStrip = target.closest('.receipt-attach-thumbs');
    if (thumbStrip && thumbStrip.scrollWidth > thumbStrip.clientWidth) return;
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
      // スワイプ方向に見えてくる隣接ペインをオンデマンド描画
      const targetNeighborIdx = dx < 0 ? a.startIndex + 1 : a.startIndex - 1;
      if (targetNeighborIdx >= 0 && targetNeighborIdx < ADD_SHEET_TABS.length) {
        ensureAddSheetPaneRendered(ADD_SHEET_TABS[targetNeighborIdx]);
      }
    }

    if (ev && ev.cancelable) ev.preventDefault();
    a.dx = dx;
    // ドラッグ途中で反転した場合も反対側の隣接ペインを描画保証
    const dynamicNeighborIdx = dx < 0 ? a.startIndex + 1 : dx > 0 ? a.startIndex - 1 : -1;
    if (dynamicNeighborIdx >= 0 && dynamicNeighborIdx < ADD_SHEET_TABS.length) {
      ensureAddSheetPaneRendered(ADD_SHEET_TABS[dynamicNeighborIdx]);
    }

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

export async function handleSaveTemplate(tf) {
  const av = validateAmount(tf.amountRaw, { allowEmpty: true });
  const nv = validateTransactionName(tf.name);
  const mv = validateMemo(tf.memo);
  if (!av.valid || !nv.valid || !mv.valid) return;

  const now = Date.now();
  const validCat = state.categories.find(
    (c) => c.id === tf.categoryId && c.type === tf.type
  );
  const categoryId = validCat ? validCat.id : SYSTEM_CATEGORY_IDS[tf.type];

  // 日付は保存しない（種別・金額・カテゴリ・名前・メモ・タグ・並び順）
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
  if (tf.flagged) {
    record.flagged = true;
  }
  if (tf.fixedCost) {
    record.fixedCost = true;
  }
  if (tf.customTag && getCustomTagConfig()) {
    record.customTag = true;
  }
  if (
    tf.isEdit &&
    tf.previousCategoryId !== undefined &&
    categoryId === SYSTEM_CATEGORY_IDS[tf.type]
  ) {
    record.previousCategoryId = tf.previousCategoryId;
  }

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
