/* =========================================================================
 * ENGINE: СВОБОДНАЯ КАМЕРА-ДРОН В КУБЕ ВОКРУГ РАЙДЕРА
 * -------------------------------------------------------------------------
 * Чистая математика (без THREE и DOM) для свободного полёта дрона внутри
 * движущегося 3D-куба, привязанного к центру фокуса (райдеру/байку).
 * Позиция хранится в локальном смещении (ox, oy, oz) от фокуса: куб летит
 * вместе с райдером, а камера свободно перемещается и крутится внутри него.
 * ========================================================================= */
import { clamp } from '../math.ts';
import { TUNNEL_CEILING_Y } from '../ride/rules.ts';

export const FPV_CUBE = {
  /** Полуширина куба по X в мировых координатах (влево/вправо от фокуса), м. */
  halfX: 35,
  /** Полудлина куба по Z в мировых координатах (вперёд/назад от фокуса), м. */
  halfZ: 45,
  /** Минимальный клиренс камеры над землёй, м. */
  minClearance: 0.6,
  /** Максимальная высота камеры над точкой фокуса, м. */
  maxAlt: 30,
  /** Запас ниже потолка тоннеля, м. */
  tunnelRoofGap: 0.35,
  /** Скорость полёта, м/с. */
  speed: 14,
  /** Скорость вертикального подъёма/спуска, м/с. */
  liftSpeed: 10,
  /** Скорость поворота по рысканию от клавиш/стика, рад/с. */
  yawRate: 1.9,
  /** Скорость наклона вверх/вниз от клавиш/стика, рад/с. */
  pitchRate: 1.4,
  /** Чувствительность мыши, рад/пиксель (не зависит от dt). */
  mouseSens: 0.0032,
  /** Пределы тангажа (вниз / вверх), рад. */
  pitchMin: -1.25,
  pitchMax: 1.15,
} as const;

export interface FpvCubeState {
  /** Локальное смещение дрона внутри куба относительно фокуса, м. */
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  vz: number;
  /** Курс взгляда в XZ: fwd = (sin(yaw), 0, cos(yaw)). */
  yaw: number;
  /** Наклон взгляда вверх (>0) / вниз (<0), рад. */
  pitch: number;
  /** Кинематографичный крен вокруг оси взгляда, рад. */
  roll: number;
  init: boolean;
}

export interface FpvFocusAnchor {
  x: number;
  y: number;
  z: number;
  /** Направление дороги вперёд в XZ (единичный вектор). */
  fx: number;
  fz: number;
  /** Высота земли под точкой дрона (или фокуса), м. */
  groundY: number;
  /** Доля крыши тоннеля (0..1): при >0.1 ограничивает потолок камеры. */
  roof: number;
}

export interface FpvCubeInput {
  /** Стрейф вправо (+1) / влево (-1). */
  moveX: number;
  /** Полёт вперёд (+1) / назад (-1). */
  moveZ: number;
  /** Подъём (+1) / спуск (-1). */
  lift: number;
  /** Поворот вправо (+1) / влево (-1). */
  turnX: number;
  /** Наклон взгляда вверх (+1) / вниз (-1). */
  lookY: number;
  /** Дельта мыши X (вправо > 0), пикс за кадр. */
  mouseDX: number;
  /** Дельта мыши Y (вниз > 0), пикс за кадр. */
  mouseDY: number;
}

export interface FpvCameraPose {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  roll: number;
}

export function createFpvCubeState(): FpvCubeState {
  return { ox: 0, oy: 2.8, oz: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: -0.18, roll: 0, init: false };
}

/** Инициализация дрона чуть позади и выше райдера с взглядом на него. */
function initFpvCube(state: FpvCubeState, focus: FpvFocusAnchor): void {
  const yaw = Math.atan2(focus.fx, focus.fz);
  state.yaw = yaw;
  state.pitch = -0.18;
  state.roll = 0;
  state.ox = -Math.sin(yaw) * 6;
  state.oy = 2.8;
  state.oz = -Math.cos(yaw) * 6;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.init = true;
}

function smooth(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * Math.min(1, dt * rate);
}

/**
 * Правосторонняя система Three.js (Y вверх):
 * fwd = (sin(yaw), 0, cos(yaw))
 * right = fwd × up = (-cos(yaw), 0, sin(yaw))
 * Поворот вправо (по часовой сверху) уменьшает yaw.
 */
