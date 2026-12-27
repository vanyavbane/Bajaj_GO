/** Проверки эффективной дистанции LOD: фокус райдера + активная камера (FPV/ДТП). */
import { assert, log } from '../check.ts';
import { effectiveLodDistance, planarDistance } from './lod.ts';

// 1. Машина рядом с летящим райдером (фокус), далеко от камеры -> дистанция до райдера.
const nearRider = effectiveLodDistance(100, -50, 98, -50, 20, 0);
assert(Math.abs(nearRider - 2) < 1e-9, `у райдера должна быть дистанция 2 м, получено ${nearRider}`);

// 2. Машина рядом с FPV-дроном (камера улетела на 40 м от райдера) -> дистанция до камеры.
const nearDrone = effectiveLodDistance(40, -10, 0, 0, 37, -10);
assert(Math.abs(nearDrone - 3) < 1e-9, `у дрона должна быть дистанция 3 м, получено ${nearDrone}`);

// 3. Машина далеко и от райдера, и от камеры -> минимум двух расстояний.
const farCar = effectiveLodDistance(300, 0, 0, 0, 40, 0);
assert(Math.abs(farCar - 260) < 1e-9, `для дальней машины ожидалось 260 м, получено ${farCar}`);

// 4. Расстояние расхождения между райдером и байком в ДТП.
assert(Math.abs(planarDistance(10, 20, 13, 24) - 5) < 1e-9, 'расстояние 3-4-5 должно быть 5 м');

log('Проверка пройдена: дистанция LOD по фокусу и камере');
