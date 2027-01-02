/* =========================================================================
 * АВАРИЯ: ГОНЩИК И БАЙК ПОСЛЕ СМЕРТИ
 * -------------------------------------------------------------------------
 * ride  — обычная езда, здесь ничего не происходит;
 * crash — гонщик отцеплен от байка, оба летят и кувыркаются;
 * dead  — то же самое, но поверх уже открыто окно итогов.
 * Физика — js/engine/ride/ragdoll.ts. Трафик едет как ехал: машины бьют тела,
 * тела на машины не влияют.
 * ========================================================================= */
import * as THREE from 'three';
import { playSfx } from '../audio/sfx.js';
import { bikeSpotLights } from '../bike.js';
import { selectedBike } from '../catalog.js';
import { spawnImpactParticles } from '../effects/particles.js';
import { clamp } from '../engine/math.js';
import { fxRandom } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import { INJURY, initialInjury, stepInjury } from '../engine/ride/injury.js';
import {
  type BodySpec,
  bodyClearance,
  type GroundContact,
  hitWall,
  type RagdollBody,
  type Vec3,
} from '../engine/ride/ragdoll.js';
import { isQuteBody } from '../engine/ride/vehicle.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import type { ReplayPose } from '../engine/replay/interp.js';
import { guardHeights } from '../engine/road/dressing.js';
import { BIOMES } from '../engine/world/biomes.js';
import { puffSmoke, resetDriftSmoke, updateDriftSmoke } from '../loop/driftSmoke.js';
import { bikeThirdPersonRider, bikeThirdPersonRig } from '../models/motorcycle/index.js';
import { BARRIER_BLOCK, medianBlocksBike } from '../roadSurface/barrier.js';
import { guardAt } from '../roadSurface/guard.js';
import { G } from '../state.js';
import { onLifecycle } from '../lifecycle.js';
import { dropBody, type FallenBody, stepFallen } from './fallenBody.js';
import { crash } from './state.js';
import { checkCrashPortalContact } from '../structures/destruction.js';

/** Столько секунд падение оценивается на каличность без окна итогов. */
const SHEET_DELAY_S = INJURY.EVAL_WINDOW_S;
/** Машины дальше этого от тела не проверяются. */
const CAR_NEAR_M = 16;
/** Докуда тело долетает за кромку: обочина и тротуар или стена тоннеля и перила моста. */
const SHOULDER_M = 3;
const WALL_M = 0.4;
/** Ближе этого к балке отбойника центр тела не подходит. */
const GUARD_GAP_M = 0.4;
/** Даже на месте гонщик падает, а не застывает: наименьшая скорость вылета, м/с. */
const MIN_THROW = 5;

const RIDER_SPEC: BodySpec = {
  half: { x: 0.3, y: 0.85, z: 0.2 },
  radius: 0.35,
  restitution: 0.4,
  friction: 0.6,
  restAxis: 'z',
};
const BIKE_SPEC: BodySpec = {
  half: { x: 0.32, y: 0.55, z: 1 },
  radius: 0.6,
  restitution: 0.3,
  friction: 0.42,
  restAxis: 'x',
};
const QUTE_SPEC: BodySpec = {
  half: { x: 0.68, y: 0.8, z: 1.3 },
  radius: 0.9,
  restitution: 0.25,
  friction: 0.5,
  restAxis: 'y',
};

/** Тело, его модель в сцене и место на дороге: одометр и lat уточняются каждый кадр. */
interface Actor extends FallenBody {
  s: number;
  lat: number;
  nextPuff: number;
  nextThud: number;
}

let actors: Actor[] = [];
let openSheet: (() => void) | null = null;
/** Где гонщик сидел на байке: сюда он вернётся на рестарте. */
let seat: { parent: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion } | null = null;

/** Одна из фар на время аварии светит на гонщика: ночью и в тоннеле его иначе не видно. */
const LAMP_LOCAL = new THREE.Vector3();
const LAMP_TARGET_LOCAL = new THREE.Vector3();
let lampBorrowed = false;

