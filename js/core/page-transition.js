/**
 * iOS風ページスライド遷移アニメーションおよび画面横スワイプ切替エンジン
 */

import { getNextYearMonth, getPrevYearMonth } from '../utils.js';
import { navigateTo, parseHashRoute, renderRouteContent } from './router.js';
import { dom, state } from './state.js';
import { closeOpenSwipeRow, swipeRowState } from './swipe-row.js';
import { cancelCategoryReorderPending, categoryReorderState } from '../views/categories.js';

export const SLIDE_KINDS = new Set(['slide-next', 'slide-prev', 'slide-forward', 'slide-back']);

const SLIDE_DURATION_MS = 300;

const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const PUSH_PARALLAX_RATIO = 0.3;

export const SWIPE_EDGE_GUARD_PX = 24;

export const SWIPE_LOCK_SLOP_PX = 8;

const SWIPE_COMMIT_RATIO = 0.3;

const SWIPE_FLICK_VELOCITY = 0.35; // px/ms

export const pageTransition = {
  layer: null,
  animations: [],
  cleanup: null,
  token: 0,
  pendingSwipe: null,
  pendingSwipeTimer: null,
  capturingPreview: false,
};

export const swipeGesture = {
  mode: 'idle', // idle | pending | dragging | ignored
  isBackSwipe: false,
  startX: 0,
  startY: 0,
  offset: 0,
  samples: [],
  target: null,
  current: null,
  neighbors: { prev: undefined, next: undefined }, // undefined=未生成, null=隣なし
  neighborHashes: { prev: null, next: null },
  suppressClickTarget: null,
  suppressClickUntil: 0,
};

