/**
 * レシート・切符スキャン処理エンジン（完全オフライン・外部ライブラリ不使用）
 * - 画像読込（EXIF向き補正・メモリ安全なリサイズ）
 * - 四隅自動認識（文字消しモルフォロジー＋照明平面背景モデル＋勾配方向付きHough直線検出
 *   ＋マルチセグメンテーション＋4辺法線エッジ支持率＆内外コントラスト統合スコアリング＋辺直線リファイン）
 * - 3x3 射影変換（ホモグラフィ）＋バイリニア補間による台形補正
 * - 書類向け画質補正（くっきり／カラー／白黒）および WebP/JPEG 圧縮
 */

const MAX_WORKING_LONG_EDGE = 1600;
const ANALYSIS_MAX_DIM = 280;
const DEFAULT_OUTPUT_MAX_LONG_EDGE = 1200;
const DEFAULT_COMPRESSION_QUALITY = 0.78;

export const DEFAULT_RECEIPT_CORNERS = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

export const FULL_RECEIPT_CORNERS = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function cloneCorners(corners) {
  return corners.map((pt) => ({
    x: Math.max(0, Math.min(1, Number(pt.x) || 0)),
    y: Math.max(0, Math.min(1, Number(pt.y) || 0)),
  }));
}

/**
 * 既存の頂点対応（TL起点）を保ったまま時計回り順（Canvas座標系で符号付き面積 > 0）を保証する
 * @param {Array<{x: number, y: number}>} corners
 * @returns {Array<{x: number, y: number}>}
 */
export function ensureCornersClockwise(corners) {
  const pts = cloneCorners(corners);
  if (pts.length !== 4) return pts;
  let twiceArea = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    twiceArea += a.x * b.y - b.x * a.y;
  }
  if (twiceArea < 0) {
    return [pts[0], pts[3], pts[2], pts[1]];
  }
  return pts;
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
   四隅自動認識（ハイブリッド：文字消し＋照明補正背景モデル＋勾配Hough＋辺リファイン）
   ========================================================================== */

const HOUGH_NUM_THETA = 180;
const HOUGH_COS = new Float32Array(HOUGH_NUM_THETA);
const HOUGH_SIN = new Float32Array(HOUGH_NUM_THETA);
for (let t = 0; t < HOUGH_NUM_THETA; t += 1) {
  const rad = (t * Math.PI) / 180;
  HOUGH_COS[t] = Math.cos(rad);
  HOUGH_SIN[t] = Math.sin(rad);
}

function computeOtsuThreshold(arrU8) {
  const hist = new Uint32Array(256);
  const total = arrU8.length;
  for (let i = 0; i < total; i += 1) {
    hist[arrU8[i]] += 1;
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
    const diff = sumBg / wBg - (sumAll - sumBg) / wFg;
    const betweenVar = wBg * wFg * diff * diff;
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      bestThreshold = t;
    }
  }
  return bestThreshold;
}

/**
 * 分離可能1Dモルフォロジー（最大値＝膨張 / 最小値＝収縮）
 */
function separableMorph1D(src, w, h, radius, isMax) {
  const tmp = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const x0 = x - radius > 0 ? x - radius : 0;
      const x1 = x + radius < w - 1 ? x + radius : w - 1;
      let best = src[row + x0];
      if (isMax) {
        for (let k = x0 + 1; k <= x1; k += 1) {
          const v = src[row + k];
          if (v > best) best = v;
        }
      } else {
        for (let k = x0 + 1; k <= x1; k += 1) {
          const v = src[row + k];
          if (v < best) best = v;
        }
      }
      tmp[row + x] = best;
    }
  }

  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const y0 = y - radius > 0 ? y - radius : 0;
    const y1 = y + radius < h - 1 ? y + radius : h - 1;
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      let best = tmp[y0 * w + x];
      if (isMax) {
        for (let r = y0 + 1; r <= y1; r += 1) {
          const v = tmp[r * w + x];
          if (v > best) best = v;
        }
      } else {
        for (let r = y0 + 1; r <= y1; r += 1) {
          const v = tmp[r * w + x];
          if (v < best) best = v;
        }
      }
      out[row + x] = best;
    }
  }
  return out;
}

function grayCloseFloat(src, w, h, radius = 4) {
  const dilated = separableMorph1D(src, w, h, radius, true);
  return separableMorph1D(dilated, w, h, radius, false);
}

function grayOpenFloat(src, w, h, radius = 4) {
  const eroded = separableMorph1D(src, w, h, radius, false);
  return separableMorph1D(eroded, w, h, radius, true);
}

function blurFloat3x3(src, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < h ? y + 1 : h - 1;
    const row = y * w;
    const rowUp = ym1 * w;
    const rowDn = yp1 * w;
    for (let x = 0; x < w; x += 1) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < w ? x + 1 : w - 1;
      out[row + x] =
        (src[rowUp + xm1] +
          src[rowUp + x] * 2 +
          src[rowUp + xp1] +
          src[row + xm1] * 2 +
          src[row + x] * 4 +
          src[row + xp1] * 2 +
          src[rowDn + xm1] +
          src[rowDn + x] * 2 +
          src[rowDn + xp1]) *
        0.0625;
    }
  }
  return out;
}

function computeSobelGrad(src, w, h) {
  const len = w * h;
  const gx = new Float32Array(len);
  const gy = new Float32Array(len);
  const mag = new Float32Array(len);
  for (let y = 1; y < h - 1; y += 1) {
    const rUp = (y - 1) * w;
    const rMid = y * w;
    const rDn = (y + 1) * w;
    for (let x = 1; x < w - 1; x += 1) {
      const vx =
        -src[rUp + x - 1] +
        src[rUp + x + 1] -
        src[rMid + x - 1] * 2 +
        src[rMid + x + 1] * 2 -
        src[rDn + x - 1] +
        src[rDn + x + 1];
      const vy =
        -src[rUp + x - 1] -
        src[rUp + x] * 2 -
        src[rUp + x + 1] +
        src[rDn + x - 1] +
        src[rDn + x] * 2 +
        src[rDn + x + 1];
      const idx = rMid + x;
      gx[idx] = vx;
      gy[idx] = vy;
      mag[idx] = Math.hypot(vx, vy);
    }
  }
  return { gx, gy, mag };
}

/**
 * 256ビンヒストグラムで O(N) の高速パーセンタイル算出（内側2px除外）
 */
