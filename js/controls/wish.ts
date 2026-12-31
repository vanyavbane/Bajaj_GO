/* =========================================================================
 * УПРАВЛЕНИЕ: ЧЕГО ХОЧЕТ ИГРОК
 * -------------------------------------------------------------------------
 * Единственное место, где клавиши, стик, наклон и автогаз сходятся в одно
 * желание. Заезд и звук читают его и не знают, чем управляют.
 * ========================================================================= */
import type { StuntAsk } from '../engine/ride/stunts.js';
import { G } from '../state.js';
import { assist, pump, stick, tilt } from './state.js';

export interface DriveWish {
  /** −1…1. */
  steer: number;
  /** Мотор тянет: игрок жмёт газ или едет автогаз. */
  gas: boolean;
  /** Игрок сам жмёт газ: держит баланс вилли и подгазовывает. */
  manualGas: boolean;
  brake: boolean;
  /** Жест трюка. У стика это рывок до упора, у клавиш и кнопок — сама педаль. */
  trick: StuntAsk;
  /** Отдельный жест «пихания / раскачки» мотика (Shift или рывок стика вверх). */
  pump: boolean;
}

function steerWish(): number {
  if (G.controlMode === 'tilt' && !stick.swipeActive) return tilt.smoothed;
  if (stick.held) return stick.steer;
  return (G.keys.right ? 1 : 0) - (G.keys.left ? 1 : 0);
}

export function driveWish(): DriveWish {
  const { gas: manualGas, brake } = G.keys;
  const trick = stick.held
    ? { up: stick.push === 'up', down: stick.push === 'down', fromStick: true, cancel: stick.push === 'aside' }
    : { up: manualGas, down: brake, fromStick: false, cancel: false };
  return {
    steer: steerWish(),
    gas: manualGas || (assist.autoGas && !brake),
    manualGas,
    brake,
    trick,
    pump: pump.held || (stick.held && stick.push === 'up'),
  };
}
