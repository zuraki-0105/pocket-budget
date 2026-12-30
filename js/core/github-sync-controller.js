/**
 * GitHub 非公開リポジトリ自動バックアップ・未取得チェック・復元フロー制御
 */

import {
  getAllCategories,
  getAllReceiptMetas,
  getAllReceipts,
  getAllRecurringRules,
  getAllTemplates,
  getAllTransactions,
  getReceiptById,
  isQuotaExceededError,
  putReceipt,
  putReceiptsBatch,
  restoreAllData,
  setOnDataMutated,
} from '../db.js';
import { buildBackupJson, setLastBackupAt, validateBackupJson } from '../export.js';
import {
  checkRemoteGithubBackup,
  deleteReceiptFileFromGithub,
  downloadBackupFromGithub,
  downloadReceiptFileFromGithub,
  getGithubReceiptsDir,
  getGithubSyncConfig,
  getGithubSyncState,
  listGithubReceiptFiles,
  testGithubConnection,
  updateGithubSyncState,
  uploadBackupToGithub,
  uploadReceiptFileToGithub,
  verifyBackupSyncConflict,
} from '../github-sync.js';
import { formatDateTimeLabel } from '../utils.js';
import { processDueRecurringRules } from './recurring-engine.js';
import { navigateTo, renderBottomNav, renderCurrentRoute } from './router.js';
import {
  dom,
  reloadMemoryState,
  resetTransientViewFilters,
  saveTagSettings,
  state,
  syncDerivedLists,
} from './state.js';
import {
  showAlertDialog,
  showChoiceDialog,
  showConfirmDialog,
  showQuotaErrorToast,
  showToast,
} from './ui-feedback.js';
import { renderBackupView } from '../views/backup.js';
import { renderSettingsView } from '../views/settings.js';
import { purgeExpiredTrashIfNeeded } from '../views/trash.js';

const GITHUB_AUTO_SYNC_DEBOUNCE_MS = 2500;

const GITHUB_REMOTE_CHECK_COOLDOWN_MS = 30000;

const inFlightReceiptDownloads = new Map();

function mimeTypeFromExt(ext) {
  const lower = String(ext || '').toLowerCase();
  if (lower === 'webp') return 'image/webp';
  if (lower === 'png') return 'image/png';
  return 'image/jpeg';
}

function collectReferencedReceiptIds(transactions) {
  const ids = new Set();
  for (const tx of transactions || []) {
    if (!Array.isArray(tx.receiptIds)) continue;
    for (const id of tx.receiptIds) {
      if (typeof id === 'string' && id) ids.add(id);
    }
  }
  return ids;
}

function findTransactionIdForReceipt(receiptId) {
  for (const tx of state.allTransactions || []) {
    if (Array.isArray(tx.receiptIds) && tx.receiptIds.includes(receiptId)) {
      return tx.id;
    }
  }
  return '';
}

/**
 * ローカルに未キャッシュのレシート写真を GitHub からオンデマンド取得して IndexedDB へ保存する
 * @param {string} receiptId
 * @param {object | null} [metaHint]
 * @param {string} [transactionIdHint]
 * @returns {Promise<object | null>}
 */
