import * as THREE from 'three';
import {
  AXLE_Y,
  BIKE_FRAMES,
  type BikeFrame,
  FRONT_TIRE_R,
  HEAD_Y,
  REAR_TIRE_R,
  barsZ,
  forkZ,
  gripOf,
} from '../../engine/ride/bikeFrame.js';
import { mergeStatic } from '../../mergeStatic.js';
import { type RideSeat, type RiderRig, HIPS_Y, buildDetailedRider } from '../../outfitRig.js';
import { G } from '../../state.js';
import { SIDES, bx, cl } from './kit.js';
import {
  BARS_Z,
  ENGINE_SHIFT_Z,
  type BikeSpec,
  type WheelStyleOpts,
  buildBars,
  buildEngine,
  buildFork,
  buildFrame,
  buildFrontAxle,
  buildRearCaliper,
  buildSeatTail,
  buildTank,
  buildWheelStyle,
} from './parts.js';
import { BIKE_SPECS } from './specs.js';
import { playerTireMat, playerTreadMat } from '../playerMaterials.js';

/**
 * Мотоциклы игрока: двенадцать версий на общих колёсах.
 *
 *   bikeChassisGroup            весь мотоцикл
 *   ├─ frontSteerGroup          всё, что поворачивает руль: вилка, фара
 *   │  ├─ frontAxle             ходит с подвеской: колесо, крыло, суппорты
 *   │  └─ bars                  руль и приборы, только в третьем лице
 *   ├─ rearAxle                 заднее колесо и суппорт
 *   ├─ рама и двигатель версии
 *   └─ bikeThirdPersonBody      бак и седло, только в третьем лице
 *   riderSeat                   гонщик: отдельно, пеший ходит без мотоцикла
 *
 * Детали версии строятся в системе байка от BikeFrame. Где стоят оси, меняет
 * только showBikeVersion, где они сейчас — только poseBike.
 */
export let bikeChassisGroup: THREE.Group;
export let bikeThirdPersonBody: THREE.Group;
export let riderSeat: THREE.Group;
export let bikeThirdPersonRider: THREE.Group;
export let bikeThirdPersonRig: RiderRig;

let frontSteerGroup: THREE.Group;
let frontAxle: THREE.Group;
let rearAxle: THREE.Group;
let frontWheelGroup: THREE.Group;
let rearWheelGroup: THREE.Group;
let bars: THREE.Group;
let windshield: THREE.Group;

interface BikeVersion {
  spec: BikeSpec;
  frame: BikeFrame;
  /** Все группы версии: показываются и прячутся вместе. */
  groups: THREE.Group[];
  fender: THREE.Group;
}

let versions: Record<string, BikeVersion> = {};
let wheelStyles: Record<string, THREE.Group[]> = {};
let shown: BikeVersion;

interface WheelGeomOpts {
  r: number;
  w: number;
  rimR: number;
  rimW: number;
  wallR: number;
  wallW: number;
  wallX: number;
  lipR: number;
  lipX: number;
  treadR: number;
  treadW: number;
  grooveX: number;
  lugs: number;
  lugW: number;
}

const WHEEL_DEFS: Record<string, WheelStyleOpts> = {
  spokedDrum: { spokes: 6, spokeW: 0.032, spokeD: 0.045, drum: true },
  spokedDisc: { spokes: 6, spokeW: 0.032, spokeD: 0.045, disc: true, drum: true },
  alloy5: { spokes: 5, spokeW: 0.055, spokeD: 0.12, disc: true },
  alloyPerf: { spokes: 5, spokeW: 0.058, spokeD: 0.13, disc: true, perf: true },
  cruiser5: { spokes: 5, spokeW: 0.075, spokeD: 0.15, disc: true, perf: true, whitewall: true },
};

function ringX(parent: THREE.Object3D, mat: THREE.Material, r: number, tube: number, segs: number, x: number): void {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, segs, 20), mat);
  m.rotation.y = Math.PI / 2;
  m.position.x = x;
  parent.add(m);
}

