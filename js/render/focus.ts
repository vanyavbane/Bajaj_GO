/* =========================================================================
 * ЕДИНЫЙ ЦЕНТР РЕНДЕРА И LOD (ФОКУС ДЕТАЛИЗАЦИИ)
 * -------------------------------------------------------------------------
 * Единственное место, определяющее точку максимальной детализации для всех
 * подсистем рендера: LOD трафика и номеров, тени солнца, ближайшие фонари,
 * щиты обочины, полотно дороги, мосты, дождь, отражения, небо и выхлоп.
 *
 * Правило:
 *  - При обычной езде фокус на байке/райдере (G.bikeRoot.position, G.playerS).
 *  - При ДТП (в живой игре и в реплее) фокус летит за отцепленным райдером,
 *    а не остаётся на брошенном байке.
 *  - Дистанция LOD (lodDistanceTo) берёт минимум до фокуса и до активной
 *    камеры (FPV-дрон, орбита, камера ДТП), чтобы машины перед объективом
 *    и рядом с райдером всегда были в hi-detail.
 * ========================================================================= */
import { crashRiderRoadS } from '../crash/index.js';
import { crash } from '../crash/state.js';
import { effectiveLodDistance, planarDistance } from '../engine/replay/lod.js';
import { G } from '../state.js';

type RenderFocusSource = 'bike' | 'crash_rider' | 'replay_bike' | 'replay_rider';

export interface RenderFocus {
  x: number;
  y: number;
  z: number;
  /** Проекция центра на одометр маршрута (для полотна, атмосферы и фонарей). */
  s: number;
  /** Направление дороги вперёд в XZ (единичный вектор). */
  fx: number;
  fz: number;
  /** true, когда райдер отцеплен от байка (фаза ДТП в игре или в реплее). */
  isRiderDetached: boolean;
  /** Явный источник текущего фокуса (для отладки и проверок). */
  source: RenderFocusSource;
}

export interface RenderFocusSnapshot {
  source: RenderFocusSource;
  isRiderDetached: boolean;
  s: number;
  focus: { x: number; y: number; z: number };
  bike: { x: number; y: number; z: number } | null;
  camera: { x: number; y: number; z: number } | null;
  riderToBikeM: number;
  cameraToFocusM: number;
}

const focus: RenderFocus = {
  x: 0,
  y: 0,
  z: 0,
  s: 0,
  fx: 0,
  fz: -1,
  isRiderDetached: false,
  source: 'bike',
};

let replayOverride = false;
const replayFocus: RenderFocus = {
  x: 0,
  y: 0,
  z: 0,
  s: 0,
  fx: 0,
  fz: -1,
  isRiderDetached: false,
  source: 'replay_bike',
};

/** Реплей задаёт явный центр фокуса (райдер в ДТП или байк при езде). */
export function setReplayFocus(x: number, y: number, z: number, s: number, isRiderDetached: boolean): void {
  replayOverride = true;
  replayFocus.x = x;
  replayFocus.y = y;
  replayFocus.z = z;
  replayFocus.s = s;
  replayFocus.isRiderDetached = isRiderDetached;
  replayFocus.source = isRiderDetached ? 'replay_rider' : 'replay_bike';
}

/** Сброс фокуса реплея при выходе обратно в игру/меню. */
export function clearReplayFocus(): void {
  replayOverride = false;
}

function fillRoadForward(s: number, out: RenderFocus): void {
  const at = G.roads.embed(s, 0);
  const len = Math.hypot(at.fx, at.fz) || 1;
  out.fx = at.fx / len;
  out.fz = at.fz / len;
}

/** Текущий центр рендера и LOD (0 аллокаций: возвращает общий буфер). */
export function getRenderFocus(): Readonly<RenderFocus> {
  if (replayOverride) {
    focus.x = replayFocus.x;
    focus.y = replayFocus.y;
    focus.z = replayFocus.z;
    focus.s = replayFocus.s;
    focus.isRiderDetached = replayFocus.isRiderDetached;
    focus.source = replayFocus.source;
    fillRoadForward(focus.s, focus);
    return focus;
  }

  if (crash.phase !== 'ride' && crash.rider) {
    const p = crash.rider.pos;
    focus.x = p.x;
    focus.y = p.y;
    focus.z = p.z;
    focus.s = crashRiderRoadS();
    focus.isRiderDetached = true;
    focus.source = 'crash_rider';
    fillRoadForward(focus.s, focus);
    return focus;
  }

  const bp = G.bikeRoot ? G.bikeRoot.position : null;
  focus.x = bp ? bp.x : 0;
  focus.y = bp ? bp.y : 0;
  focus.z = bp ? bp.z : 0;
  focus.s = Number.isFinite(G.playerS) ? G.playerS : 0;
  focus.isRiderDetached = false;
  focus.source = 'bike';
  fillRoadForward(focus.s, focus);
  return focus;
}

/** Мировые XZ-координаты активной камеры без аллокаций. */
function cameraWorldXZ(f: Readonly<RenderFocus>): { x: number; z: number } {
  const cam = G.camera;
  if (!cam) return { x: f.x, z: f.z };
  if (cam.parent === G.scene) return { x: cam.position.x, z: cam.position.z };
  // В кокпите камера сидит внутри riderPivot на байке — мировая позиция совпадает с фокусом.
  const e = cam.matrixWorld.elements;
  const wx = e[12];
  const wz = e[14];
  return Number.isFinite(wx) && Number.isFinite(wz) ? { x: wx, z: wz } : { x: f.x, z: f.z };
}

/**
 * Единая метрика дистанции для LOD и отсечения объектов (машины, номера, детали):
 * минимум расстояния до фокуса (райдера) и до активной камеры.
 */
export function lodDistanceTo(x: number, z: number): number {
  const f = getRenderFocus();
  const cam = cameraWorldXZ(f);
  return effectiveLodDistance(x, z, f.x, f.z, cam.x, cam.z);
}

const r2 = (n: number): number => (Number.isFinite(n) ? Math.round(n * 100) / 100 : n);

/** Явный снимок состояния центра рендера для отладки (__bajaj.focus) и диагностики реплея. */
export function renderFocusSnapshot(): RenderFocusSnapshot {
  const f = getRenderFocus();
  const bp = G.bikeRoot ? G.bikeRoot.position : null;
  const cam = G.camera;
  const camPos = cam
    ? cam.parent === G.scene
      ? { x: cam.position.x, y: cam.position.y, z: cam.position.z }
      : { x: cam.matrixWorld.elements[12], y: cam.matrixWorld.elements[13], z: cam.matrixWorld.elements[14] }
    : null;
  return {
    source: f.source,
    isRiderDetached: f.isRiderDetached,
    s: r2(f.s),
    focus: { x: r2(f.x), y: r2(f.y), z: r2(f.z) },
    bike: bp ? { x: r2(bp.x), y: r2(bp.y), z: r2(bp.z) } : null,
    camera: camPos ? { x: r2(camPos.x), y: r2(camPos.y), z: r2(camPos.z) } : null,
    riderToBikeM: bp ? r2(planarDistance(f.x, f.z, bp.x, bp.z)) : 0,
    cameraToFocusM: camPos ? r2(planarDistance(f.x, f.z, camPos.x, camPos.z)) : 0,
  };
}