function borrowLamp(): void {
  if (lampBorrowed) return;
  const [lamp] = bikeSpotLights;
  LAMP_LOCAL.copy(lamp.position);
  LAMP_TARGET_LOCAL.copy(lamp.target.position);
  G.scene.add(lamp, lamp.target);
  lampBorrowed = true;
}

function aimLamp(pos: Vec3, dirX = crash.dirX, dirZ = crash.dirZ): void {
  const [lamp] = bikeSpotLights;
  lamp.position.set(pos.x - dirX * 5, pos.y + 7, pos.z - dirZ * 5);
  lamp.target.position.set(pos.x, pos.y, pos.z);
}

function returnLamp(): void {
  if (!lampBorrowed) return;
  const [lamp] = bikeSpotLights;
  G.bikeRoot.add(lamp, lamp.target);
  lamp.position.copy(LAMP_LOCAL);
  lamp.target.position.copy(LAMP_TARGET_LOCAL);
  lampBorrowed = false;
}

/** Удар: гонщик слетает с байка. `onSheet` открывает окно итогов, когда падение уже видно. */
export function startCrash(speedKmh: number, onSheet: () => void): void {
  resetCrash();
  const bike = selectedBike();
  const walker = isWalkerBike(bike);
  const at = G.roads.embed(G.playerS, G.laneOffset);
  const speed = Math.max(MIN_THROW, worldMeters(speedKmh, 1));
  const side = G.lateralVelocity;
  const vx = at.fx * speed + at.rx * side;
  const vz = at.fz * speed + at.rz * side;
  const airVy = G.jumpState.airborne ? G.jumpState.vy : 0;
  const swing = () => fxRandom() - 0.5;
  const actorOf = (fallen: FallenBody): Actor => ({
    ...fallen,
    s: G.playerS,
    lat: G.laneOffset,
    nextPuff: 0,
    nextThud: 0,
  });

  const rider = bikeThirdPersonRider;
  G.bikeRoot.updateMatrixWorld(true);
  if (rider.parent) {
    seat = { parent: rider.parent, position: rider.position.clone(), quaternion: rider.quaternion.clone() };
  }
  G.scene.attach(rider);
  const riderActor = actorOf(
    dropBody(
      rider,
      0.95,
      RIDER_SPEC,
      {
        x: vx * 0.9 + at.rx * swing() * 3,
        y: airVy + 2.5 + Math.min(3, speed * 0.07),
        z: vz * 0.9 + at.rz * swing() * 3,
      },
      // Через руль: голова вперёд, плюс случайный разворот.
      { x: at.fz * speed * 0.16, y: swing() * 5, z: -at.fx * speed * 0.16 }
    )
  );
  actors = [riderActor];

  let bikeBody: RagdollBody | null = null;
  if (!walker) {
    const qute = isQuteBody(bike.vType);
    const fall = fxRandom() < 0.5 ? -1 : 1;
    const bikeActor = actorOf(
      dropBody(
        G.bikeRoot,
        qute ? 0.8 : 0.55,
        qute ? QUTE_SPEC : BIKE_SPEC,
        { x: vx * 0.62 - at.rx * fall * 2, y: airVy + 1.5, z: vz * 0.62 - at.rz * fall * 2 },
        { x: at.fx * fall * 3, y: swing() * 6, z: at.fz * fall * 3 }
      )
    );
    actors.push(bikeActor);
    bikeBody = bikeActor.body;
  }
  borrowLamp();
  openSheet = onSheet;
  Object.assign(crash, {
    phase: 'crash',
    time: 0,
    injury: initialInjury(speedKmh),
    evalLeftS: SHEET_DELAY_S,
    dirX: at.fx,
    dirZ: at.fz,
    rider: riderActor.body,
    bike: bikeBody,
  });
}

