/**
 * バックアップ・出力画面（JSON/CSV・GitHub連携UI・JSON復元処理）
 */

import { isQuotaExceededError, restoreAllData } from '../db.js';
import {
  downloadBackupJson,
  downloadCsv,
  getLastBackupAt,
  validateBackupJson,
} from '../export.js';
import {
  clearGithubSyncConfig,
  getGithubSyncConfig,
  getGithubSyncState,
  parseRepoInput,
  saveGithubSyncConfig,
  testGithubConnection,
  updateGithubSyncState,
  validateRepoFilePath,
} from '../github-sync.js';
import { renderUiIcon } from '../icons.js';
import {
  daysSinceIso,
  escapeHtml,
  formatByteSize,
  formatDateTimeLabel,
} from '../utils.js';
import {
  bumpGithubSyncGeneration,
  cancelGithubAutoSyncTimer,
  flushPendingGithubBackupIfNeeded,
  githubSyncRuntime,
  handleGithubRestore,
  runGithubBackup,
  scheduleGithubAutoBackup,
} from '../core/github-sync-controller.js';
import { processDueRecurringRules } from '../core/recurring-engine.js';
import { navigateTo, renderBottomNav, renderCurrentRoute } from '../core/router.js';
import {
  dom,
  getAvailableFiscalYears,
  getLocalDataByteSize,
  getLocalReceiptStats,
  reloadMemoryState,
  resetTransientViewFilters,
  saveTagSettings,
  state,
} from '../core/state.js';
import {
  renderClearableInputHtml,
  showAlertDialog,
  showConfirmDialog,
  showQuotaErrorToast,
  showToast,
} from '../core/ui-feedback.js';
import { purgeExpiredTrashIfNeeded } from './trash.js';

const MAX_JSON_IMPORT_BYTES = 20 * 1024 * 1024;

