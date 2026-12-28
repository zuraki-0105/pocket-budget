/**
 * レシート・切符スキャン処理エンジン（完全オフライン・外部ライブラリ不使用）
 * - 画像読込（EXIF向き補正・メモリ安全なリサイズ）
 * - 四隅自動認識（Otsu適応二値化＋連結成分＋凸包最大面積四角形 / Sobelエッジフォールバック）
 * - 3x3 射影変換（ホモグラフィ）＋バイリニア補間による台形補正
 * - 書類向け画質補正（くっきり／カラー／白黒）および WebP/JPEG 圧縮
 */

const MAX_WORKING_LONG_EDGE = 1600;
const ANALYSIS_MAX_DIM = 320;
const DEFAULT_OUTPUT_MAX_LONG_EDGE = 1200;
const DEFAULT_COMPRESSION_QUALITY = 0.78;

export const DEFAULT_RECEIPT_CORNERS = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

export const FULL_RECEIPT_CORNERS = [
  { x: 0.01, y: 0.01 },
  { x: 0.99, y: 0.01 },
  { x: 0.99, y: 0.99 },
  { x: 0.01, y: 0.99 },
];

export function cloneCorners(corners) {
  return corners.map((pt) => ({
    x: Math.max(0, Math.min(1, Number(pt.x) || 0)),
    y: Math.max(0, Math.min(1, Number(pt.y) || 0)),
  }));
}

/**
 * File / Blob から向き補正済み・長辺制限済みの作業用 Canvas を生成する
 * @param {File | Blob} file
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function loadReceiptImageCanvas(file) {
  if (!file) {
    throw new Error('画像ファイルが選択されていません。');
  }

  let bitmap = null;
  let imgEl = null;
  let objectUrl = null;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        try {
          bitmap = await createImageBitmap(file);
        } catch {
          bitmap = null;
        }
      }
    }

    let srcW = 0;
    let srcH = 0;
    let drawable = null;

    if (bitmap) {
      srcW = bitmap.width;
      srcH = bitmap.height;
      drawable = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      imgEl = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () =>
          reject(new Error('画像を読み込めませんでした。JPEG・PNG・WebP形式をお試しください。'));
        img.src = objectUrl;
      });
      srcW = imgEl.naturalWidth || imgEl.width;
      srcH = imgEl.naturalHeight || imgEl.height;
      drawable = imgEl;
    }

    if (!srcW || !srcH) {
      throw new Error('画像のサイズを取得できませんでした。');
    }

    const scale = Math.min(1, MAX_WORKING_LONG_EDGE / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawable, 0, 0, dstW, dstH);
    return canvas;
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Canvas を時計回りに90度回転させた新しい Canvas を返す
 * @param {HTMLCanvasElement} srcCanvas
 * @returns {HTMLCanvasElement}
 */
export function rotateCanvas90CW(srcCanvas) {
  const dst = document.createElement('canvas');
  dst.width = srcCanvas.height;
  dst.height = srcCanvas.width;
  const ctx = dst.getContext('2d', { willReadFrequently: true });
  ctx.translate(dst.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(srcCanvas, 0, 0);
  return dst;
}

/* ==========================================================================
   四隅自動認識（Otsu適応二値化＋連結成分＋凸包最大四角形 / Sobelフォールバック）
   ========================================================================== */

function computeOtsuThreshold(gray) {
  const hist = new Uint32Array(256);
  const total = gray.length;
  for (let i = 0; i < total; i += 1) {
    hist[gray[i]] += 1;
  }

  let sumAll = 0;
  for (let t = 0; t < 256; t += 1) {
    sumAll += t * hist[t];
  }

  let sumBg = 0;
  let wBg = 0;
  let maxVar = -1;
  let bestThreshold = 128;

  for (let t = 0; t < 256; t += 1) {
    wBg += hist[t];
    if (wBg === 0) continue;
    const wFg = total - wBg;
    if (wFg === 0) break;
    sumBg += t * hist[t];
    const mBg = sumBg / wBg;
    const mFg = (sumAll - sumBg) / wFg;
    const diff = mBg - mFg;
    const betweenVar = wBg * wFg * diff * diff;
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      bestThreshold = t;
    }
  }
  return bestThreshold;
}

