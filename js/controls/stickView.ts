/** Джойстик на экране: где стоит, куда сдвинута ручка, какая педаль подсвечена. */
import type { StickPedal } from '../engine/ride/stick.js';

const el = (id: string) => document.getElementById(id);
const shift = (x: number, y: number) => (x || y ? `translate(${x}px, ${y}px)` : '');

/** Сдвиг круга от его места покоя под палец. */
export function drawStickBase(x: number, y: number): void {
  const base = el('stick-base');
  if (base) base.style.transform = shift(x, y);
}

export function drawStickKnob(x: number, y: number, pedal: StickPedal): void {
  const knob = el('stick-knob');
  if (knob) knob.style.transform = shift(x, y);
  const classes = el('stick-base')?.classList;
  classes?.add('active');
  classes?.toggle('is-gas', pedal === 'gas');
  classes?.toggle('is-brake', pedal === 'brake');
}

export function drawStickAtRest(): void {
  drawStickBase(0, 0);
  drawStickKnob(0, 0, 'idle');
  el('stick-base')?.classList.remove('active');
}
