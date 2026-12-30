import type { RagdollBody } from '../engine/ride/ragdoll.js';

/** Состояние аварии. Пишет js/crash/index.ts, читают кадр, камера и проверки. */
export interface CrashState {
  phase: 'ride' | 'crash' | 'dead';
  /** Секунды с удара. */
  time: number;
  /** Накопленная каличность водителя за 3 с полёта, 0…100%. */
  injury: number;
  /** Сколько секунд осталось до окончания 3-секундной оценки каличности. */
  evalLeftS: number;
  /** Куда ехал байк в момент удара, единичный вектор. */
  dirX: number;
  dirZ: number;
  rider: RagdollBody | null;
  /** null у пешего: байка нет. */
  bike: RagdollBody | null;
}

export const crash: CrashState = {
  phase: 'ride',
  time: 0,
  injury: 0,
  evalLeftS: 0,
  dirX: 0,
  dirZ: -1,
  rider: null,
  bike: null,
};