export function prefersReducedMotion() {
  return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function canAnimatePageSlides() {
  return typeof Element.prototype.animate === 'function' && !prefersReducedMotion();
}

function getViewportWidth() {
  return document.documentElement.clientWidth || window.innerWidth;
}

function getTabBackHash(route = state.route) {
  if (!route) return null;
  if (route.view === 'folderYear') return '#/folders';
  const settingsSubViews = new Set([
    'categories',
    'recurring',
    'backup',
    'trash',
    'guide',
    'changelog',
  ]);
  if (settingsSubViews.has(route.view)) return '#/settings';
  return null;
}

function isBackSwipeableView() {
  return Boolean(getTabBackHash(state.route));
}

export function isSwipeableView() {
  const view = state.route?.view;
  return view === 'month' || view === 'annual' || isBackSwipeableView();
}

function hasScrollableHorizontalAncestor(el) {
  let node = el;
  while (node && node !== dom.main && node !== document.body) {
    if (node.scrollWidth > node.clientWidth + 2 && node.scrollLeft > 0) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function ensureTransitionLayer() {
  if (!pageTransition.layer) {
    const layer = document.createElement('div');
    layer.className = 'page-transition-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
    dom.app.appendChild(layer);
    pageTransition.layer = layer;
  }
  return pageTransition.layer;
}

function clearTransitionLayer() {
  const layer = pageTransition.layer;
  if (!layer) return;
  layer.replaceChildren();
  layer.hidden = true;
}

function sanitizeSnapshotClone(clone) {
  clone.removeAttribute('id');
  clone.removeAttribute('tabindex');
  clone.classList.remove('anim-fade');
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  // radio のグループ共有などで本物のフォームに影響しないよう name も除去
  clone.querySelectorAll('[name]').forEach((el) => el.removeAttribute('name'));
}

function copyFormState(source, clone) {
  const src = source.querySelectorAll('input, select, textarea');
  const dst = clone.querySelectorAll('input, select, textarea');
  src.forEach((field, i) => {
    const target = dst[i];
    if (!target) return;
    if (field.type === 'checkbox' || field.type === 'radio') target.checked = field.checked;
    else if (field.type !== 'file') target.value = field.value;
  });
}

function buildPageSnapshot({ headerTop, mainTop }) {
  const page = document.createElement('div');
  page.className = 'page-snapshot';
  page.inert = true;

  const mainClone = dom.main.cloneNode(true);
  sanitizeSnapshotClone(mainClone);
  copyFormState(dom.main, mainClone);
  mainClone.classList.add('page-snapshot__main');
  mainClone.style.minHeight = '';
  mainClone.style.top = `${mainTop}px`;

  const headerClone = dom.header.cloneNode(true);
  sanitizeSnapshotClone(headerClone);
  headerClone.classList.add('page-snapshot__header');
  headerClone.style.top = `${headerTop}px`;

  const shade = document.createElement('div');
  shade.className = 'page-snapshot__shade';

  page.append(mainClone, headerClone, shade);
  return page;
}

// 現在のスクロール位置どおりの見た目
export function captureCurrentPageSnapshot() {
  return buildPageSnapshot({
    headerTop: dom.header.getBoundingClientRect().top,
    mainTop: dom.main.getBoundingClientRect().top,
  });
}

// スクロール0の見た目（遷移後の新画面は常に先頭表示）。sticky ヘッダーの offsetTop は使わない
function getTopLayoutPositions() {
  const mainTop = dom.main.offsetTop;
  return { headerTop: Math.max(0, mainTop - dom.header.offsetHeight), mainTop };
}

// 隣の月/年度を、表示中の画面を壊さずに描画してクローンを得る
function captureRoutePreviewSnapshot(route) {
  const savedRoute = state.route;
  const savedSelection = {
    monthSelectedCategoryId: state.monthSelectedCategoryId,
    monthSelectedDate: state.monthSelectedDate,
    annualSelectedMonth: state.annualSelectedMonth,
    annualSelectedCategoryId: state.annualSelectedCategoryId,
  };
  const scrollY = window.scrollY;
  const headerFrag = document.createDocumentFragment();
  const mainFrag = document.createDocumentFragment();
  dom.main.style.minHeight = `${dom.main.offsetHeight}px`; // 文書高さ縮小によるスクロール位置クランプ防止
  headerFrag.append(...dom.header.childNodes);
  mainFrag.append(...dom.main.childNodes);
  pageTransition.capturingPreview = true;
  try {
    state.route = route;
    state.monthSelectedCategoryId = null;
    state.monthSelectedDate = null;
    state.annualSelectedMonth = null;
    state.annualSelectedCategoryId = null;
    renderRouteContent(route);
    return buildPageSnapshot(getTopLayoutPositions());
  } finally {
    pageTransition.capturingPreview = false;
    dom.header.replaceChildren(headerFrag);
    dom.main.replaceChildren(mainFrag);
    dom.main.style.minHeight = '';
    Object.assign(state, savedSelection);
    state.route = savedRoute;
    if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
  }
}

function setSnapshotX(el, x) {
  el.style.transform = `translate3d(${x}px, 0, 0)`;
}

export function finishActiveTransition() {
  const anims = pageTransition.animations;
  pageTransition.animations = [];
  anims.forEach((anim) => {
    try { anim.finish(); } catch (_) { /* noop */ }
  });
  const cleanup = pageTransition.cleanup;
  pageTransition.cleanup = null;
  if (cleanup) cleanup();
}

// specs: [{ el, from, to, shadeFrom?, shadeTo? }]
function runSnapshotAnimations(specs, durationMs, onDone) {
  const token = ++pageTransition.token;
  const duration = canAnimatePageSlides() ? durationMs : 0;
  const anims = [];
  specs.forEach(({ el, from, to, shadeFrom, shadeTo }) => {
    setSnapshotX(el, to);
    if (duration > 0) {
      anims.push(el.animate(
        [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }],
        { duration, easing: SLIDE_EASING }
      ));
    }
    const shade = el.querySelector('.page-snapshot__shade');
    if (shade && shadeTo != null) {
      shade.style.opacity = String(shadeTo);
      if (duration > 0 && shadeFrom != null) {
        anims.push(shade.animate([{ opacity: shadeFrom }, { opacity: shadeTo }], { duration, easing: SLIDE_EASING }));
      }
    }
  });
  pageTransition.animations = anims;
  pageTransition.cleanup = onDone;
  if (!anims.length) {
    finishActiveTransition();
    return;
  }
  Promise.all(anims.map((a) => a.finished)).then(
    () => { if (token === pageTransition.token) finishActiveTransition(); },
    () => {}
  );
}

// ボタン操作・画面階層移動のスライド（旧画面スナップショット + 描画済み新画面のスナップショット）
export function playPageSlide(kind, oldSnapshot) {
  const layer = ensureTransitionLayer();
  const W = getViewportWidth();
  const newSnapshot = buildPageSnapshot(getTopLayoutPositions());
  layer.replaceChildren();
  let specs;
  if (kind === 'slide-next') {
    layer.append(oldSnapshot, newSnapshot);
    specs = [{ el: oldSnapshot, from: 0, to: -W }, { el: newSnapshot, from: W, to: 0 }];
  } else if (kind === 'slide-prev') {
    layer.append(oldSnapshot, newSnapshot);
    specs = [{ el: oldSnapshot, from: 0, to: W }, { el: newSnapshot, from: -W, to: 0 }];
  } else if (kind === 'slide-forward') {
    newSnapshot.classList.add('page-snapshot--front');
    layer.append(oldSnapshot, newSnapshot);
    specs = [
      { el: oldSnapshot, from: 0, to: -W * PUSH_PARALLAX_RATIO, shadeFrom: 0, shadeTo: 1 },
      { el: newSnapshot, from: W, to: 0 },
    ];
  } else {
    oldSnapshot.classList.add('page-snapshot--front');
    layer.append(newSnapshot, oldSnapshot);
    specs = [
      { el: newSnapshot, from: -W * PUSH_PARALLAX_RATIO, to: 0, shadeFrom: 1, shadeTo: 0 },
      { el: oldSnapshot, from: 0, to: W },
    ];
  }
  layer.hidden = false;
  runSnapshotAnimations(specs, SLIDE_DURATION_MS, clearTransitionLayer);
}

function computeSettleDuration(distance, velocity) {
  const speed = Math.max(Math.abs(velocity), 0.5);
  return Math.round(Math.min(340, Math.max(180, (distance / speed) * 1.6)));
}

export function rubberBand(dx, width) {
  const sign = Math.sign(dx);
  return sign * (1 - 1 / ((Math.abs(dx) * 0.55) / width + 1)) * width;
}

function getSwipeNeighborHash(direction) {
  const route = state.route;
  if (!route) return null;
  if (direction === 'prev') {
    const backHash = getTabBackHash(route);
    if (backHash) return backHash;
  }
  if (route.view === 'month') {
    const ym = direction === 'prev'
      ? getPrevYearMonth(route.year, route.month)
      : getNextYearMonth(route.year, route.month);
    return `#/month/${ym.yearMonth}`;
  }
  if (route.view === 'annual') {
    return `#/annual/${route.fiscalYear + (direction === 'prev' ? -1 : 1)}`;
  }
  return null;
}

function ensureSwipeNeighbor(direction) {
  if (swipeGesture.neighbors[direction] !== undefined) return swipeGesture.neighbors[direction];
  const hash = getSwipeNeighborHash(direction);
  const route = hash ? parseHashRoute(hash) : null; // 1900〜2199 年度の範囲外は null → ラバーバンド
  let el = null;
  if (route) {
    el = captureRoutePreviewSnapshot(route);
    el.style.visibility = 'hidden';
    if (swipeGesture.isBackSwipe && swipeGesture.current) {
      // 右スライド戻りでは前の画面を背面に配置（iOS ネイティブパララックス）
      pageTransition.layer.insertBefore(el, swipeGesture.current);
    } else {
      pageTransition.layer.appendChild(el);
    }
  }
  swipeGesture.neighbors[direction] = el;
  swipeGesture.neighborHashes[direction] = route ? hash : null;
  return el;
}

function beginSwipeDrag({ isBackSwipe = false } = {}) {
  closeOpenSwipeRow({ immediate: true });
  cancelCategoryReorderPending();
  finishActiveTransition();
  const layer = ensureTransitionLayer();
  layer.replaceChildren();
  swipeGesture.isBackSwipe = isBackSwipe;
  swipeGesture.current = captureCurrentPageSnapshot();
  if (isBackSwipe) {
    swipeGesture.current.classList.add('page-snapshot--front');
  }
  swipeGesture.neighbors = { prev: undefined, next: undefined };
  swipeGesture.neighborHashes = { prev: null, next: null };
  layer.appendChild(swipeGesture.current);
  layer.hidden = false;
  swipeGesture.mode = 'dragging';
}

function updateSwipeDrag(dx) {
  const W = getViewportWidth();
  if (swipeGesture.isBackSwipe) {
    const offset = Math.max(0, Math.min(W, dx));
    const progress = W > 0 ? offset / W : 0;
    const neighbor =
      swipeGesture.neighbors.prev || (offset > 0 ? ensureSwipeNeighbor('prev') : null);
    swipeGesture.offset = offset;
    setSnapshotX(swipeGesture.current, offset);
    if (neighbor) {
      neighbor.style.visibility = '';
      setSnapshotX(neighbor, -W * PUSH_PARALLAX_RATIO * (1 - progress));
      const shade = neighbor.querySelector('.page-snapshot__shade');
      if (shade) shade.style.opacity = String(Math.max(0, Math.min(1, 1 - progress)));
    }
    return;
  }

  const direction = dx < 0 ? 'next' : 'prev';
  const neighbor = dx === 0 ? null : ensureSwipeNeighbor(direction);
  const offset = neighbor ? Math.max(-W, Math.min(W, dx)) : rubberBand(dx, W);
  swipeGesture.offset = offset;
  setSnapshotX(swipeGesture.current, offset);
  ['prev', 'next'].forEach((dir) => {
    const el = swipeGesture.neighbors[dir];
    if (!el) return;
    if (dir === direction && offset !== 0) {
      el.style.visibility = '';
      setSnapshotX(el, dir === 'prev' ? offset - W : offset + W);
    } else {
      el.style.visibility = 'hidden';
    }
  });
}

function recordSwipeSample(x) {
  const t = performance.now();
  swipeGesture.samples.push({ x, t });
  while (swipeGesture.samples.length > 2 && t - swipeGesture.samples[0].t > 100) swipeGesture.samples.shift();
}

function computeSwipeVelocity() {
  const s = swipeGesture.samples;
  if (s.length < 2) return 0;
  const a = s[0];
  const b = s[s.length - 1];
  if (performance.now() - b.t > 100) return 0; // 指を止めてから離した
  const dt = b.t - a.t;
  return dt > 0 ? (b.x - a.x) / dt : 0;
}

function resetSwipeDragRefs() {
  swipeGesture.current = null;
  swipeGesture.neighbors = { prev: undefined, next: undefined };
  swipeGesture.neighborHashes = { prev: null, next: null };
}

export function abortSwipeDrag() {
  swipeGesture.mode = 'ignored';
  resetSwipeDragRefs();
  clearTransitionLayer();
}

function endSwipeDrag({ cancelled }) {
  const W = getViewportWidth();
  const offset = swipeGesture.offset;
  const velocity = computeSwipeVelocity();
  const isBackSwipe = swipeGesture.isBackSwipe;
  const direction = isBackSwipe ? 'prev' : offset < 0 ? 'next' : 'prev';
  const neighbor = offset !== 0 ? swipeGesture.neighbors[direction] : null;
  const hash = neighbor ? swipeGesture.neighborHashes[direction] : null;
  const fast = Math.abs(velocity) >= SWIPE_FLICK_VELOCITY;
  const sameDirFlick = fast && Math.sign(velocity) === Math.sign(offset);
  const oppositeFlick = fast && Math.sign(velocity) === -Math.sign(offset);
  const commit = !cancelled && !!hash && !oppositeFlick
    && (Math.abs(offset) >= W * SWIPE_COMMIT_RATIO || (sameDirFlick && Math.abs(offset) > 20));

  swipeGesture.mode = 'idle';
  swipeGesture.isBackSwipe = false;
  swipeGesture.suppressClickTarget = swipeGesture.target;
  swipeGesture.suppressClickUntil = performance.now() + 500;
  ['prev', 'next'].forEach((dir) => {
    const el = swipeGesture.neighbors[dir];
    if (el && el !== neighbor) el.remove();
  });
  const current = swipeGesture.current;
  resetSwipeDragRefs();

  if (commit) {
    setPendingSwipe({ hash, direction, current, neighbor, offset, velocity, isBackSwipe });
    navigateTo(hash);
    return;
  }
  const specs = [{ el: current, from: offset, to: 0 }];
  if (neighbor) {
    if (isBackSwipe) {
      const progress = W > 0 ? offset / W : 0;
      specs.push({
        el: neighbor,
        from: -W * PUSH_PARALLAX_RATIO * (1 - progress),
        to: -W * PUSH_PARALLAX_RATIO,
        shadeFrom: Math.max(0, Math.min(1, 1 - progress)),
        shadeTo: 1,
      });
    } else {
      specs.push({
        el: neighbor,
        from: direction === 'prev' ? offset - W : offset + W,
        to: direction === 'prev' ? -W : W,
      });
    }
  }
  runSnapshotAnimations(specs, computeSettleDuration(Math.abs(offset), velocity), clearTransitionLayer);
}

function setPendingSwipe(data) {
  pageTransition.pendingSwipe = data;
  clearTimeout(pageTransition.pendingSwipeTimer);
  pageTransition.pendingSwipeTimer = window.setTimeout(() => {
    pageTransition.pendingSwipeTimer = null;
    if (pageTransition.pendingSwipe === data) {
      pageTransition.pendingSwipe = null;
      clearTransitionLayer();
    }
  }, 1000);
}

export function consumePendingSwipe(hash) {
  const pending = pageTransition.pendingSwipe;
  pageTransition.pendingSwipe = null;
  clearTimeout(pageTransition.pendingSwipeTimer);
  pageTransition.pendingSwipeTimer = null;
  if (!pending) return null;
  if (pending.hash === hash) return pending;
  clearTransitionLayer();
  return null;
}

export function completeSwipeTransition(pending) {
  const W = getViewportWidth();
  const { current, neighbor, offset, velocity, direction, isBackSwipe } = pending;
  if (isBackSwipe) {
    const progress = W > 0 ? offset / W : 0;
    runSnapshotAnimations(
      [
        {
          el: neighbor,
          from: -W * PUSH_PARALLAX_RATIO * (1 - progress),
          to: 0,
          shadeFrom: Math.max(0, Math.min(1, 1 - progress)),
          shadeTo: 0,
        },
        { el: current, from: offset, to: W },
      ],
      computeSettleDuration(W - Math.abs(offset), velocity),
      clearTransitionLayer
    );
    return;
  }
  runSnapshotAnimations(
    [
      { el: current, from: offset, to: direction === 'next' ? -W : W },
      { el: neighbor, from: direction === 'next' ? offset + W : offset - W, to: 0 },
    ],
    computeSettleDuration(W - Math.abs(offset), velocity),
    clearTransitionLayer
  );
}

export function setupPageSwipeGesture() {
  const onTouchStart = (e) => {
    if (swipeGesture.mode === 'dragging') {
      if (e.touches.length > 1) endSwipeDrag({ cancelled: true });
      return;
    }
    swipeGesture.mode = 'idle';
    swipeGesture.isBackSwipe = false;
    if (!isSwipeableView()) return;
    if (state.route?.view === 'month' && state.monthEditMode) return;
    if (categoryReorderState.dragging) return;
    if (!dom.sheetOverlay.hidden || !dom.dialogOverlay.hidden || !dom.receiptOverlay.hidden) return;
    if (e.touches.length !== 1 || pageTransition.pendingSwipe) return;

    const backMode = isBackSwipeableView();
    if (e.target.closest('input, textarea, select, .ios-switch, .donut-wrap')) {
      return;
    }

    const touch = e.touches[0];
    if (backMode) {
      // 同一タブ内の右スライド戻り：左端の極端な縁（8px）のみ避け、画面のどこからでも右スライド可能
      if (touch.clientX <= 8) return;
    } else if (
      touch.clientX <= SWIPE_EDGE_GUARD_PX ||
      touch.clientX >= window.innerWidth - SWIPE_EDGE_GUARD_PX
    ) {
      return;
    }

    finishActiveTransition(); // アニメーション中でも次のスワイプを受け付ける
    swipeGesture.mode = 'pending';
    swipeGesture.isBackSwipe = backMode;
    swipeGesture.startX = touch.clientX;
    swipeGesture.startY = touch.clientY;
    swipeGesture.offset = 0;
    swipeGesture.samples = [];
    swipeGesture.target = e.target;
    recordSwipeSample(touch.clientX);
  };
  const onTouchMove = (e) => {
    if (swipeGesture.mode !== 'pending' && swipeGesture.mode !== 'dragging') return;
    if (categoryReorderState.dragging) {
      if (swipeGesture.mode === 'dragging') abortSwipeDrag();
      else swipeGesture.mode = 'ignored';
      return;
    }
    if (e.touches.length !== 1) {
      if (swipeGesture.mode === 'dragging') endSwipeDrag({ cancelled: true });
      else swipeGesture.mode = 'ignored';
      return;
    }
    const touch = e.touches[0];
    const dx = touch.clientX - swipeGesture.startX;
    const dy = touch.clientY - swipeGesture.startY;
    if (swipeGesture.mode === 'pending') {
      if (Math.abs(dx) < SWIPE_LOCK_SLOP_PX && Math.abs(dy) < SWIPE_LOCK_SLOP_PX) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.2 || !e.cancelable) {
        swipeGesture.mode = 'ignored'; // 縦スクロールとして扱う
        return;
      }
      // 同一タブ内戻りは右方向のみ許可（左スワイプは個別行スワイプや横スクロールへ譲る）
      if (swipeGesture.isBackSwipe && dx <= 0) {
        swipeGesture.mode = 'ignored';
        return;
      }
      // 横スクロール可能な要素（ガイドもくじチップ等）が左へ戻せる状態ならそちらを優先
      if (swipeGesture.isBackSwipe && hasScrollableHorizontalAncestor(swipeGesture.target)) {
        swipeGesture.mode = 'ignored';
        return;
      }
      // 個別行上の左スワイプ／開いている行の右スワイプは個別行スワイプを優先
      const rowEl = swipeGesture.target?.closest?.('.swipe-row');
      if (
        swipeRowState.active?.mode === 'dragging' ||
        (rowEl && (dx < 0 || rowEl.classList.contains('is-open')))
      ) {
        swipeGesture.mode = 'ignored';
        return;
      }
      beginSwipeDrag({ isBackSwipe: swipeGesture.isBackSwipe });
    }
    e.preventDefault();
    recordSwipeSample(touch.clientX);
    updateSwipeDrag(dx);
  };
  const onTouchEnd = (e) => {
    if (swipeGesture.mode === 'dragging') {
      if (e.touches.length === 0) endSwipeDrag({ cancelled: false });
      return;
    }
    if (e.touches.length === 0) swipeGesture.mode = 'idle';
  };
  const onTouchCancel = () => {
    if (swipeGesture.mode === 'dragging') endSwipeDrag({ cancelled: true });
    swipeGesture.mode = 'idle';
  };
  [dom.main, dom.header].forEach((el) => {
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });
  });
  // ドラッグ直後に指を離した要素へ誤タップが飛ぶのを防止
  document.addEventListener('click', (e) => {
    const t = swipeGesture.suppressClickTarget;
    if (t && performance.now() < swipeGesture.suppressClickUntil && (e.target === t || t.contains?.(e.target))) {
      e.preventDefault();
      e.stopPropagation();
    }
    swipeGesture.suppressClickTarget = null;
  }, true);
}
