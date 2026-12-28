/* =========================================================================
 * UI: СЛАЙД-ПЕРЕХОДЫ И «ТРАНСФОРМАЦИЯ» (POWERPOINT MORPH + CLASSIC)
 * -------------------------------------------------------------------------
 * Маршрутизация — js/engine/ui/transitions.ts, якоря и FLIP-математика —
 * js/engine/ui/morph.ts:
 *   - morph      — чистая PowerPoint «Трансформация» (гараж ↔ кастомизация,
 *                  настройки ↔ подэкраны): общие элементы перетекают на месте;
 *   - box-out    — 4 створки + титульная рамка из центра;
 *   - garage-up  — подъём гаражных ворот вверх со стальной кромкой;
 *   - split-out  — разрез экрана на 2 створки от центра;
 *   - wipe-right — шторка слева направо со световым сканером;
 *   - push-left  — сдвиг встык влево (реплей);
 *   - fall-over  — опрокидывание листа вокруг нижней грани (возврат в меню).
 *
 * Поверх переходов работает детальный FLIP-морфинг общих элементов (кнопка
 * меню ↔ заголовок, баланс ↔ шапка, карточка байка ↔ 3D-витрина, крошки)
 * и лёгкий каскад новых карточек. Всё на GPU, мгновенный сброс при кликах.
 * ========================================================================= */
import { computeMorphDelta, type MorphAnchorPair, morphAnchorPairs, type RectBox } from '../engine/ui/morph.js';
import {
  pickScreenTransition,
  type ScreenShellKind,
  TRANSITION_DURATION_MS,
  type TransitionKind,
} from '../engine/ui/transitions.js';
import type { ScreenId } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { G } from '../state.js';

/** Запас поверх CSS-длительности, если animationend не пришёл. */
const FALLBACK_PAD_MS = 180;
const MORPH_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const STAGGER_MAX = 8;
const STAGGER_STEP_MS = 22;
const DETAIL_ITEM_SELECTOR =
  '.ds-acts > li, .stash-card, .ds-select-list > li, .changelog-card, .credits-card, .sp-card, .ach-card';

const INCOMING_CLASSES = ['st-in-push-left', 'st-in-reveal'] as const;

export interface MorphCapture {
  pair: MorphAnchorPair;
  rect: RectBox;
}

