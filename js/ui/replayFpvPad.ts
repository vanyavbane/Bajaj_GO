/* =========================================================================
 * UI: ВИРТУАЛЬНЫЕ СТИКИ FPV-ДРОНА В РЕПЛЕЕ
 * -------------------------------------------------------------------------
 * Левый стик — горизонтальный полёт, правый — обзор, центральные кнопки —
 * подъём и снижение. Состояние передаётся в replay/cameras.ts.
 * ========================================================================= */
import { type Html, html } from '@bajajgo/design';
import { setFpvStickInputs } from '../replay/cameras.js';

const fpvState = { moveX: 0, moveZ: 0, lift: 0, turnX: 0, lookY: 0 };

/** Обнуляет ввод FPV-стика и уведомляет камеру. */
export function resetFpvPad(): void {
  Object.assign(fpvState, { moveX: 0, moveZ: 0, lift: 0, turnX: 0, lookY: 0 });
  setFpvStickInputs({ ...fpvState });
}

function captureSafe(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* указатель мог исчезнуть до захвата */
  }
}

function updateStick(pad: HTMLElement, event: PointerEvent): void {
  const rect = pad.getBoundingClientRect();
  const maxR = Math.max(rect.width / 2 - 10, 1);
  let dx = event.clientX - (rect.left + rect.width / 2);
  let dy = event.clientY - (rect.top + rect.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > maxR) {
    dx = (dx / len) * maxR;
    dy = (dy / len) * maxR;
  }
  if (pad.dataset.stick === 'move') {
    fpvState.moveX = dx / maxR;
    fpvState.moveZ = -dy / maxR; // ось y экрана направлена вниз
  } else {
    fpvState.turnX = dx / maxR;
    fpvState.lookY = -dy / maxR; // вверх по экрану — взгляд вверх
  }
  const knob = pad.querySelector('.replay-fpv-knob');
  if (knob instanceof HTMLElement) knob.style.transform = `translate(${dx}px, ${dy}px)`;
  setFpvStickInputs({ ...fpvState });
}

function onStickDown(event: PointerEvent): void {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  const pad = event.currentTarget;
  captureSafe(pad, event.pointerId);
  updateStick(pad, event);
}

function onStickMove(event: PointerEvent): void {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  const pad = event.currentTarget;
  if (!pad.hasPointerCapture(event.pointerId)) return;
  updateStick(pad, event);
}

function onStickUp(event: PointerEvent): void {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  const pad = event.currentTarget;
  if (pad.hasPointerCapture(event.pointerId)) pad.releasePointerCapture(event.pointerId);
  if (pad.dataset.stick === 'move') {
    fpvState.moveX = 0;
    fpvState.moveZ = 0;
  } else {
    fpvState.turnX = 0;
    fpvState.lookY = 0;
  }
  const knob = pad.querySelector('.replay-fpv-knob');
  if (knob instanceof HTMLElement) knob.style.transform = '';
  setFpvStickInputs({ ...fpvState });
}

function setLift(v: number): void {
  fpvState.lift = v;
  setFpvStickInputs({ ...fpvState });
}

/** Виртуальный стик: ручка двигается указателем, значения нормализуются в −1..1. */
function stickPad(kind: 'move' | 'turn'): Html {
  return html`<div
    class="replay-fpv-pad"
    data-stick=${kind}
    @pointerdown=${onStickDown}
    @pointermove=${onStickMove}
    @pointerup=${onStickUp}
    @pointercancel=${onStickUp}
  >
    <div class="replay-fpv-knob"></div>
  </div>`;
}

/** Управление FPV-дроном: левый стик (полёт), правый (обзор) и пружинящие кнопки высоты. */
export function fpvControls(): Html {
  return html`
    <div class="replay-fpv-row">
      ${stickPad('move')}
      <div class="replay-fpv-lift">
        <button
          type="button"
          class="replay-lift-btn"
          aria-label="↑"
          @pointerdown=${(e: PointerEvent) => {
            if (e.currentTarget instanceof HTMLElement) captureSafe(e.currentTarget, e.pointerId);
            setLift(1);
          }}
          @pointerup=${() => setLift(0)}
          @pointercancel=${() => setLift(0)}
        >▲</button>
        <button
          type="button"
          class="replay-lift-btn"
          aria-label="↓"
          @pointerdown=${(e: PointerEvent) => {
            if (e.currentTarget instanceof HTMLElement) captureSafe(e.currentTarget, e.pointerId);
            setLift(-1);
          }}
          @pointerup=${() => setLift(0)}
          @pointercancel=${() => setLift(0)}
        >▼</button>
      </div>
      ${stickPad('turn')}
    </div>`;
}
