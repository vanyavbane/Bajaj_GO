/* =========================================================================
 * ТРАФИК: ПУЛ МАШИН
 * -------------------------------------------------------------------------
 * 12 типов: легковые, кроссоверы, SUV, Газели, КАМАЗ, фура, автобус, Qute
 * и мотоциклы с райдерами (20% пула).
 * Размер пула — максимум из BIOMES[].traffic.count, типы по кругу.
 * activeMask[биом] — какие машины пула работают в этом биоме: сначала
 * предпочтительные типы, затем остальные до лимита. Тяжёлые машины и
 * мотоциклы гарантированно есть в каждом биоме.
 * ========================================================================= */
import { SCOOTER_SPAWN_SHARE } from '../engine/traffic/scooter.js';
import type { TrafficModel } from '../engine/world/biomes.js';
import { BIOMES } from '../engine/world/biomes.js';
import { createVehicleModel } from '../models/vehicles/index.js';
import { G } from '../state.js';
import { parkedTraffic } from './spawn.js';

export const activeMask: Uint8Array[] = [];

/** Создаёт модели, кладёт машины на маршрут и считает маски биомов. */
/** Доля Qashqai среди машинных слотов пула (10–20% от машин). */
const TRAFFIC_QASHQAI_SHARE = 0.15;

/** Формирует пул типов. Qashqai вставляются вместо части легковых слотов. */
function buildVehicleTypes(): TrafficModel[] {
  // 4 из 20 = 20% мото (TRAFFIC_MOTO_SHARE), 2 из 20 = 10% самокатов
  // (SCOOTER_SPAWN_SHARE), qute оставляем отдельным слотом.
  const base: TrafficModel[] = [
    'sedan',
    'moto',
    'sedan',
    'hatchback',
    'crossover',
    'taxi',
    'moto',
    'suv',
    'gazelle_flatbed',
    'gazelle_van',
    'kamaz',
    'moto',
    'sedan',
    'hatchback',
    'crossover',
    'taxi',
    'moto',
    'scooter',
    'truck',
    'scooter',
    'bus',
    'qute_traffic',
  ];
  // Самокаты не «машинные слоты»: Qashqai их не замещает.
  const carSlots = base
    .map((t, i) => ({ t, i }))
    .filter(
      ({ t }) =>
        t !== 'moto' && t !== 'qute_traffic' && t !== 'scooter' && t !== 'kamaz' && t !== 'truck' && t !== 'bus'
    );
  const target = Math.max(1, Math.round(carSlots.length * TRAFFIC_QASHQAI_SHARE));
  for (let n = 0; n < target && n < carSlots.length; n++) {
    const pick = carSlots[Math.floor((n * carSlots.length) / target)];
    if (pick) base[pick.i] = 'qashqai';
  }
  return base;
}