let layer: HTMLElement | null = null;
let fallbackTimer = 0;
let activeAnims: Animation[] = [];
let markedAnchors: HTMLElement[] = [];

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function readRect(el: Element): RectBox {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/**
 * Снимает геометрию общих якорей ДО замены DOM в `#overlay`.
 * Вызывается из `js/ui/screen.ts` перед `render(view, overlay)`.
 */
export function captureMorphSnapshot(prev: ScreenId | undefined, next: ScreenId): MorphCapture[] {
  if (prefersReducedMotion()) return [];
  const pairs = morphAnchorPairs(prev, next);
  if (!pairs.length) return [];
  const overlay = G.$('overlay');
  const captured: MorphCapture[] = [];
  for (const pair of pairs) {
    const el = overlay.querySelector(pair.from);
    if (!el) continue;
    const rect = readRect(el);
    if (rect.width >= 4 && rect.height >= 4) captured.push({ pair, rect });
  }
  return captured;
}

/** Сбрасывает активный слой перехода, все FLIP-анимации и классы входящего экрана. */
export function clearScreenTransition(): void {
  window.clearTimeout(fallbackTimer);
  fallbackTimer = 0;
  layer?.remove();
  layer = null;
  for (const anim of activeAnims) anim.cancel();
  activeAnims = [];
  for (const el of markedAnchors) el.classList.remove('st-morph-anchor');
  markedAnchors = [];
  const overlay = G.$('overlay');
  overlay.classList.remove(...INCOMING_CLASSES);
}

function makeSheet(snapshot: HTMLElement | null, prevKind: ScreenShellKind | undefined, extraClass = ''): HTMLElement {
  const sheet = document.createElement('div');
  sheet.className = `st-sheet${prevKind === 'main' ? ' is-hub' : ''}${extraClass ? ` ${extraClass}` : ''}`;
  if (snapshot) sheet.append(snapshot);
  return sheet;
}

function makeVeil(): HTMLElement {
  const veil = document.createElement('div');
  veil.className = 'st-veil';
  return veil;
}

function buildBoxOut(root: HTMLElement): HTMLElement {
  for (const side of ['t', 'b', 'l', 'r']) {
    const wing = document.createElement('div');
    wing.className = `st-box-wing st-box-${side}`;
    root.append(wing);
  }
  const frame = document.createElement('div');
  frame.className = 'st-box-frame';
  const title = document.createElement('span');
  title.className = 'st-box-title';
  title.textContent = 'BAJAJ GO';
  const sub = document.createElement('small');
  sub.className = 'st-box-sub';
  sub.textContent = t('mainMenu');
  frame.append(title, sub);
  root.append(frame);
  return frame;
}

function buildSplitOut(
  root: HTMLElement,
  snapshot: HTMLElement | null,
  prevKind: ScreenShellKind | undefined
): HTMLElement {
  root.append(makeVeil());
  const rightSnap = snapshot ? (snapshot.cloneNode(true) as HTMLElement) : null;
  const left = makeSheet(snapshot, prevKind, 'st-half st-half-l');
  const right = makeSheet(rightSnap, prevKind, 'st-half st-half-r');
  const seam = document.createElement('div');
  seam.className = 'st-split-seam';
  root.append(left, right, seam);
  return left;
}

function buildWipeRight(
  root: HTMLElement,
  snapshot: HTMLElement | null,
  prevKind: ScreenShellKind | undefined
): HTMLElement {
  const sheet = makeSheet(snapshot, prevKind);
  const bar = document.createElement('div');
  bar.className = 'st-wipe-bar';
  root.append(sheet, bar);
  return sheet;
}

function buildGarageUp(
  root: HTMLElement,
  snapshot: HTMLElement | null,
  prevKind: ScreenShellKind | undefined
): HTMLElement {
  root.append(makeVeil());
  const sheet = makeSheet(snapshot, prevKind);
  const rail = document.createElement('div');
  rail.className = 'st-garage-rail';
  sheet.append(rail);
  root.append(sheet);
  return sheet;
}

function buildFallOver(
  root: HTMLElement,
  snapshot: HTMLElement | null,
  prevKind: ScreenShellKind | undefined
): HTMLElement {
  root.append(makeVeil());
  const sheet = makeSheet(snapshot, prevKind);
  root.append(sheet);
  return sheet;
}

function buildSheetOnly(
  root: HTMLElement,
  snapshot: HTMLElement | null,
  prevKind: ScreenShellKind | undefined
): HTMLElement {
  const sheet = makeSheet(snapshot, prevKind);
  root.append(sheet);
  return sheet;
}

/**
 * Запускает FLIP-трансформацию общих элементов (PowerPoint Morph) на новом экране
 * и лёгкий каскад для новых карточек, которых не было на предыдущем слайде.
 */
function runMorphDetails(overlay: HTMLElement, captures: MorphCapture[], durationMs: number, pureMorph: boolean): void {
  const morphedEls = new Set<Element>();

  for (const { pair, rect: fromRect } of captures) {
    const target = overlay.querySelector(pair.to);
    if (!(target instanceof HTMLElement) || morphedEls.has(target)) continue;
    const toRect = readRect(target);
    const delta = computeMorphDelta(fromRect, toRect, pair.scale);
    if (!delta || !delta.significant) continue;

    morphedEls.add(target);
    const delay = pureMorph ? 0 : 40;
    const dur = pureMorph ? durationMs : Math.round(durationMs * 0.92);

    if (pair.scale === 'stretch') {
      target.classList.add('st-morph-anchor');
      markedAnchors.push(target);
    }

    const anim = target.animate(
      [
        {
          transformOrigin: 'top left',
          transform: `translate3d(${delta.dx.toFixed(1)}px, ${delta.dy.toFixed(1)}px, 0) scale(${delta.sx.toFixed(3)}, ${delta.sy.toFixed(3)})`,
          opacity: pair.scale === 'uniform' ? 0.72 : 0.88,
        },
        {
          transformOrigin: 'top left',
          transform: 'translate3d(0, 0, 0) scale(1, 1)',
          opacity: 1,
        },
      ],
      { duration: dur, delay, easing: MORPH_EASE, fill: 'backwards' }
    );
    activeAnims.push(anim);
  }

  // Лёгкий PowerPoint-каскад для вновь появившихся элементов списка/карточек.
  const items = overlay.querySelectorAll<HTMLElement>(DETAIL_ITEM_SELECTOR);
  let shown = 0;
  for (const item of items) {
    if (shown >= STAGGER_MAX) break;
    if (morphedEls.has(item)) continue;
    const anim = item.animate(
      [
        { transform: 'translate3d(0, 12px, 0) scale(0.98)', opacity: 0 },
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
      ],
      {
        duration: 240,
        delay: (pureMorph ? 60 : 90) + shown * STAGGER_STEP_MS,
        easing: MORPH_EASE,
        fill: 'backwards',
      }
    );
    activeAnims.push(anim);
    shown += 1;
  }
}

function incomingClassFor(fx: Exclude<TransitionKind, 'none'>): (typeof INCOMING_CLASSES)[number] | null {
  if (fx === 'morph') return null;
  if (fx === 'push-left') return 'st-in-push-left';
  return 'st-in-reveal';
}

/**
 * Запускает семантический PowerPoint-переход и FLIP-трансформацию общих деталей.
 */
export function playScreenTransition(
  prev: ScreenId | undefined,
  prevKind: ScreenShellKind | undefined,
  next: ScreenId,
  snapshot: HTMLElement | null,
  kind: ScreenShellKind,
  morphCaptures: MorphCapture[] = []
): void {
  clearScreenTransition();
  if (prefersReducedMotion()) return;
  const fx = pickScreenTransition(prev, next, kind);
  if (fx === 'none') return;
  if (fx !== 'box-out' && !snapshot) return;

  const overlay = G.$('overlay');
  const inClass = incomingClassFor(fx);
  if (inClass) overlay.classList.add(inClass);

  const root = document.createElement('div');
  root.className = `st-layer st-${fx}`;
  root.setAttribute('aria-hidden', 'true');

  let watch: HTMLElement;
  if (fx === 'box-out') watch = buildBoxOut(root);
  else if (fx === 'split-out') watch = buildSplitOut(root, snapshot, prevKind);
  else if (fx === 'wipe-right') watch = buildWipeRight(root, snapshot, prevKind);
  else if (fx === 'garage-up') watch = buildGarageUp(root, snapshot, prevKind);
  else if (fx === 'fall-over') watch = buildFallOver(root, snapshot, prevKind);
  else watch = buildSheetOnly(root, snapshot, prevKind);

  layer = root;
  document.body.append(root);

  const durationMs = TRANSITION_DURATION_MS[fx];
  if (fx !== 'box-out') runMorphDetails(overlay, morphCaptures, durationMs, fx === 'morph');

  if (fx === 'morph') {
    // Уходящий слой растворяется быстрее, чтобы были видны трансформирующиеся элементы.
    watch.addEventListener(
      'animationend',
      () => {
        layer?.remove();
        layer = null;
      },
      { once: true }
    );
    fallbackTimer = window.setTimeout(clearScreenTransition, durationMs + FALLBACK_PAD_MS);
    return;
  }

  watch.addEventListener(
    'animationend',
    () => {
      layer?.remove();
      layer = null;
      overlay.classList.remove(...INCOMING_CLASSES);
    },
    { once: true }
  );
  fallbackTimer = window.setTimeout(clearScreenTransition, durationMs + FALLBACK_PAD_MS);
}
