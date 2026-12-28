/**
 * レシート写真の四隅手動調整モーダル（拡大ルーペ付き）＆全画面拡大ビューア
 */

import { renderUiIcon } from '../icons.js';
import {
  DEFAULT_RECEIPT_CORNERS,
  FULL_RECEIPT_CORNERS,
  cloneCorners,
  detectReceiptCorners,
  encodeReceiptCanvasToBlob,
  ensureCornersClockwise,
  loadReceiptImageCanvas,
  rotateCanvas90CW,
  warpReceiptCanvas,
} from '../receipt-scanner.js';
import { escapeHtml, formatByteSize } from '../utils.js';
import { RECEIPT_FILTER_MODE_KEY } from '../core/constants.js';
import { prefersReducedMotion } from '../core/page-transition.js';
import { dom, saveStringPref, state } from '../core/state.js';
import {
  focusWithoutScroll,
  showConfirmDialog,
  showToast,
  syncModalInertState,
} from '../core/ui-feedback.js';

const LOUPE_SIZE = 112;
const LOUPE_ZOOM = 2.6;
const HANDLE_HIT_RADIUS = 38;
const EDGE_HIT_RADIUS = 28;

function releaseCanvas(canvas) {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // 無視
  }
}

function rotateCorners90CW(pts) {
  const ordered = ensureCornersClockwise(pts);
  const rotated = ordered.map((p) => ({
    x: Math.max(0, Math.min(1, 1 - p.y)),
    y: Math.max(0, Math.min(1, p.x)),
  }));
  // 90°時計回り回転後は元の BL(3) が新しい TL(0) に対応する
  return [rotated[3], rotated[0], rotated[1], rotated[2]];
}

let activeModalSession = null;

function finalizeActiveModal(resultValue = null) {
  if (!activeModalSession) return;
  const session = activeModalSession;
  activeModalSession = null;

  if (typeof session.cleanup === 'function') {
    try {
      session.cleanup();
    } catch {
      // 後片付け失敗は無視
    }
  }

  dom.receiptOverlay.classList.remove('is-open');
  dom.receiptOverlay.hidden = true;
  dom.receiptModal.innerHTML = '';
  syncModalInertState();

  const prevFocus = session.previousFocus;
  if (prevFocus && prevFocus.isConnected && !prevFocus.closest('[inert]')) {
    focusWithoutScroll(prevFocus);
  }

  if (typeof session.resolve === 'function') {
    session.resolve(resultValue);
  }
}

export function isReceiptModalOpen() {
  return Boolean(dom.receiptOverlay && !dom.receiptOverlay.hidden);
}

export function closeReceiptModal() {
  if (!activeModalSession) return;
  finalizeActiveModal(activeModalSession.cancelValue ?? null);
}

function capturePreviousFocus() {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    (!dom.receiptOverlay || !dom.receiptOverlay.contains(active))
  ) {
    return active;
  }
  return null;
}

function isValidConvexQuad(corners) {
  if (!Array.isArray(corners) || corners.length !== 4) return false;
  const ccw = (a, b, c) => (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
  const segIntersect = (a, b, c, d) =>
    ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
  if (
    segIntersect(corners[0], corners[1], corners[2], corners[3]) ||
    segIntersect(corners[1], corners[2], corners[3], corners[0])
  ) {
    return false;
  }

  let sign = 0;
  let twiceArea = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const c = corners[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) <= 1e-5) return false;
    const curSign = cross > 0 ? 1 : -1;
    if (sign === 0) {
      sign = curSign;
    } else if (curSign !== sign) {
      return false;
    }
    twiceArea += a.x * b.y - b.x * a.y;
  }
  const area = Math.abs(twiceArea) * 0.5;
  return area > 0.002;
}

/**
 * 選択画像から四隅自動認識→手動微調整→台形補正プレビュー確認を行い、圧縮済み Blob 情報を返す
 * キャンセル時は null を返す
 * @param {File | Blob} file
 * @param {{ batchIndex?: number, batchTotal?: number }} [options]
 * @returns {Promise<{ blob: Blob, mimeType: string, ext: string, width: number, height: number, size: number, filterMode: string } | null>}
 */
