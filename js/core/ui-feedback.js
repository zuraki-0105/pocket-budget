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

export function showAlertDialog(title, message) {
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

export function resolveDialog(value) {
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
  toastEl.style.transform = 'translate3d(0, 68px, 0)';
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