export async function ensureReceiptBlobFromGithub(
  receiptId,
  metaHint = null,
  transactionIdHint = ''
) {
  if (!receiptId || typeof receiptId !== 'string') return null;

  const existingLocal = await getReceiptById(receiptId);
  if (existingLocal && existingLocal.blob) {
    return existingLocal;
  }

  const config = getGithubSyncConfig();
  if (!config || !navigator.onLine) return null;

  if (inFlightReceiptDownloads.has(receiptId)) {
    return inFlightReceiptDownloads.get(receiptId);
  }

  const resolvedTxId =
    (typeof transactionIdHint === 'string' && transactionIdHint.trim()) ||
    (typeof metaHint?.transactionId === 'string' && metaHint.transactionId.trim()) ||
    findTransactionIdForReceipt(receiptId);

  const task = (async () => {
    const dir = getGithubReceiptsDir(config.path);
    const candidates = [];
    if (metaHint && metaHint.ext) {
      candidates.push({
        ext: metaHint.ext,
        mimeType: metaHint.mimeType || mimeTypeFromExt(metaHint.ext),
      });
    }
    for (const fallbackExt of ['webp', 'jpg', 'jpeg', 'png']) {
      if (!candidates.some((c) => c.ext === fallbackExt)) {
        candidates.push({ ext: fallbackExt, mimeType: mimeTypeFromExt(fallbackExt) });
      }
    }

    for (const cand of candidates) {
      const filePath = `${dir}/${receiptId}.${cand.ext}`;
      const downloaded = await downloadReceiptFileFromGithub(
        config,
        filePath,
        cand.mimeType
      );
      if (downloaded && downloaded.blob) {
        const now = Date.now();
        const record = {
          id: receiptId,
          transactionId: resolvedTxId,
          mimeType: cand.mimeType,
          ext: cand.ext,
          width: Number(metaHint?.width) || 0,
          height: Number(metaHint?.height) || 0,
          size: downloaded.size || downloaded.blob.size,
          blob: downloaded.blob,
          createdAt: Number(metaHint?.createdAt) || now,
          updatedAt: Number(metaHint?.updatedAt) || now,
        };
        await putReceipt(record, { silent: true });
        if (!state.receiptMetaMap.has(receiptId)) {
          const { blob: _ignoredBlob, ...metaOnly } = record;
          state.receiptMetas = [...state.receiptMetas, metaOnly];
          syncDerivedLists();
        }
        return record;
      }
    }
    return null;
  })().finally(() => {
    inFlightReceiptDownloads.delete(receiptId);
  });

  inFlightReceiptDownloads.set(receiptId, task);
  return task;
}

export const githubSyncRuntime = {
  timer: null,
  inFlight: false,
  pendingRerun: false,
  checkingRemote: false,
  lastRemoteCheckAt: 0,
  promptedRemoteSha: null,
  remotePromptOpen: false,
  autoSyncPausedByAuthError: false,
  generation: 0,
};

export function bumpGithubSyncGeneration() {
  githubSyncRuntime.generation += 1;
  return githubSyncRuntime.generation;
}

export function cancelGithubAutoSyncTimer() {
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

function setGithubSyncProgress(text) {
  state.githubSyncProgress = text || '';
  const badgeEl = document.getElementById('gh-sync-status-badge');
  if (badgeEl && state.githubSyncBusy) {
    badgeEl.textContent = state.githubSyncProgress || '同期中...';
  }
  const btnLabelEl = document.getElementById('gh-backup-now-label');
  if (btnLabelEl && state.githubSyncBusy) {
    btnLabelEl.textContent = state.githubSyncProgress || '同期中...';
  }
  const settingsSubEl = document.getElementById('settings-backup-sub');
  if (settingsSubEl && state.githubSyncBusy) {
    settingsSubEl.textContent = state.githubSyncProgress
      ? `GitHub 同期中（${state.githubSyncProgress}）`
      : 'GitHub へバックアップ中';
  }
}

export function setupGithubSyncLifecycle() {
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

  // ボトムシート・写真モーダル・他の確認ダイアログが開いている最中は割り込まず、トーストとバッジで通知
  if (!dom.sheetOverlay.hidden || !dom.receiptOverlay.hidden || !dom.dialogOverlay.hidden) {
    githubSyncRuntime.promptedRemoteSha = pending.sha;
    showToast('GitHub に新しいバックアップデータがあります', 'info', 5500, {
      label: '確認',
      onClick: () => navigateTo('#/settings/backup'),
    });
    return;
  }

  githubSyncRuntime.remotePromptOpen = true;
  githubSyncRuntime.promptedRemoteSha = pending.sha;
  let confirmed = false;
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

    confirmed = await showConfirmDialog({
      title: 'GitHub に新しいデータがあります',
      message: lines.join('\n'),
      confirmLabel: 'ダウンロードする',
      cancelLabel: 'あとで',
      destructive: false,
    });
  } finally {
    githubSyncRuntime.remotePromptOpen = false;
  }

  if (confirmed) {
    await handleGithubRestore({ skipConfirm: true });
  }
}

