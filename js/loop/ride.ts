/* =========================================================================
 * ЦИКЛ: ШАГ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Газ и тормоз, трюки (вилли, стоппи, дрифт), руль в пределах кромок,
 * продвижение по маршруту, экономика, трамплины, медиана и очки.
 * ========================================================================= */
import { fxRandom } from '../engine/random.js';
import { stepSpeed, stepSteer, worldMeters } from '../engine/ride/bike.js';
import { type VehicleHandlingProfile, resolveVehicleProfile } from '../engine/ride/chassis.js';
import { stepDraft } from '../engine/ride/draft.js';
import { engineBrakeDecel, gearTorqueMultiplier } from '../engine/ride/gearbox.js';
import { distancePoints, oncomingMultiplier, scrapeSpeed } from '../engine/ride/rules.js';
import { STUNT, blankStuntState, stepStunt } from '../engine/ride/stunts.js';
import { initialSuspensionState, stepSuspension } from '../engine/ride/suspension.js';
import { footfallSide, stepWalker, walkerPoseTime } from '../engine/ride/walker.js';
import type { LaneDirection } from '../engine/road/lanes.js';
import { BIOMES } from '../engine/world/biomes.js';
import { worldContactAt } from '../engine/world/surface.js';
import type { BikeStats, EffectiveStats } from '../game-state.d.ts';
import { tickSeasonPass } from '../seasonPass.js';
import { G } from '../state.js';
import { updateDriftSmoke } from './driftSmoke.js';
import { rideRamps, stepAirOrGround } from './jumps.js';
import { spinOwnWheels } from './pose.js';

const $ = G.$;
const { clamp, lerp } = G;
let oncomingShown = false;
let medianCooldown = 0;

/** Байк по ходу своей полосы или на встречной: встречная даёт двойные очки. */
export function riderDirection(): LaneDirection {
  return G.roads.directionAt(G.playerS, G.laneOffset);
}

