/* =========================================================================
 * УПРАВЛЕНИЕ: КТО ДЕРЖИТ ГАЗ, ТОРМОЗ И РУЛЬ
 * -------------------------------------------------------------------------
 * Одно действие могут держать сразу несколько источников: W и ↑, клавиша и
 * экранная кнопка, два пальца в одной зоне. G.keys гаснет, только когда
 * отпустил последний. Источники — 'key:KeyW', 'btn:3', 'zone:5', 'swipe', 'stick'.
 * ========================================================================= */
import { setHorn } from '../audio/sfx.js';
import { setLookBack } from '../camera/index.js';
import type { DriveKey } from '../shortcuts.js';
import { G } from '../state.js';
import { pump, stick } from './state.js';
import { drawStickAtRest } from './stickView.js';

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
  stick.push = 'none';
  stick.held = false;
  release('stick');
  drawStickAtRest();
}

/** Пауза, новый заезд, окно без фокуса: не держит никто. */
export function releaseAll(): void {
  releaseStick();
  held.clear();
  setHorn(false);
  setLookBack(false);
  pump.held = false;
  Object.assign(G.keys, { left: false, right: false, gas: false, brake: false });
}