export async function checkGithubRemoteUpdate({ trigger = 'launch', force = false } = {}) {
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

export function flushPendingGithubBackupIfNeeded() {
  if (githubSyncRuntime.inFlight) return;
  const config = getGithubSyncConfig();
  if (!config || !config.autoSync) return;
  if (state.githubPendingRemoteUpdate || githubSyncRuntime.autoSyncPausedByAuthError) return;
  const syncState = getGithubSyncState();
  if (!syncState.dirty || !navigator.onLine) return;
  scheduleGithubAutoBackup({ immediate: true });
}

export function scheduleGithubAutoBackup({ immediate = false } = {}) {
  const config = getGithubSyncConfig();
  if (!config) return;

  // 自動同期 OFF 中の変更も未同期フラグを残しておき、あとで ON にした際に送信できるようにする
  updateGithubSyncState({ dirty: true });
  cancelGithubAutoSyncTimer();

  if (!config.autoSync) {
    refreshGithubUiIfVisible();
    return;
  }

  // 未取得のリモート更新がある間・認証エラー停止中は自動上書きをブロック
  if (
    !navigator.onLine ||
    githubSyncRuntime.remotePromptOpen ||
    githubSyncRuntime.checkingRemote ||
    state.githubPendingRemoteUpdate ||
    githubSyncRuntime.autoSyncPausedByAuthError
  ) {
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

export async function runGithubBackup({ manual = false, forceOverwrite = false } = {}) {
  const config = getGithubSyncConfig();
  if (!config) return false;
  if (
    !manual &&
    (githubSyncRuntime.remotePromptOpen ||
      githubSyncRuntime.checkingRemote ||
      state.githubPendingRemoteUpdate ||
      githubSyncRuntime.autoSyncPausedByAuthError)
  ) {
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

  // 手動確認ダイアログや通信開始前からロックを取り、競合割り込みを防ぐ
  const myGen = githubSyncRuntime.generation;
  const isStale = () => myGen !== githubSyncRuntime.generation;

  githubSyncRuntime.inFlight = true;
  githubSyncRuntime.pendingRerun = false;
  state.githubSyncBusy = true;
  state.githubSyncProgress = '同期を準備中...';
  refreshGithubUiIfVisible();

  let shouldForceOverwrite = Boolean(forceOverwrite);
  let cancelledByUser = false;
  let conflictToHandle = null;
  let succeeded = false;

  try {
    // 手動実行時：ローカル明細0件で GitHub 側に既存バックアップがある場合は誤上書きを確認
    if (manual && !shouldForceOverwrite && state.transactions.length === 0) {
      const check = await testGithubConnection(config);
      if (isStale()) return false;
      if (check.fileExists) {
        const confirmed = await showConfirmDialog({
          title: '空データで上書き確認',
          message: `現在この端末には明細が0件です。\nGitHub（${config.owner}/${config.repo} の ${config.path}）上の既存バックアップを上書きしてよろしいですか？`,
          confirmLabel: '上書きする',
          destructive: true,
        });
        if (!confirmed || isStale()) {
          cancelledByUser = true;
        } else {
          shouldForceOverwrite = true;
        }
      }
    }

    if (!cancelledByUser && !isStale()) {
      const ghStateBefore = getGithubSyncState();

      // 1. 画像を送信する前に Private 設定と backup.json の競合を事前チェック
      await verifyBackupSyncConflict(config, {
        expectedSha: ghStateBefore.lastSyncedSha,
        forceOverwrite: shouldForceOverwrite,
      });
      if (isStale()) return false;

      const [categories, transactions, templates, recurring, localReceipts] =
        await Promise.all([
          getAllCategories(),
          getAllTransactions(),
          getAllTemplates(),
          getAllRecurringRules(),
          getAllReceipts(),
        ]);
      if (isStale()) return false;

      const referencedReceiptIds = collectReferencedReceiptIds(transactions);
      const activeLocalReceipts = localReceipts.filter(
        (r) => r && r.id && referencedReceiptIds.has(r.id) && r.blob instanceof Blob
      );

      // 2. リモート receipts/ を確認し、未送信のレシート画像のみ直列で差分アップロード
      const remoteListing = await listGithubReceiptFiles(config);
      if (isStale()) return false;

      const pendingUploadReceipts = activeLocalReceipts.filter(
        (rec) => !remoteListing.byId.has(rec.id)
      );
      let uploadedReceiptCount = 0;
      for (let i = 0; i < pendingUploadReceipts.length; i += 1) {
        if (isStale()) return false;
        setGithubSyncProgress(`写真 ${i + 1}/${pendingUploadReceipts.length} 送信中...`);
        await uploadReceiptFileToGithub(config, pendingUploadReceipts[i]);
        uploadedReceiptCount += 1;
      }

      if (isStale()) return false;

      // 3. 軽量な backup.json（tx.receiptIds ＋ メタ情報のみ）をアップロード
      setGithubSyncProgress('データを保存中...');
      const metaById = new Map();
      for (const rec of activeLocalReceipts) {
        const { blob: _b, ...meta } = rec;
        metaById.set(rec.id, meta);
      }
      for (const tx of transactions) {
        if (!Array.isArray(tx.receiptIds)) continue;
        for (const rid of tx.receiptIds) {
          if (metaById.has(rid)) continue;
          const remoteInfo = remoteListing.byId.get(rid);
          if (!remoteInfo) continue;
          metaById.set(rid, {
            id: rid,
            transactionId: tx.id,
            mimeType: mimeTypeFromExt(remoteInfo.ext),
            ext: remoteInfo.ext,
            width: 0,
            height: 0,
            size: remoteInfo.size || 0,
            createdAt: tx.createdAt || 0,
            updatedAt: tx.updatedAt || 0,
          });
        }
      }
      const receiptMetas = Array.from(metaById.values());
      const jsonText = buildBackupJson(
        categories,
        transactions,
        templates,
        recurring,
        receiptMetas,
        state.tagSettings
      );
      const res = await uploadBackupToGithub(config, jsonText, {
        expectedSha: ghStateBefore.lastSyncedSha,
        forceOverwrite: shouldForceOverwrite,
      });
      if (isStale()) return false;

      // 4. backup.json 成功後、リモート receipts/ の孤立・削除済み画像をクリーンアップ（非致命）
      for (const remoteFile of remoteListing.files) {
        if (isStale()) return false;
        if (referencedReceiptIds.has(remoteFile.receiptId)) continue;
        try {
          await deleteReceiptFileFromGithub(config, remoteFile.path, remoteFile.sha);
        } catch (cleanupErr) {
          console.warn('[GitHubReceiptCleanup]', remoteFile.path, cleanupErr);
        }
      }
      if (isStale()) return false;

      setLastBackupAt(res.syncedAt);
      state.githubPendingRemoteUpdate = null;
      githubSyncRuntime.promptedRemoteSha = null;
      githubSyncRuntime.autoSyncPausedByAuthError = false;
      updateGithubSyncState({
        lastSyncedAt: res.syncedAt,
        lastSyncedSha: res.sha || ghStateBefore.lastSyncedSha,
        dirty: githubSyncRuntime.pendingRerun,
        lastError: '',
      });

      if (manual) {
        const receiptMsg =
          uploadedReceiptCount > 0 ? `（レシート写真 ${uploadedReceiptCount}枚を同期）` : '';
        showToast(`GitHub にバックアップを上書き保存しました${receiptMsg}`, 'success');
      }
      succeeded = true;
    }
  } catch (err) {
    if (isStale()) return false;
    console.error('[GitHubSync]', err);

    if (err && err.isConflict) {
      const pending = {
        sha: err.remoteSha || 'remote-conflict',
        updatedAt: err.remoteUpdatedAt || null,
        size: err.remoteSize || 0,
      };
      state.githubPendingRemoteUpdate = pending;
      updateGithubSyncState({ dirty: true, lastError: '' });
      conflictToHandle = pending;
    } else if (err && err.isNetworkError && !manual) {
      // 自動バックアップ時のオフライン・一時的切断はサイレントで次回再試行
      updateGithubSyncState({ dirty: true });
    } else {
      const msg = err?.message || 'GitHub への保存に失敗しました。';
      if (err && err.isAuthError) {
        githubSyncRuntime.autoSyncPausedByAuthError = true;
      }
      updateGithubSyncState({ dirty: true, lastError: msg });
      if (manual) {
        await showAlertDialog('GitHub バックアップ失敗', msg);
      } else {
        showToast(`GitHub自動バックアップ失敗: ${msg}`, 'error', 5000);
      }
    }
  } finally {
    githubSyncRuntime.inFlight = false;
    state.githubSyncBusy = false;
    state.githubSyncProgress = '';
    const shouldRerun =
      githubSyncRuntime.pendingRerun &&
      !conflictToHandle &&
      !state.githubPendingRemoteUpdate &&
      !githubSyncRuntime.autoSyncPausedByAuthError;
    githubSyncRuntime.pendingRerun = false;
    refreshGithubUiIfVisible();
    if (shouldRerun) {
      scheduleGithubAutoBackup({ immediate: true });
    }
  }

  if (conflictToHandle) {
    if (manual) {
      const timeHint = conflictToHandle.updatedAt
        ? `\nGitHub 最終更新: ${formatDateTimeLabel(conflictToHandle.updatedAt)}`
        : '';
      const choice = await showChoiceDialog({
        title: 'GitHub 上のデータが更新されています',
        message: `別の端末などから GitHub（${config.owner}/${config.repo}）が更新されているため、上書きを中止しました。${timeHint}\n\nどのように処理しますか？`,
        choices: [
          { value: 'download', label: 'GitHub の最新を取り込む', variant: 'primary' },
          { value: 'overwrite', label: 'この端末のデータで上書きする', variant: 'danger' },
        ],
        cancelLabel: 'キャンセル',
      });
      if (choice === 'download') {
        await handleGithubRestore({ skipConfirm: true });
      } else if (choice === 'overwrite') {
        return runGithubBackup({ manual: true, forceOverwrite: true });
      }
    } else {
      void promptGithubRemoteUpdate(conflictToHandle);
    }
  }

  return succeeded;
}

export async function handleGithubRestore({ skipConfirm = false } = {}) {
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

  cancelGithubAutoSyncTimer();
  githubSyncRuntime.inFlight = true;
  state.githubSyncBusy = true;
  state.githubSyncProgress = 'データを確認中...';
  refreshGithubUiIfVisible();

  let restoredSuccessfully = false;
  try {
    let downloaded;
    try {
      downloaded = await downloadBackupFromGithub(config);
    } catch (err) {
      console.error('[GitHubRestore]', err);
      const msg = err?.message || 'GitHub からの読み込みに失敗しました。';
      updateGithubSyncState({ lastError: msg });
      await showAlertDialog('GitHub 復元エラー', msg);
      return;
    }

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
    const referencedReceiptIds = collectReferencedReceiptIds(result.transactions);
    const receiptTotalCount = referencedReceiptIds.size;
    const extraMsg = [
      tplCount > 0 ? `定型 ${tplCount} 件` : '',
      recCount > 0 ? `固定費 ${recCount} 件` : '',
      receiptTotalCount > 0 ? `レシート写真 ${receiptTotalCount} 枚` : '',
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

    let dbRestored = false;
    const revBeforeRestore = state.dataRevision;
    try {
      cancelGithubAutoSyncTimer();
      await restoreAllData(
        result.categories,
        result.transactions,
        result.templates || [],
        result.recurring || []
      );
      if (result.tagSettings) {
        saveTagSettings(result.tagSettings, { triggerSync: false });
      }
      dbRestored = true;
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
      return;
    }

    if (dbRestored) {
      // 参照されているレシート写真のうち、この端末に未キャッシュの分だけ差分ダウンロード（失敗しても本体復元は完走させる）
      let downloadedReceiptsCount = 0;
      let missingReceiptsCount = 0;
      let receiptSaveQuotaError = false;
      if (referencedReceiptIds.size > 0) {
        try {
          const existingLocalMetas = await getAllReceiptMetas();
          const existingLocalIds = new Set(existingLocalMetas.map((m) => m.id));
          const idsToFetch = Array.from(referencedReceiptIds).filter(
            (id) => !existingLocalIds.has(id)
          );

          if (idsToFetch.length > 0) {
            const metaById = new Map(
              (result.receipts || []).map((m) => [m.id, m])
            );
            const txIdByReceiptId = new Map();
            for (const tx of result.transactions) {
              if (!Array.isArray(tx.receiptIds)) continue;
              for (const rid of tx.receiptIds) {
                if (!txIdByReceiptId.has(rid)) txIdByReceiptId.set(rid, tx.id);
              }
            }

            let remoteListing = { dir: getGithubReceiptsDir(config.path), byId: new Map() };
            try {
              remoteListing = await listGithubReceiptFiles(config);
            } catch (listErr) {
              console.warn('[GitHubRestoreReceiptList]', listErr);
            }

            const fetchedRecords = [];
            const concurrency = 3;
            let cursor = 0;
            let completed = 0;
            setGithubSyncProgress(`写真 0/${idsToFetch.length} 取得中...`);
            const worker = async () => {
              while (cursor < idsToFetch.length) {
                const id = idsToFetch[cursor];
                cursor += 1;
                const remoteInfo = remoteListing.byId.get(id);
                const meta = metaById.get(id) || null;
                const extCandidates = [];
                if (remoteInfo?.ext) extCandidates.push(remoteInfo.ext);
                if (meta?.ext && !extCandidates.includes(meta.ext)) extCandidates.push(meta.ext);
                for (const fb of ['webp', 'jpg', 'jpeg', 'png']) {
                  if (!extCandidates.includes(fb)) extCandidates.push(fb);
                }
                let savedOne = false;
                try {
                  for (const ext of extCandidates) {
                    const mimeType =
                      meta?.ext === ext && meta?.mimeType
                        ? meta.mimeType
                        : mimeTypeFromExt(ext);
                    const filePath =
                      remoteInfo?.ext === ext && remoteInfo.path
                        ? remoteInfo.path
                        : `${remoteListing.dir}/${id}.${ext}`;
                    const dl = await downloadReceiptFileFromGithub(config, filePath, mimeType);
                    if (dl && dl.blob) {
                      const now = Date.now();
                      fetchedRecords.push({
                        id,
                        transactionId: meta?.transactionId || txIdByReceiptId.get(id) || '',
                        mimeType,
                        ext,
                        width: Number(meta?.width) || 0,
                        height: Number(meta?.height) || 0,
                        size: dl.size || dl.blob.size,
                        blob: dl.blob,
                        createdAt: Number(meta?.createdAt) || now,
                        updatedAt: Number(meta?.updatedAt) || now,
                      });
                      savedOne = true;
                      break;
                    }
                  }
                  if (!savedOne) missingReceiptsCount += 1;
                } catch (dlErr) {
                  console.warn('[GitHubRestoreReceipt]', id, dlErr);
                  missingReceiptsCount += 1;
                } finally {
                  completed += 1;
                  setGithubSyncProgress(`写真 ${completed}/${idsToFetch.length} 取得中...`);
                }
              }
            };

            await Promise.all(
              Array.from({ length: Math.min(concurrency, idsToFetch.length) }, () => worker())
            );

            if (fetchedRecords.length > 0) {
              try {
                await putReceiptsBatch(fetchedRecords, { silent: true });
                downloadedReceiptsCount = fetchedRecords.length;
              } catch (saveErr) {
                console.error('[GitHubRestoreReceiptSave]', saveErr);
                receiptSaveQuotaError = isQuotaExceededError(saveErr);
                missingReceiptsCount += fetchedRecords.length;
              }
            }
          }
        } catch (rcptErr) {
          console.error('[GitHubRestoreReceipts]', rcptErr);
        }
      }

      const mutatedDuringRestore = state.dataRevision !== revBeforeRestore;
      await reloadMemoryState();
      resetTransientViewFilters();
      const nowIso = new Date().toISOString();
      setLastBackupAt(nowIso);
      state.githubPendingRemoteUpdate = null;
      githubSyncRuntime.promptedRemoteSha = null;
      githubSyncRuntime.autoSyncPausedByAuthError = false;
      updateGithubSyncState({
        lastSyncedAt: nowIso,
        lastSyncedSha: downloaded.sha || null,
        dirty: mutatedDuringRestore,
        lastError: '',
      });
      restoredSuccessfully = true;
      renderBottomNav();
      if (receiptSaveQuotaError) {
        showQuotaErrorToast();
      } else {
        const missingNote =
          missingReceiptsCount > 0
            ? `（※写真${missingReceiptsCount}枚は未取得・明細を開くと再取得できます）`
            : downloadedReceiptsCount > 0
              ? `（新規写真 ${downloadedReceiptsCount}枚を取得）`
              : '';
        showToast(
          `GitHub から復元しました（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件${tplMsg}）${missingNote}`,
          'success',
          missingReceiptsCount > 0 ? 5000 : 3200
        );
      }
      renderCurrentRoute('none');
    }
  } finally {
    githubSyncRuntime.inFlight = false;
    state.githubSyncBusy = false;
    state.githubSyncProgress = '';
    refreshGithubUiIfVisible();
  }

  if (restoredSuccessfully) {
    await purgeExpiredTrashIfNeeded();
    await processDueRecurringRules({ showNotification: true });
  }
}
