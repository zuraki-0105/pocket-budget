/**
 * ダイアログ・トースト通知・入力クリアボタン・クリップボード等の共通UIフィードバック
 */

import { renderUiIcon } from '../icons.js';
import { escapeHtml } from '../utils.js';
import { prefersReducedMotion } from './page-transition.js';
import { dom, state } from './state.js';

export function renderClearableInputHtml(inputId, inputHtml, hasValue) {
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

export function syncInputClearButton(inputEl) {
  if (!inputEl || !inputEl.id) return;
  const escapedId =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(inputEl.id)
      : inputEl.id.replace(/["\\]/g, '\\$&');
  const btn = document.querySelector(`[data-clear-input="${escapedId}"]`);
  if (!btn) return;
  btn.hidden = Boolean(inputEl.disabled || inputEl.readOnly || !inputEl.value);
}

export function focusWithoutScroll(el) {
  if (!el || typeof el.focus !== 'function') return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}

export function setupInputClearButtons() {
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

export function showQuotaErrorToast() {
  showToast(
    '端末の保存容量が不足しています。設定からJSONバックアップを保存し空き容量を確保してください。',
    'error',
    5500
  );
}

let dialogPreviousFocus = null;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
    return el.offsetParent !== null || el === document.activeElement;
  });
}

export function trapFocusInContainer(container, event) {
  if (!container || event.key !== 'Tab') return;
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !container.contains(active)) {
      event.preventDefault();
      focusWithoutScroll(last);
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault();
    focusWithoutScroll(first);
  }
}

export function syncModalInertState() {
  const dialogOpen = Boolean(
    dom.dialogOverlay && !dom.dialogOverlay.hidden && state.dialogResolve
  );
  const receiptOpen = Boolean(dom.receiptOverlay && !dom.receiptOverlay.hidden);
  const sheetOpen = Boolean(
    dom.sheetOverlay && !dom.sheetOverlay.hidden && state.sheet
  );
  document.body.classList.toggle(
    'is-modal-open',
    dialogOpen || receiptOpen || sheetOpen
  );
  const bgTargets = [dom.updateBanner, dom.header, dom.main, dom.fab, dom.bottomNav];
  for (const el of bgTargets) {
    if (!el) continue;
    if (dialogOpen || receiptOpen || sheetOpen) {
      el.setAttribute('inert', '');
    } else {
      el.removeAttribute('inert');
    }
  }
  if (dom.sheetOverlay) {
    if (dialogOpen || receiptOpen) {
      dom.sheetOverlay.setAttribute('inert', '');
    } else {
      dom.sheetOverlay.removeAttribute('inert');
    }
  }
  if (dom.receiptOverlay) {
    if (dialogOpen) {
      dom.receiptOverlay.setAttribute('inert', '');
    } else {
      dom.receiptOverlay.removeAttribute('inert');
    }
  }
  if (dialogOpen || receiptOpen || !sheetOpen) {
    window.dispatchEvent(new CustomEvent('kakeibo:close-amount-keypad'));
  }
}

function captureDialogPreviousFocus() {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    (!dom.dialogPanel || !dom.dialogPanel.contains(active))
  ) {
    dialogPreviousFocus = active;
  }
}

/**
 * カスタムダイアログ（年度追加・初期化フロー等）の共通初期化と表示
 * inert 制御・フォーカス退避・クラス初期化を標準ダイアログと統一する
 */
export function prepareCustomDialog({ onClose = () => {}, danger = false } = {}) {
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }
  if (state.dialogResolve) {
    const prevResolver = state.dialogResolve;
    state.dialogResolve = null;
    prevResolver(false);
  }
  captureDialogPreviousFocus();
  state.dialogResolve = onClose;
  dom.dialogPanel.classList.toggle('dialog-panel--danger', Boolean(danger));
  dom.dialogMessage.classList.toggle('dialog-message--danger', Boolean(danger));
  dom.dialogActions.classList.remove('dialog-actions--stack');
}

export function showCustomDialogOverlay() {
  dom.dialogOverlay.hidden = false;
  syncModalInertState();
  requestAnimationFrame(() => {
    dom.dialogOverlay.classList.add('is-open');
  });
}

