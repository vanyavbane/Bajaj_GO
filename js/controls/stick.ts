/* =========================================================================
 * УПРАВЛЕНИЕ: ДЖОЙСТИК
 * -------------------------------------------------------------------------
 * Стик берут за круг или в любом месте дороги: тогда он встаёт под палец.
 * Здесь только палец и касания. Кривая руля и пороги педалей —
 * engine/ride/stick.ts, рисунок — stickView.ts.
 * ========================================================================= */
import { readStick, type StickPedal } from '../engine/ride/stick.js';
import { buzz } from '../haptics.js';
import { isRiding } from '../riding.js';
import { G } from '../state.js';
import { hold, release, releaseStick } from './held.js';
import { capture } from './pointer.js';
import { assist, stick } from './state.js';
import { drawStickBase, drawStickKnob } from './stickView.js';

/** Верх экрана занят кнопками HUD. */
const TOP_BAR_PX = 72;

const $ = G.$;
let centerX = 0;
let centerY = 0;
let lastPedal: StickPedal = 'idle';

const stickReady = (): boolean => G.controlMode === 'stick' && isRiding();

/** `floating` — центр стика ровно под пальцем: касание само не рулит и не тормозит. */
function grab(target: Element, e: PointerEvent, floating: boolean): void {
  const rest = $('stick').getBoundingClientRect();
  const restX = rest.left + rest.width / 2;
  const restY = rest.top + rest.height / 2;
  centerX = floating ? e.clientX : restX;
  centerY = floating ? e.clientY : restY;
  drawStickBase(centerX - restX, centerY - restY);
  stick.pointerId = e.pointerId;
  stick.held = true;
  lastPedal = 'idle';
  capture(target, e.pointerId);
  move(e);
}

function move(e: PointerEvent): void {
  const { knobX, knobY, steer, pedal, push } = readStick(
    e.clientX - centerX,
    e.clientY - centerY,
    assist.autoGas,
    stick.push
  );
  // Щелчок в пальце: рывок засчитан, второй такой же начнёт трюк.
  if (push === 'up' && stick.push !== 'up') buzz(10);
  stick.steer = steer;
  stick.push = push;
  if (pedal === 'idle') release('stick');
  else hold('stick', pedal);
  if (pedal !== lastPedal && pedal === 'brake') buzz(10);
  lastPedal = pedal;
  drawStickKnob(knobX, knobY, pedal);
}

export function bindStick(): void {
  const base = $('stick-base');
  const view = $('view');

  base.addEventListener('pointerdown', (e) => {
    if (!stickReady()) return;
    e.preventDefault();
    grab(base, e, false);
  });
  view.addEventListener('pointerdown', (e) => {
    if (!stickReady() || stick.pointerId !== null || e.clientY < TOP_BAR_PX) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    grab(view, e, true);
  });

  const onMove = (e: PointerEvent): void => {
    if (e.pointerId === stick.pointerId) move(e);
    // Стик сбросили пауза, окно или потеря фокуса, а палец так и лежит: берём его снова.
    else if (stick.pointerId === null && e.buttons === 1 && stickReady()) grab(view, e, true);
  };
  const onEnd = (e: PointerEvent): void => {
    if (e.pointerId === stick.pointerId) releaseStick();
  };
  for (const target of [base, view]) {
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onEnd);
    target.addEventListener('pointercancel', onEnd);
  }
}