/** Собирает модели, кладёт машины на парковку и считает маски активности по биомам. */
export function buildFleet(): void {
  const HEAVY_TYPES = new Set<TrafficModel>(['kamaz', 'truck', 'bus']);
  G.trafficPool = [];
  const vehicleColors = [0xd8dee9, 0xb71c1c, 0x1565c0, 0x2e7d32, 0x455a64, 0x6d4c41, 0x37474f, 0xf5f5f5];
  const vehicleTypes = buildVehicleTypes();
  const POOL_SIZE = Math.max(...BIOMES.map((biome) => biome.traffic.count));

  for (let i = 0; i < POOL_SIZE; i++) {
    const vType = vehicleTypes[i % vehicleTypes.length];
    const model = createVehicleModel(vType, vehicleColors[i % vehicleColors.length], i);
    G.scene.add(model.root);

    const s0 = 35 + i * 26;
    G.trafficPool.push(parkedTraffic(model, s0));
  }

  const heavyIndices: number[] = [];
  const motoIndices: number[] = [];
  const qashqaiIndices: number[] = [];
  const scooterIndices: number[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    const type = G.trafficPool[i].model.type;
    if (HEAVY_TYPES.has(type)) heavyIndices.push(i);
    if (type === 'moto') motoIndices.push(i);
    if (type === 'qashqai') qashqaiIndices.push(i);
    if (type === 'scooter') scooterIndices.push(i);
  }

  /* Какие машины пула работают в каждом биоме. Сначала идут предпочтительные
   * типы (грузовики в полях, легковые в лесу), затем остальные — до лимита. */
  for (let b = 0; b < BIOMES.length; b++) {
    const traffic = BIOMES[b].traffic;
    const order: number[] = [];
    for (let i = 0; i < POOL_SIZE; i++) order.push(i);
    const rank = (i: number): number => {
      const r = traffic.pref.indexOf(G.trafficPool[i].model.type);
      return r < 0 ? 99 : r;
    };
    order.sort((a, c) => rank(a) - rank(c) || a - c);
    const mask = new Uint8Array(POOL_SIZE);
    const limit = Math.min(traffic.count, POOL_SIZE);
    for (let k = 0; k < limit; k++) mask[order[k]] = 1;

    // Хотя бы одна тяжёлая машина на дороге в любом биоме.
    if (limit >= 3 && heavyIndices.length > 0 && !heavyIndices.some((i) => mask[i] === 1)) {
      for (let k = limit - 1; k >= 0; k--) {
        const idx = order[k];
        if (!heavyIndices.includes(idx)) {
          mask[idx] = 0;
          break;
        }
      }
      mask[heavyIndices[0]] = 1;
    }

    // Хотя бы один мотоцикл в потоке в любом биоме.
    if (limit >= 5 && motoIndices.length > 0 && !motoIndices.some((i) => mask[i] === 1)) {
      for (let k = limit - 1; k >= 0; k--) {
        const idx = order[k];
        if (!heavyIndices.includes(idx) && !motoIndices.includes(idx)) {
          mask[idx] = 0;
          break;
        }
      }
      mask[motoIndices[0]] = 1;
    }

    // Держим долю Qashqai в активном потоке каждого биома (10–20%), иначе при большом числе
    // мотоциклов/седанов в pref кроссоверы не попадут в лимит count.
    if (limit >= 4 && qashqaiIndices.length > 0) {
      const want = Math.min(qashqaiIndices.length, Math.max(1, Math.round(limit * TRAFFIC_QASHQAI_SHARE)));
      const chosen = new Set(qashqaiIndices.filter((i) => mask[i] === 1));
      for (const idx of qashqaiIndices) {
        if (chosen.size >= want) break;
        if (chosen.has(idx)) continue;
        let replaced = false;
        for (let k = limit - 1; k >= 0; k--) {
          const victim = order[k];
          if (mask[victim] !== 1 || chosen.has(victim)) continue;
          if (heavyIndices.includes(victim) || motoIndices.includes(victim) || scooterIndices.includes(victim))
            continue;
          mask[victim] = 0;
          replaced = true;
          break;
        }
        if (replaced) {
          mask[idx] = 1;
          chosen.add(idx);
        }
      }
    }

    // Доля самокатов в активном потоке каждого биома (SCOOTER_SPAWN_SHARE),
    // иначе вне pref они не попадут в лимит count.
    if (limit >= 3 && scooterIndices.length > 0) {
      const want = Math.min(scooterIndices.length, Math.max(1, Math.round(limit * SCOOTER_SPAWN_SHARE)));
      const chosen = new Set(scooterIndices.filter((i) => mask[i] === 1));
      for (const idx of scooterIndices) {
        if (chosen.size >= want) break;
        if (chosen.has(idx)) continue;
        let replaced = false;
        for (let k = limit - 1; k >= 0; k--) {
          const victim = order[k];
          if (mask[victim] !== 1 || chosen.has(victim)) continue;
          if (heavyIndices.includes(victim) || motoIndices.includes(victim) || scooterIndices.includes(victim))
            continue;
          mask[victim] = 0;
          replaced = true;
          break;
        }
        if (replaced) {
          mask[idx] = 1;
          chosen.add(idx);
        }
      }
    }
    activeMask.push(mask);
  }
}