function computeInnerPercentile(arr, w, h, percentile) {
  let maxVal = 0;
  for (let y = 2; y < h - 2; y += 1) {
    const row = y * w;
    for (let x = 2; x < w - 2; x += 1) {
      const v = arr[row + x];
      if (v > maxVal) maxVal = v;
    }
  }
  if (maxVal <= 1e-6) return 0;

  const bins = 256;
  const hist = new Uint32Array(bins);
  const scale = (bins - 1) / maxVal;
  let total = 0;
  for (let y = 2; y < h - 2; y += 1) {
    const row = y * w;
    for (let x = 2; x < w - 2; x += 1) {
      const b = Math.min(bins - 1, Math.floor(arr[row + x] * scale));
      hist[b] += 1;
      total += 1;
    }
  }
  const target = Math.floor(total * percentile);
  let acc = 0;
  for (let b = 0; b < bins; b += 1) {
    acc += hist[b];
    if (acc >= target) {
      return (b / (bins - 1)) * maxVal;
    }
  }
  return maxVal;
}

function medianOfValues(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function samplePatchMedianRgb(rArr, gArr, bArr, w, x0, y0, x1, y1) {
  const rs = [];
  const gs = [];
  const bs = [];
  for (let y = y0; y < y1; y += 1) {
    const row = y * w;
    for (let x = x0; x < x1; x += 1) {
      const idx = row + x;
      rs.push(rArr[idx]);
      gs.push(gArr[idx]);
      bs.push(bArr[idx]);
    }
  }
  return [medianOfValues(rs), medianOfValues(gs), medianOfValues(bs)];
}

function cross2D(o, a, b) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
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

function simplifyClosedPolygon(pts, maxVertices = 20) {
  if (pts.length <= maxVertices) return pts;
  const cur = [...pts];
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

function findBestQuadFromHull(hull) {
  if (!hull || hull.length < 4) return null;
  const pts = simplifyClosedPolygon(hull, 20);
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
  return [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ];
}

function extractComponentQuads(mask, w, h, maxComps = 2) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const minArea = w * h * 0.04;
  const comps = [];

  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      const start = row + x;
      if (!mask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let count = 0;
      let borderTouch = 0;
      const boundary = [];

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % w;
        const cy = (idx - cx) / w;
        count += 1;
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

      if (count < minArea || boundary.length < 8) continue;
      const perimRatio = borderTouch / (2 * (w + h));
      if (perimRatio > 0.55 && count > w * h * 0.72) continue;

      const score = count * (1 - Math.min(0.6, perimRatio * 0.8));
      comps.push({ score, boundary });
    }
  }

  comps.sort((a, b) => b.score - a.score);
  const quads = [];
  const limit = Math.min(maxComps, comps.length);
  for (let i = 0; i < limit; i += 1) {
    const hull = computeConvexHull(comps[i].boundary);
    const quad = findBestQuadFromHull(hull);
    if (quad) {
      quads.push(orderCornersClockwise(quad));
    }
  }
  return quads;
}

function intersectLines(l1, l2) {
  const det = l1.c * l2.s - l2.c * l1.s;
  if (Math.abs(det) < 1e-4) return null;
  return {
    x: (l1.rho * l2.s - l2.rho * l1.s) / det,
    y: (l1.c * l2.rho - l2.c * l1.rho) / det,
  };
}

/**
 * 勾配方向付き Hough 変換で強い直線を抽出し、4直線の交点から候補四角形を生成する
 */
