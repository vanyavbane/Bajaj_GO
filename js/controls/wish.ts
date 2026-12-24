/* =========================================================================
 * УПРАВЛЕНИЕ: ЧЕГО ХОЧЕТ ИГРОК
 * -------------------------------------------------------------------------
 * Единственное место, где клавиши, стик, наклон и автогаз сходятся в одно
 * желание. Заезд и звук читают его и не знают, чем управляют.
 * ========================================================================= */
import { G } from '../state.js';
import { assist, stick, tilt } from './state.js';

export interface DriveWish {
  /** −1…1. */
  steer: number;
  /** Мотор тянет: игрок жмёт газ или едет автогаз. */
  gas: boolean;
  /** Игрок сам жмёт газ: этим жестом просят вилли, сальто и подгазовку. */
  manualGas: boolean;
  brake: boolean;
}

function steerWish(): number {
  if (G.controlMode === 'tilt' && !stick.swipeActive) return tilt.smoothed;
  if (stick.held) return stick.steer;
  return (G.keys.right ? 1 : 0) - (G.keys.left ? 1 : 0);
}

export function driveWish(): DriveWish {
  const { gas: manualGas, brake } = G.keys;
  return { steer: steerWish(), gas: manualGas || (assist.autoGas && !brake), manualGas, brake };
}
