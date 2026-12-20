import { initialGearboxState } from './engine/ride/gearbox.js';
import { initialWalkerState } from './engine/ride/walker.js';
import type { GameState } from './game-state.d.ts';

export const G: GameState = {
  $: (id: string) => {
    const el = document.getElementById(id);
    if (!el) throw new Error('Нет элемента #' + id);
    return el;
  },
  gearbox: initialGearboxState(),
  walkerStep: initialWalkerState(),
} as GameState;