function buildHoughCandidates(gx, gy, mag, w, h) {
  const edgeThresh = Math.max(14, computeInnerPercentile(mag, w, h, 0.9));
  const diag = Math.hypot(w, h);
  const rhoStep = 2;
  const numRho = Math.ceil((2 * diag) / rhoStep) + 1;
  const rhoOffset = diag;
  const acc = new Float32Array(HOUGH_NUM_THETA * numRho);

  const voteOffsets = [
    [-3, 0.25],
    [-2, 0.55],
    [-1, 0.85],
    [0, 1.0],
    [1, 0.85],
    [2, 0.55],
    [3, 0.25],
  ];

  let maxVote = 0;
  for (let y = 2; y < h - 2; y += 1) {
    const row = y * w;
    for (let x = 2; x < w - 2; x += 1) {
      const idx = row + x;
      const m = mag[idx];
      if (m < edgeThresh) continue;

      const ang = Math.atan2(gy[idx], gx[idx]);
      // 勾配方向での1px非極大抑制（NMS）
      const dx = Math.round(Math.cos(ang));
      const dy = Math.round(Math.sin(ang));
      if (m < mag[(y + dy) * w + (x + dx)] || m < mag[(y - dy) * w + (x - dx)]) {
        continue;
      }

      let deg = Math.round((ang * 180) / Math.PI) % 180;
      if (deg < 0) deg += 180;

      for (let v = 0; v < voteOffsets.length; v += 1) {
        let ti = deg + voteOffsets[v][0];
        if (ti < 0) ti += 180;
        else if (ti >= 180) ti -= 180;

        const rho = x * HOUGH_COS[ti] + y * HOUGH_SIN[ti];
        const ri = Math.round((rho + rhoOffset) / rhoStep);
        if (ri >= 0 && ri < numRho) {
          const binIdx = ti * numRho + ri;
          const nextVal = acc[binIdx] + m * voteOffsets[v][1];
          acc[binIdx] = nextVal;
          if (nextVal > maxVote) maxVote = nextVal;
        }
      }
    }
  }

  if (maxVote <= 0) return [];

  const minVote = maxVote * 0.2;
  const strongBins = [];
  for (let i = 0; i < acc.length; i += 1) {
    if (acc[i] >= minVote) {
      strongBins.push(i);
    }
  }
  strongBins.sort((a, b) => acc[b] - acc[a]);

  const peaks = [];
  const scanLimit = Math.min(strongBins.length, 2000);
  for (let i = 0; i < scanLimit; i += 1) {
    const binIdx = strongBins[i];
    const ti = Math.floor(binIdx / numRho);
    const ri = binIdx - ti * numRho;
    const rho = ri * rhoStep - rhoOffset;

    let tooClose = false;
    for (let k = 0; k < peaks.length; k += 1) {
      const p = peaks[k];
      const dAng = Math.abs(ti - p.ti);
      if (dAng <= 8 && Math.abs(rho - p.rho) <= 12) {
        tooClose = true;
        break;
      }
      if (180 - dAng <= 8 && Math.abs(rho + p.rho) <= 12) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      peaks.push({
        val: acc[binIdx],
        ti,
        rho,
        c: HOUGH_COS[ti],
        s: HOUGH_SIN[ti],
      });
      if (peaks.length >= 18) break;
    }
  }

  if (peaks.length < 4) return [];

  const minDim = Math.min(w, h);
  const maxDim = Math.max(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const pairs = [];

  for (let i = 0; i < peaks.length; i += 1) {
    const l1 = peaks[i];
    for (let j = i + 1; j < peaks.length; j += 1) {
      let c2 = peaks[j].c;
      let s2 = peaks[j].s;
      let r2 = peaks[j].rho;
      let dot = l1.c * c2 + l1.s * s2;
      if (dot < 0) {
        c2 = -c2;
        s2 = -s2;
        r2 = -r2;
        dot = -dot;
      }
      const angDiff = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
      if (angDiff > 22) continue;

      const d1 = l1.c * cx + l1.s * cy - l1.rho;
      const d2 = c2 * cx + s2 * cy - r2;
      const dist = Math.abs(d1 - d2);
      if (dist < minDim * 0.16 || dist > maxDim * 0.96) continue;

      const avgC = (l1.c + c2) * 0.5;
      const avgS = (l1.s + s2) * 0.5;
      const norm = Math.hypot(avgC, avgS) || 1;
      pairs.push({
        vote: l1.val + peaks[j].val,
        a: { c: l1.c, s: l1.s, rho: l1.rho },
        b: { c: c2, s: s2, rho: r2 },
        ac: avgC / norm,
        as: avgS / norm,
      });
    }
  }

  pairs.sort((a, b) => b.vote - a.vote);
  const topPairs = pairs.slice(0, 28);

  const quads = [];
  const marginX = w * 0.04;
  const marginY = h * 0.04;
  for (let i = 0; i < topPairs.length; i += 1) {
    const pA = topPairs[i];
    for (let j = i + 1; j < topPairs.length; j += 1) {
      const pB = topPairs[j];
      const cosAng = Math.abs(pA.ac * pB.ac + pA.as * pB.as);
      const interAng = (Math.acos(Math.max(-1, Math.min(1, cosAng))) * 180) / Math.PI;
      if (interAng < 52 || interAng > 128) continue;

      const pt0 = intersectLines(pA.a, pB.a);
      const pt1 = intersectLines(pA.a, pB.b);
      const pt2 = intersectLines(pA.b, pB.b);
      const pt3 = intersectLines(pA.b, pB.a);
      if (!pt0 || !pt1 || !pt2 || !pt3) continue;

      const pts = [pt0, pt1, pt2, pt3];
      let outOfBounds = false;
      for (let k = 0; k < 4; k += 1) {
        if (
          pts[k].x < -marginX ||
          pts[k].x > w + marginX ||
          pts[k].y < -marginY ||
          pts[k].y > h + marginY
        ) {
          outOfBounds = true;
          break;
        }
      }
      if (outOfBounds) continue;

      const clamped = pts.map((p) => ({
        x: Math.max(1, Math.min(w - 2, p.x)),
        y: Math.max(1, Math.min(h - 2, p.y)),
      }));
      quads.push(orderCornersClockwise(clamped));
    }
  }
  return quads;
}

/**
 * 候補四角形を「4辺の法線エッジ支持率＋内外色コントラスト＋内部均一性＋形状」で統合評価する
 */
function scoreQuadCandidate(rawQuad, gx, gy, mag, magRef, rSmooth, gSmooth, bSmooth, w, h) {
  if (!rawQuad || rawQuad.length !== 4) return null;
  const q = orderCornersClockwise(rawQuad);
  const area = quadArea(q[0], q[1], q[2], q[3]);
  const areaRatio = area / (w * h);
  if (areaRatio < 0.05 || areaRatio > 0.965) return null;

  let anglePen = 0;
  const minDim = Math.min(w, h);
  for (let i = 0; i < 4; i += 1) {
    const prev = q[(i + 3) % 4];
    const curr = q[i];
    const next = q[(i + 1) % 4];
    if (cross2D(prev, curr, next) <= 0) return null;

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < minDim * 0.12 || l2 < minDim * 0.12) return null;

    const cosV = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const deg = (Math.acos(cosV) * 180) / Math.PI;
    if (deg < 45 || deg > 135) return null;
    anglePen += Math.abs(90 - deg);
  }

  let borderCorners = 0;
  for (let i = 0; i < 4; i += 1) {
    const p = q[i];
    if (p.x <= w * 0.018 || p.x >= w * 0.982 || p.y <= h * 0.018 || p.y >= h * 0.982) {
      borderCorners += 1;
    }
  }

  const cxQ = (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25;
  const cyQ = (q[0].y + q[1].y + q[2].y + q[3].y) * 0.25;
  const edgeScores = [];
  const contrastScores = [];
  const inR = [];
  const inG = [];
  const inB = [];
  const refDenom = Math.max(10, magRef);

  for (let i = 0; i < 4; i += 1) {
    const p1 = q[i];
    const p2 = q[(i + 1) % 4];
    const ex = p2.x - p1.x;
    const ey = p2.y - p1.y;
    const elen = Math.hypot(ex, ey);
    if (elen < 8) return null;

    let nx = -ey / elen;
    let ny = ex / elen;
    const midx = (p1.x + p2.x) * 0.5;
    const midy = (p1.y + p2.y) * 0.5;
    if ((cxQ - midx) * nx + (cyQ - midy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    const samples = 22;
    let hitCount = 0;
    let strengthSum = 0;
    let contrastSum = 0;
    let cSamples = 0;

    for (let s = 0; s < samples; s += 1) {
      const t = 0.08 + 0.84 * (s / (samples - 1));
      const sx = p1.x + ex * t;
      const sy = p1.y + ey * t;

      let bestAlign = 0;
      for (let d = -2; d <= 2; d += 1) {
        const px = Math.round(sx + nx * d);
        const py = Math.round(sy + ny * d);
        if (px >= 1 && px < w - 1 && py >= 1 && py < h - 1) {
          const idx = py * w + px;
          const m = mag[idx];
          if (m > 1e-3) {
            const proj = Math.abs(gx[idx] * nx + gy[idx] * ny);
            const cosAlign = proj / m;
            const aligned = proj * cosAlign * cosAlign;
            if (aligned > bestAlign) bestAlign = aligned;
          }
        }
      }
      const normS = Math.min(1, bestAlign / refDenom);
      strengthSum += normS;
      if (normS >= 0.28) hitCount += 1;

      if (s % 2 === 0) {
        const ix = Math.round(sx + nx * 5);
        const iy = Math.round(sy + ny * 5);
        const ox = Math.round(sx - nx * 5);
        const oy = Math.round(sy - ny * 5);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h && ox >= 0 && ox < w && oy >= 0 && oy < h) {
          const iIdx = iy * w + ix;
          const oIdx = oy * w + ox;
          const dr = rSmooth[iIdx] - rSmooth[oIdx];
          const dg = gSmooth[iIdx] - gSmooth[oIdx];
          const db = bSmooth[iIdx] - bSmooth[oIdx];
          const cdiff = Math.hypot(dr, dg, db);
          contrastSum += Math.min(1, cdiff / 36);
          inR.push(rSmooth[iIdx]);
          inG.push(gSmooth[iIdx]);
          inB.push(bSmooth[iIdx]);
          cSamples += 1;
        }
      }
    }

    const cov = hitCount / samples;
    const avgSt = strengthSum / samples;
    edgeScores.push(cov * 0.65 + avgSt * 0.35);
    contrastScores.push(contrastSum / Math.max(1, cSamples));
  }

  const sortedEs = [...edgeScores].sort((a, b) => a - b);
  const edgeScore =
    sortedEs[0] * 0.35 +
    sortedEs[1] * 0.25 +
    ((edgeScores[0] + edgeScores[1] + edgeScores[2] + edgeScores[3]) * 0.25) * 0.4;

  const sortedCs = [...contrastScores].sort((a, b) => a - b);
  const contrastScore =
    sortedCs[0] * 0.35 +
    ((contrastScores[0] + contrastScores[1] + contrastScores[2] + contrastScores[3]) * 0.25) * 0.65;

  let uniformScore = 0.5;
  if (inR.length >= 4) {
    const stdOf = (arr) => {
      let mean = 0;
      for (let i = 0; i < arr.length; i += 1) mean += arr[i];
      mean /= arr.length;
      let v = 0;
      for (let i = 0; i < arr.length; i += 1) {
        const d = arr[i] - mean;
        v += d * d;
      }
      return Math.sqrt(v / arr.length);
    };
    const meanStd = (stdOf(inR) + stdOf(inG) + stdOf(inB)) / 3;
    uniformScore = Math.max(0, 1 - meanStd / 48);
  }

  const rectScore = Math.max(0, 1 - anglePen / 160);
  const areaScore =
    areaRatio < 0.45
      ? Math.min(1, areaRatio / 0.45)
      : Math.max(0.35, 1 - Math.max(0, areaRatio - 0.8) * 2.5);
  const centerDist = Math.hypot(cxQ / w - 0.5, cyQ / h - 0.5);
  const centerScore = Math.max(0, 1 - centerDist * 1.2);
  const borderPen = borderCorners >= 4 ? 0.24 : borderCorners === 3 ? 0.08 : 0;

  const total =
    edgeScore * 0.46 +
    contrastScore * 0.22 +
    rectScore * 0.13 +
    uniformScore * 0.09 +
    areaScore * 0.06 +
    centerScore * 0.04 -
    borderPen;

  return { score: total, quad: q };
}

/**
 * 候補四角形の4辺近傍から法線整合エッジ点を集め、ロバスト直線フィッティング（IRLS）で精密化する
 */
function refineQuadEdges(quad, gx, gy, mag, magRef, w, h) {
  const q = orderCornersClockwise(quad);
  const cxQ = (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25;
  const cyQ = (q[0].y + q[1].y + q[2].y + q[3].y) * 0.25;
  const band = Math.max(4, Math.round(Math.min(w, h) * 0.035));
  const minEdgeVal = Math.max(8, magRef * 0.22);
  const maxTiltCos = Math.cos((12 * Math.PI) / 180);
  const fittedLines = [];

  for (let i = 0; i < 4; i += 1) {
    const p1 = q[i];
    const p2 = q[(i + 1) % 4];
    const ex = p2.x - p1.x;
    const ey = p2.y - p1.y;
    const elen = Math.hypot(ex, ey);
    if (elen < 10) return null;

    let nx = -ey / elen;
    let ny = ex / elen;
    const midx = (p1.x + p2.x) * 0.5;
    const midy = (p1.y + p2.y) * 0.5;
    if ((cxQ - midx) * nx + (cyQ - midy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    const pts = [];
    const baseWeights = [];
    const samples = 30;
    for (let s = 0; s < samples; s += 1) {
      const t = 0.07 + 0.86 * (s / (samples - 1));
      const sx = p1.x + ex * t;
      const sy = p1.y + ey * t;
      let bestVal = 0;
      let bestX = 0;
      let bestY = 0;
      let found = false;

      for (let d = -band; d <= band; d += 1) {
        const px = Math.round(sx + nx * d);
        const py = Math.round(sy + ny * d);
        if (px >= 1 && px < w - 1 && py >= 1 && py < h - 1) {
          const idx = py * w + px;
          const m = mag[idx];
          if (m > 1e-3) {
            const proj = Math.abs(gx[idx] * nx + gy[idx] * ny);
            const cosA = proj / m;
            const val = proj * cosA * cosA;
            if (val > bestVal) {
              bestVal = val;
              bestX = px;
              bestY = py;
              found = true;
            }
          }
        }
      }
      if (found && bestVal >= minEdgeVal) {
        pts.push({ x: bestX, y: bestY });
        baseWeights.push(bestVal);
      }
    }

    if (pts.length < 6) {
      fittedLines.push({ c: nx, s: ny, rho: nx * p1.x + ny * p1.y });
      continue;
    }

    const weights = Float64Array.from(baseWeights);
    let curNx = nx;
    let curNy = ny;
    let curRho = nx * p1.x + ny * p1.y;

    for (let iter = 0; iter < 3; iter += 1) {
      let wSum = 0;
      let mx = 0;
      let my = 0;
      for (let k = 0; k < pts.length; k += 1) {
        const wk = weights[k];
        wSum += wk;
        mx += pts[k].x * wk;
        my += pts[k].y * wk;
      }
      if (wSum <= 1e-9) break;
      mx /= wSum;
      my /= wSum;

      let sxx = 0;
      let syy = 0;
      let sxy = 0;
      for (let k = 0; k < pts.length; k += 1) {
        const wk = weights[k];
        const dx = pts[k].x - mx;
        const dy = pts[k].y - my;
        sxx += wk * dx * dx;
        syy += wk * dy * dy;
        sxy += wk * dx * dy;
      }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI * 0.5;
      let candNx = Math.cos(ang);
      let candNy = Math.sin(ang);
      if (candNx * nx + candNy * ny < 0) {
        candNx = -candNx;
        candNy = -candNy;
      }
      if (candNx * nx + candNy * ny < maxTiltCos) break;

      curNx = candNx;
      curNy = candNy;
      curRho = curNx * mx + curNy * my;

      for (let k = 0; k < pts.length; k += 1) {
        const res = Math.abs(pts[k].x * curNx + pts[k].y * curNy - curRho);
        weights[k] = baseWeights[k] / (1 + (res / 1.8) * (res / 1.8));
      }
    }

    fittedLines.push({ c: curNx, s: curNy, rho: curRho });
  }

  const newPts = [];
  for (let i = 0; i < 4; i += 1) {
    const pt = intersectLines(fittedLines[i], fittedLines[(i + 1) % 4]);
    if (!pt) return null;
    if (pt.x < -w * 0.04 || pt.x > w * 1.04 || pt.y < -h * 0.04 || pt.y > h * 1.04) {
      return null;
    }
    newPts.push({
      x: Math.max(1, Math.min(w - 2, pt.x)),
      y: Math.max(1, Math.min(h - 2, pt.y)),
    });
  }
  return orderCornersClockwise(newPts);
}

function areQuadsSimilar(qA, qB, w, h) {
  let sum = 0;
  for (let i = 0; i < 4; i += 1) {
    sum += Math.hypot((qA[i].x - qB[i].x) / w, (qA[i].y - qB[i].y) / h);
  }
  return sum * 0.25 < 0.045;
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
  const w = Math.max(40, Math.round(srcW * scale));
  const h = Math.max(40, Math.round(srcH * scale));
  const len = w * h;

  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h).data;
  tmp.width = 0;
  tmp.height = 0;

  const rRaw = new Float32Array(len);
  const gRaw = new Float32Array(len);
  const bRaw = new Float32Array(len);
  for (let i = 0, p = 0; i < len; i += 1, p += 4) {
    rRaw[i] = imgData[p];
    gRaw[i] = imgData[p + 1];
    bRaw[i] = imgData[p + 2];
  }

  // 1. 外周8パッチ＋四隅の背景色サンプルから照明グラデーション平面を推定（外れ隅は中央値で自動補正）
  const bw = Math.max(3, Math.round(w * 0.05));
  const bh = Math.max(3, Math.round(h * 0.05));
  const midX0 = Math.max(0, (w >> 1) - (bw >> 1));
  const midY0 = Math.max(0, (h >> 1) - (bh >> 1));
  const cornerColors = [
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, 0, 0, bw, bh),
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, w - bw, 0, w, bh),
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, w - bw, h - bh, w, h),
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, 0, h - bh, bw, h),
  ];
  const borderSamples = [
    ...cornerColors,
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, midX0, 0, midX0 + bw, bh),
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, w - bw, midY0, w, midY0 + bh),
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, midX0, h - bh, midX0 + bw, h),
    samplePatchMedianRgb(rRaw, gRaw, bRaw, w, 0, midY0, bw, midY0 + bh),
  ];
  const medRgb = [
    medianOfValues(borderSamples.map((c) => c[0])),
    medianOfValues(borderSamples.map((c) => c[1])),
    medianOfValues(borderSamples.map((c) => c[2])),
  ];
  for (let k = 0; k < 4; k += 1) {
    const d = Math.hypot(
      cornerColors[k][0] - medRgb[0],
      cornerColors[k][1] - medRgb[1],
      cornerColors[k][2] - medRgb[2]
    );
    if (d > 45) cornerColors[k] = medRgb;
  }
  const [cTL, cTR, cBR, cBL] = cornerColors;

  const bgR = new Float32Array(len);
  const bgG = new Float32Array(len);
  const bgB = new Float32Array(len);
  const bgGray = new Float32Array(len);
  const invW = 1 / Math.max(1, w - 1);
  const invH = 1 / Math.max(1, h - 1);

  for (let y = 0; y < h; y += 1) {
    const v = y * invH;
    const iv = 1 - v;
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const u = x * invW;
      const iu = 1 - u;
      const wTL = iu * iv;
      const wTR = u * iv;
      const wBR = u * v;
      const wBL = iu * v;
      const rr = wTL * cTL[0] + wTR * cTR[0] + wBR * cBR[0] + wBL * cBL[0];
      const gg = wTL * cTL[1] + wTR * cTR[1] + wBR * cBR[1] + wBL * cBL[1];
      const bb = wTL * cTL[2] + wTR * cTR[2] + wBR * cBR[2] + wBL * cBL[2];
      const idx = row + x;
      bgR[idx] = rr;
      bgG[idx] = gg;
      bgB[idx] = bb;
      bgGray[idx] = 0.299 * rr + 0.587 * gg + 0.114 * bb;
    }
  }

  // 2. RGB各チャンネルの文字消しクロージング（白紙上の黒文字・バーコードを除去して紙面を均一化）
  const rSmooth = blurFloat3x3(grayCloseFloat(rRaw, w, h, 4), w, h);
  const gSmooth = blurFloat3x3(grayCloseFloat(gRaw, w, h, 4), w, h);
  const bSmooth = blurFloat3x3(grayCloseFloat(bRaw, w, h, 4), w, h);

  const grayClosed = new Float32Array(len);
  const brightDiffRaw = new Float32Array(len);
  const colorDistRaw = new Float32Array(len);
  const chromaDiffRaw = new Float32Array(len);

  for (let i = 0; i < len; i += 1) {
    const rr = rSmooth[i];
    const gg = gSmooth[i];
    const bb = bSmooth[i];
    const gc = 0.299 * rr + 0.587 * gg + 0.114 * bb;
    grayClosed[i] = gc;

    // 影を除外した「背景平面より明るい差分」（白い机＋白レシート＋ドロップシャドウ対策）
    const bd = gc - bgGray[i];
    brightDiffRaw[i] = bd > 0 ? bd : 0;

    // 照明補正済み背景色距離
    colorDistRaw[i] = Math.hypot(rr - bgR[i], gg - bgG[i], bb - bgB[i]);

    // 影に不変な色度差（木目・カラー切符の分離に有効）
    const rgbSum = Math.max(20, rr + gg + bb);
    const bgSum = Math.max(20, bgR[i] + bgG[i] + bgB[i]);
    chromaDiffRaw[i] =
      (Math.abs(rr / rgbSum - bgR[i] / bgSum) +
        Math.abs(gg / rgbSum - bgG[i] / bgSum) +
        Math.abs(bb / rgbSum - bgB[i] / bgSum)) *
      255;
  }

  const brightDiff = blurFloat3x3(brightDiffRaw, w, h);
  const colorDist = blurFloat3x3(colorDistRaw, w, h);
  const chromaDiff = blurFloat3x3(chromaDiffRaw, w, h);

  // 2b. 中央が背景より暗い場合（濃い色の切符・黒系カード上の白文字）向けオープニング＋暗さ差分マップ
  const rawGray = new Float32Array(len);
  let centerRawSum = 0;
  let centerBgSum = 0;
  let centerCnt = 0;
  const cy0 = Math.floor(h * 0.25);
  const cy1 = Math.ceil(h * 0.75);
  const cx0 = Math.floor(w * 0.25);
  const cx1 = Math.ceil(w * 0.75);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = row + x;
      const gVal = 0.299 * rRaw[idx] + 0.587 * gRaw[idx] + 0.114 * bRaw[idx];
      rawGray[idx] = gVal;
      if (y >= cy0 && y < cy1 && x >= cx0 && x < cx1) {
        centerRawSum += gVal;
        centerBgSum += bgGray[idx];
        centerCnt += 1;
      }
    }
  }
  const isDarkSubject =
    centerCnt > 0 && centerRawSum / centerCnt < centerBgSum / centerCnt - 10;

  let darkDiff = null;
  let darkMax = 0;
  let gradDd = null;
  if (isDarkSubject) {
    const grayOpened = blurFloat3x3(grayOpenFloat(rawGray, w, h, 4), w, h);
    const darkDiffRaw = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      const dd = bgGray[i] - grayOpened[i];
      darkDiffRaw[i] = dd > 0 ? dd : 0;
    }
    darkDiff = blurFloat3x3(darkDiffRaw, w, h);
    const darkScaled = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      const v = darkDiff[i];
      if (v > darkMax) darkMax = v;
      darkScaled[i] = v * 1.4;
    }
    if (darkMax > 12) {
      gradDd = computeSobelGrad(darkScaled, w, h);
    }
  }

  // 3. マルチチャンネル勾配（RGB文字消し各ch + 符号付き輝度上昇 + 暗被写体時は暗さ差分の最大勾配）
  const brightScaled = new Float32Array(len);
  let brightMax = 0;
  for (let i = 0; i < len; i += 1) {
    const v = brightDiff[i];
    if (v > brightMax) brightMax = v;
    brightScaled[i] = v * 1.4;
  }

  const gradR = computeSobelGrad(rSmooth, w, h);
  const gradG = computeSobelGrad(gSmooth, w, h);
  const gradB = computeSobelGrad(bSmooth, w, h);
  const gradBd = computeSobelGrad(brightScaled, w, h);

  const gx = new Float32Array(len);
  const gy = new Float32Array(len);
  const mag = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    let bestM = gradR.mag[i];
    let bestX = gradR.gx[i];
    let bestY = gradR.gy[i];
    if (gradG.mag[i] > bestM) {
      bestM = gradG.mag[i];
      bestX = gradG.gx[i];
      bestY = gradG.gy[i];
    }
    if (gradB.mag[i] > bestM) {
      bestM = gradB.mag[i];
      bestX = gradB.gx[i];
      bestY = gradB.gy[i];
    }
    if (gradBd.mag[i] > bestM) {
      bestM = gradBd.mag[i];
      bestX = gradBd.gx[i];
      bestY = gradBd.gy[i];
    }
    if (gradDd && gradDd.mag[i] > bestM) {
      bestM = gradDd.mag[i];
      bestX = gradDd.gx[i];
      bestY = gradDd.gy[i];
    }
    mag[i] = bestM;
    gx[i] = bestX;
    gy[i] = bestY;
  }
  const magRef = Math.max(16, computeInnerPercentile(mag, w, h, 0.96));

  const candidates = [];
  const pushAll = (list) => {
    for (let i = 0; i < list.length; i += 1) candidates.push(list[i]);
  };

  // 検出器A: 勾配方向付き Hough 直線検出（全体マルチch ＋ 影除去輝度上昇 ＋ 暗被写体専用）
  pushAll(buildHoughCandidates(gx, gy, mag, w, h));
  if (brightMax > 12) {
    pushAll(buildHoughCandidates(gradBd.gx, gradBd.gy, gradBd.mag, w, h));
  }
  if (gradDd) {
    pushAll(buildHoughCandidates(gradDd.gx, gradDd.gy, gradDd.mag, w, h));
  }

  // 検出器B1: 影除去・符号付き輝度上昇マップ（白机・影付き白レシート向け）
  const mask = new Uint8Array(len);
  const normalizeToU8 = (src, maxV) => {
    const out = new Uint8Array(len);
    const inv = 255 / Math.max(1, maxV);
    for (let i = 0; i < len; i += 1) {
      const v = Math.round(src[i] * inv);
      out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    return out;
  };

  if (brightMax > 10) {
    const bdU8 = normalizeToU8(brightDiff, brightMax);
    const bdT = computeOtsuThreshold(bdU8);
    for (const factor of [0.7, 1.0, 1.25]) {
      const t = Math.max(15, Math.min(240, Math.round(bdT * factor)));
      for (let i = 0; i < len; i += 1) mask[i] = bdU8[i] >= t ? 1 : 0;
      pushAll(extractComponentQuads(mask, w, h, 2));
    }
  }

  // 検出器B1b: 暗い被写体（濃い切符・黒カード上の白文字）向け暗さ差分マップ
  if (darkDiff && darkMax > 10) {
    const ddU8 = normalizeToU8(darkDiff, darkMax);
    const ddT = computeOtsuThreshold(ddU8);
    for (const factor of [0.75, 1.0, 1.25]) {
      const t = Math.max(15, Math.min(240, Math.round(ddT * factor)));
      for (let i = 0; i < len; i += 1) mask[i] = ddU8[i] >= t ? 1 : 0;
      pushAll(extractComponentQuads(mask, w, h, 2));
    }
  }

  // 検出器B2: 照明補正済み背景色距離マップ（Otsu 3段階）
  let cdMax = 0;
  for (let i = 0; i < len; i += 1) if (colorDist[i] > cdMax) cdMax = colorDist[i];
  if (cdMax > 10) {
    const cdU8 = normalizeToU8(colorDist, cdMax);
    const cdT = computeOtsuThreshold(cdU8);
    for (const factor of [0.75, 1.0, 1.25]) {
      const t = Math.max(18, Math.min(240, Math.round(cdT * factor)));
      for (let i = 0; i < len; i += 1) mask[i] = cdU8[i] >= t ? 1 : 0;
      pushAll(extractComponentQuads(mask, w, h, 2));
    }
  }

  // 検出器B3: 影不変の色度差マップ（木目・カラー切符向け）
  let chMax = 0;
  for (let i = 0; i < len; i += 1) if (chromaDiff[i] > chMax) chMax = chromaDiff[i];
  if (chMax > 12) {
    const chU8 = normalizeToU8(chromaDiff, chMax);
    const chT = Math.max(20, computeOtsuThreshold(chU8));
    for (let i = 0; i < len; i += 1) mask[i] = chU8[i] >= chT ? 1 : 0;
    pushAll(extractComponentQuads(mask, w, h, 2));
  }

  // 検出器B4: 文字消しグレースケール Otsu（明・暗両極性）
  const gcU8 = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    const v = Math.round(grayClosed[i]);
    gcU8[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  const gcT = computeOtsuThreshold(gcU8);
  for (let i = 0; i < len; i += 1) mask[i] = gcU8[i] >= gcT ? 1 : 0;
  pushAll(extractComponentQuads(mask, w, h, 1));
  for (let i = 0; i < len; i += 1) mask[i] = gcU8[i] <= gcT ? 1 : 0;
  pushAll(extractComponentQuads(mask, w, h, 1));

  // 4. 統一スコアリング（4辺の法線エッジ支持率＋内外コントラスト＋形状）
  const scored = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const res = scoreQuadCandidate(
      candidates[i],
      gx,
      gy,
      mag,
      magRef,
      rSmooth,
      gSmooth,
      bSmooth,
      w,
      h
    );
    if (res) scored.push(res);
  }

  if (scored.length === 0) {
    return { corners: cloneCorners(DEFAULT_RECEIPT_CORNERS), detected: false };
  }

  scored.sort((a, b) => b.score - a.score);

  // 5. 多様な上位4候補をIRLS直線フィッティングで辺リファインし最良を採用
  let best = scored[0];
  const diverseTop = [];
  for (let i = 0; i < scored.length && diverseTop.length < 4; i += 1) {
    const cand = scored[i];
    if (!diverseTop.some((prev) => areQuadsSimilar(prev.quad, cand.quad, w, h))) {
      diverseTop.push(cand);
    }
  }

  for (let i = 0; i < diverseTop.length; i += 1) {
    const refined = refineQuadEdges(diverseTop[i].quad, gx, gy, mag, magRef, w, h);
    if (!refined) continue;
    const rRes = scoreQuadCandidate(
      refined,
      gx,
      gy,
      mag,
      magRef,
      rSmooth,
      gSmooth,
      bSmooth,
      w,
      h
    );
    if (rRes && rRes.score > best.score) {
      best = rRes;
    }
  }

  if (best.score < 0.3) {
    return { corners: cloneCorners(DEFAULT_RECEIPT_CORNERS), detected: false };
  }

  const normalized = best.quad.map((p) => ({
    x: Math.max(0.005, Math.min(0.995, p.x / w)),
    y: Math.max(0.005, Math.min(0.995, p.y / h)),
  }));
  return { corners: normalized, detected: true };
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

/**
 * 縮小グリッド上で「文字を除いた局所的な紙の明るさ（照明マップ）」を推定する
 */
function buildLocalIlluminationMap(data, w, h) {
  const scale = Math.min(1, 72 / Math.max(w, h));
  const sw = Math.max(12, Math.round(w * scale));
  const sh = Math.max(12, Math.round(h * scale));
  const grid = new Float32Array(sw * sh);

  // 各縮小セル内で明るい方の値（文字ではなく紙地の明るさ）をサンプリング
  for (let sy = 0; sy < sh; sy += 1) {
    const y0 = Math.floor((sy * h) / sh);
    const y1 = Math.max(y0 + 1, Math.floor(((sy + 1) * h) / sh));
    const stepY = Math.max(1, (y1 - y0) >> 2);
    for (let sx = 0; sx < sw; sx += 1) {
      const x0 = Math.floor((sx * w) / sw);
      const x1 = Math.max(x0 + 1, Math.floor(((sx + 1) * w) / sw));
      const stepX = Math.max(1, (x1 - x0) >> 2);

      let max1 = 0;
      let max2 = 0;
      for (let y = y0; y < y1; y += stepY) {
        const row = y * w;
        for (let x = x0; x < x1; x += stepX) {
          const idx = (row + x) << 2;
          const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          if (luma >= max1) {
            max2 = max1;
            max1 = luma;
          } else if (luma > max2) {
            max2 = luma;
          }
        }
      }
      grid[sy * sw + sx] = max2 > 0 ? (max1 + max2) * 0.5 : max1;
    }
  }

  // 大きな文字ブロックや暗いロゴが紙地推定に影響しないよう膨張→強めの平滑化
  const dilated = separableMorph1D(grid, sw, sh, 3, true);
  let smooth = blurFloat3x3(dilated, sw, sh);
  smooth = blurFloat3x3(smooth, sw, sh);
  smooth = blurFloat3x3(smooth, sw, sh);
  return { map: smooth, sw, sh };
}

function applyDocumentFilter(data, w, h, filterMode) {
  if (filterMode === 'original') return;

  // 1. 照明フラット化（Division Normalization：スマホの影や斜め照明ムラを除去）
  const { map: bgMap, sw, sh } = buildLocalIlluminationMap(data, w, h);
  const blend = filterMode === 'bw' ? 1.0 : 0.85;
  const maxGain = filterMode === 'bw' ? 2.5 : 2.25;
  const sxScale = (sw - 1) / Math.max(1, w - 1);
  const syScale = (sh - 1) / Math.max(1, h - 1);
  const hist = new Uint32Array(256);

  let idx = 0;
  for (let y = 0; y < h; y += 1) {
    const gy = y * syScale;
    const gy0 = gy | 0;
    const gy1 = gy0 + 1 < sh ? gy0 + 1 : sh - 1;
    const fy = gy - gy0;
    const ify = 1 - fy;
    const row0 = gy0 * sw;
    const row1 = gy1 * sw;

    for (let x = 0; x < w; x += 1) {
      const gx = x * sxScale;
      const gx0 = gx | 0;
      const gx1 = gx0 + 1 < sw ? gx0 + 1 : sw - 1;
      const fx = gx - gx0;
      const ifx = 1 - fx;

      const bgLuma =
        bgMap[row0 + gx0] * (ifx * ify) +
        bgMap[row0 + gx1] * (fx * ify) +
        bgMap[row1 + gx0] * (ifx * fy) +
        bgMap[row1 + gx1] * (fx * fy);

      const rawGain = 248 / Math.max(48, bgLuma);
      const clampedGain = rawGain < 0.85 ? 0.85 : rawGain > maxGain ? maxGain : rawGain;
      const effGain = 1 + (clampedGain - 1) * blend;

      let r = Math.round(data[idx] * effGain);
      let g = Math.round(data[idx + 1] * effGain);
      let b = Math.round(data[idx + 2] * effGain);
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;

      const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      hist[luma] += 1;
      idx += 4;
    }
  }

  // 2. フラット化後の仕上げレベル補正（黒文字を引き締め、紙地を白く整える）
  const pixelCount = w * h;
  const lowTarget = Math.floor(pixelCount * (filterMode === 'bw' ? 0.035 : 0.015));
  const highTarget = Math.floor(pixelCount * (filterMode === 'bw' ? 0.84 : 0.92));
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
  const span = Math.max(36, highVal - lowVal);
  const scale = 255 / span;

  if (filterMode === 'bw') {
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let norm = ((luma - lowVal) * scale) / 255;
      norm = Math.max(0, Math.min(1, norm));
      // 紙地を白く飛ばしつつ印字文字を濃く残すS字トーンカーブ
      const boosted =
        norm >= 0.78
          ? Math.min(1, 0.78 + (norm - 0.78) * 1.18)
          : Math.pow(norm / 0.78, 1.35) * 0.78;
      const out = Math.max(0, Math.min(255, Math.round(boosted * 255)));
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
    }
    return;
  }

  // 'enhanced'（カラーを保ちつつ黒文字を引き締め、紙地を明るく均一化）
  const toneLut = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    const n = i / 255;
    const curved = n >= 0.75 ? Math.pow(n, 0.82) : Math.pow(n, 1.06);
    toneLut[i] = Math.max(0, Math.min(255, Math.round(curved * 255)));
  }
  for (let i = 0; i < data.length; i += 4) {
    const r = Math.max(0, Math.min(255, Math.round((data[i] - lowVal) * scale)));
    const g = Math.max(0, Math.min(255, Math.round((data[i + 1] - lowVal) * scale)));
    const b = Math.max(0, Math.min(255, Math.round((data[i + 2] - lowVal) * scale)));
    data[i] = toneLut[r];
    data[i + 1] = toneLut[g];
    data[i + 2] = toneLut[b];
  }
}