function blurGray3x3(src, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < h ? y + 1 : h - 1;
    const row = y * w;
    const rowUp = ym1 * w;
    const rowDn = yp1 * w;
    for (let x = 0; x < w; x += 1) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < w ? x + 1 : w - 1;
      const sum =
        src[rowUp + xm1] +
        (src[rowUp + x] << 1) +
        src[rowUp + xp1] +
        (src[row + xm1] << 1) +
        (src[row + x] << 2) +
        (src[row + xp1] << 1) +
        src[rowDn + xm1] +
        (src[rowDn + x] << 1) +
        src[rowDn + xp1];
      out[row + x] = sum >> 4;
    }
  }
  return out;
}

function morphPass(mask, w, h, dilate) {
  const out = new Uint8Array(w * h);
  const target = dilate ? 1 : 0;
  const fallback = dilate ? 0 : 1;
  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      let hit = false;
      for (let dy = -1; dy <= 1 && !hit; dy += 1) {
        const r = (y + dy) * w;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (mask[r + x + dx] === target) {
            hit = true;
            break;
          }
        }
      }
      out[row + x] = hit ? target : fallback;
    }
  }
  return out;
}

function findLargestComponentBoundary(mask, w, h, minAreaRatio = 0.05) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const minArea = w * h * minAreaRatio;
  let bestPixels = null;
  let bestScore = -1;
  let bestArea = 0;

  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const start = y * w + x;
      if (!mask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let count = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let borderTouch = 0;
      const boundary = [];

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % w;
        const cy = (idx - cx) / w;
        count += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (cx <= 1 || cx >= w - 2 || cy <= 1 || cy >= h - 2) {
          borderTouch += 1;
        }

        let isEdge = false;
        const n1 = idx - 1;
        const n2 = idx + 1;
        const n3 = idx - w;
        const n4 = idx + w;

        if (cx > 0 && mask[n1]) {
          if (!visited[n1]) {
            visited[n1] = 1;
            queue[tail++] = n1;
          }
        } else {
          isEdge = true;
        }
        if (cx + 1 < w && mask[n2]) {
          if (!visited[n2]) {
            visited[n2] = 1;
            queue[tail++] = n2;
          }
        } else {
          isEdge = true;
        }
        if (cy > 0 && mask[n3]) {
          if (!visited[n3]) {
            visited[n3] = 1;
            queue[tail++] = n3;
          }
        } else {
          isEdge = true;
        }
        if (cy + 1 < h && mask[n4]) {
          if (!visited[n4]) {
            visited[n4] = 1;
            queue[tail++] = n4;
          }
        } else {
          isEdge = true;
        }

        if (isEdge) {
          boundary.push({ x: cx, y: cy });
        }
      }

      const bboxArea = (maxX - minX + 1) * (maxY - minY + 1);
      if (bboxArea < minArea) continue;
      // 画面外周の大部分を占有する背景成分を除外
      const perimeterBorderRatio = borderTouch / (2 * (w + h));
      if (perimeterBorderRatio > 0.65 && count > w * h * 0.88) continue;

      const score = count * (1 - Math.min(0.5, perimeterBorderRatio * 0.5));
      if (score > bestScore && boundary.length >= 8) {
        bestScore = score;
        bestPixels = boundary;
        bestArea = count;
      }
    }
  }

  return bestPixels ? { boundary: bestPixels, area: bestArea } : null;
}

