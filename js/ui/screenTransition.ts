/* =========================================================================
 * UI: СЛАЙД-ПЕРЕХОДЫ В СТИЛЕ КЛАССИЧЕСКОГО POWERPOINT
 * -------------------------------------------------------------------------
 * Маршрутизация эффектов по смыслу и пространственному якорю —
 * js/engine/ui/transitions.ts:
 *   - box-out    — 4 створки + титульная рамка из центра (вход / возврат с трассы);
 *   - garage-up  — подъём гаражных ворот вверх со стальной кромкой (вход в гараж);
 *   - split-out  — разрез экрана по центру и разъезд 2 створок (витрины и награды);
 *   - wipe-right — жёсткая шторка слева направо со световой кромкой (настройки, лог, авторы);
 *   - push-left  — сдвиг встык влево (углубление в подэкран / реплей);
 *   - push-right — сдвиг встык вправо (возврат «Назад» к родителю);
 *   - fall-over  — опрокидывание листа вокруг нижней грани с тенью (возврат в меню).
 *
 * Все анимации — только GPU-свойства (transform, clip-path, opacity, filter).
 * Слой не ловит клики, мгновенно сбрасывается при повторном клике или старте заезда.
 * ========================================================================= */
import {
  pickScreenTransition,
  type ScreenShellKind,
  TRANSITION_DURATION_MS,
  type TransitionKind,
} from '../engine/ui/transitions.js';
import type { ScreenId } from '../game-state.d.ts';
import { t } from '../i18n/index.js';
import { G } from '../state.js';

/** Запас поверх CSS-длительности, если animationend не пришёл (свёрнутая вкладка и т.д.). */
const FALLBACK_PAD_MS = 180;

const INCOMING_CLASSES = ['st-in-push-left', 'st-in-push-right', 'st-in-reveal'] as const;

let layer: HTMLElement | null = null;
let fallbackTimer = 0;

/** Сбрасывает активный переход и классы входящего экрана. */
export function clearScreenTransition(): void {
  window.clearTimeout(fallbackTimer);
  fallbackTimer = 0;
  layer?.remove();
  layer = null;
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

function buildPush(
  root: HTMLElement,
  snapshot: HTMLElement | null,
  prevKind: ScreenShellKind | undefined
): HTMLElement {
  const sheet = makeSheet(snapshot, prevKind);
  root.append(sheet);
  return sheet;
}

function incomingClassFor(fx: Exclude<TransitionKind, 'none'>): (typeof INCOMING_CLASSES)[number] {
  if (fx === 'push-left') return 'st-in-push-left';
  if (fx === 'push-right') return 'st-in-push-right';
  return 'st-in-reveal';
}

/**
 * Запускает семантический PowerPoint-переход.
 * `prev`/`prevKind` — экран и каркас до смены, `next`/`kind` — новый экран,
 * `snapshot` — клон DOM-содержимого оверлея до замены.
 */
export function playScreenTransition(
  prev: ScreenId | undefined,
  prevKind: ScreenShellKind | undefined,
  next: ScreenId,
  snapshot: HTMLElement | null,
  kind: ScreenShellKind
): void {
  clearScreenTransition();
  const fx = pickScreenTransition(prev, next, kind);
  if (fx === 'none') return;
  if (fx !== 'box-out' && !snapshot) return;

  const overlay = G.$('overlay');
  const inClass = incomingClassFor(fx);
  overlay.classList.add(inClass);

  const root = document.createElement('div');
  root.className = `st-layer st-${fx}`;
  root.setAttribute('aria-hidden', 'true');

  let watch: HTMLElement;
  if (fx === 'box-out') watch = buildBoxOut(root);
  else if (fx === 'split-out') watch = buildSplitOut(root, snapshot, prevKind);
  else if (fx === 'wipe-right') watch = buildWipeRight(root, snapshot, prevKind);
  else if (fx === 'garage-up') watch = buildGarageUp(root, snapshot, prevKind);
  else if (fx === 'fall-over') watch = buildFallOver(root, snapshot, prevKind);
  else watch = buildPush(root, snapshot, prevKind);

  layer = root;
  document.body.append(root);

  watch.addEventListener(
    'animationend',
    () => {
      clearScreenTransition();
    },
    { once: true }
  );
  fallbackTimer = window.setTimeout(clearScreenTransition, TRANSITION_DURATION_MS[fx] + FALLBACK_PAD_MS);
}