export function simulateRun(dt: number, now: number, bike: BikeStats, effStats: EffectiveStats): void {
  const prevSpeed = G.speed;
  const profile = effStats.profile || resolveVehicleProfile(bike);
  const isWalker = profile.kind === 'walker';
  G.accidentCooldown = Math.max(0, G.accidentCooldown - dt);
  medianCooldown = Math.max(0, medianCooldown - dt);
  // Пустой бак без эвакуатора: жёсткое ограничение 5 км/ч, не зависит от тюнинга.
  // Пеший не зависит от топлива: его maximum — всегда 10 км/ч.
  const effectiveMaxSpeed = isWalker
    ? effStats.maxSpeed
    : G.limpMode && G.fuelM <= 0
      ? Math.min(effStats.maxSpeed, G.LIMP_MAX_SPEED)
      : effStats.maxSpeed;
  const stickDrive = G.controlMode === 'stick';
  const gasOn = G.keys.gas || (stickDrive && G.stickGas);
  const brakeOn = G.keys.brake || (stickDrive && G.stickBrake);

  // Stunt step before speed so stoppie can boost braking on trigger frame.
  // Пеший не делает вили, стоппи и дрифт — у него нет мотоцикла.
  if (isWalker) {
    G.stunt = blankStuntState();
  } else {
    G.stunt = stepStunt(G.stunt || blankStuntState(), {
      dt,
      speed: prevSpeed,
      gas: gasOn,
      brake: brakeOn,
      airborne: G.jumpState.airborne,
      bike: { id: bike.id, maxSpeed: effStats.maxSpeed, vType: bike.vType, variant: bike.variant },
      profile,
    });
  }

  // Контакт с миром: биом (мост/тоннель/горы/МКАД), реальный уклон дороги, обочина и ветер.
  const loc = G.roads.locate(G.playerS);
  const bMix = loc.road.biome(loc.s);
  const roadGrade = clamp(G.roads.slope(G.playerS), -0.3, 0.3);
  const edgeMin = Number.isFinite(G.roadEdgeMin) ? G.roadEdgeMin : -G.ROAD_EDGE;
  const edgeMax = Number.isFinite(G.roadEdgeMax) ? G.roadEdgeMax : G.ROAD_EDGE;
  const edgeOver = Math.max(0, edgeMin + 0.5 - G.laneOffset, G.laneOffset - (edgeMax - 0.5));
  const worldContact = worldContactAt({
    biomeFrom: (BIOMES[bMix.from] || BIOMES[0]).id,
    biomeTo: (BIOMES[bMix.to] || BIOMES[0]).id,
    biomeT: bMix.t,
    weatherWet: G.weather ? G.weather.wet : 0,
    grade: roadGrade,
    curvature: G.roads.embed(G.playerS, G.laneOffset).curvature,
    s: G.playerS,
    time: now / 1000,
    shoulderFrac: clamp(edgeOver / 0.8, 0, 1),
  });
  G.worldContact = worldContact;

  let brakeDecel = effStats.brakeDecel * (1 - 0.15 * worldContact.wet);
  if (G.stunt.mode === 'stoppie') brakeDecel *= STUNT.STOPPIE_BRAKE_MULTIPLIER;

  G.draft = isWalker ? 0 : stepDraft(G.draft || 0, G.draftTarget || 0, dt);
  const torqueMult = isWalker ? 1 : gearTorqueMultiplier(G.gearbox, profile);
  const engineBrake = isWalker || gasOn ? 0 : engineBrakeDecel(G.gearbox, prevSpeed, profile);

  const stepped = stepSpeed(G.speed, dt, {
    gas: gasOn,
    brake: brakeOn,
    maxSpeed: effectiveMaxSpeed,
    accel: effStats.accel,
    brakeDecel,
    profile,
    torqueMult,
    engineBrake,
    draft: G.draft,
    rollMul: worldContact.rollMul,
  });
  // Уклон дороги (горы, эстакады) и сопротивление обочины мягко влияют на скорость.
  const gradeDelta = isWalker || G.jumpState.airborne ? 0 : -worldContact.grade * 26 * dt;
  const rollPenalty = isWalker || G.jumpState.airborne || !worldContact.onShoulder ? 0 : -14 * dt;
  G.speed = Math.max(0, stepped.speed + gradeDelta + rollPenalty);
  G.isBraking = brakeOn && G.speed > 2;

  // Second pass with actual speed for hold/fall transitions.
  if (!isWalker) {
    G.stunt = stepStunt(G.stunt, {
      dt: 0,
      speed: G.speed,
      gas: gasOn,
      brake: brakeOn,
      airborne: G.jumpState.airborne,
      bike: { id: bike.id, maxSpeed: effStats.maxSpeed, vType: bike.vType, variant: bike.variant },
      profile,
    });
  }

  for (const fl of G.yuraFlames) {
    fl.visible = effStats.isYura && gasOn && G.speed > 40 && Math.floor(now / 60) % 2 === 0;
    fl.scale.z = 0.7 + fxRandom() * 0.9;
  }

  updateDriftSmoke(
    dt,
    (G.stunt.mode === 'drift' && G.stunt.smoke > 0.05) || (G.tireSlip || 0) > 0.25,
    profile.kind === 'four_wheel',
  );

  const stuntDamp = 1 - clamp(Math.abs(G.stunt.pitch) / 0.5, 0, 0.85);
  G.accelPitchOffset = lerp(
    G.accelPitchOffset,
    clamp(((stepped.speed - prevSpeed) / Math.max(dt, 0.001)) * 0.0008, -0.04, 0.05) * stuntDamp,
    dt * 6
  );

  steer(dt, now, effStats, profile, stepped.accelDelta);

  G.suspension = isWalker
    ? initialSuspensionState()
    : stepSuspension(G.suspension, dt, {
        accelDelta: stepped.accelDelta,
        speed: G.speed,
        airborne: G.jumpState.airborne,
        profile,
        frontBumpM: worldContact.frontBumpM,
        rearBumpM: worldContact.rearBumpM,
        latAccel: G.latAccel || 0,
      });

  const forwardMeters = worldMeters(G.speed, dt);
  const prevS = G.playerS;
  G.playerS += forwardMeters;
  G.distance += (G.speed * dt) / 3600;
  if (G.jumpState.airborne && G.trackFlightDistance) G.trackFlightDistance(forwardMeters);
  if (!G.jumpState.airborne && G.stunt) {
    if (G.stunt.mode === 'wheelie' && G.trackWheelieDistance) G.trackWheelieDistance(forwardMeters);
    if (G.stunt.mode === 'stoppie' && G.trackStoppieDistance) G.trackStoppieDistance(forwardMeters);
  }
  G.trackMaxSpeed(G.speed);

  if (isWalker) {
    // Фаза бега привязана к пройденным метрам, а не к времени: шаг и звук
    // совпадают с касанием подошвы даже при slow-mo и разгоне.
    const nextWalker = stepWalker(G.walkerStep, forwardMeters);
    const previousFootfalls = G.walkerStep && Number.isFinite(G.walkerStep.footfalls)
      ? G.walkerStep.footfalls
      : 0;
    for (let i = previousFootfalls; i < nextWalker.footfalls; i += 1) {
      if (G.audio && G.audio.playFootstep) G.audio.playFootstep(footfallSide(i));
    }
    G.walkerStep = nextWalker;
    if (G.bikeThirdPersonRig) {
      G.bikeThirdPersonRig.applyWalk(walkerPoseTime(nextWalker.phase));
    }
  }

  // Экономика сама пропускает расход и износ для пешего варианта.
  G.tickEconomy(dt, forwardMeters);
  G.tickOrder(dt);
  G.tickPlayerStats(dt);
  tickSeasonPass(dt);

  // Трамплины и прыжки: пеший просто идёт по дороге и не взлетает.
  const surfaceRampHeight = isWalker ? 0 : rideRamps(prevS, bike);
  stopAtMedian(prevS, profile.hitHalfWidthM);
  if (isWalker) {
    G.jumpState.height = 0;
    G.jumpState.pitch = 0;
  } else {
    stepAirOrGround(dt, surfaceRampHeight);
  }

  score(dt);
  if (!isWalker) spinOwnWheels(forwardMeters);
}