function buildBaseWheel(group: THREE.Group, o: WheelGeomOpts): { tire: THREE.Mesh; rim: THREE.Mesh } {
  const tireMat = playerTireMat || G.M.rubber;
  const treadMat = playerTreadMat || G.M.rubberDark;
  const tire = cl(group, tireMat, o.r, o.r, o.w, 0, 0, 0, 'x', 16);
  tire.castShadow = true;
  const rim = cl(group, G.M.metalDark, o.rimR, o.rimR, o.rimW, 0, 0, 0, 'x', 12);
  for (const s of SIDES) {
    cl(group, G.M.rubberDark, o.wallR, o.wallR, o.wallW, s * o.wallX, 0, 0, 'x', 16);
    ringX(group, G.M.chrome, o.lipR, 0.008, 6, s * o.lipX);
    ringX(group, G.M.metalDark, o.treadR + 0.002, 0.005, 4, s * o.grooveX);
  }
  cl(group, treadMat, o.treadR, o.treadR, o.treadW, 0, 0, 0, 'x', 16);
  for (let i = 0; i < o.lugs; i++) {
    const a = (i / o.lugs) * Math.PI * 2;
    bx(group, treadMat, o.lugW, 0.012, 0.03, 0, Math.cos(a) * o.treadR, Math.sin(a) * o.treadR, a);
  }
  return { tire, rim };
}