function det3x3(a, b, c) {
  return (
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  );
}

/**
 * 3D射影幾何（Zhang & He 平面長方形アスペクト比推定）で
 * 斜め撮影による縮みを補正した本来の縦横比 (width / height) を推定する
 * @param {Array<{x: number, y: number}>} pts 時計回り4頂点 [TL, TR, BR, BL]
 * @param {number} srcW
 * @param {number} srcH
 * @returns {number | null}
 */
function estimatePlanarAspectRatio(pts, srcW, srcH) {
  const u0 = srcW * 0.5;
  const v0 = srcH * 0.5;
  const m1 = [pts[0].x - u0, pts[0].y - v0, 1]; // TL
  const m2 = [pts[1].x - u0, pts[1].y - v0, 1]; // TR
  const m3 = [pts[3].x - u0, pts[3].y - v0, 1]; // BL
  const m4 = [pts[2].x - u0, pts[2].y - v0, 1]; // BR
  const negM4 = [-m4[0], -m4[1], -m4[2]];

  const denomDet = det3x3(m2, m3, negM4);
  if (Math.abs(denomDet) < 1e-9) return null;

  const k2 = det3x3(m1, m3, negM4) / denomDet;
  const k3 = det3x3(m2, m1, negM4) / denomDet;
  const k4 = det3x3(m2, m3, m1) / denomDet;
  if (k2 <= 0 || k3 <= 0 || k4 <= 0) return null;

  const n2x = k2 * m2[0] - m1[0];
  const n2y = k2 * m2[1] - m1[1];
  const n2z = k2 - 1;

  const n3x = k3 * m3[0] - m1[0];
  const n3y = k3 * m3[1] - m1[1];
  const n3z = k3 - 1;

  const longEdge = Math.max(srcW, srcH);
  // スマホ広角標準レンズ（35mm換算24〜28mm相当）の焦点距離を事前値とする
  const defaultF = longEdge * 0.82;
  let f2 = defaultF * defaultF;

  // 縦横両方向に十分なパースがある場合は、直交条件から焦点距離も直接推定
  const nzProd = n2z * n3z;
  if (Math.abs(n2z) > 0.03 && Math.abs(n3z) > 0.03 && Math.abs(nzProd) > 1e-4) {
    const estF2 = -(n2x * n3x + n2y * n3y) / nzProd;
    const minF2 = (longEdge * 0.45) ** 2;
    const maxF2 = (longEdge * 2.2) ** 2;
    if (estF2 >= minF2 && estF2 <= maxF2) {
      f2 = estF2;
    }
  }

  const num = n2x * n2x + n2y * n2y + f2 * n2z * n2z;
  const den = n3x * n3x + n3y * n3y + f2 * n3z * n3z;
  if (num <= 0 || den <= 0) return null;

  const ratio = Math.sqrt(num / den);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

function isFullFrameCorners(ordered) {
  const eps = 0.002;
  return (
    ordered[0].x <= eps &&
    ordered[0].y <= eps &&
    ordered[1].x >= 1 - eps &&
    ordered[1].y <= eps &&
    ordered[2].x >= 1 - eps &&
    ordered[2].y >= 1 - eps &&
    ordered[3].x <= eps &&
    ordered[3].y >= 1 - eps
  );
}

/**
 * 指定された4隅（正規化座標 0..1）から台形補正済みの Canvas を生成する
 * @param {HTMLCanvasElement} sourceCanvas
 * @param {Array<{x: number, y: number}>} normalizedCorners
 * @param {{ filterMode?: 'enhanced' | 'original' | 'bw', maxLongEdge?: number, preserveCornerOrder?: boolean }} options
 * @returns {HTMLCanvasElement}
 */
export function warpReceiptCanvas(
  sourceCanvas,
  normalizedCorners,
  {
    filterMode = 'enhanced',
    maxLongEdge = DEFAULT_OUTPUT_MAX_LONG_EDGE,
    preserveCornerOrder = false,
  } = {}
) {
  const srcW = sourceCanvas?.width || 0;
  const srcH = sourceCanvas?.height || 0;
  if (!srcW || !srcH) {
    throw new Error('画像のサイズが不正です。');
  }
  const ordered = preserveCornerOrder
    ? ensureCornersClockwise(normalizedCorners)
    : orderCornersClockwise(normalizedCorners);

  // 「全体」選択時は無駄な射影補間を通さず高画質リサイズで直接出力する
  if (isFullFrameCorners(ordered)) {
    const scale = Math.min(1, maxLongEdge / Math.max(srcW, srcH));
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(sourceCanvas, 0, 0, outW, outH);
    if (filterMode !== 'original') {
      const outImg = outCtx.getImageData(0, 0, outW, outH);
      applyDocumentFilter(outImg.data, outW, outH, filterMode);
      outCtx.putImageData(outImg, 0, 0);
    }
    return outCanvas;
  }

  const pts = ordered.map((p) => ({
    x: p.x * (srcW - 1),
    y: p.y * (srcH - 1),
  }));

  const widthTop = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const widthBot = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const heightLeft = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
  const heightRight = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);

  const rawW = Math.max(80, Math.max(widthTop, widthBot));
  const rawH = Math.max(80, Math.max(heightLeft, heightRight));
  const rawRatio = rawW / rawH;

  let aspectRatio = estimatePlanarAspectRatio(pts, srcW, srcH);
  if (aspectRatio !== null) {
    // 手動で非長方形へ極端に動かした際の暴走を防ぐ安全クランプ
    const minRatio = Math.max(0.15, rawRatio * 0.4);
    const maxRatio = Math.min(6.0, rawRatio * 2.5);
    aspectRatio = Math.max(minRatio, Math.min(maxRatio, aspectRatio));
  } else {
    aspectRatio = Math.max(0.15, Math.min(6.0, rawRatio));
  }

  let outW;
  let outH;
  if (aspectRatio >= 1) {
    outW = Math.min(maxLongEdge, Math.max(120, Math.round(Math.max(rawW, rawH * aspectRatio))));
    outH = Math.max(80, Math.round(outW / aspectRatio));
  } else {
    outH = Math.min(maxLongEdge, Math.max(120, Math.round(Math.max(rawH, rawW / aspectRatio))));
    outW = Math.max(80, Math.round(outH * aspectRatio));
  }

  const H = solveHomographyRectToQuad(outW - 1, outH - 1, pts);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });

  if (!H) {
    outCtx.drawImage(sourceCanvas, 0, 0, outW, outH);
    if (filterMode !== 'original') {
      const fallbackImg = outCtx.getImageData(0, 0, outW, outH);
      applyDocumentFilter(fallbackImg.data, outW, outH, filterMode);
      outCtx.putImageData(fallbackImg, 0, 0);
    }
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

  applyDocumentFilter(dstData, outW, outH, filterMode);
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
  const width = canvas.width;
  const height = canvas.height;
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
    width,
    height,
    size: blob.size,
  };
}
