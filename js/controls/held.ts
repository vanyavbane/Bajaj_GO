/* =========================================================================
 * УПРАВЛЕНИЕ: КТО ДЕРЖИТ ГАЗ, ТОРМОЗ И РУЛЬ
 * -------------------------------------------------------------------------
 * Одно действие могут держать сразу несколько источников: W и ↑, клавиша и
 * экранная кнопка, два пальца в одной зоне. G.keys гаснет, только когда
 * отпустил последний. Источники — 'key:KeyW', 'btn:3', 'zone:5', 'swipe', 'stick'.
 * ========================================================================= */
import type { DriveKey } from '../shortcuts.js';
import { G } from '../state.js';
import { placeStickBase, placeStickKnob, setStickVisual, stick } from './state.js';

const held = new Map<string, DriveKey>();

export function hold(source: string, key: DriveKey): void {
  const before = held.get(source);
  if (before && before !== key) release(source);
  held.set(source, key);
  G.keys[key] = true;
}

/** true — источник что-то держал. */
export function release(source: string): boolean {
  const key = held.get(source);
  if (!key) return false;
  held.delete(source);
  G.keys[key] = [...held.values()].includes(key);
  return true;
}

/** Отпустить все источники одного рода: 'key:', 'zone:'. */
export function releaseKind(prefix: string): void {
  for (const source of [...held.keys()]) if (source.startsWith(prefix)) release(source);
}

/** Отпустить джойстик: руль в центр, газ и тормоз сняты. */
export function releaseStick(): void {
  stick.pointerId = null;
  stick.steer = 0;
  stick.held = false;
  release('stick');
  placeStickKnob(0, 0);
  placeStickBase(0, 0);
  setStickVisual(false, 'idle');
}

/** Пауза, новый заезд, окно без фокуса: не держит никто. */
export function releaseAll(): void {
  releaseStick();
  held.clear();
  Object.assign(G.keys, { left: false, right: false, gas: false, brake: false });
}
