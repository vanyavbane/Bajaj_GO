/* =========================================================================
 * ЦИКЛ: ДЖОЙСТИК РАССКАЗЫВАЕТ, ЧТО С БАЙКОМ
 * -------------------------------------------------------------------------
 * Раз в кадр заезда: стрелки и дуга у стика, вибрация по событиям.
 * Что означает физика — engine/ride/feel.ts, рисунок — controls/stickView.ts.
 * ========================================================================= */
import { stick } from '../controls/state.js';
import { drawStickFeel } from '../controls/stickView.js';
import { noPulse, PULSE, type PulseState, readFeel, stepPulse } from '../engine/ride/feel.js';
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
  const feel = readFeel({
    lateralMs: G.lateralVelocity + G.slipDriftVel,
    accelKmhS,
    tractionRatio: motion.tractionRatio,
    sliding,
    slipAngle: motion.rearSlipAngle,
    counterSteer,
    balance,
  });
  drawStickFeel(wish, feel);

  const next = stepPulse(pulse, dt, { mood: feel.mood, counterSteer, stunt: balance !== null });
  pulse = next.state;
  if (next.pulse && stick.held) {
    const pattern = PULSE[next.pulse];
    buzz(typeof pattern === 'number' ? pattern : [...pattern]);
  }
}
