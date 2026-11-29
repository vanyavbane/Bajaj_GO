/* =========================================================================
 * ЦИКЛ: ШАГ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Газ и тормоз, трюки (вилли, стоппи, дрифт), руль в пределах кромок,
 * продвижение по маршруту, экономика, трамплины, медиана и очки.
 * ========================================================================= */
import { playerHalfWidth, stepSpeed, stepSteer, worldMeters } from '../engine/ride/bike.js';
import { distancePoints, oncomingMultiplier, scrapeSpeed } from '../engine/ride/rules.js';
import { STUNT, blankStuntState, stepStunt } from '../engine/ride/stunts.ts';
import { G } from '../state.js';
import { updateDriftSmoke } from './driftSmoke.js';
import { rideRamps, stepAirOrGround } from './jumps.js';
import { spinOwnWheels } from './pose.js';

const $ = G.$;
const { clamp, lerp } = G;
let oncomingShown = false;
let medianCooldown = 0;

/** Байк по ходу своей полосы или на встречной: встречная даёт двойные очки. */
export function riderDirection() {
  return G.roads.directionAt(G.playerS, G.laneOffset);
}

export function simulateRun(dt, now, bike, effStats) {
  const prevSpeed = G.speed;
  G.accidentCooldown = Math.max(0, G.accidentCooldown - dt);
  medianCooldown = Math.max(0, medianCooldown - dt);
  // Пустой бак без эвакуатора: жёсткое ограничение 5 км/ч, не зависит от тюнинга
  const effectiveMaxSpeed = (G.limpMode && G.fuelM <= 0)
    ? Math.min(effStats.maxSpeed, G.LIMP_MAX_SPEED)
    : effStats.maxSpeed;
  const stickDrive = G.controlMode === 'stick';
  const gasOn = G.keys.gas || (stickDrive && G.stickGas);
  const brakeOn = G.keys.brake || (stickDrive && G.stickBrake);

  // Stunt step before speed so stoppie can boost braking on trigger frame.
  G.stunt = stepStunt(G.stunt || blankStuntState(), {
    dt,
    speed: prevSpeed,
    gas: gasOn,
    brake: brakeOn,
    airborne: G.jumpState.airborne,
    bike: { id: bike.id, maxSpeed: effStats.maxSpeed, vType: bike.vType }
  });

  let brakeDecel = effStats.brakeDecel * (1 - 0.15 * (G.weather ? G.weather.wet : 0));
  if (G.stunt.mode === 'stoppie') brakeDecel *= STUNT.STOPPIE_BRAKE_MULTIPLIER;

  const stepped = stepSpeed(G.speed, dt, {
    gas: gasOn,
    brake: brakeOn,
    maxSpeed: effectiveMaxSpeed,
    accel: effStats.accel,
    brakeDecel,
    isQute: effStats.isQute
  });
  G.speed = stepped.speed;

  // Second pass with actual speed for hold/fall transitions.
  G.stunt = stepStunt(G.stunt, {
    dt: 0,
    speed: G.speed,
    gas: gasOn,
    brake: brakeOn,
    airborne: G.jumpState.airborne,
    bike: { id: bike.id, maxSpeed: effStats.maxSpeed, vType: bike.vType }
  });

  for (const fl of G.yuraFlames) {
    fl.visible = effStats.isYura && gasOn && G.speed > 40 && (Math.floor(now / 60) % 2 === 0);
    fl.scale.z = 0.7 + Math.random() * 0.9;
  }

  updateDriftSmoke(dt, G.stunt.mode === 'drift' && G.stunt.smoke > 0.05);

  const stuntDamp = 1 - clamp(Math.abs(G.stunt.pitch) / 0.5, 0, 0.85);
  G.accelPitchOffset = lerp(G.accelPitchOffset, clamp((stepped.speed - prevSpeed) / Math.max(dt, 0.001) * 0.0008, -0.04, 0.05) * stuntDamp, dt * 6);

  steer(dt, now, effStats);

  const forwardMeters = worldMeters(G.speed, dt);
  const prevS = G.playerS;
  G.playerS += forwardMeters;
  G.distance += (G.speed * dt) / 3600;
  if (G.jumpState.airborne && G.trackFlightDistance) G.trackFlightDistance(forwardMeters);
  if (!G.jumpState.airborne && G.stunt) {
    if (G.stunt.mode === 'wheelie' && G.trackWheelieDistance) G.trackWheelieDistance(forwardMeters);
    if (G.stunt.mode === 'stoppie' && G.trackStoppieDistance) G.trackStoppieDistance(forwardMeters);
  }
  if (G.trackMaxSpeed) G.trackMaxSpeed(G.speed);

  // Экономика: расход топлива, износ деталей и таймер заказа
  G.tickEconomy(dt, forwardMeters);
  G.tickOrder(dt);
  if (G.tickPlayerStats) G.tickPlayerStats(dt);

  // Трамплины и прыжки
  const surfaceRampHeight = rideRamps(prevS, bike);
  stopAtMedian(prevS, playerHalfWidth(effStats.isQute));
  stepAirOrGround(dt, surfaceRampHeight);

  score(dt);
  spinOwnWheels(forwardMeters);
}

