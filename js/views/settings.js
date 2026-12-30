/**
 * 設定画面（メニューハブ・表示設定・アプリURL共有・家計簿初期化フロー）
 */

import { resetAllData } from '../db.js';
import { clearLastBackupAt, getLastBackupAt } from '../export.js';
import {
  getGithubSyncConfig,
  getGithubSyncState,
  saveGithubSyncConfig,
  updateGithubSyncState,
} from '../github-sync.js';
import { renderCategoryIcon, renderTagIcon, renderUiIcon } from '../icons.js';
import {
  daysSinceIso,
  escapeHtml,
  formatByteSize,
  formatDateTimeLabel,
} from '../utils.js';
import {
  APP_VERSION,
  CONTINUOUS_KEEP_CATEGORY_KEY,
  MONTH_DEFAULT_VIEW_KEY,
  THEME_MODE_KEY,
} from '../core/constants.js';
import {
  bumpGithubSyncGeneration,
  cancelGithubAutoSyncTimer,
  githubSyncRuntime,
} from '../core/github-sync-controller.js';
import { handleManualAppRefresh } from '../core/pwa.js';
import { navigateTo, renderCurrentRoute } from '../core/router.js';
import {
  applyThemeMode,
  dom,
  getCustomTagConfig,
  getFixedCostTagConfig,
  getFlagTagConfig,
  getLocalDataByteSize,
  getLocalReceiptStats,
  hasPendingAppUpdate,
  hasUnreadChangelog,
  reloadMemoryState,
  resetTagSettings,
  resetTransientViewFilters,
  saveBoolPref,
  saveCustomFolderYears,
  saveStringPref,
  state,
} from '../core/state.js';
import {
  copyTextToClipboard,
  focusWithoutScroll,
  generateRandomAlphaCode,
  prepareCustomDialog,
  renderClearableInputHtml,
  resolveDialog,
  showCustomDialogOverlay,
  showToast,
} from '../core/ui-feedback.js';

let settingsUrlCopyTimer = null;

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

