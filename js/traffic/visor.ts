/* =========================================================================
 * ТРАФИК: МУСОР НА ВИЗОРЕ
 * -------------------------------------------------------------------------
 * Разметка — #visor-debris в index.html, вид — css/hud.css. Здесь только место
 * пятен, видимость и рывки руля.
 * ========================================================================= */
import { clamp } from '../engine/math.js';
import { stepVisorHit, type VisorHit, visorHit } from '../engine/traffic/visorHit.js';
import { roadEdgeMax, roadEdgeMin } from '../roads/drive.js';
import { G } from '../state.js';

const { $ } = G;

/** Где лежит пятно: левый и верхний край в процентах экрана и поворот — от и разброс. */
const SPOTS = [
  { left: [40, 14], top: [27, 15], turn: [-24, 48] },
  { left: [26, 14], top: [21, 13], turn: [-18, 36] },
  { left: [29, 16], top: [41, 12], turn: [-22, 44] },
] as const;

let current: VisorHit | null = null;

export function clearVisor(): void {
  if (!current) return;
  current = null;
  $('visor-debris').hidden = true;
}

/** Мусор прилетел в визор. */
export function splatVisor(variant: number): void {
  current = visorHit(variant);
  const root = $('visor-debris');
  root.dataset.variant = String(current.variant);
  const seed = current.splatSeed;
  SPOTS.forEach(({ left, top, turn }, i) => {
    const roll = (k: number) => (seed * (7.31 + 5.9 * (i * 3 + k)) + 0.37 * k) % 1;
    const { style } = root.children[i] as HTMLElement;
    style.left = `${left[0] + roll(0) * left[1]}%`;
    style.top = `${top[0] + roll(1) * top[1]}%`;
    style.rotate = `${turn[0] + roll(2) * turn[1]}deg`;
  });
  root.style.opacity = '1';
  root.style.translate = 'none';
  root.hidden = false;
}

/** Рывок руля вслепую: байк уводит вбок, но не дальше края дороги. */
function jerkSteering(steer: number, dt: number): void {
  const grip = clamp(G.speed / 40, 0.25, 1);
  G.steerVisual = clamp(G.steerVisual + steer * 2.4 * dt, -1, 1);
  G.lateralVelocity += steer * 11.5 * grip * dt;
  G.laneOffset = clamp(G.laneOffset + steer * 1.45 * grip * dt, roadEdgeMin + 0.05, roadEdgeMax - 0.05);
}

export function updateVisor(dt: number): void {
  if (!current) return;
  const { opacity, steer } = stepVisorHit(current, dt);
  if (steer !== 0 && G.speed > 5) jerkSteering(steer, dt);
  if (opacity <= 0) {
    clearVisor();
    return;
  }
  const { style } = $('visor-debris');
  style.opacity = opacity.toFixed(3);
  style.translate = `0 ${Math.round((1 - opacity) * 32)}px`;
}