function cross2D(o, a, b) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function computeConvexHull(points) {
  if (points.length <= 3) return points;
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function simplifyClosedPolygon(pts, maxVertices = 22) {
  let cur = pts;
  if (cur.length <= maxVertices) return cur;

  // 辺の中間寄与（三角形面積）が最小の頂点から順に間引く（Visvalingam-Whyatt簡約）
  cur = [...cur];
  while (cur.length > maxVertices) {
    let minArea = Infinity;
    let minIdx = 0;
    const n = cur.length;
    for (let i = 0; i < n; i += 1) {
      const prev = cur[(i - 1 + n) % n];
      const curr = cur[i];
      const next = cur[(i + 1) % n];
      const triArea = Math.abs(cross2D(prev, curr, next));
      if (triArea < minArea) {
        minArea = triArea;
        minIdx = i;
      }
    }
    cur.splice(minIdx, 1);
  }
  return cur;
}

function quadArea(a, b, c, d) {
  return (
    Math.abs(
      a.x * b.y - b.x * a.y +
      b.x * c.y - c.x * b.y +
      c.x * d.y - d.x * c.y +
      d.x * a.y - a.x * d.y
    ) * 0.5
  );
}

function findBestQuadFromHull(hull) {
  if (!hull || hull.length < 4) return null;
  const pts = simplifyClosedPolygon(hull, 22);
  const n = pts.length;
  if (n === 4) return pts;

  let bestArea = -1;
  let best = null;
  for (let i = 0; i < n - 3; i += 1) {
    for (let j = i + 1; j < n - 2; j += 1) {
      for (let k = j + 1; k < n - 1; k += 1) {
        for (let l = k + 1; l < n; l += 1) {
          const area = quadArea(pts[i], pts[j], pts[k], pts[l]);
          if (area > bestArea) {
            bestArea = area;
            best = [pts[i], pts[j], pts[k], pts[l]];
          }
        }
      }
    }
  }
  return best;
}

export function orderCornersClockwise(pts) {
  if (!pts || pts.length !== 4) return cloneCorners(DEFAULT_RECEIPT_CORNERS);
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;

  // 重心まわりの角度順（時計回り）へ並べたうえで最も左上に近い頂点を先頭にする
  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i += 1) {
    const s = sorted[i].x + sorted[i].y;
    if (s < minSum) {
      minSum = s;
      tlIdx = i;
    }
  }
  const ordered = [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ];
  return ordered;
}

function evaluateQuadCandidate(rawQuad, w, h, compArea = null) {
  if (!rawQuad || rawQuad.length !== 4) return null;
  const quad = orderCornersClockwise(rawQuad);
  const totalArea = w * h;
  const area = quadArea(quad[0], quad[1], quad[2], quad[3]);
  const areaRatio = area / totalArea;
  if (areaRatio < 0.06 || areaRatio > 0.95) return null;

  // 厳密な凸性・内角チェック（35°〜150°の範囲外は不自然な形状として除外）
  let anglePenalty = 0;
  for (let i = 0; i < 4; i += 1) {
    const prev = quad[(i + 3) % 4];
    const curr = quad[i];
    const next = quad[(i + 1) % 4];
    if (cross2D(prev, curr, next) <= 0) return null;

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < Math.min(w, h) * 0.08 || len2 < Math.min(w, h) * 0.08) return null;

    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)));
    const deg = (Math.acos(cos) * 180) / Math.PI;
    if (deg < 35 || deg > 150) return null;
    anglePenalty += Math.abs(90 - deg);
  }

  let fillScore = 0.8;
  if (compArea !== null) {
    const fill = Math.min(1, compArea / Math.max(1, area));
    if (fill < 0.55) return null;
    fillScore = fill;
  }

  const rectScore = Math.max(0, 1 - anglePenalty / 180);
  const score = areaRatio * 0.5 + rectScore * 0.3 + fillScore * 0.2;
  const normalized = quad.map((p) => ({
    x: Math.max(0.005, Math.min(0.995, p.x / w)),
    y: Math.max(0.005, Math.min(0.995, p.y / h)),
  }));
  return { corners: normalized, score };
}

/**
 * レシート・切符の四隅を自動推定する
 * @param {HTMLCanvasElement} sourceCanvas
 * @returns {{ corners: Array<{x: number, y: number}>, detected: boolean }}
 */