export function renderBackupView() {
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

  let ghStatusBadgeHtml = '<span class="badge-pill badge-pill--muted" id="gh-sync-status-badge">未設定</span>';
  if (ghConfig) {
    if (state.githubSyncBusy) {
      ghStatusBadgeHtml = `<span class="badge-pill tabular-nums" id="gh-sync-status-badge">${escapeHtml(state.githubSyncProgress || '同期中...')}</span>`;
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
          非公開リポジトリ上の同じ JSON ファイルへ毎回自動で上書き保存します。レシート写真は同リポジトリ内の <code>receipts/</code> フォルダへ差分同期されます。設定情報とトークンはこの端末内だけに保存され、バックアップデータには含まれません。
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
            <span id="gh-backup-now-label" class="tabular-nums">${escapeHtml(state.githubSyncBusy ? state.githubSyncProgress || '同期中...' : '今すぐ GitHub にバックアップ')}</span>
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
  const receiptStats = getLocalReceiptStats();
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
            <button type="button" class="btn btn--secondary btn--full" id="import-json-btn" ${state.githubSyncBusy ? 'disabled' : ''}>
              ${renderUiIcon('upload', 'btn__svg')}
              <span>JSONファイルから復元</span>
            </button>
            <input type="file" id="import-json-input" accept=".json,application/json" hidden>
          </div>
          <p class="settings-help">
            カテゴリ・全期間の明細・定型明細・固定費ルール・ゴミ箱を1つのJSONファイルに保存します。復元時は現在のデータをすべて上書きします。※レシート写真本体は容量節約のため手動JSONには含まれません（GitHub自動バックアップ時は別ファイルとして同期されます）。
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
            <span class="settings-meta-row__label">レシート写真</span>
            <span class="settings-meta-row__val tabular-nums">${receiptStats.count.toLocaleString('ja-JP')}枚${receiptStats.count > 0 ? `（${escapeHtml(formatByteSize(receiptStats.bytes))}）` : ''}</span>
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

    const tokenToggleBtn = document.getElementById('gh-token-toggle-btn');
    tokenToggleBtn.addEventListener('click', () => {
      state.githubTokenVisible = !state.githubTokenVisible;
      tokenInput.type = state.githubTokenVisible ? 'text' : 'password';
      tokenToggleBtn.setAttribute(
        'aria-label',
        state.githubTokenVisible ? 'トークンを隠す' : 'トークンを表示'
      );
      tokenToggleBtn.innerHTML = renderUiIcon(
        state.githubTokenVisible ? 'eyeOff' : 'eye',
        'password-toggle-btn__svg'
      );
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
      const branch = branchInput.value.trim();
      const candidate = {
        owner: parsedRepo.owner,
        repo: parsedRepo.repo,
        branch,
        path: pathVal.path,
        token,
        autoSync: autoSyncCheckbox.checked,
      };

      const prevConfig = getGithubSyncConfig();
      saveBtn.disabled = true;
      saveLabel.textContent = '接続を確認中...';
      state.githubSyncBusy = true;
      try {
        const check = await testGithubConnection(candidate);
        const saved = saveGithubSyncConfig({
          ...candidate,
          branch: check.branch,
        });
        const targetChanged =
          !prevConfig ||
          prevConfig.owner !== saved.owner ||
          prevConfig.repo !== saved.repo ||
          prevConfig.branch !== saved.branch ||
          prevConfig.path !== saved.path;
        const prevSha = targetChanged ? null : getGithubSyncState().lastSyncedSha;
        const hasExistingRemoteDiff = Boolean(
          check.fileExists && check.fileSha && check.fileSha !== prevSha
        );
        githubSyncRuntime.autoSyncPausedByAuthError = false;
        updateGithubSyncState({
          lastError: '',
          ...(targetChanged
            ? { dirty: false, lastSyncedSha: null, lastSyncedAt: null }
            : {}),
        });
        state.githubEditingConfig = false;
        state.githubTokenVisible = false;
        state.githubFormDraft = null;
        state.githubSyncBusy = false;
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

        const hasLocalData =
          state.transactions.length > 0 ||
          state.templates.length > 0 ||
          state.recurringRules.length > 0 ||
          state.categories.length > 2;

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
          if (saved.autoSync && getGithubSyncState().dirty) {
            flushPendingGithubBackupIfNeeded();
          }
        } else if (saved.autoSync && hasLocalData) {
          showToast('GitHub に接続しました。初回バックアップを保存します', 'success', 2600);
          runGithubBackup({ manual: false });
        } else {
          showToast('GitHub 連携を設定しました', 'success');
        }
      } catch (err) {
        state.githubSyncBusy = false;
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
        state.allRecurringRules,
        state.receiptMetas,
        state.tagSettings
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
    if (githubSyncRuntime.inFlight) {
      showToast('GitHub と同期中のため、完了後に実行してください', 'info', 2500);
      return;
    }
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

async function handleJsonImportFile(file) {
  if (typeof file.size === 'number' && file.size > MAX_JSON_IMPORT_BYTES) {
    await showAlertDialog(
      '読み込みエラー',
      `ファイルサイズが大きすぎます（上限 ${formatByteSize(MAX_JSON_IMPORT_BYTES)}）。正しい家計簿バックアップファイルか確認してください。`
    );
    return;
  }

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
  if (githubSyncRuntime.inFlight) {
    showToast('GitHub と同期中のため、完了後に再試行してください', 'info', 2500);
    return;
  }

  try {
    bumpGithubSyncGeneration();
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
    await reloadMemoryState();
    resetTransientViewFilters();
    if (!state.githubPendingRemoteUpdate) {
      scheduleGithubAutoBackup();
    } else {
      updateGithubSyncState({ dirty: true });
    }
    showToast(
      `復元しました（カテゴリ ${result.categories.length} 件、記録 ${result.transactions.length} 件${tplMsg}）`,
      'success'
    );
    renderCurrentRoute('none');
    await purgeExpiredTrashIfNeeded();
    await processDueRecurringRules({ showNotification: true });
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
