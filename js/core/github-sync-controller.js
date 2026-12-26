/**
 * GitHub 非公開リポジトリ自動バックアップ・未取得チェック・復元フロー制御
 */

import {
  getAllCategories,
  getAllRecurringRules,
  getAllTemplates,
  getAllTransactions,
  isQuotaExceededError,
  restoreAllData,
  setOnDataMutated,
} from '../db.js';
import { buildBackupJson, setLastBackupAt, validateBackupJson } from '../export.js';
import {
  checkRemoteGithubBackup,
  downloadBackupFromGithub,
  getGithubSyncConfig,
  getGithubSyncState,
  testGithubConnection,
  updateGithubSyncState,
  uploadBackupToGithub,
} from '../github-sync.js';
import { formatDateTimeLabel } from '../utils.js';
import { navigateTo, renderBottomNav, renderCurrentRoute } from './router.js';
import { dom, reloadMemoryState, state } from './state.js';
import {
  showAlertDialog,
  showConfirmDialog,
  showQuotaErrorToast,
  showToast,
} from './ui-feedback.js';
import { renderBackupView } from '../views/backup.js';
import { renderSettingsView } from '../views/settings.js';

const GITHUB_AUTO_SYNC_DEBOUNCE_MS = 2500;

const GITHUB_REMOTE_CHECK_COOLDOWN_MS = 30000;

export const githubSyncRuntime = {
  timer: null,
  inFlight: false,
  pendingRerun: false,
  checkingRemote: false,
  lastRemoteCheckAt: 0,
  promptedRemoteSha: null,
  remotePromptOpen: false,
};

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
  const config = getGithubSyncConfig();
  if (!config || !config.autoSync) return;
  const syncState = getGithubSyncState();
  if (!syncState.dirty || !navigator.onLine) return;
  scheduleGithubAutoBackup({ immediate: true });
}

export function scheduleGithubAutoBackup({ immediate = false } = {}) {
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

export async function runGithubBackup({ manual = false, forceEmpty = false } = {}) {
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