export function detectReceiptCorners(sourceCanvas) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  if (!srcW || !srcH) {
    return { corners: cloneCorners(DEFAULT_RECEIPT_CORNERS), detected: false };
  }

  const scale = Math.min(1, ANALYSIS_MAX_DIM / Math.max(srcW, srcH));
  const w = Math.max(32, Math.round(srcW * scale));
  const h = Math.max(32, Math.round(srcH * scale));

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h).data;

  const grayRaw = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < grayRaw.length; i += 1, p += 4) {
    grayRaw[i] = Math.round(
      0.299 * imgData[p] + 0.587 * imgData[p + 1] + 0.114 * imgData[p + 2]
    );
  }
  const gray = blurGray3x3(grayRaw, w, h);

  // 外周と中央の平均輝度を比較し、背景が暗いか明るいかを推定
  let borderSum = 0;
  let borderCount = 0;
  for (let x = 0; x < w; x += 1) {
    borderSum += gray[x] + gray[(h - 1) * w + x];
    borderCount += 2;
  }
  for (let y = 1; y < h - 1; y += 1) {
    borderSum += gray[y * w] + gray[y * w + (w - 1)];
    borderCount += 2;
  }
  const borderAvg = borderSum / Math.max(1, borderCount);

  let centerSum = 0;
  let centerCount = 0;
  const y0 = Math.floor(h * 0.25);
  const y1 = Math.ceil(h * 0.75);
  const x0 = Math.floor(w * 0.25);
  const x1 = Math.ceil(w * 0.75);
  for (let y = y0; y < y1; y += 1) {
    const row = y * w;
    for (let x = x0; x < x1; x += 1) {
      centerSum += gray[row + x];
      centerCount += 1;
    }
  }
  const centerAvg = centerSum / Math.max(1, centerCount);

  const candidates = [];

  // 手法1: Otsu 適応二値化（明るい紙／暗い背景 or 暗い切符／明るい背景）
  const otsuT = computeOtsuThreshold(gray);
  const tryBrightFirst = centerAvg >= borderAvg - 8;
  const polarities = tryBrightFirst ? [true, false] : [false, true];

  for (const isBrightFg of polarities) {
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i += 1) {
      mask[i] = isBrightFg ? (gray[i] >= otsuT ? 1 : 0) : (gray[i] <= otsuT ? 1 : 0);
    }
    // 印字文字で輪郭が途切れないようクロージング（膨張→収縮）
    const closed = morphPass(morphPass(mask, w, h, true), w, h, false);
    const comp = findLargestComponentBoundary(closed, w, h, 0.06);
    if (comp) {
      const hull = computeConvexHull(comp.boundary);
      const quad = findBestQuadFromHull(hull);
      const scored = evaluateQuadCandidate(quad, w, h, comp.area);
      if (scored) {
        // 中央が明るいレシート優位の極性にわずかに加点
        if (isBrightFg === tryBrightFirst) scored.score += 0.08;
        candidates.push(scored);
      }
    }
  }

  // 手法2: Sobel エッジ検出（背景と輝度が近い切符・カラー紙向けフォールバック）
  const mag = new Uint16Array(w * h);
  let magSum = 0;
  let magSqSum = 0;
  for (let y = 1; y < h - 1; y += 1) {
    const rUp = (y - 1) * w;
    const rMid = y * w;
    const rDn = (y + 1) * w;
    for (let x = 1; x < w - 1; x += 1) {
      const gx =
        -gray[rUp + x - 1] + gray[rUp + x + 1] -
        (gray[rMid + x - 1] << 1) + (gray[rMid + x + 1] << 1) -
        gray[rDn + x - 1] + gray[rDn + x + 1];
      const gy =
        -gray[rUp + x - 1] - (gray[rUp + x] << 1) - gray[rUp + x + 1] +
        gray[rDn + x - 1] + (gray[rDn + x] << 1) + gray[rDn + x + 1];
      const m = Math.abs(gx) + Math.abs(gy);
      mag[rMid + x] = m;
      magSum += m;
      magSqSum += m * m;
    }
  }
  const innerCount = Math.max(1, (w - 2) * (h - 2));
  const magMean = magSum / innerCount;
  const magStd = Math.sqrt(Math.max(0, magSqSum / innerCount - magMean * magMean));
  const edgeThreshold = Math.max(48, magMean + magStd * 1.25);

  const edgeMask = new Uint8Array(w * h);
  for (let i = 0; i < mag.length; i += 1) {
    edgeMask[i] = mag[i] >= edgeThreshold ? 1 : 0;
  }
  const dilatedEdge = morphPass(edgeMask, w, h, true);
  const edgeComp = findLargestComponentBoundary(dilatedEdge, w, h, 0.08);
  if (edgeComp) {
    const hull = computeConvexHull(edgeComp.boundary);
    const quad = findBestQuadFromHull(hull);
    const scored = evaluateQuadCandidate(quad, w, h, null);
    if (scored) {
      candidates.push(scored);
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    return { corners: candidates[0].corners, detected: true };
  }

  return { corners: cloneCorners(DEFAULT_RECEIPT_CORNERS), detected: false };
}