/** Обратно к езде: гонщик снова на байке, от аварии ничего не осталось. */
export function resetCrash(): void {
  if (crash.phase === 'ride') return;
  Object.assign(crash, { phase: 'ride', time: 0, injury: 0, evalLeftS: 0, rider: null, bike: null });
  actors = [];
  openSheet = null;
  resetDriftSmoke();
  returnLamp();
  if (!seat) return;
  seat.parent.add(bikeThirdPersonRider);
  bikeThirdPersonRider.position.copy(seat.position);
  bikeThirdPersonRider.quaternion.copy(seat.quaternion);
  if (isWalkerBike(selectedBike())) bikeThirdPersonRig.walk(0);
  else bikeThirdPersonRig.ride();
  seat = null;
}

onLifecycle('enterMenu', resetCrash, 'crash:menu');
onLifecycle('beforeRunStart', resetCrash, 'crash:run');

/** Биомы, где сразу за кромкой перила. Стены тоннеля — отдельно, по своду. */
const WALLED = new Set<string>(['cable_bridge', 'embankment']);

/** Место тела на дороге: сдвиг вдоль и поперёк от прошлой точки. */
function trackRoad(actor: Actor): ReturnType<typeof G.roads.embed> {
  const { pos } = actor.body;
  const from = G.roads.embed(actor.s, 0);
  actor.s += (pos.x - from.x) * from.fx + (pos.z - from.z) * from.fz;
  const at = G.roads.embed(actor.s, 0);
  actor.lat = (pos.x - at.x) * at.rx + (pos.z - at.z) * at.rz;
  return at;
}

function groundUnder(actor: Actor, at: ReturnType<typeof G.roads.embed>): GroundContact {
  const slope = clamp(G.roads.slope(actor.s), -0.4, 0.4);
  const over = Math.max(G.roads.edge(actor.s, -1) - actor.lat, actor.lat - G.roads.edge(actor.s, 1));
  return { y: at.y, slopeX: at.fx * slope, slopeZ: at.fz * slope, soft: clamp(over / 0.8, 0, 1) };
}

/** Край мира у дороги, отбойник, бетонный разделитель МКАД. */
function meetBarriers(actor: Actor, at: ReturnType<typeof G.roads.embed>): void {
  const { body, s, lat } = actor;
  const side = lat < 0 ? -1 : 1;
  const edge = G.roads.edge(s, side);
  const here = G.roads.locate(s);
  const mix = here.road.biome(here.s);
  const walled =
    WALLED.has(BIOMES[mix.t < 0.5 ? mix.from : mix.to]?.id ?? '') || G.roads.shellAt(here.road, here.s) >= 0.5;
  const past = (lat - edge) * side - (walled ? WALL_M : SHOULDER_M);
  if (past > 0) hitWall(body, -side * at.rx, -side * at.rz, past);

  const bottom = body.pos.y - bodyClearance(body) - at.y;
  const guard = walled ? null : guardAt(here.road, here.s, side);
  if (guard && guard.weight > 0.5 && bottom < guardHeights(guard.weight).high) {
    // Перелетевшего через балку отбойник держит уже снаружи.
    const gap = (lat - guard.lat) * side;
    const out = gap > 0 ? side : -side;
    if (Math.abs(gap) < GUARD_GAP_M) hitWall(body, out * at.rx, out * at.rz, GUARD_GAP_M - Math.abs(gap));
  }

  if (bottom > BARRIER_BLOCK.h) return;
  const block = medianBlocksBike(s, lat, body.spec.radius);
  if (!block) return;
  const away = lat < block.lat ? -1 : 1;
  hitWall(body, at.rx * away, at.rz * away, block.clear - Math.abs(lat - block.lat));
}

/** Удар — звук и осколки; скольжение — дым с асфальта или пыль с грунта. */
function showContact(actor: Actor, soft: number): void {
  const { body } = actor;
  const speed = Math.hypot(body.vel.x, body.vel.z);
  if (body.impact > 3.5 && crash.time >= actor.nextThud) {
    actor.nextThud = crash.time + 0.18;
    playSfx('jump_land', { volume: clamp(body.impact / 14, 0.15, 0.8) });
    if (soft < 0.5) spawnImpactParticles(body.pos);
  }
  if (body.grounded && speed > 4 && crash.time >= actor.nextPuff) {
    actor.nextPuff = crash.time + 0.05;
    puffSmoke(body.pos, soft > 0.4 ? 'dust' : 'smoke');
  }
}