export function buildMotorcycle() {
  const child = (parent: THREE.Object3D) => {
    const g = new THREE.Group();
    parent.add(g);
    return g;
  };
  bikeChassisGroup = child(G.bikeRoot);
  frontSteerGroup = child(bikeChassisGroup);
  frontAxle = child(frontSteerGroup);
  bars = child(frontSteerGroup);
  rearAxle = child(bikeChassisGroup);
  frontWheelGroup = child(frontAxle);
  rearWheelGroup = child(rearAxle);
  bikeThirdPersonBody = child(bikeChassisGroup);
  riderSeat = child(G.bikeRoot);

  const { tire: fTire, rim: fRim } = buildBaseWheel(frontWheelGroup, {
    r: 0.33,
    w: 0.16,
    rimR: 0.19,
    rimW: 0.17,
    wallR: 0.305,
    wallW: 0.03,
    wallX: 0.072,
    lipR: 0.295,
    lipX: 0.088,
    treadR: FRONT_TIRE_R,
    treadW: 0.1,
    grooveX: 0.03,
    lugs: 24,
    lugW: 0.085,
  });
  const { tire: rTire, rim: rRim } = buildBaseWheel(rearWheelGroup, {
    r: 0.34,
    w: 0.22,
    rimR: 0.2,
    rimW: 0.23,
    wallR: 0.315,
    wallW: 0.036,
    wallX: 0.1,
    lipR: 0.305,
    lipX: 0.118,
    treadR: REAR_TIRE_R,
    treadW: 0.13,
    grooveX: 0.045,
    lugs: 28,
    lugW: 0.11,
  });

  // Стили колёс: спицы у Boxer, литые у Pulsar/Dominar, круизерные у Avenger.
  wheelStyles = {};
  for (const [key, opts] of Object.entries(WHEEL_DEFS)) {
    const front = buildWheelStyle(0.33, 0.16, opts);
    const rear = buildWheelStyle(0.34, 0.22, opts);
    frontWheelGroup.add(front);
    rearWheelGroup.add(rear);
    wheelStyles[key] = [front, rear];
  }

  versions = {};
  for (const [id, spec] of Object.entries(BIKE_SPECS)) {
    spec.id = id;
    const frame = BIKE_FRAMES[spec.family];
    const chassis = child(bikeChassisGroup);
    const fork = child(frontSteerGroup);
    const fender = child(frontAxle);
    const caliper = child(rearAxle);
    const body = child(bikeThirdPersonBody);
    const handlebar = child(bars);
    buildFrame(chassis, spec, frame);
    buildEngine(chassis, spec, frame);
    buildFork(fork, spec, frame);
    buildFrontAxle(fender, spec);
    if (!spec.style.startsWith('spoked')) buildRearCaliper(caliper);
    buildTank(body, spec, frame);
    buildSeatTail(body, spec, frame);
    buildBars(handlebar, spec, frame);
    versions[id] = { spec, frame, fender, groups: [chassis, fork, fender, caliper, body, handlebar] };
  }

  /* ---------- гонщик ---------- */
  bikeThirdPersonRig = buildDetailedRider();
  bikeThirdPersonRider = bikeThirdPersonRig.group;
  // Модель гонщика смотрит в +z, байк едет в −z.
  bikeThirdPersonRider.rotation.y = Math.PI;
  riderSeat.add(bikeThirdPersonRider);

  /* ---------- тюнинг: детали по id покупки ---------- */
  const frontDiscs = child(frontWheelGroup);
  const frontCalipers = child(frontAxle);
  for (const s of SIDES) {
    cl(frontDiscs, G.M.chrome, 0.245, 0.245, 0.026, s * 0.105, 0, 0, 'x', 14);
    cl(frontDiscs, G.M.goldMetal, 0.16, 0.16, 0.03, s * 0.105, 0, 0, 'x', 10);
    bx(frontCalipers, G.M.goldMetal, 0.07, 0.15, 0.12, s * 0.135, 0.1, 0.17, 0.5);
  }
  const rearDisc = child(rearWheelGroup);
  cl(rearDisc, G.M.chrome, 0.21, 0.21, 0.025, 0.135, 0, 0, 'x', 12);
  const rearCaliper = child(rearAxle);
  bx(rearCaliper, G.M.goldMetal, 0.075, 0.12, 0.12, 0.16, 0.08, -0.15);

  const engineBay = child(bikeChassisGroup);
  engineBay.position.z = ENGINE_SHIFT_Z;
  const filter = child(engineBay);
  cl(filter, G.M.chrome, 0.045, 0.045, 0.18, 0.26, 0.62, -0.46, 'x', 10);
  cl(filter, G.M.filterRed, 0.062, 0.092, 0.18, 0.35, 0.62, -0.39, 'z', 12);
  cl(filter, G.M.chrome, 0.064, 0.064, 0.025, 0.35, 0.62, -0.29, 'z', 12);
  const carb = child(engineBay);
  bx(carb, G.M.chrome, 0.18, 0.18, 0.16, -0.26, 0.62, -0.5);
  bx(carb, G.M.copperMetal, 0.15, 0.1, 0.14, -0.26, 0.5, -0.5);
  cl(carb, G.M.goldMetal, 0.065, 0.045, 0.1, -0.37, 0.62, -0.5, 'x', 10);
  const carbScrew = child(engineBay);
  cl(carbScrew, G.M.goldMetal, 0.032, 0.032, 0.09, -0.27, 0.68, -0.38, 'x', 8);
  const plugs = child(engineBay);
  bx(plugs, G.M.iridiumBlue, 0.08, 0.14, 0.08, 0.25, 0.73, -0.68);
  cl(plugs, G.M.iridiumBlue, 0.018, 0.018, 0.24, 0.25, 0.84, -0.68);

  const sprocket = child(rearWheelGroup);
  cl(sprocket, G.M.goldMetal, 0.24, 0.24, 0.032, -0.14, 0, 0, 'x', 16);
  cl(sprocket, G.M.metalDark, 0.14, 0.14, 0.036, -0.14, 0, 0, 'x', 10);
  const chainGuard = child(bikeChassisGroup);
  bx(chainGuard, G.M.goldMetal, 0.035, 0.07, 0.46, -0.185, 0.51, 0.28);

  windshield = child(bars);
  bx(windshield, G.M.smokedGlass, 0.48, 0.44, 0.035, 0, 1.32, -1.04, -0.44);
  bx(windshield, G.M.smokedGlass, 0.38, 0.14, 0.032, 0, 1.5, -0.95, -0.3);
  for (const s of SIDES) bx(windshield, G.M.metalDark, 0.035, 0.24, 0.04, s * 0.18, 1.22, -1.02, -0.44);

  const tuning: Record<string, THREE.Object3D[]> = {
    new_brakes: [frontDiscs, frontCalipers, rearDisc, rearCaliper],
    zero_filter: [filter],
    carb_replace: [carb],
    carb_tune: [carbScrew],
    iridium_plugs: [plugs],
    speed_sprocket: [sprocket, chainGuard],
    windshield: [windshield],
  };

  /* ---------- склейка ---------- */
  const swapped = [...Object.values(tuning), ...Object.values(wheelStyles)].flat();
  for (const g of [...swapped, ...Object.values(versions).flatMap((v) => v.groups)]) mergeStatic(g, { live: true });
  const keep = [fTire, fRim, rTire, rRim, ...swapped];
  mergeStatic(frontWheelGroup, { keep, live: true });
  mergeStatic(rearWheelGroup, { keep, live: true });
  const { joints } = bikeThirdPersonRig;
  for (const joint of joints) mergeStatic(joint, { keep: joints, live: true });

  showBikeVersion('boxer100es');
  return { fTire, fRim, rTire, rRim, fenders: Object.values(versions).map((v) => v.fender), tuning };
}