export function showConfirmDialog({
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
    if (state.dialogResolve) {
      const prevResolver = state.dialogResolve;
      state.dialogResolve = null;
      prevResolver(false);
    }
    captureDialogPreviousFocus();
    state.dialogResolve = resolve;
    dom.dialogPanel.classList.remove('dialog-panel--danger');
    dom.dialogMessage.classList.remove('dialog-message--danger');
    dom.dialogActions.classList.remove('dialog-actions--stack');
    dom.dialogExtra.hidden = true;
    dom.dialogExtra.innerHTML = '';

    dom.dialogTitle.textContent = title;
    dom.dialogMessage.textContent = message;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--secondary" id="dialog-cancel-btn">${escapeHtml(cancelLabel)}</button>
      <button type="button" class="btn ${destructive ? 'btn--danger' : 'btn--primary'}" id="dialog-confirm-btn">${escapeHtml(confirmLabel)}</button>
    `;

    dom.dialogOverlay.hidden = false;
    syncModalInertState();
    requestAnimationFrame(() => {
      dom.dialogOverlay.classList.add('is-open');
      const primaryTarget = document.getElementById(
        destructive ? 'dialog-cancel-btn' : 'dialog-confirm-btn'
      );
      focusWithoutScroll(primaryTarget);
    });

    document.getElementById('dialog-cancel-btn').addEventListener('click', () => {
      resolveDialog(false);
    });
    document.getElementById('dialog-confirm-btn').addEventListener('click', () => {
      resolveDialog(true);
    });
  });
}

/**
 * 複数の明示的な選択肢から選んでもらう確認ダイアログ（Escape 時は null を返す）
 * @param {{ title: string, message: string, choices: Array<{ value: string, label: string, variant?: 'primary'|'secondary'|'danger' }>, cancelLabel?: string }} options
 */
export function showChoiceDialog({
  title,
  message,
  choices = [],
  cancelLabel = 'キャンセル',
}) {
  return new Promise((resolve) => {
    if (state.dialogCloseTimer) {
      clearTimeout(state.dialogCloseTimer);
      state.dialogCloseTimer = null;
    }
    if (state.dialogResolve) {
      const prevResolver = state.dialogResolve;
      state.dialogResolve = null;
      prevResolver(null);
    }
    captureDialogPreviousFocus();
    state.dialogResolve = resolve;
    dom.dialogPanel.classList.remove('dialog-panel--danger');
    dom.dialogMessage.classList.remove('dialog-message--danger');
    dom.dialogActions.classList.add('dialog-actions--stack');
    dom.dialogExtra.hidden = true;
    dom.dialogExtra.innerHTML = '';

    dom.dialogTitle.textContent = title;
    dom.dialogMessage.textContent = message;
    dom.dialogActions.innerHTML = `
      ${choices
        .map((c, idx) => {
          const cls =
            c.variant === 'danger'
              ? 'btn--danger'
              : c.variant === 'secondary'
                ? 'btn--secondary'
                : 'btn--primary';
          return `<button type="button" class="btn ${cls} btn--full" data-dialog-choice="${idx}">${escapeHtml(c.label)}</button>`;
        })
        .join('')}
      <button type="button" class="btn btn--secondary btn--full" id="dialog-choice-cancel-btn">${escapeHtml(cancelLabel)}</button>
    `;

    dom.dialogOverlay.hidden = false;
    syncModalInertState();
    requestAnimationFrame(() => {
      dom.dialogOverlay.classList.add('is-open');
      const firstBtn = dom.dialogActions.querySelector('button');
      focusWithoutScroll(firstBtn);
    });

    dom.dialogActions.querySelectorAll('[data-dialog-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-dialog-choice'));
        resolveDialog(choices[idx] ? choices[idx].value : null);
      });
    });
    document.getElementById('dialog-choice-cancel-btn').addEventListener('click', () => {
      resolveDialog(null);
    });
  });
}

export function showAlertDialog(title, message) {
  return new Promise((resolve) => {
    if (state.dialogCloseTimer) {
      clearTimeout(state.dialogCloseTimer);
      state.dialogCloseTimer = null;
    }
    if (state.dialogResolve) {
      const prevResolver = state.dialogResolve;
      state.dialogResolve = null;
      prevResolver(false);
    }
    captureDialogPreviousFocus();
    state.dialogResolve = resolve;
    dom.dialogPanel.classList.remove('dialog-panel--danger');
    dom.dialogMessage.classList.remove('dialog-message--danger');
    dom.dialogActions.classList.remove('dialog-actions--stack');
    dom.dialogExtra.hidden = true;
    dom.dialogExtra.innerHTML = '';

    dom.dialogTitle.textContent = title;
    dom.dialogMessage.textContent = message;
    dom.dialogActions.innerHTML = `
      <button type="button" class="btn btn--primary btn--full" id="dialog-ok-btn">閉じる</button>
    `;
    dom.dialogOverlay.hidden = false;
    syncModalInertState();
    requestAnimationFrame(() => {
      dom.dialogOverlay.classList.add('is-open');
      focusWithoutScroll(document.getElementById('dialog-ok-btn'));
    });
    document.getElementById('dialog-ok-btn').addEventListener('click', () => {
      resolveDialog(true);
    });
  });
}

export function resolveDialog(value) {
  if (state.dialogCloseTimer) {
    clearTimeout(state.dialogCloseTimer);
    state.dialogCloseTimer = null;
  }
  const resolver = state.dialogResolve;
  const prevFocus = dialogPreviousFocus;
  state.dialogResolve = null;
  dialogPreviousFocus = null;
  dom.dialogOverlay.classList.remove('is-open');
  syncModalInertState();
  const finishClose = () => {
    state.dialogCloseTimer = null;
    if (!dom.dialogOverlay.classList.contains('is-open') && !state.dialogResolve) {
      dom.dialogOverlay.hidden = true;
      dom.dialogPanel.classList.remove('dialog-panel--danger');
      dom.dialogMessage.classList.remove('dialog-message--danger');
      dom.dialogActions.classList.remove('dialog-actions--stack');
      dom.dialogExtra.hidden = true;
      dom.dialogExtra.innerHTML = '';
      syncModalInertState();
      if (prevFocus && prevFocus.isConnected && !prevFocus.closest('[inert]')) {
        focusWithoutScroll(prevFocus);
      }
    }
  };
  if (prefersReducedMotion()) {
    finishClose();
  } else {
    state.dialogCloseTimer = window.setTimeout(finishClose, 180);
  }
  if (resolver) resolver(value);
}

/**
 * 視認しやすいランダムなアルファベット列を生成（紛らわしい I, l, O を除外）
 */
export function generateRandomAlphaCode(length = 10) {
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

export async function copyTextToClipboard(text) {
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
  toastEl.style.transform = 'translate3d(0, -68px, 0)';
  toastEl.style.opacity = '0';
  window.setTimeout(() => {
    if (toastEl.isConnected) {
      dom.toastRegion.innerHTML = '';
    }
  }, 170);
}

export function showToast(message, variant = 'info', durationMs = 3000, action = null) {
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }

  const hasAction = Boolean(action && action.label && typeof action.onClick === 'function');
  const toastRole = variant === 'error' ? 'alert' : 'status';
  dom.toastRegion.setAttribute('aria-live', variant === 'error' ? 'assertive' : 'polite');
  dom.toastRegion.innerHTML = `
    <div class="toast toast--${variant} ${hasAction ? 'toast--with-action' : ''}" role="${toastRole}">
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
        if (dy >= 0 || Math.abs(dy) <= Math.abs(dx) * 1.1) {
          tracking = false;
          return;
        }
        dragging = true;
        toastEl.classList.add('is-dragging');
      }
      if (ev && ev.cancelable) ev.preventDefault();
      currentDy = Math.min(0, dy);
      toastEl.style.transform = `translate3d(0, ${currentDy}px, 0)`;
      toastEl.style.opacity = String(Math.max(0.2, 1 + currentDy / 90));
    };

    const finish = (cancelled) => {
      if (!tracking) return;
      const wasDragging = dragging;
      tracking = false;
      dragging = false;
      if (!wasDragging) return;

      suppressActionClickUntil = performance.now() + 350;
      const elapsed = Math.max(1, performance.now() - startTime);
      const upDist = -currentDy;
      const velocity = upDist / elapsed;
      if (!cancelled && (upDist >= 24 || (upDist >= 10 && velocity >= 0.25))) {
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
