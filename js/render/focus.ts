/* =========================================================================
 * ЕДИНЫЙ ЦЕНТР РЕНДЕРА И LOD (ФОКУС ДЕТАЛИЗАЦИИ)
 * -------------------------------------------------------------------------
 * Единственное место, определяющее точку максимальной детализации для всех
 * подсистем рендера: LOD трафика и номеров, тени солнца, ближайшие фонари,
 * щиты обочины, полотно дороги, небо и выхлоп.
 *
 * Правило:
 *  - При обычной езде фокус на байке/райдере (G.bikeRoot.position, G.playerS).
 *  - При ДТП (в живой игре и в реплее) фокус летит за отцепленным райдером,
 *    а не остаётся на брошенном байке.
 * ========================================================================= */
import { crashRiderRoadS } from '../crash/index.js';
import { crash } from '../crash/state.js';
import { G } from '../state.js';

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
}

const focus: RenderFocus = {
  x: 0,
  y: 0,
  z: 0,
  s: 0,
  fx: 0,
  fz: -1,
  isRiderDetached: false,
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
};

/** Реплей задаёт явный центр фокуса (райдер в ДТП или байк при езде). */
export function setReplayFocus(x: number, y: number, z: number, s: number, isRiderDetached: boolean): void {
  replayOverride = true;
  replayFocus.x = x;
  replayFocus.y = y;
  replayFocus.z = z;
  replayFocus.s = s;
  replayFocus.isRiderDetached = isRiderDetached;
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
    fillRoadForward(focus.s, focus);
    return focus;
  }

  const bp = G.bikeRoot ? G.bikeRoot.position : null;
  focus.x = bp ? bp.x : 0;
  focus.y = bp ? bp.y : 0;
  focus.z = bp ? bp.z : 0;
  focus.s = Number.isFinite(G.playerS) ? G.playerS : 0;
  focus.isRiderDetached = false;
  fillRoadForward(focus.s, focus);
  return focus;
}