/** Одометр летящего райдера в ДТП (для единого центра LOD/дороги). */
export function crashRiderRoadS(): number {
  return actors[0]?.s ?? G.playerS;
}

const _replayCenter = new THREE.Vector3();
let replayCrashDetached = false;

function placeMeshFromBodyPose(object: THREE.Object3D, centerY: number, pose: ReplayPose): void {
  object.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
  _replayCenter.set(0, centerY, 0).applyQuaternion(object.quaternion);
  object.position.set(pose.x - _replayCenter.x, pose.y - _replayCenter.y, pose.z - _replayCenter.z);
}

/** Применяет записанные позы рэгдолла в реплее, отцепляя райдера в мировую сцену и подсвечивая его фарой. */
export function applyReplayCrashPose(
  riderPose: ReplayPose | null,
  bikePose: ReplayPose | null,
  crashTime: number,
  isQute: boolean,
  dirX = 0,
  dirZ = -1
): void {
  const rider = bikeThirdPersonRider;
  if (!replayCrashDetached) {
    G.bikeRoot.updateMatrixWorld(true);
    if (!seat && rider.parent && rider.parent !== G.scene) {
      seat = { parent: rider.parent, position: rider.position.clone(), quaternion: rider.quaternion.clone() };
    }
    if (rider.parent !== G.scene) G.scene.attach(rider);
    borrowLamp();
    replayCrashDetached = true;
  }
  if (riderPose) {
    placeMeshFromBodyPose(rider, 0.95, riderPose);
    bikeThirdPersonRig.limp(Math.min(1, crashTime / 0.25), crashTime, 0.45);
    aimLamp(riderPose, dirX, dirZ);
  }
  if (bikePose) {
    placeMeshFromBodyPose(G.bikeRoot, isQute ? 0.8 : 0.55, bikePose);
  }
}

/** Возвращает райдера обратно в седло после фазы ДТП в реплее или при выходе из реплея. */
export function endReplayCrashPose(): void {
  if (!replayCrashDetached) return;
  replayCrashDetached = false;
  returnLamp();
  if (!seat) return;
  seat.parent.add(bikeThirdPersonRider);
  bikeThirdPersonRider.position.copy(seat.position);
  bikeThirdPersonRider.quaternion.copy(seat.quaternion);
  if (isWalkerBike(selectedBike())) bikeThirdPersonRig.walk(0);
  else bikeThirdPersonRig.ride();
  seat = null;
}

/** Кадр после удара — вместо посадки байка на дорогу. */
export function stepCrash(dt: number): void {
  crash.time += dt;
  for (const actor of actors) {
    const at = trackRoad(actor);
    meetBarriers(actor, at);
    const ground = groundUnder(actor, at);
    const { soft } = ground;
    stepFallen(actor, dt, ground, CAR_NEAR_M);
    if (actor === actors[0]) checkCrashPortalContact(actor.body.pos);
    showContact(actor, soft);
  }
  updateDriftSmoke(dt, false);
  if (crash.rider) aimLamp(crash.rider.pos);

  const spin = crash.rider ? Math.hypot(crash.rider.spin.x, crash.rider.spin.y, crash.rider.spin.z) : 0;
  bikeThirdPersonRig.limp(Math.min(1, crash.time / 0.25), crash.time, clamp(spin / 8, 0, 1));

  if (crash.phase === 'crash') {
    if (crash.rider) {
      crash.injury = stepInjury(crash.injury, {
        dt,
        impact: crash.rider.impact,
        hitByCar: crash.rider.hitBy >= 0,
        grounded: crash.rider.grounded,
        speedMs: Math.hypot(crash.rider.vel.x, crash.rider.vel.z),
        spinRadS: spin,
      });
    }
    crash.evalLeftS = Math.max(0, SHEET_DELAY_S - crash.time);
    if (crash.time >= SHEET_DELAY_S) {
      crash.phase = 'dead';
      crash.evalLeftS = 0;
      openSheet?.();
      openSheet = null;
    }
  }
}