/* ==========================================================================
   3x3 射影変換（ホモグラフィ）＋バイリニア補間＋書類画質フィルタ
   ========================================================================== */

/**
 * 出力長方形 (0,0)-(outW,outH) から元画像四隅への 3x3 射影変換行列を解く
 */
function solveHomographyRectToQuad(outW, outH, dstPts) {
  const srcPts = [
    { x: 0, y: 0 },
    { x: outW, y: 0 },
    { x: outW, y: outH },
    { x: 0, y: outH },
  ];

  // A * h = b (8x8)
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i += 1) {
    const u = srcPts[i].x;
    const v = srcPts[i].y;
    const x = dstPts[i].x;
    const y = dstPts[i].y;
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  // 部分ピボット付きガウス消去法
  const n = 8;
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const val = Math.abs(A[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) {
      return null;
    }
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }
    const diag = A[col][col];
    for (let c = col; c < n; c += 1) A[col][c] /= diag;
    b[col] /= diag;

    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = A[r][col];
      if (factor === 0) continue;
      for (let c = col; c < n; c += 1) {
        A[r][c] -= factor * A[col][c];
      }
      b[r] -= factor * b[col];
    }
  }

  return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
}

function applyDocumentFilter(data, filterMode) {
  if (filterMode === 'original') return;

  const pixelCount = data.length / 4;
  const hist = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const luma = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[luma] += 1;
  }

  // 上位/下位パーセンタイルで自動レベル補正（暗い影を軽減し文字をくっきり）
  const lowTarget = Math.floor(pixelCount * (filterMode === 'bw' ? 0.04 : 0.015));
  const highTarget = Math.floor(pixelCount * (filterMode === 'bw' ? 0.88 : 0.95));
  let acc = 0;
  let lowVal = 0;
  let highVal = 255;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lowVal = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= highTarget) {
      highVal = v;
      break;
    }
  }
  const span = Math.max(32, highVal - lowVal);
  const scale = 255 / span;

  if (filterMode === 'bw') {
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let norm = ((luma - lowVal) * scale) / 255;
      norm = Math.max(0, Math.min(1, norm));
      // 紙地を白に寄せつつ印字文字を濃く残すガンマカーブ
      const boosted = norm > 0.72
        ? 0.72 + (norm - 0.72) * 1.15
        : Math.pow(norm, 1.25);
      const out = Math.max(0, Math.min(255, Math.round(boosted * 255)));
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
    }
    return;
  }

  // 'enhanced'（カラーを保ちつつ黒文字の濃さを維持して紙地を明るく整える）
  const gammaLut = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    gammaLut[i] = Math.min(255, Math.round(Math.pow(i / 255, 0.85) * 255));
  }
  for (let i = 0; i < data.length; i += 4) {
    const r = Math.max(0, Math.min(255, Math.round((data[i] - lowVal) * scale)));
    const g = Math.max(0, Math.min(255, Math.round((data[i + 1] - lowVal) * scale)));
    const b = Math.max(0, Math.min(255, Math.round((data[i + 2] - lowVal) * scale)));
    data[i] = gammaLut[r];
    data[i + 1] = gammaLut[g];
    data[i + 2] = gammaLut[b];
  }
}

/**
 * 指定された4隅（正規化座標 0..1）から台形補正済みの Canvas を生成する
 * @param {HTMLCanvasElement} sourceCanvas
 * @param {Array<{x: number, y: number}>} normalizedCorners
 * @param {{ filterMode?: 'enhanced' | 'original' | 'bw', maxLongEdge?: number }} options
 * @returns {HTMLCanvasElement}
 */