/** Руль: клавиши, наклон или стик; физика шасси — 2-колёсная (мото) или 4-колёсная (авто). */
function steer(
  dt: number,
  now: number,
  effStats: EffectiveStats,
  profile: Readonly<VehicleHandlingProfile>,
  longAccel = 0
): void {
  // Lane-assist: мягко возвращает байк в попутную полосу, если её кто-то назначил.
  if (G.laneAssistTarget != null && !G.jumpState.airborne) {
    const assist = G.laneAssistTarget - G.laneOffset;
    G.lateralVelocity = lerp(G.lateralVelocity, clamp(assist * 2.6, -5.5, 5.5), dt * 2.6);
  }

  let steerInput = G.controlMode === 'tilt' && !G.swipeActive
    ? G.tiltSmoothed
    : G.controlMode === 'stick' && G.stickHeld
      ? G.stickSteer
      : undefined;
  const stuntSteerMult = G.stunt.mode === 'wheelie'
    ? STUNT.WHEELIE_STEER_SENSITIVITY
    : G.stunt.mode === 'drift'
      ? STUNT.DRIFT_STEER_SENSITIVITY
      : 1;
  if (typeof steerInput === 'number') steerInput *= stuntSteerMult;
  else if (stuntSteerMult !== 1) {
    const dir = (G.keys.right ? 1 : 0) - (G.keys.left ? 1 : 0);
    steerInput = dir * stuntSteerMult;
  }

  const steered = stepSteer(
    {
      laneOffset: G.laneOffset,
      lateralVelocity: G.lateralVelocity,
      steerVisual: G.steerVisual,
      slipDriftVel: G.slipDriftVel,
      wobbleTimer: G.jumpState.wobbleTimer,
      leanAngle: G.leanAngle || 0,
      rearSlipAngle: G.rearSlipAngle || 0,
      slideTimer: G.slideTimer || 0,
      swayEnergy: G.swayEnergy || 0,
    },
    dt,
    now,
    {
      left: G.keys.left,
      right: G.keys.right,
      steer: steerInput,
      gas: G.keys.gas,
      brake: G.keys.brake,
      speed: G.speed,
      airborne: G.jumpState.airborne,
      curvature: G.roads.embed(G.playerS, G.laneOffset).curvature,
      profile,
      wideTires: effStats.wideTires,
      upgradedBrakes: effStats.upgradedBrakes,
      tireGrip: (effStats.tireGripMult || 1) * (G.worldContact ? G.worldContact.gripMul : 1),
      wet: G.worldContact ? G.worldContact.wet : G.weather ? G.weather.wet : 0,
      longAccel,
      crosswindMs: G.worldContact ? G.worldContact.crosswindMs : 0,
      roadEdge: G.ROAD_EDGE,
      roadEdgeMin: G.roadEdgeMin,
      roadEdgeMax: G.roadEdgeMax,
    }
  );
  G.laneOffset = steered.laneOffset;
  G.lateralVelocity = steered.lateralVelocity;
  G.steerVisual = steered.steerVisual;
  G.slipDriftVel = steered.slipDriftVel;
  G.leanAngle = steered.leanAngle;
  G.latAccel = steered.latAccel;
  G.tireSlip = steered.tireSlip;
  G.rearSlipAngle = steered.rearSlipAngle;
  G.slideTimer = steered.slideTimer;
  G.swayEnergy = steered.swayEnergy;
  G.tractionRatio = steered.tractionRatio;
  if (steered.sliding) G.speed = Math.max(0, G.speed - (18 + steered.tireSlip * 16) * dt);
  if (G.stunt.mode === 'drift') G.slipDriftVel += G.stunt.slip * (G.steerVisual || 0.15) * 4.2;
  G.jumpState.wobbleTimer = steered.wobbleTimer;
  if (steered.scraped) G.speed = scrapeSpeed(G.speed, dt);
}

/** Очки за дистанцию и встречную полосу, таймер комбо, значок «встречка». */
function score(dt: number): void {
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
function stopAtMedian(prevS: number, halfPlayer: number): void {
  if (!G.medianBlocksBike || G.jumpState.airborne || medianCooldown > 0) return;
  // Пока дорога перестраивается под новый биом, медиана не роняет байк в ноль.
  if (G.biomeTransition && G.biomeTransition.active) return;
  let hit: { lat: number; clear: number } | null = null;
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
