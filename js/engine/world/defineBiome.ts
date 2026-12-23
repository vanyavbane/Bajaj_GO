/**
 * Сборка записи каталога с проверкой: ошибка в данных локации падает при загрузке
 * модуля, а не странной дорогой посреди заезда.
 */

import type { Wave } from '../road/profile.ts';
import { BIOME_DECORS, PROCEDURAL_BOARDS } from './biomeTypes.ts';
import type { BiomeDecor, BiomeDef, BiomeId, BiomeRoad, BiomeSign, BiomeSky, BiomeTraffic } from './biomeTypes.ts';

function colorByte(value: number, id: string, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
    throw new Error(`Биом ${id}: ${label} должен быть цветом 0xRRGGBB`);
  }
}

function checkWaves(id: string, waves: readonly Wave[], axis: string): void {
  if (waves.length < 1) throw new Error(`Биом ${id}: у дороги нет волн по ${axis}`);
  for (const wave of waves) {
    if (wave.kind !== 'sin' && wave.kind !== 'cos') {
      throw new Error(`Биом ${id}: волна по ${axis} должна быть sin или cos`);
    }
    if (!Number.isFinite(wave.amp) || !Number.isFinite(wave.freq) || wave.freq === 0) {
      throw new Error(`Биом ${id}: амплитуда и частота волны по ${axis} должны быть конечными, частота не ноль`);
    }
  }
}

export function defineBiome<const Speeds extends readonly number[]>(def: {
  id: BiomeId;
  name: string;
  icon: string;
  sub: string;
  short: string;
  accent: number;
  difficulty: number;
  lanes: Speeds['length'];
  oncoming: number;
  laneWidth: number;
  speeds: Speeds;
  sceneryScale: number;
  decor: BiomeDecor;
  ground: number;
  road: BiomeRoad;
  sky: BiomeSky;
  signArrows: 1 | 2;
  signs: readonly BiomeSign[];
  boards: readonly number[];
  route?: boolean;
  traffic: BiomeTraffic;
}): BiomeDef {
  if (!Number.isFinite(def.difficulty) || def.difficulty < 0 || def.difficulty > 100) {
    throw new Error(`Биом ${def.id}: сложность должна быть числом от 0 до 100`);
  }
  if (def.lanes < 1) throw new Error(`Биом ${def.id}: нужна хотя бы одна полоса`);
  if (!Number.isInteger(def.oncoming) || def.oncoming < 0 || def.oncoming >= def.lanes) {
    throw new Error(`Биом ${def.id}: встречных ${def.oncoming} при ${def.lanes} полосах`);
  }
  if (!(def.laneWidth > 0) || !(def.sceneryScale > 0)) {
    throw new Error(`Биом ${def.id}: ширина полосы и масштаб декора должны быть больше нуля`);
  }
  if (!(BIOME_DECORS as readonly string[]).includes(def.decor)) {
    throw new Error(`Биом ${def.id}: неизвестный декор ${def.decor}`);
  }
  if (def.traffic.count < 1 || def.traffic.pref.length < 1) {
    throw new Error(`Биом ${def.id}: трафик не задан`);
  }
  for (const speed of def.speeds) {
    if (!Number.isFinite(speed) || speed <= 0) {
      throw new Error(`Биом ${def.id}: скорость полосы должна быть конечным числом больше нуля`);
    }
  }
  colorByte(def.ground, def.id, 'цвет земли');
  colorByte(def.accent, def.id, 'акцент');
  checkWaves(def.id, def.road.x, 'x');
  checkWaves(def.id, def.road.y, 'y');
  const sky = def.sky;
  colorByte(sky.top, def.id, 'небо сверху');
  colorByte(sky.mid, def.id, 'небо середина');
  colorByte(sky.bot, def.id, 'небо снизу');
  colorByte(sky.fog, def.id, 'туман');
  colorByte(sky.cloud, def.id, 'облака');
  if (!(sky.fogMul > 0) || !(sky.cloudScale > 0) || !Number.isFinite(sky.cloudY)) {
    throw new Error(`Биом ${def.id}: дымка и масштаб облаков должны быть больше нуля`);
  }
  if (def.signArrows !== 1 && def.signArrows !== 2) {
    throw new Error(`Биом ${def.id}: у указателя одна или две стрелки`);
  }
  if (def.signs.length < 1 || def.boards.length < 1) {
    throw new Error(`Биом ${def.id}: нужны указатели и щиты`);
  }
  for (const sign of def.signs) {
    if (sign.title.trim() === '' || sign.subtitle.trim() === '') {
      throw new Error(`Биом ${def.id}: у указателя пустая строка`);
    }
  }
  for (const board of def.boards) {
    if (!Number.isInteger(board) || board < 0 || board >= PROCEDURAL_BOARDS) {
      throw new Error(`Биом ${def.id}: щит ${board} вне набора из ${PROCEDURAL_BOARDS}`);
    }
  }
  return { ...def, route: def.route !== false };
}
