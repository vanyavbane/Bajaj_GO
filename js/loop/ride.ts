/* =========================================================================
 * ЦИКЛ: ШАГ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Газ и тормоз, трюки (вилли, стоппи, дрифт), руль в пределах кромок,
 * продвижение по маршруту, экономика, трамплины, медиана и очки.
 * ========================================================================= */

import { playMedianHit } from '../audio/foley.js';
import { playFootstep, playSfx } from '../audio/sfx.js';
import { biomeTransition } from '../biomeState.js';
import { assist } from '../controls/state.js';
import { driveWish } from '../controls/wish.js';
import { LIMP_MAX_SPEED } from '../economy/catalog.js';
import { tickEconomy } from '../economy/index.js';
import { tickOrder } from '../economy/orders.js';
import { clamp, lerp } from '../engine/math.js';
import { fxRandom, runStream } from '../engine/random.js';
import { stepSpeed, worldMeters } from '../engine/ride/bike.js';
import type { VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { stepDraft } from '../engine/ride/draft.js';
import { engineBrakeDecel, gearTorqueMultiplier } from '../engine/ride/gearbox.js';
import { loadGrip, roadAccel, stepLoad } from '../engine/ride/load.js';
import { overdriveResourceRates } from '../engine/ride/overdrive.js';
import { distancePoints, oncomingMultiplier, scrapeSpeed } from '../engine/ride/rules.js';
import { stepSteer } from '../engine/ride/steer.js';
import { blankStuntState, STUNT } from '../engine/ride/stunts.js';
import { initialSuspensionState, stepSuspension } from '../engine/ride/suspension.js';
import { footfallSide, initialWalkerState, stepWalker, walkerPoseTime } from '../engine/ride/walker.js';
import { BIOMES } from '../engine/world/biomes.js';
import { type WorldContact, worldContactAt } from '../engine/world/surface.js';
import { windCourse } from '../engine/world/wind.js';
import type { BikeStats, EffectiveStats } from '../game-state.d.ts';
import { bikeThirdPersonRig } from '../models/motorcycle/index.js';
import { yuraFlames } from '../models/qute.js';
import { track, trackMax } from '../playerStats.js';
import { tickProgress } from '../progress.js';
import { medianBlocksBike } from '../roadSurface/barrier.js';
import { roadEdgeMax, roadEdgeMin } from '../roads/drive.js';
import { comboCount, noteEdge, tickCombo, tickRunStats } from '../runStats.js';
import { G } from '../state.js';
import { draftTarget } from '../traffic/index.js';
import { weather } from '../environment/weather.js';
import { updateDriftSmoke } from './driftSmoke.js';
import { hintTrick } from './hints.js';
import { rideRamps, stepAirOrGround } from './jumps.js';
import { advanceOverdrive, resetOverdrive } from './overdrive.js';
import { spinOwnWheels } from './pose.js';
import { motion, resetMotion, riderDirection } from './state.js';
import { resetStickFeel, showStickFeel } from './stickFeel.js';
import { advanceStunt, resetSlide, trackSlide } from './stunts.js';

/** Фаза походки и число касаний дороги для пешего варианта. */
let walker = initialWalkerState();

const windRandom = runStream('wind');

/** Время заезда, мс. Покачивание и рябь асфальта идут по нему: с часами страницы один `?seed=` давал чуть разные заезды. */
let runMs = 0;

/** Новый заезд: от прошлого не остаётся ни времени, ни крена, ни хода подвески. */
export function resetRide(isWalker: boolean): void {
  runMs = 0;
  medianCooldown = 0;
  resetSlide();
  resetOverdrive();
  resetMotion();
  motion.windBase = windRandom() * Math.PI * 2;
  resetStickFeel();
  G.suspension = initialSuspensionState();
  walker = initialWalkerState();
  if (isWalker) bikeThirdPersonRig.walk(0);
}

const $ = G.$;
let oncomingShown = false;
let medianCooldown = 0;

/** Общее для всех шагов кадра заезда. */
interface RideStep {
  dt: number;
  bike: BikeStats;
  stats: EffectiveStats;
  profile: Readonly<VehicleHandlingProfile>;
  isWalker: boolean;
  steer: number;
  gas: boolean;
  brake: boolean;
}

export function simulateRun(dt: number, bike: BikeStats, stats: EffectiveStats): void {
  runMs += dt * 1000;
  G.accidentCooldown = Math.max(0, G.accidentCooldown - dt);
  medianCooldown = Math.max(0, medianCooldown - dt);

  const { profile } = stats;
  const isWalker = profile.kind === 'walker';
  const wish = driveWish();
  const { brake } = wish;
  const step: RideStep = {
    dt,
    bike,
    stats,
    profile,
    isWalker,
    steer: wish.steer,
    gas: wish.gas,
    brake,
  };

  const prevSpeed = G.speed;
  const roof = G.roads.roof(G.playerS);
  const limping = !isWalker && G.limpMode && G.fuelM <= 0;
  // Трюк до скорости: стоппи меняет тормоз уже в кадре, где начался. У пешего мотоцикла нет.
  // Просят его жестом (controls/wish.ts), баланс держат ручным газом: автогаз только везёт.
  if (isWalker) G.stunt = blankStuntState();
  else
    advanceStunt(dt, {
      gas: wish.manualGas,
      brake,
      maxSpeed: stats.maxSpeed,
      profile,
      autoGas: assist.autoGas,
      trick: wish.trick,
      grade: motion.worldContact?.grade ?? 0,
      wind: motion.worldContact?.headwindMs ?? 0,
    });
  // Переворот — авария: дальше заезд ведёт js/crash/.
  if (G.ended) return;

  const contact = touchWorld(roof);
  const roadUp = weighWheels(dt);
  motion.justLandedS = Math.max(0, motion.justLandedS - dt);

  const od = advanceOverdrive({
    dt,
    speed: G.speed,
    maxSpeed: stats.maxSpeed,
    steer: wish.steer,
    manualGas: wish.manualGas,
    driveGas: wish.gas,
    pumpPress: wish.pump,
    brake,
    airborne: G.jumpState.airborne,
    headwindMs: contact.headwindMs,
    draft: motion.draft,
    grade: contact.grade,
    load: motion.load,
    justLanded: motion.justLandedS > 0,
    enabled: !isWalker && !limping,
  });
  const odRates = overdriveResourceRates(od, brake && G.speed > stats.maxSpeed + 1);

  const stepped = drive(step, contact, od.boost, od.surge);
  showRideEffects(step);
  leanOnThrottle((stepped.speed - prevSpeed) / Math.max(dt, 0.001), dt);
  steer(step, contact, stepped.accelDelta, od.strain, od.shimmy);
  G.suspension = isWalker
    ? initialSuspensionState()
    : stepSuspension(G.suspension, dt, {
        accelDelta: stepped.accelDelta,
        speed: G.speed,
        airborne: G.jumpState.airborne,
        profile,
        frontBumpM: contact.frontBumpM,
        rearBumpM: contact.rearBumpM,
        latAccel: motion.latAccel,
        load: motion.load,
      });

  const prevS = G.playerS;
  const meters = travel(dt);
  // Продвигаем байк по дорожной сети сразу после сдвига одометра, чтобы
  // rideRamps, stopAtMedian, запись реплея и камера видели консистентный G.laneOffset.
  G.roads.step(dt);
  if (isWalker) walk(meters);

  // Экономика: перекрут выше лимита ускоряет расход топлива, масла и свечей.
  tickEconomy(meters, odRates);
  tickOrder(dt);
  tickProgress(dt);

  // Трамплины и прыжки: пеший просто идёт по дороге и не взлетает.
  const rampHeight = isWalker ? 0 : rideRamps(prevS, bike);
  stopAtMedian(prevS, profile.hitHalfWidthM);
  if (isWalker) {
    G.jumpState.height = 0;
    G.jumpState.pitch = 0;
  } else {
    stepAirOrGround(dt, rampHeight, roadUp);
    if (G.ended) return;
  }

  score(dt, odRates.scoreMult);
  if (profile.canWheelie && runMs > 9000 && G.speed > 30 && G.speed < 100) hintTrick('wheelie');
  if (profile.canStoppie && runMs > 45000 && G.speed > 80) hintTrick('stoppie');
  if (!isWalker && !limping && runMs > 12000 && G.speed >= stats.maxSpeed * 0.93) hintTrick('overdrive');
  tickRunStats(dt, roof > 0.5);
  if (!isWalker) spinOwnWheels(meters);
}

/** Контакт с миром: биом (мост, тоннель, горы, МКАД), уклон дороги, обочина и ветер. */
function touchWorld(roof: number): WorldContact {
  const loc = G.roads.locate(G.playerS);
  const mix = loc.road.biome(loc.s);
  const edgeOver = Math.max(0, roadEdgeMin + 0.5 - G.laneOffset, G.laneOffset - (roadEdgeMax - 0.5));
  const at = G.roads.embed(G.playerS, G.laneOffset);
  const contact = worldContactAt({
    biomeFrom: BIOMES[mix.from].id,
    biomeTo: BIOMES[mix.to].id,
    biomeT: mix.t,
    weatherWet: weather.wet,
    roof,
    grade: clamp(G.roads.slope(G.playerS), -0.3, 0.3),
    curvature: at.curvature,
    heading: at.heading,
    windCourse: windCourse(motion.windBase, runMs / 1000),
    s: G.playerS,
    time: runMs / 1000,
    shoulderFrac: clamp(edgeOver / 0.8, 0, 1),
  });
  motion.worldContact = contact;
  return contact;
}

/** На этом плече до и после байка сравнивают уклоны, м. */
const BEND_ARM_M = 6;

/** Вес на колёсах: гребень облегчает байк, ложбина вдавливает. Возвращает ускорение дороги вверх, м/с². */
function weighWheels(dt: number): number {
  const bend = (G.roads.slope(G.playerS + BEND_ARM_M) - G.roads.slope(G.playerS - BEND_ARM_M)) / (2 * BEND_ARM_M);
  const up = roadAccel(G.speed, bend);
  motion.load = G.jumpState.airborne ? 1 : stepLoad(motion.load, dt, up);
  motion.settleS = Math.max(0, motion.settleS - dt);
  return up;
}

/** Скорость: газ, тормоз, передача, слипстрим, перекрут, пинок качка, уклон и обочина. */
function drive(step: RideStep, contact: WorldContact, overdrive: number, surge: number): ReturnType<typeof stepSpeed> {
  const { dt, stats, profile, isWalker, gas, brake } = step;
  let brakeDecel = stats.brakeDecel * (1 - 0.15 * contact.wet);
  brakeDecel *= Math.min(1, loadGrip(motion.load, motion.settleS));
  if (G.stunt.mode === 'stoppie') brakeDecel *= STUNT.STOPPIE_BRAKE_MULTIPLIER;
  motion.draft = isWalker ? 0 : stepDraft(motion.draft, draftTarget, dt);

  // Пустой бак без эвакуатора: жёсткое ограничение 5 км/ч, не зависит от тюнинга.
  // Пешему топливо не нужно.
  const limping = !isWalker && G.limpMode && G.fuelM <= 0;
  const stepped = stepSpeed(G.speed, dt, {
    gas,
    brake,
    maxSpeed: limping ? Math.min(stats.maxSpeed, LIMP_MAX_SPEED) : stats.maxSpeed,
    accel: stats.accel,
    brakeDecel,
    profile,
    torqueMult: isWalker ? 1 : gearTorqueMultiplier(G.gearbox, profile),
    engineBrake: isWalker || gas ? 0 : engineBrakeDecel(G.gearbox, G.speed, profile),
    draft: motion.draft,
    overdrive: limping ? 0 : overdrive,
    overdriveSurge: limping ? 0 : surge,
    rollMul: contact.rollMul,
    headwindMs: contact.headwindMs,
    airborne: G.jumpState.airborne,
  });

  // Уклон (горы, эстакады) и сопротивление обочины действуют только на колёса на земле.
  const rolling = !isWalker && !G.jumpState.airborne;
  const grade = rolling ? -contact.grade * 26 * dt : 0;
  const shoulder = rolling && contact.onShoulder ? -14 * dt : 0;
  G.speed = Math.max(0, stepped.speed + grade + shoulder);
  motion.isBraking = brake && G.speed > 2;
  return stepped;
}

/** Огонь из выхлопа «Юры» и дым из-под колёс. */
function showRideEffects({ dt, stats, profile, gas }: RideStep): void {
  for (const flame of yuraFlames) {
    flame.visible = stats.isYura && gas && G.speed > 40 && Math.floor(runMs / 60) % 2 === 0;
    flame.scale.z = 0.7 + fxRandom() * 0.9;
  }
  const smoking = (G.stunt.mode === 'drift' && G.stunt.smoke > 0.05) || motion.tireSlip > 0.25;
  updateDriftSmoke(dt, smoking, profile.kind === 'four_wheel');
}

/** Байк клюёт на тормозе и приседает на газу; в трюке наклон почти гасится. */
function leanOnThrottle(accelKmhS: number, dt: number): void {
  const stuntDamp = 1 - clamp(Math.abs(G.stunt.pitch) / 0.5, 0, 0.85);
  G.accelPitchOffset = lerp(G.accelPitchOffset, clamp(accelKmhS * 0.0008, -0.04, 0.05) * stuntDamp, dt * 6);
}

/** Продвижение по маршруту и счётчики пути. Возвращает метры за кадр. */
function travel(dt: number): number {
  const meters = worldMeters(G.speed, dt);
  G.playerS += meters;
  G.distance += (G.speed * dt) / 3600;
  if (G.jumpState.airborne) track('flightDistanceM', meters);
  else if (G.stunt.mode === 'wheelie') track('wheelieDistanceM', meters);
  else if (G.stunt.mode === 'stoppie') track('stoppieDistanceM', meters);
  trackMax('maxSpeedKmh', G.speed);
  return meters;
}

/** Фаза бега привязана к метрам, а не ко времени: шаг и звук совпадают с касанием подошвы даже в slow-mo. */
function walk(meters: number): void {
  const next = stepWalker(walker, meters);
  for (let i = walker.footfalls; i < next.footfalls; i += 1) playFootstep(footfallSide(i));
  walker = next;
  bikeThirdPersonRig.walk(walkerPoseTime(next.phase));
}

/** В трюке руль чувствует слабее или сильнее обычного. */
function stuntSteerScale(): number {
  if (G.stunt.mode === 'wheelie') return STUNT.WHEELIE_STEER_SENSITIVITY;
  return G.stunt.mode === 'drift' ? STUNT.DRIFT_STEER_SENSITIVITY : 1;
}

/** Боковой снос в дрифте при полном угле, м/с². */
const DRIFT_PUSH = 252;

/** Руль: физика шасси — 2-колёсная (мото) или 4-колёсная (авто), в пределах кромок. */
function steer(
  { dt, stats, profile, steer: wanted, brake }: RideStep,
  contact: WorldContact,
  longAccel: number,
  overdriveStrain = 0,
  overdriveShimmy = 0
): void {
  // Lane-assist: мягко возвращает байк в попутную полосу, если её кто-то назначил.
  if (G.laneAssistTarget != null && !G.jumpState.airborne) {
    const assist = G.laneAssistTarget - G.laneOffset;
    G.lateralVelocity = lerp(G.lateralVelocity, clamp(assist * 2.6, -5.5, 5.5), dt * 2.6);
  }

  // Разнос на высоком распердоле: байк реально водит по полосе, руль бьёт и держак проседает —
  // приходится активно ловить траекторию, но скорость и управление не обрубаются.
  const strain = clamp(overdriveStrain, 0, 1);
  if (strain > 0.05 && !G.jumpState.airborne) {
    G.lateralVelocity += overdriveShimmy * strain * 3.8 * dt;
    if (strain > 0.65) G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer, 0.12);
  }
  const steered = clamp(wanted * stuntSteerScale() + overdriveShimmy * 0.22, -1, 1);
  const strainGrip = 1 - 0.14 * strain;

  const {
    wobbleTimer,
    scraped,
    sliding,
    counterSteer,
    laneOffset,
    lateralVelocity,
    steerVisual,
    slipDriftVel,
    ...body
  } = stepSteer(
    {
      laneOffset: G.laneOffset,
      lateralVelocity: G.lateralVelocity,
      steerVisual: G.steerVisual,
      slipDriftVel: G.slipDriftVel,
      wobbleTimer: G.jumpState.wobbleTimer,
      leanAngle: motion.leanAngle,
      rearSlipAngle: motion.rearSlipAngle,
      slideTimer: motion.slideTimer,
      swayEnergy: motion.swayEnergy,
    },
    dt,
    runMs,
    {
      steer: steered,
      brake,
      speed: G.speed,
      airborne: G.jumpState.airborne,
      curvature: G.roads.embed(G.playerS, G.laneOffset).curvature,
      profile,
      wideTires: stats.wideTires,
      upgradedBrakes: stats.upgradedBrakes,
      tireGrip: stats.tireGripMult * contact.gripMul * loadGrip(motion.load, motion.settleS) * strainGrip,
      wet: contact.wet,
      longAccel,
      crosswindMs: contact.crosswindMs * (1 - 0.7 * motion.draft),
      roadEdgeMin,
      roadEdgeMax,
    }
  );
  Object.assign(motion, body);
  G.laneOffset = laneOffset;
  G.lateralVelocity = lateralVelocity;
  G.steerVisual = steerVisual;
  G.slipDriftVel = slipDriftVel;
  G.jumpState.wobbleTimer = wobbleTimer;
  if (G.stunt.mode === 'drift') G.slipDriftVel += G.stunt.slip * (steerVisual || 0.15) * DRIFT_PUSH * dt;
  if (sliding) G.speed = Math.max(0, G.speed - (18 + body.tireSlip * 16) * dt);
  if (scraped) {
    G.speed = scrapeSpeed(G.speed, dt);
    if (G.speed > 18) playSfx('scrape', { volume: clamp(G.speed / 135, 0.25, 0.85), rate: 0.92 });
  }
  noteEdge(scraped, dt);
  if (profile.kind !== 'walker') showStickFeel(dt, { wish: wanted, accelKmhS: longAccel, sliding, counterSteer });
  if (profile.kind === 'two_wheel') {
    trackSlide({ meters: worldMeters(G.speed, dt), sliding, angle: body.rearSlipAngle, counterSteer, scraped });
  }
}