export function openReceiptCropModal(file, { batchIndex = 0, batchTotal = 0 } = {}) {
  if (activeModalSession) {
    finalizeActiveModal(activeModalSession.cancelValue ?? null);
  }

  const isBatch = batchTotal > 1 && batchIndex >= 1;
  const batchSuffix = isBatch ? ` (${batchIndex}/${batchTotal})` : '';

  return new Promise((resolve) => {
    const previousFocus = capturePreviousFocus();
    let workingCanvas = null;
    let corners = cloneCorners(DEFAULT_RECEIPT_CORNERS);
    let autoDetected = false;
    let step = 'loading'; // 'loading' | 'crop' | 'preview'
    let filterMode = state.receiptFilterMode || 'enhanced';
    let warpedCanvas = null;
    let encodedResult = null;
    let encodeSeq = 0;
    let activeHandleIndex = -1;
    let activeEdgeIndex = -1;
    let activePointerId = null;
    let dragOffset = { x: 0, y: 0 };
    let edgeDragStart = null;
    let drawRect = { x: 0, y: 0, width: 1, height: 1 };
    let baseHintText = '';
    let disposed = false;

    const onWindowResize = () => {
      if (step === 'crop') {
        renderCropCanvas();
      }
    };

    const releaseDomCanvases = () => {
      releaseCanvas(document.getElementById('receipt-crop-canvas'));
      releaseCanvas(document.getElementById('receipt-crop-loupe'));
      releaseCanvas(document.getElementById('receipt-preview-canvas'));
    };

    const cleanup = () => {
      disposed = true;
      window.removeEventListener('resize', onWindowResize);
      releaseCanvas(workingCanvas);
      releaseCanvas(warpedCanvas);
      releaseDomCanvases();
      workingCanvas = null;
      warpedCanvas = null;
      encodedResult = null;
    };

    activeModalSession = {
      resolve,
      cleanup,
      previousFocus,
      cancelValue: isBatch ? { action: 'stop' } : null,
    };

    dom.receiptOverlay.hidden = false;
    syncModalInertState();
    requestAnimationFrame(() => {
      if (!disposed) {
        dom.receiptOverlay.classList.add('is-open');
      }
    });

    const renderLoadingState = (message = '画像を読み込んで四隅を認識しています...') => {
      dom.receiptModal.innerHTML = `
        <div class="receipt-crop">
          <div class="receipt-crop__header">
            <button type="button" class="receipt-crop__nav-btn" id="receipt-crop-cancel-btn">${isBatch ? 'スキップ' : 'キャンセル'}</button>
            <div class="receipt-crop__title-group">
              <h2 id="receipt-modal-title" class="receipt-crop__title">${escapeHtml(`読み込み中${batchSuffix}`)}</h2>
            </div>
            ${
              isBatch
                ? '<button type="button" class="receipt-crop__nav-btn receipt-crop__nav-btn--end" id="receipt-batch-stop-btn">終了</button>'
                : '<span class="receipt-crop__nav-spacer" aria-hidden="true"></span>'
            }
          </div>
          <div class="receipt-crop__loading">
            <div class="receipt-crop__spinner" aria-hidden="true"></div>
            <p class="receipt-crop__loading-text">${escapeHtml(message)}</p>
          </div>
        </div>
      `;
      document
        .getElementById('receipt-crop-cancel-btn')
        ?.addEventListener('click', () =>
          finalizeActiveModal(isBatch ? { action: 'skip' } : null)
        );
      document
        .getElementById('receipt-batch-stop-btn')
        ?.addEventListener('click', () => finalizeActiveModal({ action: 'stop' }));
    };

    const hideLoupe = () => {
      const loupeCanvas = document.getElementById('receipt-crop-loupe');
      if (loupeCanvas) loupeCanvas.hidden = true;
    };

    const resetDragState = () => {
      activePointerId = null;
      activeHandleIndex = -1;
      activeEdgeIndex = -1;
      edgeDragStart = null;
      hideLoupe();
    };

    const renderCropStep = () => {
      step = 'crop';
      resetDragState();
      releaseDomCanvases();
      baseHintText = autoDetected
        ? '四隅や辺の丸をドラッグして微調整できます'
        : '四隅や辺の丸をドラッグして枠を合わせてください';

      dom.receiptModal.innerHTML = `
        <div class="receipt-crop">
          <div class="receipt-crop__header">
            <button type="button" class="receipt-crop__nav-btn" id="receipt-crop-cancel-btn">${isBatch ? 'スキップ' : 'キャンセル'}</button>
            <div class="receipt-crop__title-group">
              <h2 id="receipt-modal-title" class="receipt-crop__title">${escapeHtml(`範囲を調整${batchSuffix}`)}</h2>
            </div>
            <button type="button" class="receipt-crop__nav-btn receipt-crop__nav-btn--primary" id="receipt-crop-next-btn">次へ</button>
          </div>
          <div class="receipt-crop__hint-bar">
            <p class="receipt-crop__hint" id="receipt-crop-hint">${escapeHtml(baseHintText)}</p>
            ${
              isBatch
                ? '<button type="button" class="receipt-crop__stop-link" id="receipt-batch-stop-btn">取り込み終了</button>'
                : ''
            }
          </div>
          <div class="receipt-crop__stage" id="receipt-crop-stage">
            <canvas id="receipt-crop-canvas" class="receipt-crop__canvas"></canvas>
            <canvas id="receipt-crop-loupe" class="receipt-crop__loupe" width="${LOUPE_SIZE}" height="${LOUPE_SIZE}" hidden aria-hidden="true"></canvas>
          </div>
          <div class="receipt-crop__toolbar">
            <button type="button" class="receipt-crop__tool-btn" id="receipt-tool-rotate">
              ${renderUiIcon('rotateCw', 'receipt-crop__tool-icon')}
              <span>90°回転</span>
            </button>
            <button type="button" class="receipt-crop__tool-btn" id="receipt-tool-auto">
              ${renderUiIcon('scan', 'receipt-crop__tool-icon')}
              <span>自動認識</span>
            </button>
            <button type="button" class="receipt-crop__tool-btn" id="receipt-tool-full">
              ${renderUiIcon('maximize', 'receipt-crop__tool-icon')}
              <span>全体</span>
            </button>
          </div>
        </div>
      `;

      const cancelBtn = document.getElementById('receipt-crop-cancel-btn');
      const nextBtn = document.getElementById('receipt-crop-next-btn');
      const stopBtn = document.getElementById('receipt-batch-stop-btn');
      const rotateBtn = document.getElementById('receipt-tool-rotate');
      const autoBtn = document.getElementById('receipt-tool-auto');
      const fullBtn = document.getElementById('receipt-tool-full');
      const canvas = document.getElementById('receipt-crop-canvas');

      cancelBtn?.addEventListener('click', () =>
        finalizeActiveModal(isBatch ? { action: 'skip' } : null)
      );
      stopBtn?.addEventListener('click', () => finalizeActiveModal({ action: 'stop' }));
      nextBtn?.addEventListener('click', () => {
        if (!isValidConvexQuad(corners)) return;
        corners = ensureCornersClockwise(corners);
        renderPreviewStep();
      });

      rotateBtn?.addEventListener('click', () => {
        if (!workingCanvas) return;
        resetDragState();
        const prevCanvas = workingCanvas;
        workingCanvas = rotateCanvas90CW(prevCanvas);
        releaseCanvas(prevCanvas);
        corners = rotateCorners90CW(corners);
        baseHintText = '90°回転しました（枠の位置を維持しています）';
        renderCropCanvas();
      });

      autoBtn?.addEventListener('click', () => {
        if (!workingCanvas) return;
        resetDragState();
        const res = detectReceiptCorners(workingCanvas);
        corners = cloneCorners(res.corners);
        autoDetected = res.detected;
        baseHintText = autoDetected
          ? '四隅を自動認識しました'
          : '自動認識できなかったため初期枠を設定しました';
        renderCropCanvas();
      });

      fullBtn?.addEventListener('click', () => {
        resetDragState();
        corners = cloneCorners(FULL_RECEIPT_CORNERS);
        autoDetected = false;
        baseHintText = '写真全体を選択しています';
        renderCropCanvas();
      });

      bindCropCanvasPointerEvents(canvas);
      requestAnimationFrame(() => {
        if (!disposed && step === 'crop') {
          renderCropCanvas();
          focusWithoutScroll(nextBtn);
        }
      });
    };

    const getCanvasPointFromEvent = (canvas, ev) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ev.clientX - rect.left,
        y: ev.clientY - rect.top,
      };
    };

    const cornerToCanvasPos = (pt) => ({
      x: drawRect.x + pt.x * drawRect.width,
      y: drawRect.y + pt.y * drawRect.height,
    });

    const canvasPosToCorner = (cx, cy) => ({
      x: Math.max(0, Math.min(1, (cx - drawRect.x) / Math.max(1, drawRect.width))),
      y: Math.max(0, Math.min(1, (cy - drawRect.y) / Math.max(1, drawRect.height))),
    });

    const drawLoupe = (cornerPt, stageWidth) => {
      const loupeCanvas = document.getElementById('receipt-crop-loupe');
      if (!loupeCanvas || !workingCanvas) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelSize = Math.round(LOUPE_SIZE * dpr);
      if (loupeCanvas.width !== pixelSize || loupeCanvas.height !== pixelSize) {
        loupeCanvas.width = pixelSize;
        loupeCanvas.height = pixelSize;
      }

      const handleScreenX = drawRect.x + cornerPt.x * drawRect.width;
      const placeRight = handleScreenX < stageWidth * 0.5;
      loupeCanvas.classList.toggle('is-right', placeRight);
      loupeCanvas.classList.toggle('is-left', !placeRight);
      loupeCanvas.hidden = false;

      const ctx = loupeCanvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);

      const srcCenterX = cornerPt.x * workingCanvas.width;
      const srcCenterY = cornerPt.y * workingCanvas.height;
      const scaleX = workingCanvas.width / Math.max(1, drawRect.width);
      const scaleY = workingCanvas.height / Math.max(1, drawRect.height);
      const srcSampleW = (LOUPE_SIZE / LOUPE_ZOOM) * scaleX;
      const srcSampleH = (LOUPE_SIZE / LOUPE_ZOOM) * scaleY;

      const sxRaw = srcCenterX - srcSampleW / 2;
      const syRaw = srcCenterY - srcSampleH / 2;
      const srcX0 = Math.max(0, sxRaw);
      const srcY0 = Math.max(0, syRaw);
      const srcX1 = Math.min(workingCanvas.width, sxRaw + srcSampleW);
      const srcY1 = Math.min(workingCanvas.height, syRaw + srcSampleH);
      const clippedSW = srcX1 - srcX0;
      const clippedSH = srcY1 - srcY0;
      if (clippedSW > 0 && clippedSH > 0 && srcSampleW > 0 && srcSampleH > 0) {
        const dx = ((srcX0 - sxRaw) / srcSampleW) * LOUPE_SIZE;
        const dy = ((srcY0 - syRaw) / srcSampleH) * LOUPE_SIZE;
        const dw = (clippedSW / srcSampleW) * LOUPE_SIZE;
        const dh = (clippedSH / srcSampleH) * LOUPE_SIZE;
        ctx.drawImage(
          workingCanvas,
          srcX0,
          srcY0,
          clippedSW,
          clippedSH,
          dx,
          dy,
          dw,
          dh
        );
      }

      // ターゲット十字線
      const half = LOUPE_SIZE / 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(half - 16, half);
      ctx.lineTo(half + 16, half);
      ctx.moveTo(half, half - 16);
      ctx.lineTo(half, half + 16);
      ctx.stroke();

      ctx.strokeStyle = '#0A84FF';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(half - 15, half);
      ctx.lineTo(half + 15, half);
      ctx.moveTo(half, half - 15);
      ctx.lineTo(half, half + 15);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(half, half, 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const renderCropCanvas = () => {
      const stage = document.getElementById('receipt-crop-stage');
      const canvas = document.getElementById('receipt-crop-canvas');
      if (!stage || !canvas || !workingCanvas) return;

      const rect = stage.getBoundingClientRect();
      const cssW = Math.max(200, Math.floor(rect.width));
      const cssH = Math.max(220, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      const padding = 20;
      const availW = Math.max(100, cssW - padding * 2);
      const availH = Math.max(100, cssH - padding * 2);
      const scale = Math.min(availW / workingCanvas.width, availH / workingCanvas.height);
      const imgW = workingCanvas.width * scale;
      const imgH = workingCanvas.height * scale;
      const imgX = (cssW - imgW) / 2;
      const imgY = (cssH - imgH) / 2;
      drawRect = { x: imgX, y: imgY, width: imgW, height: imgH };

      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // 元画像を描画
      ctx.drawImage(workingCanvas, imgX, imgY, imgW, imgH);

      const pts = corners.map(cornerToCanvasPos);
      const invalidQuad = !isValidConvexQuad(corners);

      // 四角形の外側に半透明暗幕
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.beginPath();
      ctx.rect(imgX, imgY, imgW, imgH);
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.fill('evenodd');
      ctx.restore();

      // 四角形の枠線（白縁＋青または赤）
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = invalidQuad ? '#FF453A' : '#0A84FF';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 非凸・交差・極小中は「次へ」を無効化して警告表示
      const nextBtn = document.getElementById('receipt-crop-next-btn');
      const hintEl = document.getElementById('receipt-crop-hint');
      if (nextBtn) nextBtn.disabled = invalidQuad;
      if (hintEl) {
        hintEl.textContent = invalidQuad
          ? '4つの角が外側に開いた四角形になるように調整してください'
          : baseHintText;
        hintEl.classList.toggle('is-warn', invalidQuad);
      }

      // 4辺の中点ハンドル（辺ごとの平行移動用）
      for (let i = 0; i < 4; i += 1) {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const isEdgeActive = i === activeEdgeIndex;
        const r = isEdgeActive ? 7.5 : 5.5;

        ctx.beginPath();
        ctx.arc(mx, my, r + 2, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fillStyle = invalidQuad
          ? '#FF453A'
          : isEdgeActive
            ? '#0A84FF'
            : 'rgba(10, 132, 255, 0.78)';
        ctx.fill();
      }

      // 4隅のドラッグハンドル
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const isActive = i === activeHandleIndex;
        const outerR = isActive ? 16 : 13;
        const innerR = isActive ? 7 : 5.5;

        ctx.beginPath();
        ctx.arc(p.x, p.y, outerR, 0, Math.PI * 2);
        ctx.fillStyle = isActive
          ? 'rgba(10, 132, 255, 0.34)'
          : 'rgba(10, 132, 255, 0.2)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, innerR + 3, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, innerR, 0, Math.PI * 2);
        ctx.fillStyle = invalidQuad ? '#FF453A' : '#0A84FF';
        ctx.fill();
      }

      ctx.restore();

      if (activeHandleIndex >= 0 && corners[activeHandleIndex]) {
        drawLoupe(corners[activeHandleIndex], cssW);
      } else {
        hideLoupe();
      }
    };

    const bindCropCanvasPointerEvents = (canvas) => {
      if (!canvas) return;

      canvas.addEventListener('pointerdown', (e) => {
        if (activePointerId !== null) return;
        const pos = getCanvasPointFromEvent(canvas, e);

        // 1. まず4隅ハンドルを優先判定
        let bestCornerIdx = -1;
        let bestCornerDist = HANDLE_HIT_RADIUS;
        for (let i = 0; i < corners.length; i += 1) {
          const cp = cornerToCanvasPos(corners[i]);
          const d = Math.hypot(pos.x - cp.x, pos.y - cp.y);
          if (d <= bestCornerDist) {
            bestCornerDist = d;
            bestCornerIdx = i;
          }
        }
        if (bestCornerIdx >= 0) {
          e.preventDefault();
          activeHandleIndex = bestCornerIdx;
          activeEdgeIndex = -1;
          activePointerId = e.pointerId;
          const cp = cornerToCanvasPos(corners[bestCornerIdx]);
          dragOffset = { x: cp.x - pos.x, y: cp.y - pos.y };
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // 未対応環境は無視
          }
          renderCropCanvas();
          return;
        }

        // 2. 角に該当しなければ4辺の中点ハンドルを判定（辺ごとの平行移動）
        let bestEdgeIdx = -1;
        let bestEdgeDist = EDGE_HIT_RADIUS;
        for (let i = 0; i < 4; i += 1) {
          const a = cornerToCanvasPos(corners[i]);
          const b = cornerToCanvasPos(corners[(i + 1) % 4]);
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const d = Math.hypot(pos.x - mx, pos.y - my);
          if (d <= bestEdgeDist) {
            bestEdgeDist = d;
            bestEdgeIdx = i;
          }
        }
        if (bestEdgeIdx === -1) return;

        e.preventDefault();
        activeHandleIndex = -1;
        activeEdgeIndex = bestEdgeIdx;
        activePointerId = e.pointerId;
        const i1 = bestEdgeIdx;
        const i2 = (bestEdgeIdx + 1) % 4;
        const a = cornerToCanvasPos(corners[i1]);
        const b = cornerToCanvasPos(corners[i2]);
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const elen = Math.hypot(ex, ey) || 1;
        edgeDragStart = {
          startX: pos.x,
          startY: pos.y,
          nx: -ey / elen,
          ny: ex / elen,
          c1: { ...corners[i1] },
          c2: { ...corners[i2] },
        };
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // 未対応環境は無視
        }
        renderCropCanvas();
      });

      canvas.addEventListener('pointermove', (e) => {
        if (activePointerId !== e.pointerId) return;
        if (activeHandleIndex >= 0) {
          e.preventDefault();
          const pos = getCanvasPointFromEvent(canvas, e);
          corners[activeHandleIndex] = canvasPosToCorner(
            pos.x + dragOffset.x,
            pos.y + dragOffset.y
          );
          renderCropCanvas();
          return;
        }
        if (activeEdgeIndex >= 0 && edgeDragStart) {
          e.preventDefault();
          const pos = getCanvasPointFromEvent(canvas, e);
          const dxPx = pos.x - edgeDragStart.startX;
          const dyPx = pos.y - edgeDragStart.startY;
          const projPx = dxPx * edgeDragStart.nx + dyPx * edgeDragStart.ny;
          const shiftX = (edgeDragStart.nx * projPx) / Math.max(1, drawRect.width);
          const shiftY = (edgeDragStart.ny * projPx) / Math.max(1, drawRect.height);

          // 両頂点とも画像範囲 [0, 1] に収まるように移動係数をクランプして辺の傾きを維持
          const clampShift = (base1, base2, delta) => {
            if (delta === 0) return 0;
            if (delta > 0) {
              return Math.min(delta, 1 - base1, 1 - base2);
            }
            return Math.max(delta, -base1, -base2);
          };
          let t = 1;
          if (Math.abs(shiftX) > 1e-6) {
            const allowedX = clampShift(edgeDragStart.c1.x, edgeDragStart.c2.x, shiftX);
            t = Math.min(t, Math.max(0, allowedX / shiftX));
          }
          if (Math.abs(shiftY) > 1e-6) {
            const allowedY = clampShift(edgeDragStart.c1.y, edgeDragStart.c2.y, shiftY);
            t = Math.min(t, Math.max(0, allowedY / shiftY));
          }
          const i1 = activeEdgeIndex;
          const i2 = (activeEdgeIndex + 1) % 4;
          corners[i1] = {
            x: Math.max(0, Math.min(1, edgeDragStart.c1.x + shiftX * t)),
            y: Math.max(0, Math.min(1, edgeDragStart.c1.y + shiftY * t)),
          };
          corners[i2] = {
            x: Math.max(0, Math.min(1, edgeDragStart.c2.x + shiftX * t)),
            y: Math.max(0, Math.min(1, edgeDragStart.c2.y + shiftY * t)),
          };
          renderCropCanvas();
        }
      });

      const finishPointer = (e) => {
        if (activePointerId !== e.pointerId) return;
        resetDragState();
        renderCropCanvas();
      };

      canvas.addEventListener('pointerup', finishPointer);
      canvas.addEventListener('pointercancel', finishPointer);
      canvas.addEventListener('lostpointercapture', finishPointer);
    };

    const updatePreviewFilter = async (mode) => {
      filterMode = mode;
      state.receiptFilterMode = mode;
      saveStringPref(RECEIPT_FILTER_MODE_KEY, mode);
      encodedResult = null;
      const mySeq = ++encodeSeq;

      const metaEl = document.getElementById('receipt-preview-meta');
      const saveBtn = document.getElementById('receipt-preview-save-btn');
      const previewImgCanvas = document.getElementById('receipt-preview-canvas');

      if (saveBtn) saveBtn.disabled = true;
      if (metaEl) metaEl.textContent = '補正処理中...';

      dom.receiptModal.querySelectorAll('[data-receipt-filter]').forEach((btn) => {
        const active = btn.getAttribute('data-receipt-filter') === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      await new Promise((r) => requestAnimationFrame(r));
      if (disposed || mySeq !== encodeSeq || !workingCanvas) return;

      try {
        const prevWarped = warpedCanvas;
        warpedCanvas = warpReceiptCanvas(workingCanvas, corners, {
          filterMode,
          preserveCornerOrder: true,
        });
        releaseCanvas(prevWarped);

        if (previewImgCanvas) {
          previewImgCanvas.width = warpedCanvas.width;
          previewImgCanvas.height = warpedCanvas.height;
          const pCtx = previewImgCanvas.getContext('2d');
          pCtx.drawImage(warpedCanvas, 0, 0);
        }

        const encoded = await encodeReceiptCanvasToBlob(warpedCanvas);
        if (disposed || mySeq !== encodeSeq) return;
        encodedResult = {
          ...encoded,
          filterMode,
        };
        if (metaEl) {
          const fmtLabel = encoded.ext === 'webp' ? 'WebP' : 'JPEG';
          metaEl.textContent = `${encoded.width} × ${encoded.height} px ・ ${formatByteSize(encoded.size)} (${fmtLabel})`;
        }
        if (saveBtn) saveBtn.disabled = false;
      } catch (err) {
        if (disposed || mySeq !== encodeSeq) return;
        if (metaEl) {
          metaEl.textContent = err?.message || '補正処理に失敗しました。';
        }
        showToast('画像の補正に失敗しました', 'error');
      }
    };

    const renderPreviewStep = () => {
      step = 'preview';
      resetDragState();
      releaseDomCanvases();
      dom.receiptModal.innerHTML = `
        <div class="receipt-crop">
          <div class="receipt-crop__header">
            <button type="button" class="receipt-crop__nav-btn" id="receipt-preview-back-btn">戻る</button>
            <div class="receipt-crop__title-group">
              <h2 id="receipt-modal-title" class="receipt-crop__title">${escapeHtml(`仕上がりを確認${batchSuffix}`)}</h2>
            </div>
            <button type="button" class="receipt-crop__nav-btn receipt-crop__nav-btn--primary" id="receipt-preview-save-btn" disabled>登録する</button>
          </div>
          <div class="receipt-crop__preview-stage">
            <canvas id="receipt-preview-canvas" class="receipt-crop__preview-canvas"></canvas>
          </div>
          <div class="receipt-crop__preview-footer">
            <div class="receipt-crop__preview-controls">
              <div class="receipt-crop__filter-bar" role="group" aria-label="画質モード">
                <button type="button" class="receipt-crop__filter-btn ${filterMode === 'enhanced' ? 'is-active' : ''}" data-receipt-filter="enhanced" aria-pressed="${filterMode === 'enhanced'}">くっきり</button>
                <button type="button" class="receipt-crop__filter-btn ${filterMode === 'original' ? 'is-active' : ''}" data-receipt-filter="original" aria-pressed="${filterMode === 'original'}">カラー</button>
                <button type="button" class="receipt-crop__filter-btn ${filterMode === 'bw' ? 'is-active' : ''}" data-receipt-filter="bw" aria-pressed="${filterMode === 'bw'}">白黒</button>
              </div>
              <button
                type="button"
                class="receipt-crop__preview-rotate-btn"
                id="receipt-preview-rotate-btn"
                aria-label="90°回転"
                title="90°回転"
              >
                ${renderUiIcon('rotateCw', 'receipt-crop__preview-rotate-icon')}
              </button>
            </div>
            <p class="receipt-crop__preview-meta" id="receipt-preview-meta">補正処理中...</p>
          </div>
        </div>
      `;

      const backBtn = document.getElementById('receipt-preview-back-btn');
      backBtn?.addEventListener('click', () => {
        encodeSeq += 1;
        releaseCanvas(warpedCanvas);
        warpedCanvas = null;
        renderCropStep();
      });

      document
        .getElementById('receipt-preview-rotate-btn')
        ?.addEventListener('click', () => {
          if (!workingCanvas) return;
          const prevCanvas = workingCanvas;
          workingCanvas = rotateCanvas90CW(prevCanvas);
          releaseCanvas(prevCanvas);
          corners = rotateCorners90CW(corners);
          updatePreviewFilter(filterMode);
        });

      document
        .getElementById('receipt-preview-save-btn')
        ?.addEventListener('click', () => {
          if (!encodedResult) return;
          finalizeActiveModal(encodedResult);
        });

      dom.receiptModal.querySelectorAll('[data-receipt-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextMode = btn.getAttribute('data-receipt-filter') || 'enhanced';
          if (nextMode === filterMode && encodedResult) return;
          updatePreviewFilter(nextMode);
        });
      });

      focusWithoutScroll(backBtn);
      updatePreviewFilter(filterMode);
    };

    window.addEventListener('resize', onWindowResize);
    renderLoadingState();

    (async () => {
      try {
        const canvas = await loadReceiptImageCanvas(file);
        if (disposed) {
          releaseCanvas(canvas);
          return;
        }
        workingCanvas = canvas;
        const detected = detectReceiptCorners(workingCanvas);
        if (disposed) return;
        corners = cloneCorners(detected.corners);
        autoDetected = detected.detected;
        renderCropStep();
      } catch (err) {
        if (disposed) return;
        showToast(err?.message || '画像を読み込めませんでした', 'error', 4000);
        finalizeActiveModal(isBatch ? { action: 'skip' } : null);
      }
    })();
  });
}

