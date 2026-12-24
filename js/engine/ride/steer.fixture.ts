/** Байк в покое и ровная сухая дорога: от них отталкиваются проверки руля. */

import { TWO_WHEEL_PROFILE } from './chassis.ts';
import type { SteerBody, SteerSpec } from './steer.ts';

export const STILL: Readonly<SteerBody> = {
  laneOffset: 0,
  lateralVelocity: 0,
  steerVisual: 0,
  slipDriftVel: 0,
  wobbleTimer: 0,
  leanAngle: 0,
  rearSlipAngle: 0,
  slideTimer: 0,
  swayEnergy: 0,
};

export const DRY_STRAIGHT: Readonly<SteerSpec> = {
  steer: 0,
  brake: false,
  speed: 120,
  airborne: false,
  curvature: 0,
  profile: TWO_WHEEL_PROFILE,
  wideTires: false,
  upgradedBrakes: false,
  tireGrip: 1,
  wet: 0,
  longAccel: 0,
  crosswindMs: 0,
  roadEdgeMin: -20,
  roadEdgeMax: 20,
};