/** Очки за дистанцию и встречную полосу, таймер комбо, значок «встречка». */
function score(dt: number, overdriveMult = 1): void {
  tickCombo(dt);
  const rideDirection = riderDirection();
  const oncomingMult = oncomingMultiplier(rideDirection);
  G.score += distancePoints(G.speed, dt, rideDirection, comboCount) * overdriveMult;

  const oncomingOn = oncomingMult !== 1;
  if (oncomingOn !== oncomingShown) {
    oncomingShown = oncomingOn;
    $('badge-oncoming').hidden = !oncomingOn;
  }
}

/** Разделитель: на скорости в него не проехать, байк отбрасывает к ближней кромке. */
function stopAtMedian(prevS: number, halfPlayer: number): void {
  if (G.jumpState.airborne || medianCooldown > 0) return;
  // Пока дорога перестраивается под новый биом, медиана не роняет байк в ноль.
  if (biomeTransition?.active) return;
  let hit: { lat: number; clear: number } | null = null;
  for (let i = 0; i <= 4; i++) {
    const s = prevS + (G.playerS - prevS) * (i / 4);
    const found = medianBlocksBike(s, G.roads.carry(G.laneOffset, s), halfPlayer);
    if (found) {
      hit = found;
      break;
    }
  }
  if (!hit) return;
  medianCooldown = 1.2;
  playMedianHit(G.speed);
  G.speed = Math.max(G.speed * 0.55, Math.min(45, G.speed));
  G.lateralVelocity = 0;
  const sign = G.laneOffset <= hit.lat ? -1 : 1;
  G.laneOffset = hit.lat + sign * hit.clear;
}
