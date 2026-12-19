import { initialGearboxState } from './engine/ride/gearbox.js';
import { initialWalkerState } from './engine/ride/walker.js';
import type { GameState } from './game-state.d.ts';

export const G: GameState = {
  $: (id: string) => {
    const el = document.getElementById(id);
    if (!el) throw new Error('Нет элемента #' + id);
    return el;
  },
  clamp: (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)),
  lerp: (a: number, b: number, t: number) => a + (b - a) * t,
  gearbox: initialGearboxState(),
  walkerStep: initialWalkerState(),
} as GameState;
