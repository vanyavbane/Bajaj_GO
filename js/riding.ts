import { G } from './state.js';

/** Игрок сейчас ведёт байк: заезд идёт, ни паузы, ни окна поверх. */
export function isRiding(): boolean {
  return G.started && !G.ended && !G.paused && !G.uiModal;
}