/** Показывает одну версию и ставит оси, руль и гонщика по её геометрии. */
export function showBikeVersion(id: string): void {
  shown = versions[id] ?? versions.ns125;
  for (const v of Object.values(versions)) for (const g of v.groups) g.visible = v === shown;
  for (const [style, groups] of Object.entries(wheelStyles))
    for (const g of groups) g.visible = style === shown.spec.style;
  const f = shown.frame;
  windshield.position.z = barsZ(f) - BARS_Z;
  bikeThirdPersonRider.position.set(0, f.hip.y - HIPS_Y, f.hip.z);
  poseBike();
}

/** Видимость того, что в кокпите заменяет его собственная модель. */
export function showThirdPersonBike(visible: boolean): void {
  bikeThirdPersonBody.visible = visible;
  bars.visible = visible;
}

export interface BikePose {
  /** Угол руля, рад: плюс — влево. */
  steer: number;
  /** Ход подвески вверх от обычной посадки, м. */
  frontTravel: number;
  rearTravel: number;
  /** Насколько гонщик пригнулся к баку, 0…1, и наклонился вправо, рад. */
  tuck: number;
  riderRoll: number;
  headRoll: number;
}
const REST: BikePose = { steer: 0, frontTravel: 0, rearTravel: 0, tuck: 0, riderRoll: 0, headRoll: 0 };

const _pivot = new THREE.Vector3();
const _axis = new THREE.Vector3();
const seat: RideSeat = {
  hands: { L: new THREE.Vector3(), R: new THREE.Vector3() },
  feet: { L: new THREE.Vector3(), R: new THREE.Vector3() },
  lean: 0,
  roll: 0,
  headRoll: 0,
};

/** Из системы байка в систему гонщика: он сидит лицом в −z. */
function toRider(p: THREE.Vector3): void {
  p.sub(bikeThirdPersonRider.position);
  p.set(-p.x, p.y, -p.z);
}

/** Руль, подвеска и посадка одного кадра. Поворот идёт вокруг наклонной оси колонки. */
export function poseBike(pose: BikePose = REST): void {
  const f = shown.frame;
  _pivot.set(0, HEAD_Y, forkZ(f, HEAD_Y));
  _axis.set(0, Math.cos(f.rake), Math.sin(f.rake));
  frontSteerGroup.quaternion.setFromAxisAngle(_axis, pose.steer);
  frontSteerGroup.position.copy(_pivot).applyQuaternion(frontSteerGroup.quaternion).negate().add(_pivot);
  frontAxle.position.set(0, AXLE_Y + pose.frontTravel, forkZ(f, AXLE_Y + pose.frontTravel));
  rearAxle.position.set(0, AXLE_Y + pose.rearTravel, f.rearZ);

  const grip = gripOf(f, shown.spec.bars);
  for (const s of SIDES) {
    // Стороны модели гонщика зеркальны байку: он развёрнут к нему лицом в −z.
    const k = s < 0 ? 'R' : 'L';
    seat.hands[k].set(s * grip.x, grip.y, grip.z);
    seat.hands[k].applyQuaternion(frontSteerGroup.quaternion).add(frontSteerGroup.position);
    toRider(seat.hands[k]);
    seat.feet[k].set(s * f.peg.x, f.peg.y + 0.02, f.peg.z);
    toRider(seat.feet[k]);
  }
  seat.lean = f.lean + pose.tuck * 0.22;
  seat.roll = pose.riderRoll;
  seat.headRoll = pose.headRoll;
  bikeThirdPersonRig.applyRide(seat);
}

/** Крутит колёса на пройденные метры, каждое по своему радиусу. */
export function spinBikeWheels(meters: number): void {
  frontWheelGroup.rotation.x -= meters / FRONT_TIRE_R;
  rearWheelGroup.rotation.x -= meters / REAR_TIRE_R;
}
