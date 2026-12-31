/* =========================================================================
 * ТРАФИК: ЧТО ДЕЛАЮТ ВОДИТЕЛИ
 * -------------------------------------------------------------------------
 * Каждый водитель один раз за встречу решает: ничего, мусор, гиря или дверь
 * (engine/traffic/driver.ts). Полёт — thrown.ts, визор — visor.ts, дверь — look.ts
 * и contact.ts, реплика — speech.ts.
 * ========================================================================= */
import { playDoorOpen } from '../audio/foley.js';
import { decideDriverAction } from '../engine/traffic/driver.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import { G } from '../state.js';
import { isCarOncoming } from './spawn.js';
import { say } from './speech.js';
import { resetThrown, throwFromCar, updateThrown } from './thrown.js';
import { clearVisor, updateVisor } from './visor.js';

function act(car: TrafficCar): void {
  if (!car.active || car.s == null || car.motoCrash || isKnockedOver(car.oncoming)) return;
  const oncoming = isCarOncoming(car);
  const action = decideDriverAction(car.driver, {
    oncoming,
    aheadM: car.s - G.playerS,
    doorSpeedKmh: car.model.door ? car.speedKmh : undefined,
    crazy: car.crazy,
  });
  if (action === 'none') return;
  say(car, action);
  if (action === 'door') playDoorOpen();
  else throwFromCar(car, car.s, action, oncoming);
}

export function resetDriverEvents(): void {
  resetThrown();
  clearVisor();
}

export function updateDriverEvents(dt: number, playerHalfW: number): void {
  if (!G.started) return;
  if (G.ended) {
    clearVisor();
  } else {
    updateVisor(dt);
    G.trafficPool.forEach(act);
  }
  updateThrown(dt, playerHalfW);
}
