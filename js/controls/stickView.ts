/** Джойстик на экране: где стоит, куда сдвинута ручка, какая педаль подсвечена и что отвечает байк. */
import type { Feel } from '../engine/ride/feel.js';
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

/** Полный руль и полный снос отклоняют стрелки на столько градусов. */
const FAN_DEG = 58;
const drawn = new Map<string, string>();

function setVar(base: HTMLElement, name: string, value: string): void {
  if (drawn.get(name) === value) return;
  drawn.set(name, value);
  base.style.setProperty(name, value);
}

const WIND_FULL_MS = 9;

/** Шевроны в круге стоят с той стороны, откуда дует ветер, и тем ярче, чем он сильнее. */
export function drawStickWind(headMs: number, sideMs: number): void {
  const base = el('stick-base');
  if (!base) return;
  setVar(base, '--wind', `${Math.round((Math.atan2(-sideMs, headMs) * 180) / Math.PI)}deg`);
  setVar(base, '--wind-force', Math.min(1, Math.hypot(headMs, sideMs) / WIND_FULL_MS).toFixed(2));
}

/** Веер над стиком: белая метка на краю — куда просит игрок, стрелка — куда едет байк. Дуга — запас сцепления. */
export function drawStickFeel(wish: number, { going, thrust, load, mood, catchTo }: Feel): void {
  const base = el('stick-base');
  if (!base) return;
  setVar(base, '--wish', `${Math.round(wish * FAN_DEG)}deg`);
  setVar(base, '--going', `${Math.round(going * FAN_DEG)}deg`);
  setVar(base, '--thrust', (1 + thrust * 0.3).toFixed(2));
  setVar(base, '--load', (load * 100).toFixed(0));
  if (base.dataset.mood !== mood) base.dataset.mood = mood;
  const catching = catchTo === 0 ? '' : catchTo < 0 ? 'left' : 'right';
  if (base.dataset.catch !== catching) base.dataset.catch = catching;
}