export function fpvRightVector(yaw: number): { rx: number; rz: number } {
  return { rx: -Math.cos(yaw), rz: Math.sin(yaw) };
}

/**
 * Шаг дрона внутри 3D-куба вокруг фокуса. Записывает мировую позу камеры в `out`.
 */
export function stepFpvCube(
  state: FpvCubeState,
  focus: FpvFocusAnchor,
  input: FpvCubeInput,
  dt: number,
  out: FpvCameraPose
): FpvCameraPose {
  if (!state.init) initFpvCube(state, focus);

  const moveX = clamp(input.moveX, -1, 1);
  const moveZ = clamp(input.moveZ, -1, 1);
  const lift = clamp(input.lift, -1, 1);
  const turnX = clamp(input.turnX, -1, 1);
  const lookY = clamp(input.lookY, -1, 1);

  // Поворот вправо (turnX > 0 или mouseDX > 0) уменьшает yaw (по часовой сверху).
  state.yaw -= turnX * FPV_CUBE.yawRate * dt + input.mouseDX * FPV_CUBE.mouseSens;
  // Взгляд вверх (lookY > 0 или мышь вверх mouseDY < 0) увеличивает pitch.
  state.pitch = clamp(
    state.pitch + lookY * FPV_CUBE.pitchRate * dt - input.mouseDY * FPV_CUBE.mouseSens,
    FPV_CUBE.pitchMin,
    FPV_CUBE.pitchMax
  );
  // Лёгкий кинематографичный крен при стрейфе и повороте.
  const targetRoll = clamp(-(moveX * 0.12 + turnX * 0.16), -0.35, 0.35);
  state.roll = smooth(state.roll, targetRoll, dt, 6);

  const sy = Math.sin(state.yaw);
  const cy = Math.cos(state.yaw);
  const rightX = -cy;
  const rightZ = sy;

  const targetVx = (sy * moveZ + rightX * moveX) * FPV_CUBE.speed;
  const targetVz = (cy * moveZ + rightZ * moveX) * FPV_CUBE.speed;
  const targetVy = lift * FPV_CUBE.liftSpeed;

  state.vx = smooth(state.vx, targetVx, dt, 7);
  state.vy = smooth(state.vy, targetVy, dt, 7);
  state.vz = smooth(state.vz, targetVz, dt, 7);

  state.ox += state.vx * dt;
  state.oy += state.vy * dt;
  state.oz += state.vz * dt;

  // Жёсткие стенки куба по X и Z вокруг фокуса (райдера).
  if (state.ox < -FPV_CUBE.halfX) {
    state.ox = -FPV_CUBE.halfX;
    if (state.vx < 0) state.vx = 0;
  } else if (state.ox > FPV_CUBE.halfX) {
    state.ox = FPV_CUBE.halfX;
    if (state.vx > 0) state.vx = 0;
  }
  if (state.oz < -FPV_CUBE.halfZ) {
    state.oz = -FPV_CUBE.halfZ;
    if (state.vz < 0) state.vz = 0;
  } else if (state.oz > FPV_CUBE.halfZ) {
    state.oz = FPV_CUBE.halfZ;
    if (state.vz > 0) state.vz = 0;
  }

  // Пол и потолок (с учётом свода тоннеля).
  const minWorldY = focus.groundY + FPV_CUBE.minClearance;
  const tunnelCap = focus.roof > 0.1 ? focus.groundY + TUNNEL_CEILING_Y - FPV_CUBE.tunnelRoofGap : Infinity;
  const maxWorldY = Math.max(minWorldY, Math.min(focus.y + FPV_CUBE.maxAlt, tunnelCap));
  const worldY = focus.y + state.oy;
  if (worldY < minWorldY) {
    state.oy = minWorldY - focus.y;
    if (state.vy < 0) state.vy = 0;
  } else if (worldY > maxWorldY) {
    state.oy = maxWorldY - focus.y;
    if (state.vy > 0) state.vy = 0;
  }

  const wx = focus.x + state.ox;
  const wy = focus.y + state.oy;
  const wz = focus.z + state.oz;
  const cosP = Math.cos(state.pitch);
  const sinP = Math.sin(state.pitch);

  out.x = wx;
  out.y = wy;
  out.z = wz;
  out.lookX = wx + sy * cosP * 10;
  out.lookY = wy + sinP * 10;
  out.lookZ = wz + cy * cosP * 10;
  out.roll = state.roll;
  return out;
}
