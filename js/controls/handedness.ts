/* =========================================================================
 * УПРАВЛЕНИЕ: ВЕДУЩАЯ РУКА (ПРАВША / ЛЕВША)
 * -------------------------------------------------------------------------
 * Единая точка конфигурации хвата для мобильного HUD, кнопок, джойстика,
 * зон наклона и нижних панелей экранов.
 * Выставляет `data-hand="right" | "left"` на `<html>` — вся раскладка
 * зеркалируется декларативно через CSS и читается из `getHandedness()`.
 * Хранится в `localStorage` через `js/storage.ts` (`HANDEDNESS_KEY`).
 * ========================================================================= */

import { HANDEDNESS_KEY, type Handedness, readStorage, writeStorage } from './axis.js';

let currentHand: Handedness = 'right';

function applyHandAttribute(hand: Handedness): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.hand = hand;
  }
}

/** Инициализация из общего хранилища при старте игры (до первого рендера). */
export function initHandedness(): void {
  const stored = readStorage(HANDEDNESS_KEY);
  currentHand = stored === 'left' ? 'left' : 'right';
  applyHandAttribute(currentHand);
}

/** Текущий режим ведущей руки. */
export function getHandedness(): Handedness {
  return currentHand;
}

/** True, если игрок уже сохранил выбор ведущей руки в хранилище. */
export function hasHandednessChoice(): boolean {
  const stored = readStorage(HANDEDNESS_KEY);
  return stored === 'right' || stored === 'left';
}

/** Сменить ведущую руку, сохранить в хранилище и сразу обновить DOM. */
export function setHandedness(hand: Handedness): void {
  currentHand = hand;
  writeStorage(HANDEDNESS_KEY, hand);
  applyHandAttribute(hand);
}