export function warpReceiptCanvas(
  sourceCanvas,
  normalizedCorners,
  { filterMode = 'enhanced', maxLongEdge = DEFAULT_OUTPUT_MAX_LONG_EDGE } = {}
) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const ordered = orderCornersClockwise(normalizedCorners);
  const pts = ordered.map((p) => ({
    x: p.x * (srcW - 1),
    y: p.y * (srcH - 1),
  }));

  const widthTop = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const widthBot = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const heightLeft = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
  const heightRight = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);

  let outW = Math.max(120, Math.round(Math.max(widthTop, widthBot)));
  let outH = Math.max(120, Math.round(Math.max(heightLeft, heightRight)));

  const longEdge = Math.max(outW, outH);
  if (longEdge > maxLongEdge) {
    const ratio = maxLongEdge / longEdge;
    outW = Math.max(80, Math.round(outW * ratio));
    outH = Math.max(80, Math.round(outH * ratio));
  }

  const H = solveHomographyRectToQuad(outW - 1, outH - 1, pts);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });

  if (!H) {
    outCtx.drawImage(sourceCanvas, 0, 0, outW, outH);
    return outCanvas;
  }

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;
  const outImg = outCtx.createImageData(outW, outH);
  const dstData = outImg.data;

  const h0 = H[0];
  const h1 = H[1];
  const h2 = H[2];
  const h3 = H[3];
  const h4 = H[4];
  const h5 = H[5];
  const h6 = H[6];
  const h7 = H[7];
  const maxX = srcW - 1;
  const maxY = srcH - 1;

  let dstIdx = 0;
  for (let v = 0; v < outH; v += 1) {
    const rowXBase = h1 * v + h2;
    const rowYBase = h4 * v + h5;
    const rowWBase = h7 * v + 1;

    for (let u = 0; u < outW; u += 1) {
      const denom = h6 * u + rowWBase;
      const safeDenom = Math.abs(denom) < 1e-6 ? (denom < 0 ? -1e-6 : 1e-6) : denom;
      const sx = (h0 * u + rowXBase) / safeDenom;
      const sy = (h3 * u + rowYBase) / safeDenom;

      const cx = sx < 0 ? 0 : sx > maxX ? maxX : sx;
      const cy = sy < 0 ? 0 : sy > maxY ? maxY : sy;
      const x0 = cx | 0;
      const y0 = cy | 0;
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fx = cx - x0;
      const fy = cy - y0;
      const ifx = 1 - fx;
      const ify = 1 - fy;

      const i00 = (y0 * srcW + x0) << 2;
      const i10 = (y0 * srcW + x1) << 2;
      const i01 = (y1 * srcW + x0) << 2;
      const i11 = (y1 * srcW + x1) << 2;

      const w00 = ifx * ify;
      const w10 = fx * ify;
      const w01 = ifx * fy;
      const w11 = fx * fy;

      dstData[dstIdx] =
        (srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11 + 0.5) | 0;
      dstData[dstIdx + 1] =
        (srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11 + 0.5) | 0;
      dstData[dstIdx + 2] =
        (srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11 + 0.5) | 0;
      dstData[dstIdx + 3] = 255;
      dstIdx += 4;
    }
  }

  applyDocumentFilter(dstData, filterMode);
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * 補正済み Canvas を軽量な WebP（非対応時は JPEG）Blob へ圧縮する
 * @param {HTMLCanvasElement} canvas
 * @param {number} quality
 * @returns {Promise<{ blob: Blob, mimeType: string, ext: string, width: number, height: number, size: number }>}
 */
export async function encodeReceiptCanvasToBlob(
  canvas,
  quality = DEFAULT_COMPRESSION_QUALITY
) {
  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  let mimeType = 'image/webp';
  let ext = 'webp';

  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    mimeType = 'image/jpeg';
    ext = 'jpg';
  }
  if (!blob) {
    throw new Error('画像の圧縮処理に失敗しました。');
  }

  return {
    blob,
    mimeType,
    ext,
    width: canvas.width,
    height: canvas.height,
    size: blob.size,
  };
}
