/**
 * 既存明細の編集シート（収支入力画面と共通のフォーム＆下部固定ドック構成）および保存・削除処理
 */

import {
  SYSTEM_CATEGORY_IDS,
  isQuotaExceededError,
  moveTransactionToTrash,
  putReceiptsBatch,
  putTemplate,
  putTransaction,
  removeReceiptsBatch,
} from '../db.js';
import { renderUiIcon } from '../icons.js';
import {
  generateId,
  getFiscalYear,
  parseDateString,
  shiftDateString,
  validateAmount,
  validateMemo,
  validateTransactionName,
} from '../utils.js';
import { closeBottomSheet } from '../core/bottom-sheet.js';
import { UNDO_TOAST_DURATION_MS } from '../core/constants.js';
import { renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getNextTemplateTopOrder,
  state,
  syncDerivedLists,
} from '../core/state.js';
import { handleUndoTrashTransaction } from '../core/swipe-row.js';
import {
  showConfirmDialog,
  showQuotaErrorToast,
  showToast,
} from '../core/ui-feedback.js';
import { renderAddSheetPane } from './tx-add-panes.js';
import { resetAddSheetForContinuousEntry } from './tx-add-sheet.js';
import { bindInlineTxEditor, renderInlineTxEditorHtml } from './tx-form-helpers.js';

function syncEditSheetSaveButtonState() {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || !sheet.isEdit || !sheet.form) return;
  const { form } = sheet;
  const canSave =
    validateAmount(form.amountRaw).valid &&
    validateTransactionName(form.name).valid &&
    validateMemo(form.memo).valid &&
    Boolean(parseDateString(form.date));
  const saveBtn = document.getElementById('tx-save-btn');
  if (saveBtn) saveBtn.disabled = !canSave;
  const topSaveBtn = document.getElementById('tx-top-save-btn');
  if (topSaveBtn) topSaveBtn.disabled = !canSave;
}

function syncEditSheetFooter() {
  const sheet = state.sheet;
  if (!sheet || sheet.mode !== 'transaction' || !sheet.isEdit || !sheet.form) return;
  const dock = document.getElementById('sheet-dock');
  if (!dock) return;

  const { form } = sheet;
  const dateParsed = parseDateString(form.date);

  let hintText = '';
  let hintIsError = false;
  if (!dateParsed) {
    hintText = '有効な日付を選択してください';
    hintIsError = true;
  } else if (state.route?.view === 'month') {
    const targetYM = form.date.slice(0, 7);
    if (targetYM !== state.route.yearMonth) {
      hintText = `${dateParsed.year}年${dateParsed.month}月として保存されます`;
    }
  }

  const canSave =
    validateAmount(form.amountRaw).valid &&
    validateTransactionName(form.name).valid &&
    validateMemo(form.memo).valid &&
    Boolean(dateParsed);

  const saveLabel = form.saveAsTemplate ? '保存して定型にも追加' : '保存する';

  // 初回のみ DOM を構築し、以降は既存要素を破棄せず差分更新（タップ空振り防止）
  if (dock.getAttribute('data-dock-mode') !== 'edit') {
    dock.setAttribute('data-dock-mode', 'edit');
    dock.innerHTML = `
      <div class="sheet-dock__date-row">
        <div class="sheet-dock__date-wrap">
          <label class="sheet-dock__date-label" for="tx-date-input">日付</label>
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
          <button
            type="button"
            class="dock-flag-btn"
            id="tx-flag-toggle-btn"
            aria-pressed="false"
            aria-label="フラグを切り替え"
            title="フラグ"
          ></button>
          <button
            type="button"
            class="dock-fixed-btn"
            id="tx-fixed-toggle-btn"
            aria-pressed="false"
            aria-label="固定費マークを切り替え"
            title="固定費"
          ></button>
        </div>
      </div>
      <p id="tx-dock-hint" class="field-hint sheet-dock__hint" hidden></p>
      <div class="sheet-dock__tpl-actions">
        <button type="button" class="btn btn--danger-outline" id="tx-delete-btn">削除</button>
        <button type="button" class="btn btn--primary btn--grow" id="tx-save-btn"></button>
      </div>
    `;

    const handleDateUpdate = (e) => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || !cur.isEdit) return;
      cur.form.date = e.target.value;
      syncEditSheetFooter();
    };
    const dateEl = document.getElementById('tx-date-input');
    dateEl.addEventListener('change', handleDateUpdate);
    dateEl.addEventListener('input', handleDateUpdate);

    dock.querySelectorAll('[data-date-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = state.sheet;
        if (!cur || cur.mode !== 'transaction' || !cur.isEdit) return;
        const step = Number(btn.getAttribute('data-date-step')) || 0;
        const nextDate = shiftDateString(cur.form.date, step);
        if (!nextDate) return;
        cur.form.date = nextDate;
        syncEditSheetFooter();
      });
    });

    document.getElementById('tx-flag-toggle-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || !cur.isEdit) return;
      cur.form.flagged = !cur.form.flagged;
      syncEditSheetFooter();
    });

    document.getElementById('tx-fixed-toggle-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || !cur.isEdit) return;
      cur.form.fixedCost = !cur.form.fixedCost;
      syncEditSheetFooter();
    });

    document.getElementById('tx-delete-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || !cur.isEdit) return;
      handleDeleteTransaction(cur.form.id);
    });

    document.getElementById('tx-save-btn').addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || !cur.isEdit) return;
      handleSaveTransaction(cur.form);
    });
  }

  const dateInput = document.getElementById('tx-date-input');
  if (dateInput && dateInput.value !== form.date) {
    dateInput.value = form.date;
  }

  const flagBtn = document.getElementById('tx-flag-toggle-btn');
  if (flagBtn) {
    const flagStr = String(Boolean(form.flagged));
    flagBtn.classList.toggle('is-active', Boolean(form.flagged));
    flagBtn.setAttribute('aria-pressed', flagStr);
    if (flagBtn.getAttribute('data-flag-rendered') !== flagStr) {
      flagBtn.setAttribute('data-flag-rendered', flagStr);
      flagBtn.innerHTML = renderUiIcon(
        form.flagged ? 'flagFilled' : 'flag',
        'dock-flag-btn__svg'
      );
    }
  }

  const fixedBtn = document.getElementById('tx-fixed-toggle-btn');
  if (fixedBtn) {
    const fixedStr = String(Boolean(form.fixedCost));
    fixedBtn.classList.toggle('is-active', Boolean(form.fixedCost));
    fixedBtn.setAttribute('aria-pressed', fixedStr);
    if (fixedBtn.getAttribute('data-fixed-rendered') !== fixedStr) {
      fixedBtn.setAttribute('data-fixed-rendered', fixedStr);
      fixedBtn.innerHTML = renderUiIcon('repeat', 'dock-fixed-btn__svg');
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
    topSaveBtn.disabled = !canSave;
  }
}

