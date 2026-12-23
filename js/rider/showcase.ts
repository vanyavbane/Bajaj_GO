/** Гонщик на витрине экипировки: переминается, шагает, поправляет шлем, чешет руку. */
import { clamp, lerp, smoothstep } from '../engine/math.js';
import { fxRandom } from '../engine/random.js';
import { basePose, blendPose, type Pose, SIDE_KEYS, walkPose } from './pose.js';
import type { RiderRig } from './rig.js';

const ease = (t: number): number => smoothstep(0, 1, t);

/** Поднять руку, подержать с дрожью и опустить. */
const envelope = (t: number, rise: number, hold: number, hz: number) => {
  const p1 = clamp(t / rise, 0, 1);
  const p2 = clamp((t - rise) / hold, 0, 1);
  const p3 = clamp((t - rise - hold) / rise, 0, 1);
  const up = ease(p1) * (1 - ease(p3));
  const wave = Math.sin(p2 * Math.PI * hz) * ease(p2) * (1 - ease(clamp((t - (rise + hold - 0.3)) / 0.4, 0, 1)));
  return { up, wave };
};

function idlePose(t: number): Pose {
  const o = basePose();
  const b = Math.sin(t * 1.4) * 0.5 + 0.5;
  o.hipsY = Math.sin(t * 1.2) * 0.004;
  o.torsoRotY = Math.sin(t * 0.7) * 0.03;
  o.torsoRotX = Math.sin(t * 1.1) * 0.008;
  o.headRotY = Math.sin(t * 0.6 + 0.5) * 0.04;
  o.headRotX = Math.sin(t * 0.9) * 0.015;
  o.L.sX = 0.05 + b * 0.02;
  o.R.sX = 0.05 + (1 - b) * 0.02;
  o.L.sZ = 0.1;
  o.R.sZ = -0.1;
  o.L.eX = 0.1;
  o.R.eX = 0.1;
  return o;
}

function helmetPose(t: number): Pose {
  const o = basePose();
  const { up, wave: wiggle } = envelope(t, 0.7, 1.8, 6);
  o.torsoRotX = -0.03 * up;
  o.headRotX = -0.08 * up + wiggle * 0.03;
  o.headRotZ = wiggle * 0.04;
  o.hipsY = -0.005 * up;
  for (const k of SIDE_KEYS) {
    const sign = k === 'L' ? 1 : -1;
    o[k].sX = lerp(0.05, -2.35, up) + wiggle * 0.05;
    o[k].sY = lerp(0, sign * 0.35, up);
    o[k].sZ = lerp(sign * 0.1, sign * 0.55, up);
    o[k].eX = lerp(0.1, 1.65, up);
  }
  return o;
}

function scratchPose(t: number): Pose {
  const o = basePose();
  const { up, wave: scratch } = envelope(t, 0.6, 1.8, 8);
  o.torsoRotX = 0.04 * up;
  o.torsoRotY = -0.05 * up;
  o.headRotX = 0.08 * up;
  o.headRotY = 0.08 * up;
  o.R.sX = lerp(0.05, -0.55, up);
  o.R.sY = lerp(0, -0.35, up) + scratch * 0.08;
  o.R.sZ = lerp(-0.1, -0.25, up);
  o.R.eX = lerp(0.1, 1.35, up) + scratch * 0.08;
  o.L.sX = 0.06 + up * 0.08;
  o.L.sZ = 0.14 + up * 0.05;
  o.L.eX = 0.12;
  return o;
}

interface Move {
  pose: (t: number) => Pose;
  /** Секунды: от и сколько добавит случай. */
  time: readonly [number, number];
}
const IDLE: Move = { pose: idlePose, time: [2.2, 1.8] };
const WALK: Move = { pose: walkPose, time: [2.8, 1.8] };
const HELMET: Move = { pose: helmetPose, time: [3.2, 0] };
const SCRATCH: Move = { pose: scratchPose, time: [3, 0] };
/** Шагает вдвое чаще остального. */
const BAG = [IDLE, WALK, WALK, HELMET, SCRATCH];

/** Время перехода из позы в позу, с. */
const BLEND_S = 0.7;

const pick = (moves: readonly Move[]): Move => moves[Math.floor(fxRandom() * moves.length)]!;
const timeOf = ({ time }: Move): number => time[0] + fxRandom() * time[1];

/** Возвращает шаг анимации: вызывать каждый кадр. */
export function startShowcase(rig: RiderRig): (dt: number) => void {
  let move = IDLE;
  let left = timeOf(move);
  let age = 0;
  let from = basePose();
  let now = from;
  return (dt) => {
    age += dt;
    now = blendPose(from, move.pose(age), ease(age / BLEND_S));
    rig.apply(now);
    if (age < left) return;
    from = now;
    move = pick(BAG.filter((other) => other !== move));
    left = timeOf(move);
    age = 0;
  };
}
