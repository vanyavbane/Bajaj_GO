import * as THREE from 'three';
import { type BarsKind, type BikeFrame, gripOf } from '../../engine/ride/bikeFrame.js';
import type { RideSeat } from '../../rider/pose.js';
import { SIDES } from '../shapes.js';

/**
 * Где на байке руки и ноги гонщика, стоящего в точке `rider`. Он сидит лицом в −z,
 * поэтому стороны его модели зеркальны байку. `steer` — повёрнутый руль.
 */
export function seatOnBike(
  frame: BikeFrame,
  bars: BarsKind,
  rider: THREE.Vector3,
  steer?: Readonly<THREE.Object3D>
): RideSeat {
  const toRider = (p: THREE.Vector3) => p.sub(rider).multiply(FACING);
  const grip = gripOf(frame, bars);
  const [R, L] = SIDES.map((s) => {
    const hand = new THREE.Vector3(s * grip.x, grip.y, grip.z);
    if (steer) hand.applyQuaternion(steer.quaternion).add(steer.position);
    const foot = new THREE.Vector3(s * frame.peg.x, frame.peg.y + 0.02, frame.peg.z);
    return { hand: toRider(hand), foot: toRider(foot) };
  });
  return { hands: { L: L.hand, R: R.hand }, feet: { L: L.foot, R: R.foot }, lean: frame.lean, roll: 0, headRoll: 0 };
}

const FACING = new THREE.Vector3(-1, 1, -1);