function renderEditSheetPane(sheet, { preserveScroll = false } = {}) {
  const paneEl = document.getElementById('tx-edit-pane');
  if (!paneEl) return;

  const prevScrollTop = preserveScroll ? paneEl.scrollTop : 0;
  paneEl.innerHTML = renderInlineTxEditorHtml(sheet.form, 'edit');
  bindInlineTxEditor(
    paneEl,
    sheet.form,
    'edit',
    () => {
      renderEditSheetPane(sheet, { preserveScroll: true });
      syncEditSheetFooter();
    },
    {
      onChange: syncEditSheetSaveButtonState,
      onFooterSync: syncEditSheetFooter,
    }
  );
  paneEl.scrollTop = preserveScroll ? prevScrollTop : 0;
}

/* --- 既存明細の編集シート本体 --- */
export function renderEditTransactionSheet(sheet) {
  const alreadyMounted = Boolean(dom.sheetContent.querySelector('.sheet-edit-shell'));

  if (!alreadyMounted) {
    dom.sheetContent.innerHTML = `
      <div class="sheet-add-shell sheet-edit-shell">
        <div class="sheet-add-top">
          <div class="sheet-header sheet-header--with-save">
            <div class="sheet-header__left">
              <button type="button" class="sheet-close-btn sheet-close-btn--left" id="sheet-close-btn" aria-label="閉じる">
                ${renderUiIcon('close', 'sheet-close-btn__svg')}
              </button>
              <h2 id="sheet-title" class="sheet-title">記録を編集</h2>
            </div>
            <button type="button" class="sheet-top-save-btn" id="tx-top-save-btn">保存</button>
          </div>
        </div>

        <div class="sheet-pager">
          <div class="sheet-pager__pane is-active" id="tx-edit-pane"></div>
        </div>

        <div class="sheet-dock" id="sheet-dock"></div>
      </div>
    `;

    document.getElementById('sheet-close-btn').addEventListener('click', () => {
      closeBottomSheet();
    });
    document.getElementById('tx-top-save-btn')?.addEventListener('click', () => {
      const cur = state.sheet;
      if (!cur || cur.mode !== 'transaction' || !cur.isEdit) return;
      handleSaveTransaction(cur.form);
    });
  }

  renderEditSheetPane(sheet, { preserveScroll: alreadyMounted });
  syncEditSheetFooter();
}

