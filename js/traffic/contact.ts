/* =========================================================================
 * ТРАФИК: ВСТРЕЧА С БАЙКОМ
 * -------------------------------------------------------------------------
 * Только машины на маршруте байка: под мостом и на соседнем шоссе их нет.
 * Перелёт — в счёт прыжка, авария — окно ДТП, near miss — комбо и очки.
 * ========================================================================= */
import { nearMissPoints } from '../engine/ride/rules.js';
import { worldMeters } from '../engine/ride/bike.js';
import { classifyCarContact, hitsOpenDoor } from '../engine/traffic/contact.js';
import { DRIVER_PARAMS } from '../engine/traffic/driver.js';
import { classifyFallenMotoHit, isTrafficMoto } from '../engine/traffic/moto.js';
import type { TrafficCar } from '../game-state.d.ts';
import { extendCombo, noteChirk } from '../runStats.js';
import { G } from '../state.js';
import { pushEvent } from '../effects/feed.js';
import { spawnOverflyParticles } from '../effects/particles.js';
import { triggerSlowMo } from '../effects/slowMo.js';
import { sfxRate } from '../engine/sound/audio.js';
import { handleAccident } from '../economy/accident.js';
import { playSfx } from '../audio/sfx.js';
import { triggerMotoCrash } from './motoCrash.js';
import { say } from './speech.js';

/** Байк влетел в распахнутую водительскую дверь. */
function hitDoor(car: TrafficCar, odo: number, carLat: number, flow: 1 | -1, playerHalfW: number, dt: number): boolean {
  const { door, halfWidth } = car.model;
  if (!door || car.driver.doorAngle <= 0) return false;
  // Борт с дверью: у встречной машины левый борт смотрит в другую сторону дороги.
  const side = car.driver.doorSide * flow;
  return hitsOpenDoor(
    {
      ahead: odo - door.z * flow - G.playerS,
      closed: worldMeters(G.speed - car.speedKmh * flow, dt),
      beside: (G.laneOffset - carLat) * side - halfWidth,
      reach: door.len * Math.sin(car.driver.doorAngle * DRIVER_PARAMS.doorOpenRad),
      top: door.top,
    },
    { height: G.jumpState.height, speed: G.speed, halfWidth: playerHalfW, cooldown: G.accidentCooldown }
  );
}

/**
 * @param car машина
 * @param odo одометр машины на маршруте
 * @param carLat lat машины в кадре дороги байка
 * @param oncoming машина едет навстречу
 * @param playerHalfW половина ширины байка
 * @param dt секунды кадра
 */
export function meetBike(
  car: TrafficCar,
  odo: number,
  carLat: number,
  oncoming: boolean,
  playerHalfW: number,
  dt: number
): void {
  if (hitDoor(car, odo, carLat, oncoming ? -1 : 1, playerHalfW, dt)) {
    pushEvent({ kind: 'bad', key: 'door', value: 'ДВЕРЬ!', label: 'водитель открыл настежь', level: 3 });
    say(car, 'doorHit');
    handleAccident(car);
    return;
  }
  const kind = classifyCarContact({
    airborne: G.jumpState.airborne,
    height: G.jumpState.height,
    roofHeight: car.model.roofHeight,
    oncoming,
    alreadyJumped: car.jumpedInCurrentJump,
    dS: Math.abs(odo - G.playerS),
    dLat: Math.abs(carLat - G.laneOffset),
    halfLength: car.model.halfLength,
    halfWidth: car.model.halfWidth,
    playerHalfW,
    speed: G.speed,
    cooldown: G.accidentCooldown,
    nearMissAwarded: car.nearMissAwarded,
  });
  if (kind === 'overfly') {
    car.jumpedInCurrentJump = true;
    G.jumpState.carsJumped++;
    const cCount = G.jumpState.carsJumped;
    spawnOverflyParticles(car.model.root.position);
    // Цифры полёта уже на индикаторе прыжка: здесь только звук.
    playSfx('jump_overfly', { rate: sfxRate(cCount) });
    if (cCount >= 3) triggerSlowMo();
  } else if (kind === 'crash') {
    if (!G.ended && !G.uiModal && isTrafficMoto(car.model.type) && !car.motoCrash && G.roads.net.has(car.roadId)) {
      triggerMotoCrash(car, G.roads.net.get(car.roadId), oncoming ? -1 : 1);
    }
    handleAccident(car);
  } else if (kind === 'graze') {
    say(car, 'close');
    // Боковое чиркание попутной машины: отскок в сторону, потеря части скорости и раскачка без ДТП.
    const pushDir = G.laneOffset >= carLat ? 1 : -1;
    const minClear = car.model.halfWidth + playerHalfW + 0.18;
    G.laneOffset = carLat + pushDir * minClear;
    G.lateralVelocity = pushDir * 4.2;
    G.speed = Math.max(25, G.speed * 0.84);
    G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer || 0, 0.38);
    G.accidentCooldown = 0.55;
    playSfx('scrape');
    noteChirk();
    spawnOverflyParticles(G.bikeRoot.position);
    pushEvent({ kind: 'hard', key: 'graze', value: 'ЧИРК!', label: 'скользящее касание', level: 1 });
  } else if (kind === 'near') {
    car.nearMissAwarded = true;
    say(car, 'close');
    playSfx('near_miss');
    const combo = extendCombo();
    const pts = nearMissPoints(combo, G.roads.directionAt(G.playerS, G.laneOffset));
    G.score += pts;
    // Одна плашка на всю серию: «×5» растёт на месте, а не копится стопкой.
    pushEvent({
      kind: 'combo',
      key: 'combo',
      value: `×${combo}`,
      label: `комбо +${pts} ₽`,
      level: combo,
    });
  }
}

/**
 * Столкновение игрока с упавшим мотоциклом трафика:
 * - упавший мотоцикл → авария (handleAccident);
 * - упавший райдер → чирк (отскок, звук, очки чирка, без смерти).
 */
export function meetFallenMoto(car: TrafficCar, playerHalfW: number): void {
  const state = car.motoCrash;
  if (!state) return;

  const bp = G.bikeRoot.position;
  const bikePos = state.bike.body.pos;
  const riderPos = state.rider.body.pos;
  const bikeDistM = Math.hypot(bikePos.x - bp.x, bikePos.z - bp.z);
  const riderDistM = Math.hypot(riderPos.x - bp.x, riderPos.z - bp.z);
  if (bikeDistM > 12 && riderDistM > 12) return;

  const kind = classifyFallenMotoHit({
    airborne: G.jumpState.airborne,
    height: G.jumpState.height,
    speed: G.speed,
    cooldown: G.accidentCooldown,
    riderGrazed: state.riderGrazed,
    playerHalfW,
    bikeDistM,
    riderDistM,
  });

  if (kind === 'bike_crash') {
    handleAccident(car);
  } else if (kind === 'rider_chirk') {
    state.riderGrazed = true;
    const at = G.roads.embed(G.playerS, G.laneOffset);
    const sideDot = (bp.x - riderPos.x) * at.rx + (bp.z - riderPos.z) * at.rz;
    const pushDir = sideDot >= 0 ? 1 : -1;
    G.lateralVelocity = pushDir * 3.8;
    G.speed = Math.max(25, G.speed * 0.88);
    G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer || 0, 0.35);
    G.accidentCooldown = 0.55;
    playSfx('scrape');
    noteChirk();
    spawnOverflyParticles(G.bikeRoot.position);
    pushEvent({ kind: 'hard', key: 'graze', value: 'ЧИРК!', label: 'упавший байкер', level: 1 });
  }
}
