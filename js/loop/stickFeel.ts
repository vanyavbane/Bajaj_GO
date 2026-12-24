/* =========================================================================
 * ЦИКЛ: ДЖОЙСТИК РАССКАЗЫВАЕТ, ЧТО С БАЙКОМ
 * -------------------------------------------------------------------------
 * Раз в кадр заезда: стрелки и дуга у стика, вибрация по событиям.
 * Что означает физика — engine/ride/feel.ts, рисунок — controls/stickView.ts.
 * ========================================================================= */
import { stick } from '../controls/state.js';
import { drawStickFeel, drawStickWind } from '../controls/stickView.js';
import { noPulse, PULSE, type PulseState, readFeel, stepPulse } from '../engine/ride/feel.js';
import { judgeLanding } from '../engine/ride/flight.js';
import { balanceGauge } from '../engine/ride/stunts.js';
import { buzz } from '../haptics.js';
import { G } from '../state.js';
import { motion } from './state.js';

let pulse: PulseState = noPulse();

export function resetStickFeel(): void {
  pulse = noPulse();
}

export interface SteerFeel {
  /** Руль игрока, −1…1. */
  wish: number;
  accelKmhS: number;
  sliding: boolean;
  counterSteer: boolean;
}

export function showStickFeel(dt: number, { wish, accelKmhS, sliding, counterSteer }: SteerFeel): void {
  if (G.controlMode !== 'stick') return;
  const balance = balanceGauge(G.stunt);
  const { airborne, pitch, flipping, vy } = G.jumpState;
  const landing = airborne ? judgeLanding(pitch, flipping, Math.max(0, -vy)).how : null;
  const feel = readFeel({
    lateralMs: G.lateralVelocity + G.slipDriftVel,
    accelKmhS,
    tractionRatio: motion.tractionRatio,
    sliding,
    slipAngle: motion.rearSlipAngle,
    counterSteer,
    balance,
    landing,
  });
  drawStickFeel(wish, feel);
  drawStickWind(motion.worldContact?.headwindMs ?? 0, motion.worldContact?.crosswindMs ?? 0);

  const next = stepPulse(pulse, dt, { mood: feel.mood, counterSteer, stunt: balance !== null || airborne });
  pulse = next.state;
  if (next.pulse && stick.held) {
    const pattern = PULSE[next.pulse];
    buzz(typeof pattern === 'number' ? pattern : [...pattern]);
  }
}