export async function handleSaveTransaction(form) {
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
  if (form.fixedCost) {
    record.fixedCost = true;
  } else if (form.isEdit && form.recurringId !== undefined) {
    record.fixedCost = false;
  }
  if (form.isEdit && form.historyDeletedAt !== undefined) {
    record.historyDeletedAt = form.historyDeletedAt;
  }
  if (
    form.isEdit &&
    form.previousCategoryId !== undefined &&
    categoryId === SYSTEM_CATEGORY_IDS[form.type]
  ) {
    record.previousCategoryId = form.previousCategoryId;
  }
  if (form.isEdit && form.recurringId !== undefined) {
    record.recurringId = form.recurringId;
  }
  if (form.isEdit && form.recurringYearMonth !== undefined) {
    record.recurringYearMonth = form.recurringYearMonth;
  }
  if (
    form.isEdit &&
    typeof form.dayOrder === 'number' &&
    Number.isFinite(form.dayOrder) &&
    form.date === form.originalDate
  ) {
    record.dayOrder = form.dayOrder;
  }

  const removedReceiptIds =
    form.isEdit && Array.isArray(form.removedReceiptIds)
      ? Array.from(new Set(form.removedReceiptIds.filter((id) => typeof id === 'string' && id)))
      : [];
  const removedSet = new Set(removedReceiptIds);
  const remainingExistingReceiptIds = Array.isArray(form.receiptIds)
    ? form.receiptIds.filter((id) => typeof id === 'string' && id && !removedSet.has(id))
    : [];

  const newReceiptRecords = Array.isArray(form.pendingReceipts)
    ? form.pendingReceipts
        .filter((p) => p && p.blob instanceof Blob)
        .map((p) => ({
          id: p.tempId || generateId('rcpt'),
          _tempKey: p.tempId || '',
          transactionId: record.id,
          mimeType: p.mimeType || p.blob.type || 'image/jpeg',
          ext: p.ext || (p.mimeType === 'image/webp' ? 'webp' : 'jpg'),
          width: Number(p.width) || 0,
          height: Number(p.height) || 0,
          size: Number(p.size) || p.blob.size || 0,
          blob: p.blob,
          createdAt: now,
          updatedAt: now,
        }))
    : [];

  const existingSet = new Set(remainingExistingReceiptIds);
  const newByTempKey = new Map(newReceiptRecords.map((r) => [r._tempKey || r.id, r.id]));
  const orderedIds = [];
  const seenReceiptIds = new Set();
  if (Array.isArray(form.receiptOrder) && form.receiptOrder.length > 0) {
    for (const token of form.receiptOrder) {
      if (typeof token !== 'string') continue;
      if (token.startsWith('existing:')) {
        const id = token.slice(9);
        if (existingSet.has(id) && !seenReceiptIds.has(id)) {
          seenReceiptIds.add(id);
          orderedIds.push(id);
        }
      } else if (token.startsWith('pending:')) {
        const mappedId = newByTempKey.get(token.slice(8));
        if (mappedId && !seenReceiptIds.has(mappedId)) {
          seenReceiptIds.add(mappedId);
          orderedIds.push(mappedId);
        }
      }
    }
  }
  for (const id of remainingExistingReceiptIds) {
    if (!seenReceiptIds.has(id)) {
      seenReceiptIds.add(id);
      orderedIds.push(id);
    }
  }
  for (const rec of newReceiptRecords) {
    delete rec._tempKey;
    if (!seenReceiptIds.has(rec.id)) {
      seenReceiptIds.add(rec.id);
      orderedIds.push(rec.id);
    }
  }

  const finalReceiptIds = orderedIds;
  if (finalReceiptIds.length > 0) {
    record.receiptIds = finalReceiptIds;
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
        ...(form.flagged ? { flagged: true } : {}),
        ...(form.fixedCost ? { fixedCost: true } : {}),
        order: getNextTemplateTopOrder(),
        createdAt: now,
        updatedAt: now,
      }
    : null;

  // 楽観的更新（連続入力モードでの並行保存競合を防ぐため差分ロールバック用データのみ退避）
  const prevTx = form.isEdit
    ? state.allTransactions.find((t) => t.id === record.id) || null
    : null;
  const newReceiptIdSet = new Set(newReceiptRecords.map((r) => r.id));
  const removedMetasBackup =
    removedReceiptIds.length > 0
      ? state.receiptMetas.filter((m) => removedSet.has(m.id))
      : [];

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
  if (newReceiptRecords.length > 0 || removedReceiptIds.length > 0) {
    const nextMetas = state.receiptMetas.filter((m) => !removedSet.has(m.id));
    for (const r of newReceiptRecords) {
      nextMetas.push({
        id: r.id,
        transactionId: r.transactionId,
        mimeType: r.mimeType,
        ext: r.ext,
        width: r.width,
        height: r.height,
        size: r.size,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      });
    }
    state.receiptMetas = nextMetas;
  }
  syncDerivedLists();

  const viewingYM = state.route?.view === 'month' ? state.route.yearMonth : null;
  const keepSheetOpen =
    !form.isEdit &&
    state.sheet?.mode === 'transaction' &&
    !state.sheet.isEdit &&
    Boolean(state.sheet.continuousMode);

  if (keepSheetOpen) {
    renderCurrentRoute('none');
    resetAddSheetForContinuousEntry(
      { ...form, categoryId },
      { createdTemplate: Boolean(templateRecord) }
    );
  } else {
    closeBottomSheet();
    renderCurrentRoute('none');
  }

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

  let receiptsSaved = false;
  let txSaved = false;
  try {
    if (newReceiptRecords.length > 0) {
      await putReceiptsBatch(newReceiptRecords, { silent: true });
      receiptsSaved = true;
    }
    await putTransaction(record);
    txSaved = true;
    if (removedReceiptIds.length > 0) {
      // 明細更新自体は完了済みのため、不要Blob削除失敗はベストエフォートで扱う
      try {
        await removeReceiptsBatch(removedReceiptIds);
      } catch (cleanupErr) {
        console.warn('不要なレシート画像の削除に失敗:', cleanupErr);
      }
    }
    if (templateRecord) {
      await putTemplate(templateRecord);
    }
  } catch (err) {
    console.error(err);
    // 失敗時は対象レコード単位で差分ロールバック（並行保存された他レコードは保持）
    if (!txSaved) {
      if (receiptsSaved && newReceiptRecords.length > 0) {
        removeReceiptsBatch(
          newReceiptRecords.map((r) => r.id),
          { silent: true }
        ).catch(() => {});
      }
      if (form.isEdit) {
        if (prevTx) {
          state.allTransactions = state.allTransactions.map((t) =>
            t.id === record.id ? prevTx : t
          );
        }
      } else {
        state.allTransactions = state.allTransactions.filter(
          (t) => t.id !== record.id
        );
      }
      if (newReceiptIdSet.size > 0 || removedMetasBackup.length > 0) {
        const rolledMetas = state.receiptMetas.filter(
          (m) => !newReceiptIdSet.has(m.id)
        );
        const existingMetaIds = new Set(rolledMetas.map((m) => m.id));
        for (const backupMeta of removedMetasBackup) {
          if (!existingMetaIds.has(backupMeta.id)) {
            rolledMetas.push(backupMeta);
          }
        }
        state.receiptMetas = rolledMetas;
      }
    }
    if (templateRecord) {
      state.allTemplates = state.allTemplates.filter(
        (t) => t.id !== templateRecord.id
      );
    }
    syncDerivedLists();
    renderCurrentRoute('none');
    if (state.sheet?.mode === 'transaction' && !state.sheet.isEdit) {
      if (templateRecord && state.sheet.renderedPanes?.has('templates')) {
        renderAddSheetPane('templates', { preserveScroll: true });
      }
      if (!txSaved && state.sheet.renderedPanes?.has('history')) {
        renderAddSheetPane('history', { preserveScroll: true });
      }
    }
    if (isQuotaExceededError(err)) {
      showQuotaErrorToast();
    } else if (txSaved && templateRecord) {
      showToast('記録は保存しましたが、定型への追加に失敗しました。', 'error');
    } else {
      showToast('保存に失敗しました。もう一度お試しください。', 'error');
    }
  }
}

let deletingTxBusy = false;

async function handleDeleteTransaction(txId) {
  if (deletingTxBusy) return;
  deletingTxBusy = true;
  try {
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
  } finally {
    deletingTxBusy = false;
  }
}