/** Руль: клавиши, наклон или стик; трюки меняют чувствительность. */
function steer(dt, now, effStats) {
  // Lane-assist: мягко возвращает байк в попутную полосу, если её кто-то назначил.
  if (G.laneAssistTarget != null && !G.jumpState.airborne) {
    const assist = G.laneAssistTarget - G.laneOffset;
    G.lateralVelocity = lerp(G.lateralVelocity, clamp(assist * 2.6, -5.5, 5.5), dt * 2.6);
  }

  let steerInput = G.controlMode === 'tilt' && !G.swipeActive
    ? G.tiltSmoothed
    : (G.controlMode === 'stick' && G.stickHeld ? G.stickSteer : undefined);
  const stuntSteerMult = G.stunt.mode === 'wheelie' ? STUNT.WHEELIE_STEER_SENSITIVITY
    : (G.stunt.mode === 'drift' ? STUNT.DRIFT_STEER_SENSITIVITY : 1);
  if (typeof steerInput === 'number') steerInput *= stuntSteerMult;
  else if (stuntSteerMult !== 1) {
    const dir = (G.keys.right ? 1 : 0) - (G.keys.left ? 1 : 0);
    steerInput = dir * stuntSteerMult;
  }

  const steered = stepSteer({
    laneOffset: G.laneOffset,
    lateralVelocity: G.lateralVelocity,
    steerVisual: G.steerVisual,
    slipDriftVel: G.slipDriftVel,
    wobbleTimer: G.jumpState.wobbleTimer
  }, dt, now, {
    left: G.keys.left,
    right: G.keys.right,
    steer: steerInput,
    brake: G.keys.brake,
    speed: G.speed,
    airborne: G.jumpState.airborne,
    curvature: G.roads.embed(G.playerS, G.laneOffset).curvature,
    isYura: effStats.isYura,
    wideTires: effStats.wideTires,
    upgradedBrakes: effStats.upgradedBrakes,
    roadEdge: G.ROAD_EDGE,
    roadEdgeMin: G.roadEdgeMin,
    roadEdgeMax: G.roadEdgeMax
  });
  G.laneOffset = steered.laneOffset;
  G.lateralVelocity = steered.lateralVelocity;
  G.steerVisual = steered.steerVisual;
  G.slipDriftVel = steered.slipDriftVel;
  if (G.stunt.mode === 'drift') G.slipDriftVel += G.stunt.slip * (G.steerVisual || 0.15) * 4.2;
  G.jumpState.wobbleTimer = steered.wobbleTimer;
  if (steered.scraped) G.speed = scrapeSpeed(G.speed, dt);

  for (const fp of G.quteFrontPivots) fp.rotation.y = -G.steerVisual * 0.42;
  G.quteSteeringWheelPivot.rotation.z = -G.steerVisual * 0.88;
}

/** Очки за дистанцию и встречную полосу, таймер комбо, значок «встречка». */
function score(dt) {
  if (G.comboTimer > 0) {
    G.comboTimer -= dt;
    if (G.comboTimer <= 0) G.comboCount = 0;
  }
  const rideDirection = riderDirection();
  const oncomingMult = oncomingMultiplier(rideDirection);
  G.score += distancePoints(G.speed, dt, rideDirection, G.comboCount);

  const oncomingOn = oncomingMult !== 1;
  if (oncomingOn !== oncomingShown) {
    oncomingShown = oncomingOn;
    $('badge-oncoming').hidden = !oncomingOn;
  }
}

/** Разделитель: на скорости в него не проехать, байк отбрасывает к ближней кромке. */
function stopAtMedian(prevS, halfPlayer) {
  if (!G.medianBlocksBike || G.jumpState.airborne || medianCooldown > 0) return;
  // Пока дорога перестраивается под новый биом, медиана не роняет байк в ноль.
  if (G.biomeTransition && G.biomeTransition.active) return;
  let hit = null;
  for (let i = 0; i <= 4; i++) {
    const s = prevS + (G.playerS - prevS) * (i / 4);
    const found = G.medianBlocksBike(s, G.roads.carry(G.laneOffset, s), halfPlayer);
    if (found) {
      hit = found;
      break;
    }
  }
  if (!hit) return;
  medianCooldown = 1.2;
  G.speed = Math.max(G.speed * 0.55, Math.min(45, G.speed));
  G.lateralVelocity = 0;
  const sign = G.laneOffset <= hit.lat ? -1 : 1;
  G.laneOffset = hit.lat + sign * hit.clear;
}
