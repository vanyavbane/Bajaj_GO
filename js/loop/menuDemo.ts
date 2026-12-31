/* =========================================================================
 * ЦИКЛ: ДЕМО-ЗАЕЗД ЗА ГЛАВНЫМ МЕНЮ
 * -------------------------------------------------------------------------
 * Байк сам едет по своей полосе и прыгает с трамплинов. Прыжок только
 * визуальный: бонусы, перелёты и HUD заезда не трогаются.
 * ========================================================================= */

import { selectedBike } from '../catalog.js';
import { lerp } from '../engine/math.js';
import { worldMeters } from '../engine/ride/bike.js';
import { jumpLaunchVy, rampPitch, rampUnderBike, stepJump } from '../engine/ride/jump.js';
import { defaultRunOffset } from '../engine/road/lanes.js';
import { G } from '../state.js';
import { rampsPool } from '../structures/index.js';
import { spinOwnWheels } from './pose.js';

// Меню едет медленнее всех попутных полос (минимум 50–55 км/ч в биомах),
// поэтому байк не догоняет машины в своём ряду и не накладывается на них.
const MENU_DEMO_SPEED = 48;

export function advanceMenuDemo(dt: number, now: number): void {
  const forwardMeters = worldMeters(MENU_DEMO_SPEED, dt);
  const prevS = G.playerS;
  G.playerS += forwardMeters;
  G.roads.step(dt);

  // В меню ряд фиксирован: на трамплине и после него байк не перестраивается.
  if (!G.jumpState.airborne) {
    const demoTarget = defaultRunOffset(G.roads.section(G.playerS).lanes.filter((lane) => lane.aux == null));
    G.laneOffset = lerp(G.laneOffset, demoTarget, dt * 2.5);
  }
  G.steerVisual = Math.sin(now * 0.0012) * 0.08;
  spinOwnWheels(forwardMeters);

  if (G.jumpState.airborne) {
    const air = stepJump(G.jumpState, dt, false, false);
    G.jumpState.vy = air.vy;
    G.jumpState.height = air.height;
    G.jumpState.pitch = air.pitch;
    G.jumpState.spin = air.spin;
    if (air.landed) {
      G.jumpState.airborne = false;
      G.jumpState.height = 0;
      G.jumpState.vy = 0;
      G.jumpState.pitch = 0;
    }
    return;
  }

  let deckHeight = 0;
  let deckPitch = 0;
  for (const ramp of rampsPool) {
    // Флаг мог остаться с прошлого заезда: пока трамплин впереди, сбрасываем.
    if (G.playerS < ramp.s - ramp.length * 0.5) ramp.triggeredThisPass = false;
    const rampLat = ramp.lateralOffset;
    const bikeLat = G.roads.carry(G.laneOffset, ramp.s);
    const contact = rampUnderBike(G.playerS, prevS, bikeLat, {
      s: ramp.s,
      length: ramp.length,
      width: ramp.width,
      height: ramp.height,
      lateralOffset: rampLat,
    });
    if (!contact) continue;
    deckHeight = contact.height;
    deckPitch = rampPitch(ramp);
    if (contact.launch && !ramp.triggeredThisPass) {
      ramp.triggeredThisPass = true;
      G.jumpState.airborne = true;
      G.jumpState.height = contact.height + 0.08;
      G.jumpState.vy = jumpLaunchVy(MENU_DEMO_SPEED, rampPitch(ramp), selectedBike().massFactor);
      G.jumpState.pitch = rampPitch(ramp);
      G.jumpState.spin = 0;
      G.jumpState.startS = G.playerS;
      G.jumpState.carsJumped = 0;
      G.jumpState.liveBonus = 0;
      return;
    }
  }
  G.jumpState.height = deckHeight;
  G.jumpState.pitch = deckHeight > 0.05 ? deckPitch : 0;
}
