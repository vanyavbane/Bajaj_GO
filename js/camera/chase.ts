/** Камера от третьего лица: едет позади байка по дороге и плавно догоняет его. */
import { clamp, lerp } from '../engine/math.js';
import { type ChaseLat, chasePoint, stepChaseLat } from '../engine/ride/chaseLat.js';
import { motion } from '../loop/state.js';
import { G } from '../state.js';
import { camLookSmooth, camPosSmooth, lookBackActive } from './index.js';
import { setFov } from './profile.js';

const CHASE_FOV = 75;
/** Камера дальше этого от байка — телепорт или новый заезд: встаёт на место сразу, м. */
const SNAP_M = 50;

interface ChaseView {
  isWalker: boolean;
  /** Крен от дуги дороги, рад. */
  roll: number;
  /** Старт заезда: от 1 до 0 камера подъезжает к байку. */
  intro: number;
}

/** Кадр: насколько камера позади и выше, куда смотрит. */
interface Framing {
  behind: number;
  above: number;
  /** Не ниже этого над дорогой под камерой, м. */
  clearance: number;
  lookAhead: number;
  lookHeight: number;
  /** Доли бокового сдвига байка: место камеры и точка взгляда. */
  latShare: number;
  lookShare: number;
  latShift: number;
}

/** Пешего снимаем ближе и ниже: иначе бегун теряется в кадре, рассчитанном на мотоцикл с его габаритами и скоростью. */
function walkerFraming(menu: boolean, pullback: number): Omit<Framing, 'latShare' | 'latShift'> {
  return {
    behind: menu ? 3.8 : 3.4 + pullback,
    above: menu ? 2.05 : 1.9,
    clearance: 1.3,
    lookAhead: menu ? 8 : 12,
    lookHeight: 1.1,
    lookShare: 0.2,
  };
}

function bikeFraming(menu: boolean, pullback: number, intro: number): Omit<Framing, 'latShare' | 'latShift'> {
  const { airborne, height } = G.jumpState;
  const jumpPullback = airborne ? clamp(height * 0.55, 0, 2.2) : 0;
  const odPull = !menu ? motion.overdriveBoost * 0.48 + motion.overdriveRock * 0.14 : 0;
  return {
    behind: (menu ? 6.6 : 6.1 + pullback + jumpPullback + odPull) + intro * 2.6,
    above: (menu ? 3.35 : 3.05 + height * 0.72 + clamp(G.speed / 320, 0, 0.45)) + intro * 1.15,
    clearance: 1.85,
    lookAhead: menu ? 42 : 46,
    lookHeight: 1.25,
    lookShare: menu ? 0.35 : 0.42,
  };
}

function framingOf(isWalker: boolean, intro: number): Framing {
  const menu = !G.started && !G.ended;
  const pullback = clamp(G.speed / 220, 0, 1.35);
  const own = isWalker ? walkerFraming(menu, pullback) : bikeFraming(menu, pullback, intro);
  return { ...own, latShare: menu ? 0.82 : 0.78, latShift: menu ? -1.4 : 0 };
}

let chase: ChaseLat = { lat: 0, axis: 0 };
let chaseShift = 0;
let prevLookBack = false;

/** Точка дороги в мире. `lat` — в кадре дороги байка: на повёрнутых стыках переносится без скачка. */
function roadPoint(s: number, lat: number): { x: number; z: number } {
  return G.roads.route.embedCarried(G.playerS, lat, s);
}

export function updateChaseCamera(dt: number, { isWalker, roll, intro }: ChaseView): void {
  const back = lookBackActive && G.started && !G.ended;
  // Из кокпита или при смене взгляда вперёд ↔ назад камера встаёт сразу,
  // чтобы не пролетать сквозь кузов байка.
  let snap = G.camera.parent !== G.scene || back !== prevLookBack;
  prevLookBack = back;
  if (G.camera.parent !== G.scene) G.scene.add(G.camera);
  // Вид от третьего лица фиксированный, но в распердоле слегка раскрывает FOV для ощущения рывка.
  const odFov = G.started && !G.ended && !isWalker ? motion.overdriveBoost * 5.5 + motion.overdriveRock * 1.2 : 0;
  setFov(CHASE_FOV + odFov);

  snap ||= camPosSmooth.distanceToSquared(G.bikeRoot.position) > SNAP_M * SNAP_M;
  if (snap) {
    chase = { lat: G.laneOffset, axis: 0 };
  } else {
    // Боковое смещение камеры сглаживается мягче байка: сначала смещается мотоцикл,
    // затем камера плавно подтягивается за ним — без маятника и укачивания.
    chase = stepChaseLat(chase, G.laneOffset, G.roads.latShift - chaseShift, dt);
  }
  chaseShift = G.roads.latShift;

  const view = framingOf(isWalker, intro);
  // Место и взгляд догоняют байк вместе: поставить на место только камеру —
  // и она на миг смотрит назад.
  const follow = snap ? 1 : Math.min(1, dt * 8.5);

  const camS = back ? G.playerS + view.behind * 0.9 : G.playerS - view.behind;
  const cam = roadPoint(camS, chasePoint(chase, view.latShare) + view.latShift);
  const camY = Math.max(G.roads.y(camS) + view.clearance, G.roads.y(G.playerS) + view.above);
  camPosSmooth.x = lerp(camPosSmooth.x, cam.x, follow);
  camPosSmooth.y = lerp(camPosSmooth.y, camY, follow);
  camPosSmooth.z = lerp(camPosSmooth.z, cam.z, follow);
  G.camera.position.copy(camPosSmooth);

  const lookS = back ? G.playerS - view.lookAhead : G.playerS + view.lookAhead;
  const look = roadPoint(lookS, chasePoint(chase, view.lookShare));
  const lookY = G.roads.y(lookS) + view.lookHeight + G.jumpState.height * 0.25;
  camLookSmooth.x = lerp(camLookSmooth.x, look.x, follow);
  camLookSmooth.y = lerp(camLookSmooth.y, lookY, follow);
  camLookSmooth.z = lerp(camLookSmooth.z, look.z, follow);
  G.camera.lookAt(camLookSmooth);
  const tiltZ = -G.steerVisual * 0.01 + roll;
  G.camera.rotation.z += back ? -tiltZ : tiltZ;
}
