/** Ремонт дороги: текущий участок и пул площадок. Пишет repair/index.ts, читает трафик. */
import type { RepairEvent, RepairSlot } from '../game-state.d.ts';

export function noRepair(): RepairEvent {
  return { active: false, s: 0, laneIdx: 0, length: 0, laneOffset: 0, biome: '' };
}

export const repair: { event: RepairEvent; pool: RepairSlot[] } = { event: noRepair(), pool: [] };
