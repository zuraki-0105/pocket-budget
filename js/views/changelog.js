/**
 * バージョン履歴画面（メジャーバージョン別タブ表示・未読既読制御）
 */

import { renderUiIcon } from '../icons.js';
import { escapeHtml } from '../utils.js';
import { CHANGELOG_ENTRIES } from '../core/constants.js';
import { pageTransition } from '../core/page-transition.js';
import { applyWaitingAppUpdate, handleManualAppRefresh } from '../core/pwa.js';
import { navigateTo, renderBottomNav } from '../core/router.js';
import {
  dom,
  hasPendingAppUpdate,
  hasUnreadChangelog,
  markChangelogSeen,
  state,
} from '../core/state.js';

function getMajorVersionKey(versionStr) {
  const major = String(versionStr || '1').split('.')[0];
  return `v${major}`;
}

export function renderChangelogView() {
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