/**
 * 添付済みレシート写真を全画面で閲覧・拡大・保存・削除するモーダルを開く
 * @param {Array<{ id: string, url: string, size?: number, width?: number, height?: number, ext?: string, mimeType?: string, blob?: Blob }>} items
 * @param {number} [initialIndex]
 * @param {{ onDelete?: (item: object) => Promise<boolean> | boolean }} [options]
 */
export function openReceiptViewerModal(items, initialIndex = 0, { onDelete = null } = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    return Promise.resolve();
  }

  if (activeModalSession) {
    finalizeActiveModal(activeModalSession.cancelValue ?? null);
  }

  return new Promise((resolve) => {
    const previousFocus = capturePreviousFocus();
    const list = [...items];
    let index = Math.max(0, Math.min(initialIndex, list.length - 1));
    let zoomed = false;
    let disposed = false;
    let deleting = false;

    let activeMouseCleanup = null;

    const clearMouseListeners = () => {
      if (activeMouseCleanup) {
        activeMouseCleanup();
        activeMouseCleanup = null;
      }
    };

    const goToRelative = (delta) => {
      if (list.length <= 1) return;
      index = (index + delta + list.length) % list.length;
      zoomed = false;
      renderViewer({ slideFrom: delta > 0 ? 'right' : 'left' });
    };

    const onKeyDown = (e) => {
      if (disposed) return;
      if (!dom.dialogOverlay.hidden && state.dialogResolve) return;
      if (e.key === 'ArrowLeft' && list.length > 1) {
        e.preventDefault();
        goToRelative(-1);
      } else if (e.key === 'ArrowRight' && list.length > 1) {
        e.preventDefault();
        goToRelative(1);
      }
    };

    const cleanup = () => {
      disposed = true;
      clearMouseListeners();
      document.removeEventListener('keydown', onKeyDown);
    };

    activeModalSession = {
      resolve,
      cleanup,
      previousFocus,
      cancelValue: undefined,
    };

    document.addEventListener('keydown', onKeyDown);
    dom.receiptOverlay.hidden = false;
    syncModalInertState();
    requestAnimationFrame(() => {
      if (!disposed) {
        dom.receiptOverlay.classList.add('is-open');
      }
    });

    const renderViewer = ({ slideFrom = null } = {}) => {
      clearMouseListeners();
      const current = list[index];
      if (!current) {
        finalizeActiveModal(undefined);
        return;
      }

      const titleLabel =
        list.length > 1 ? `写真 (${index + 1} / ${list.length})` : '写真';
      const metaParts = [];
      if (current.width && current.height) {
        metaParts.push(`${current.width} × ${current.height} px`);
      }
      if (current.size) {
        metaParts.push(formatByteSize(current.size));
      }
      const fallbackMeta = list.length > 1 ? '左右スワイプで写真を切替' : '';

      dom.receiptModal.innerHTML = `
        <div class="receipt-viewer">
          <div class="receipt-viewer__header">
            <button type="button" class="receipt-viewer__icon-btn" id="receipt-viewer-close-btn" aria-label="閉じる">
              ${renderUiIcon('close', 'receipt-viewer__icon-svg')}
            </button>
            <h2 id="receipt-modal-title" class="receipt-viewer__title">${escapeHtml(titleLabel)}</h2>
            <div class="receipt-viewer__header-actions">
              <button type="button" class="receipt-viewer__icon-btn" id="receipt-viewer-download-btn" aria-label="端末へ保存" title="画像を保存">
                ${renderUiIcon('download', 'receipt-viewer__icon-svg')}
              </button>
              ${
                onDelete
                  ? `<button type="button" class="receipt-viewer__icon-btn receipt-viewer__icon-btn--danger" id="receipt-viewer-delete-btn" aria-label="写真を削除" title="削除">
                      ${renderUiIcon('trash', 'receipt-viewer__icon-svg')}
                    </button>`
                  : ''
              }
            </div>
          </div>

          <div class="receipt-viewer__stage ${zoomed ? 'is-zoomed' : ''} ${list.length > 1 && !zoomed ? 'is-swipeable' : ''}" id="receipt-viewer-stage">
            <img
              src="${escapeHtml(current.url)}"
              alt="レシート写真"
              class="receipt-viewer__img ${zoomed ? 'is-zoomed' : ''}"
              id="receipt-viewer-img"
              draggable="false"
            >
            ${
              list.length > 1
                ? `<button type="button" class="receipt-viewer__arrow receipt-viewer__arrow--prev" id="receipt-viewer-prev" aria-label="前の写真">${renderUiIcon('chevronLeft', 'receipt-viewer__arrow-svg')}</button>
                   <button type="button" class="receipt-viewer__arrow receipt-viewer__arrow--next" id="receipt-viewer-next" aria-label="次の写真">${renderUiIcon('chevronRight', 'receipt-viewer__arrow-svg')}</button>`
                : ''
            }
          </div>

          <div class="receipt-viewer__footer">
            <span class="receipt-viewer__meta">${escapeHtml(metaParts.join(' ・ ') || fallbackMeta)}</span>
            <button type="button" class="receipt-viewer__zoom-btn" id="receipt-viewer-zoom-btn">
              ${zoomed ? '全体表示' : '拡大表示'}
            </button>
          </div>
        </div>
      `;

      const closeBtn = document.getElementById('receipt-viewer-close-btn');
      const stageEl = document.getElementById('receipt-viewer-stage');
      const imgEl = document.getElementById('receipt-viewer-img');

      closeBtn?.addEventListener('click', () => finalizeActiveModal(undefined));

      document.getElementById('receipt-viewer-zoom-btn')?.addEventListener('click', () => {
        zoomed = !zoomed;
        renderViewer();
      });

      document.getElementById('receipt-viewer-prev')?.addEventListener('click', () => {
        goToRelative(-1);
      });
      document.getElementById('receipt-viewer-next')?.addEventListener('click', () => {
        goToRelative(1);
      });

      // スライドイン演出（切替直後）
      if (slideFrom && imgEl && !prefersReducedMotion()) {
        const offset = slideFrom === 'right' ? 36 : -36;
        imgEl.classList.add('is-dragging');
        imgEl.style.transform = `translate3d(${offset}px, 0, 0)`;
        imgEl.style.opacity = '0.25';
        requestAnimationFrame(() => {
          if (!imgEl.isConnected) return;
          imgEl.classList.remove('is-dragging');
          imgEl.style.transform = '';
          imgEl.style.opacity = '';
        });
      }

      // 複数枚＆非ズーム時：左右スワイプで写真を切替（タッチ＋マウス対応）
      if (list.length > 1 && !zoomed && stageEl && imgEl) {
        let swipe = null;

        const beginSwipe = (x, y) => {
          swipe = {
            startX: x,
            startY: y,
            dx: 0,
            mode: 'pending',
            width: stageEl.clientWidth || 360,
            samples: [{ x, t: performance.now() }],
          };
        };

        const moveSwipe = (x, y, ev) => {
          if (!swipe || swipe.mode === 'ignored') return;
          const dx = x - swipe.startX;
          const dy = y - swipe.startY;
          if (swipe.mode === 'pending') {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            if (Math.abs(dx) <= Math.abs(dy) * 1.15) {
              swipe.mode = 'ignored';
              return;
            }
            swipe.mode = 'dragging';
            imgEl.classList.add('is-dragging');
          }
          if (ev && ev.cancelable) ev.preventDefault();
          swipe.dx = dx;
          const now = performance.now();
          swipe.samples.push({ x, t: now });
          while (swipe.samples.length > 2 && now - swipe.samples[0].t > 100) {
            swipe.samples.shift();
          }
          imgEl.style.transform = `translate3d(${dx}px, 0, 0)`;
          imgEl.style.opacity = String(
            Math.max(0.4, 1 - Math.abs(dx) / (swipe.width * 1.35))
          );
        };

        const endSwipe = (cancelled = false) => {
          const s = swipe;
          swipe = null;
          if (!s || s.mode !== 'dragging') return;

          imgEl.classList.remove('is-dragging');

          let velocity = 0;
          const samples = s.samples;
          if (samples.length >= 2 && performance.now() - samples[samples.length - 1].t <= 100) {
            const dt = samples[samples.length - 1].t - samples[0].t;
            if (dt > 0) {
              velocity = (samples[samples.length - 1].x - samples[0].x) / dt;
            }
          }

          const threshold = Math.max(48, s.width * 0.22);
          const fast = Math.abs(velocity) >= 0.35;
          if (!cancelled && (s.dx <= -threshold || (fast && velocity < 0 && s.dx < -20))) {
            goToRelative(1);
            return;
          }
          if (!cancelled && (s.dx >= threshold || (fast && velocity > 0 && s.dx > 20))) {
            goToRelative(-1);
            return;
          }

          imgEl.style.transform = '';
          imgEl.style.opacity = '';
        };

        stageEl.addEventListener(
          'touchstart',
          (e) => {
            if (e.touches.length !== 1) {
              endSwipe(true);
              return;
            }
            if (e.target.closest('.receipt-viewer__arrow')) return;
            beginSwipe(e.touches[0].clientX, e.touches[0].clientY);
          },
          { passive: true }
        );

        stageEl.addEventListener(
          'touchmove',
          (e) => {
            if (!swipe) return;
            if (e.touches.length !== 1) {
              endSwipe(true);
              return;
            }
            moveSwipe(e.touches[0].clientX, e.touches[0].clientY, e);
          },
          { passive: false }
        );

        stageEl.addEventListener('touchend', () => endSwipe(false), { passive: true });
        stageEl.addEventListener('touchcancel', () => endSwipe(true), { passive: true });

        stageEl.addEventListener('mousedown', (e) => {
          if (e.button !== 0 || e.target.closest('.receipt-viewer__arrow')) return;
          clearMouseListeners();
          beginSwipe(e.clientX, e.clientY);
          const onMouseMove = (me) => moveSwipe(me.clientX, me.clientY, me);
          const onMouseUp = () => {
            clearMouseListeners();
            endSwipe(false);
          };
          window.addEventListener('mousemove', onMouseMove);
          window.addEventListener('mouseup', onMouseUp);
          window.addEventListener('blur', onMouseUp);
          activeMouseCleanup = () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('blur', onMouseUp);
          };
        });
      }

      document.getElementById('receipt-viewer-download-btn')?.addEventListener('click', () => {
        const ext = current.ext || (current.mimeType === 'image/webp' ? 'webp' : 'jpg');
        const link = document.createElement('a');
        link.href = current.url;
        link.download = `receipt-${current.id || Date.now()}.${ext}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      });

      document.getElementById('receipt-viewer-delete-btn')?.addEventListener('click', async () => {
        if (!onDelete || deleting) return;
        deleting = true;
        try {
          const ok = await showConfirmDialog({
            title: '写真を削除',
            message: 'このレシート写真を明細から外しますか？',
            confirmLabel: '削除する',
            cancelLabel: 'キャンセル',
            destructive: true,
          });
          if (!ok || disposed) return;
          const deleted = await onDelete(current);
          if (deleted === false || disposed) return;
          const curIdx = list.indexOf(current);
          if (curIdx >= 0) {
            list.splice(curIdx, 1);
          }
          if (list.length === 0) {
            finalizeActiveModal(undefined);
          } else {
            index = Math.min(index, list.length - 1);
            zoomed = false;
            renderViewer();
          }
        } finally {
          deleting = false;
        }
      });

      focusWithoutScroll(closeBtn);
    };

    renderViewer();
  });
}