export function renderSettingsView() {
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
      backupSubText = state.githubSyncProgress
        ? `GitHub 同期中（${state.githubSyncProgress}）`
        : `GitHub へバックアップ中（${ghConfig.owner}/${ghConfig.repo}）`;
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
  const flagTagCfg = getFlagTagConfig();
  const fixedTagCfg = getFixedCostTagConfig();
  const customTagCfg = getCustomTagConfig();
  const tagCount = customTagCfg ? 3 : 2;
  const tagSubText = [flagTagCfg.name, fixedTagCfg.name, customTagCfg?.name]
    .filter(Boolean)
    .join('・');

  const trashedTxCount = state.trashedTransactions.length;
  const trashedCatCount = state.trashedCategories.length;
  const trashedTplCount = state.trashedTemplates.length;
  const trashedTotal = trashedTxCount + trashedCatCount + trashedTplCount;
  const trashSubText =
    trashedTotal > 0
      ? `明細 ${trashedTxCount}件・カテゴリ ${trashedCatCount}件・定型 ${trashedTplCount}件`
      : 'ゴミ箱は空です';
  const receiptStats = getLocalReceiptStats();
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
              <span class="settings-row__label">カテゴリ</span>
              <span class="settings-row__sub">追加・編集・アイコン・カラー・並び替え（全${state.categories.length}件）</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-tags-btn">
            <span class="settings-row__icon settings-row__icon--amber">${renderTagIcon(flagTagCfg.iconId, 'settings-row__svg', { filled: true })}</span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">タグ</span>
                <span class="badge-pill badge-pill--muted tabular-nums">${tagCount}件</span>
              </span>
              <span class="settings-row__sub">${escapeHtml(tagSubText)}</span>
            </span>
            <span class="row-chevron">${renderUiIcon('chevronRight', 'row-chevron__svg')}</span>
          </button>

          <button type="button" class="settings-row" id="open-recurring-btn">
            <span class="settings-row__icon settings-row__icon--teal">${renderTagIcon(fixedTagCfg.iconId, 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label-row">
                <span class="settings-row__label">固定費・定型</span>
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
              <span class="settings-row__sub tabular-nums" id="settings-backup-sub">${escapeHtml(backupSubText)}</span>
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

      <!-- 詳細設定 -->
      <section class="settings-section">
        <h2 class="settings-section__title">詳細設定</h2>
        <div class="card card--list">
          <div class="settings-row settings-row--static settings-row--stacked">
            <div class="settings-row__head">
              <span class="settings-row__icon settings-row__icon--blue">${renderUiIcon('calendar', 'settings-row__svg')}</span>
              <span class="settings-row__body">
                <span class="settings-row__label">今月画面の初期表示</span>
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

          <div class="settings-row settings-row--static settings-row--stacked">
            <div class="settings-row__head">
              <span class="settings-row__icon settings-row__icon--purple">${renderCategoryIcon('sun', 'settings-row__svg')}</span>
              <span class="settings-row__body">
                <span class="settings-row__label">外観テーマ</span>
              </span>
            </div>
            <div class="segmented segmented--full settings-row__segmented" role="tablist" aria-label="外観テーマ">
              <button
                type="button"
                role="tab"
                aria-selected="${state.themeMode === 'light'}"
                class="segmented__btn ${state.themeMode === 'light' ? 'is-active' : ''}"
                data-theme-mode="light"
              >ライト</button>
              <button
                type="button"
                role="tab"
                aria-selected="${state.themeMode === 'dark'}"
                class="segmented__btn ${state.themeMode === 'dark' ? 'is-active' : ''}"
                data-theme-mode="dark"
              >ダーク</button>
              <button
                type="button"
                role="tab"
                aria-selected="${state.themeMode === 'system'}"
                class="segmented__btn ${state.themeMode === 'system' ? 'is-active' : ''}"
                data-theme-mode="system"
              >端末に合わせる</button>
            </div>
          </div>

          <label class="settings-row settings-row--static settings-row--toggle" for="continuous-keep-cat-checkbox">
            <span class="settings-row__icon settings-row__icon--green">${renderUiIcon('continuous', 'settings-row__svg')}</span>
            <span class="settings-row__body">
              <span class="settings-row__label">連続入力でカテゴリを引き継ぐ</span>
            </span>
            <span class="ios-switch">
              <input
                type="checkbox"
                id="continuous-keep-cat-checkbox"
                class="ios-switch__input"
                ${state.continuousKeepCategory ? 'checked' : ''}
              >
              <span class="ios-switch__track" aria-hidden="true"></span>
            </span>
          </label>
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
              <span class="settings-row__sub">記録・写真・絞り込み・JSON/CSV/GitHubバックアップ</span>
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
            <span class="settings-meta-row__label">レシート写真</span>
            <span class="settings-meta-row__val tabular-nums">${receiptStats.count.toLocaleString('ja-JP')}枚${receiptStats.count > 0 ? `（${escapeHtml(formatByteSize(receiptStats.bytes))}）` : ''}</span>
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
          <button type="button" class="btn btn--danger-outline btn--full danger-card__btn" id="open-reset-btn" ${state.githubSyncBusy ? 'disabled' : ''}>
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
  document.getElementById('open-tags-btn').addEventListener('click', () => {
    navigateTo('#/settings/tags');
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
  dom.main.querySelectorAll('[data-theme-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-theme-mode');
      if (next === state.themeMode) return;
      state.themeMode = next;
      saveStringPref(THEME_MODE_KEY, next);
      applyThemeMode(next);
      dom.main.querySelectorAll('[data-theme-mode]').forEach((el) => {
        const active = el.getAttribute('data-theme-mode') === next;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', String(active));
      });
      const label = next === 'dark' ? 'ダーク' : next === 'system' ? '端末に合わせる' : 'ライト';
      showToast(`外観テーマを「${label}」に変更しました`, 'info', 2000);
    });
  });
  const keepCatToggle = document.getElementById('continuous-keep-cat-checkbox');
  if (keepCatToggle) {
    keepCatToggle.addEventListener('change', (e) => {
      state.continuousKeepCategory = e.target.checked;
      saveBoolPref(CONTINUOUS_KEEP_CATEGORY_KEY, state.continuousKeepCategory);
    });
  }
  document.getElementById('open-guide-btn').addEventListener('click', () => {
    navigateTo('#/settings/guide');
  });
  document.getElementById('open-changelog-btn').addEventListener('click', () => {
    navigateTo('#/settings/changelog');
  });

  const copyUrlBtn = document.getElementById('copy-app-url-btn');
  if (copyUrlBtn && appUrl) {
    copyUrlBtn.addEventListener('click', async () => {
      const ok = await copyTextToClipboard(appUrl);
      const pill = document.getElementById('copy-app-url-pill');
      const label = document.getElementById('copy-app-url-label');
      if (ok) {
        if (pill && label) {
          pill.classList.add('is-copied');
          pill.innerHTML = `${renderUiIcon('check', 'settings-url-pill__svg')}<span id="copy-app-url-label">コピー済</span>`;
          if (settingsUrlCopyTimer) clearTimeout(settingsUrlCopyTimer);
          settingsUrlCopyTimer = window.setTimeout(() => {
            settingsUrlCopyTimer = null;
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
    if (githubSyncRuntime.inFlight) {
      showToast('GitHub と同期中のため、完了後に実行してください', 'info', 2500);
      return;
    }
    openResetFlowDialog();
  });
}

/**
 * 家計簿初期化フロー（GitHubリポジトリ削除風）
 * 赤文字による3回の確認 → 最後にランダムなアルファベット列（コピー可能）の入力で初期化実行
 */
function openResetFlowDialog() {
  let step = 1;
  const confirmCode = generateRandomAlphaCode(10);
  const txCount = state.transactions.length;
  let copyTimer = null;

  const closeFlow = () => {
    if (copyTimer) clearTimeout(copyTimer);
    resolveDialog(false);
  };

  prepareCustomDialog({
    onClose: () => {
      if (copyTimer) clearTimeout(copyTimer);
    },
    danger: true,
  });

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
      requestAnimationFrame(() => focusWithoutScroll(document.getElementById('reset-cancel-btn')));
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
      requestAnimationFrame(() => focusWithoutScroll(document.getElementById('reset-cancel-btn')));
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
      requestAnimationFrame(() => focusWithoutScroll(document.getElementById('reset-cancel-btn')));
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
      if (githubSyncRuntime.inFlight) {
        showToast('GitHub と同期中のため、完了後に再試行してください', 'info', 2500);
        return;
      }
      execBtn.disabled = true;
      execBtn.textContent = '初期化中...';
      try {
        bumpGithubSyncGeneration();
        cancelGithubAutoSyncTimer();
        await resetAllData();
        resetTagSettings();
        clearLastBackupAt();
        // 初期化後の空データで GitHub 上のバックアップが自動上書きされないよう自動同期を一時 OFF にする
        const existingGh = getGithubSyncConfig();
        if (existingGh && existingGh.autoSync) {
          saveGithubSyncConfig({ ...existingGh, autoSync: false });
        }
        state.githubPendingRemoteUpdate = null;
        githubSyncRuntime.promptedRemoteSha = null;
        githubSyncRuntime.autoSyncPausedByAuthError = false;
        updateGithubSyncState({
          lastSyncedAt: null,
          lastSyncedSha: null,
          dirty: false,
          lastError: '',
        });
        await reloadMemoryState();
        state.extraFolderYears.clear();
        saveCustomFolderYears(state.extraFolderYears);
        state.csvExportRange = 'all';
        resetTransientViewFilters();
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
  showCustomDialogOverlay();
}
