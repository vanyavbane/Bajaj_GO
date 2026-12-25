/* =========================================================================
 * REPLAY: КАМЕРЫ ВОСПРОИЗВЕДЕНИЯ
 * -------------------------------------------------------------------------
 * Самостоятельный модуль расстановки камеры для проигрывания заезда.
 * updateReplayCamera(dt, profile) — единая точка вызова: за кадр она
 * обновляет состояние камеры и выставляет позицию / взгляд / FOV в G.camera.
 *
 * Шесть режимов:
 *   'cockpit'  — от первого лица (кокпит, высота глаза из profile.height);
 *   'third'    — от третьего лица (догон, дистанция регулируется);
 *   'rearSide' — сбоку от заднего колеса, взгляд вперёд по ходу;
 *   'front'    — вид вперёд от переднего колеса (байк в кадр не попадает);
 *   'fpv'      — FPV-дрон: свободный полёт от позиции игрока, два стика
 *                (левый — перемещение/высота, правый — поворот/наклон),
 *                на десктопе WASD/стрелки + мышь, клэмп над поверхностью
 *                и в границах зоны полёта;
 *   'orbit'    — орбита вокруг байка, угол сохраняется между включениями,
 *                дистанция регулируется.
 *
 * Позиция байка берётся из G.bikeRoot (после placePlayer), направление —
 * из G.roads.embed. Модуль ничего не пишет в localStorage и от других
 * модулей реплея не зависит.
 * ========================================================================= */
import { G } from '../state.js';

/* ------------------------------------------------------------------ */
/* Типы и константы.                                                   */
/* ------------------------------------------------------------------ */

/** Режим камеры воспроизведения. */
export type ReplayCameraMode = 'cockpit' | 'third' | 'rearSide' | 'front' | 'fpv' | 'orbit';

/**
 * Профиль камеры воспроизведения. Всё необязательно: отсутствующие поля
 * берутся из значений по умолчанию модуля.
 */
export interface ReplayCameraProfile {
  /** FOV камеры, град. */
  fov?: number;
  /** Высота глаза в кокпите, м. */
  height?: number;
  /** Дистанция камеры (third / rearSide / orbit), м. */
  distance?: number;
}

/** Интерфейс камеры, совпадающий с тем, что использует playback.ts. */
interface ReplayCamera {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  fov: number;
  lookAt(x: number, y: number, z: number): void;
  updateProjectionMatrix(): void;
}

/** Кадр дороги и байка в одной точке: позиции, единичные векторы, поверхность. */
interface RoadFrame {
  bx: number; by: number; bz: number;
  fx: number; fz: number;
  rx: number; rz: number;
  groundY: number;
}

/** Колёсная база мотоцикла, м (как wheelbaseM по умолчанию в surface.ts). */
const WHEELBASE = 1.38;

const MIN_DIST = 2;
const MAX_DIST = 40;
const DEFAULT_DISTANCE = 8;

/** Скорость орбиты, рад/с. */
const ORBIT_SPEED = 0.5;

/** FPV: минимальный зазор над поверхностью, м. */
const FPV_MIN_CLEARANCE = 0.6;
/** FPV: максимальный горизонтальный радиус от позиции игрока, м. */
const FPV_MAX_OFFSET = 90;
/** FPV: максимальная высота над поверхностью, м. */
const FPV_MAX_ALT = 70;
/** FPV: максимальная скорость полёта, м/с. */
const FPV_SPEED = 14;
/** FPV: скорость рыскания от стика/мыши, рад/с. */
const FPV_YAW_RATE = 1.8;

/* ------------------------------------------------------------------ */
/* Состояние модуля.                                                    */
/* ------------------------------------------------------------------ */

let mode: ReplayCameraMode = 'third';
let distance = DEFAULT_DISTANCE;
/** distance задан пользователем/проилем: профиль больше его не перетирает. */
let distanceTouched = false;

/** Сглаженная позиция догон-камеры (third), чтобы не прыгать при включении. */
const thirdPos = { x: 0, y: 0, z: 0, init: false };

/** Угол орбиты: НЕ сбрасывается при переключении режимов — сохраняется. */
let orbitAngle = 0.6;

/** Состояние FPV-дрона. */
const fpv = {
  x: 0, y: 0, z: 0,
  vx: 0, vy: 0, vz: 0,
  yaw: 0,
  roll: 0,
  init: false,
};

/**
 * Входы двух стиков FPV: заполняются из UI (setFpvStickInputs) или
 * клавиатурой/мышью десктопа. Значения −1…1.
 * Левый стик: moveX (стрейф), moveZ (вперёд/назад), lift (высота).
 * Правый стик: turnX (рыскание), bankY (наклон/крен).
 */
const fpvInput = {
  moveX: 0, moveZ: 0, lift: 0,
  turnX: 0, bankY: 0,
  /** Накопленный сдвиг мыши по X (рыскание), обнуляется за кадр. */
  mouseDX: 0,
};

/** Зажатые клавиши (code KeyboardEvent.code). */
const keys = new Set<string>();
let inputBound = false;

/* ------------------------------------------------------------------ */
/* Вспомогательные функции.                                             */
/* ------------------------------------------------------------------ */

function camRef(): ReplayCamera | null {
  return (G as unknown as { camera?: ReplayCamera }).camera ?? null;
}

/** FOV: проекция пересчитывается, только когда он правда сменился. */
function setFov(fov: number): void {
  const cam = camRef();
  if (!cam || Math.abs(cam.fov - fov) <= 0.01) return;
  cam.fov = fov;
  cam.updateProjectionMatrix();
}

/** Позиция байка (корень байка после placePlayer). */
function bikePos(): { x: number; y: number; z: number } {
  const bike = (G as unknown as { bikeRoot?: { position: { x: number; y: number; z: number } } }).bikeRoot;
  if (!bike) return { x: 0, y: 0, z: 0 };
  return { x: bike.position.x, y: bike.position.y, z: bike.position.z };
}

/** Кадр дороги в позиции игрока: направление (из embed), поверхность. */
function frame(): RoadFrame {
  const here = G.roads.embed(G.playerS, G.laneOffset);
  const fwdLen = Math.hypot(here.fx, here.fz) || 1;
  const bike = bikePos();
  return {
    bx: bike.x,
    by: bike.y,
    bz: bike.z,
    fx: here.fx / fwdLen,
    fz: here.fz / fwdLen,
    rx: here.rx / fwdLen,
    rz: here.rz / fwdLen,
    groundY: Number.isFinite(here.y) ? here.y : bike.y,
  };
}

/** Точка дороги на расстоянии ds от игрока вдоль осилеметра, с нормированными векторами. */
function roadPointAt(ds: number): { x: number; y: number; z: number; fx: number; fz: number; rx: number; rz: number } {
  const p = G.roads.embed(G.playerS + ds, G.laneOffset);
  const len = Math.hypot(p.fx, p.fz) || 1;
  return {
    x: p.x,
    y: Number.isFinite(p.y) ? p.y : bikePos().y,
    z: p.z,
    fx: p.fx / len,
    fz: p.fz / len,
    rx: p.rx / len,
    rz: p.rz / len,
  };
}

/** Экспоненциальное сглаживание за dt с темпом rate (в долях/с). */
function smooth(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * Math.min(1, dt * rate);
}

function clampDist(d: number): number {
  return Math.max(MIN_DIST, Math.min(MAX_DIST, d));
}

/* ------------------------------------------------------------------ */
/* Режимы камеры.                                                       */
/* ------------------------------------------------------------------ */

/** От первого лица (кокпит): высота глаза и FOV из профиля. */
function updateCockpit(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = camRef()!;
  const eye = profile.height ?? 1.0;
  const pitch = (G as unknown as { accelPitchOffset?: number }).accelPitchOffset ?? 0;
  cam.position.x = f.bx + f.fx * 0.55;
  cam.position.y = f.by + eye + pitch * 0.3;
  cam.position.z = f.bz + f.fz * 0.55;
  cam.lookAt(f.bx + f.fx * 9, f.by + eye * 0.5, f.bz + f.fz * 9);
  setFov(profile.fov ?? 95);
  void dt;
}

/** От третьего лица (догон): позиция сглаживается, дистанция регулируется. */
function updateThird(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = camRef()!;
  const d = distance;
  const tx = f.bx - f.fx * d;
  const ty = f.by + 2.6 + d * 0.15;
  const tz = f.bz - f.fz * d;
  if (!thirdPos.init) {
    thirdPos.x = tx;
    thirdPos.y = ty;
    thirdPos.z = tz;
    thirdPos.init = true;
  }
  thirdPos.x = smooth(thirdPos.x, tx, dt, 6);
  thirdPos.y = smooth(thirdPos.y, ty, dt, 6);
  thirdPos.z = smooth(thirdPos.z, tz, dt, 6);
  cam.position.x = thirdPos.x;
  cam.position.y = thirdPos.y;
  cam.position.z = thirdPos.z;
  cam.lookAt(f.bx, f.by + 1.1, f.bz);
  setFov(profile.fov ?? 70);
}

/** Сбоку от заднего колеса: камера у заднего колеса, взгляд вперёд по ходу. */
function updateRearSide(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = camRef()!;
  void dt;
  const rear = roadPointAt(-WHEELBASE);
  const side = Math.max(2.2, distance * 0.55);
  cam.position.x = rear.x + rear.rx * side;
  cam.position.y = rear.y + 1.6;
  cam.position.z = rear.z + rear.rz * side;
  // Взгляд вперёд от переднего колеса: байк остаётся в кадре сбоку.
  cam.lookAt(f.bx + f.fx * 7, f.by + 0.8, f.bz + f.fz * 7);
  setFov(profile.fov ?? 70);
}

/** Вид вперёд от переднего колеса: камера ПЕРЕД колесом, байк позади камеры. */
function updateFront(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = camRef()!;
  void dt;
  void f;
  const front = roadPointAt(WHEELBASE * 0.5);
  cam.position.x = front.x + front.fx * 0.5;
  cam.position.y = front.y + 0.65;
  cam.position.z = front.z + front.fz * 0.5;
  cam.lookAt(front.x + front.fx * 12, front.y + 0.9, front.z + front.fz * 12);
  setFov(profile.fov ?? 75);
}

/* ------------------------------------------------------------------ */
/* FPV-дрон: свободный полёт.                                          */
/* ------------------------------------------------------------------ */

/**
 * Стартовая позиция дрона: над байком, курс по ходу дороги. Вызывается
 * при первом включении режима или после resetFpvDrone().
 */
function initFpv(f: RoadFrame): void {
  fpv.x = f.bx;
  fpv.y = f.by + 2.5;
  fpv.z = f.bz;
  fpv.vx = 0;
  fpv.vy = 0;
  fpv.vz = 0;
  fpv.yaw = Math.atan2(f.fx, f.fz);
  fpv.roll = 0;
  fpv.init = true;
}

/** Собрать эффективные входы: стик UI + клавиатура десктопа. */
function fpvKeys(): { moveX: number; moveZ: number; lift: number; turnX: number; bankY: number } {
  let moveX = fpvInput.moveX;
  let moveZ = fpvInput.moveZ;
  let lift = fpvInput.lift;
  let turnX = fpvInput.turnX;
  let bankY = fpvInput.bankY;
  // WASD / стрелки — перемещение в горизонте.
  const up = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
  const down = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
  const left = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
  const right = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;
  moveZ += up - down;
  moveX += right - left;
  // Space / Shift (или C) — высота.
  lift += (keys.has('Space') ? 1 : 0) - (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC') ? 1 : 0);
  // Q / E — рыскание (дубль мыши на случай absence pointer lock).
  turnX += (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  return {
    moveX: Math.max(-1, Math.min(1, moveX)),
    moveZ: Math.max(-1, Math.min(1, moveZ)),
    lift: Math.max(-1, Math.min(1, lift)),
    turnX: Math.max(-1, Math.min(1, turnX)),
    bankY: Math.max(-1, Math.min(1, bankY)),
  };
}

/** Шаг FPV-полёта: рыскание/крен, ускорение, интеграция, клэмпы, камера. */
function updateFpv(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = camRef()!;
  if (!fpv.init) initFpv(f);
  const k = fpvKeys();

  // Правый стик / мышь: рыскание. Крен — правый стик по Y, сглаживается.
  fpv.yaw += (k.turnX * FPV_YAW_RATE + fpvInput.mouseDX * 0.0022) * dt;
  fpvInput.mouseDX = 0;
  const targetRoll = -k.bankY * 0.55;
  fpv.roll = smooth(fpv.roll, targetRoll, dt, 4);

  // Левый стик: перемещение в плоскости, повёрнутом на yaw.
  // При yaw = 0 «вперёд» — +Z (как fx/fz дороги).
  const sy = Math.sin(fpv.yaw);
  const cy = Math.cos(fpv.yaw);
  const fwdX = sy;
  const fwdZ = cy;
  const rightX = cy;
  const rightZ = -sy;

  let ax = (fwdX * k.moveZ + rightX * k.moveX) * FPV_SPEED;
  let az = (fwdZ * k.moveZ + rightZ * k.moveX) * FPV_SPEED;
  const ay = k.lift * FPV_SPEED * 0.7;
  // Крен добавляет лёгкий боковой снос: наклон — как у гонки.
  ax += rightX * Math.sin(fpv.roll) * FPV_SPEED * 0.25;
  az += rightZ * Math.sin(fpv.roll) * FPV_SPEED * 0.25;

  fpv.vx = smooth(fpv.vx, ax, dt, 5);
  fpv.vy = smooth(fpv.vy, ay, dt, 5);
  fpv.vz = smooth(fpv.vz, az, dt, 5);
  fpv.x += fpv.vx * dt;
  fpv.y += fpv.vy * dt;
  fpv.z += fpv.vz * dt;

  // Защита от проваливания под землю/дорогу: не ниже поверхности + зазор.
  const minY = f.groundY + FPV_MIN_CLEARANCE;
  if (fpv.y < minY) {
    fpv.y = minY;
    if (fpv.vy < 0) fpv.vy = 0;
  }
  // Границы зоны полёта: горизонтальный круг и потолок над поверхностью.
  const ox = fpv.x - f.bx;
  const oz = fpv.z - f.bz;
  const off = Math.hypot(ox, oz);
  if (off > FPV_MAX_OFFSET) {
    const pull = FPV_MAX_OFFSET / off;
    fpv.x = f.bx + ox * pull;
    fpv.z = f.bz + oz * pull;
    fpv.vx *= 0.5;
    fpv.vz *= 0.5;
  }
  const maxY = f.groundY + FPV_MAX_ALT;
  if (fpv.y > maxY) {
    fpv.y = maxY;
    if (fpv.vy > 0) fpv.vy = 0;
  }

  cam.position.x = fpv.x;
  cam.position.y = fpv.y;
  cam.position.z = fpv.z;
  cam.lookAt(fpv.x + fwdX * 6, fpv.y + 0.2, fpv.z + fwdZ * 6);
  // Крен — вокруг оси взгляда (после lookAt дописывается к рысканию).
  cam.rotation.z += fpv.roll;
  setFov(profile.fov ?? 100);
}

/** Привязать клавиатуру и мышь один раз (только в браузере). */
function ensureFpvInput(): void {
  if (inputBound || typeof window === 'undefined') return;
  inputBound = true;
  window.addEventListener('keydown', (e) => keys.add(e.code));
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('mousemove', (e) => {
    // Рыскание мышью: при захвате курсора или при зажатой кнопке.
    const locked = (document as unknown as { pointerLockElement?: unknown }).pointerLockElement;
    if (locked || (e.buttons & 1) !== 0) fpvInput.mouseDX += e.movementX;
  });
}

/* ------------------------------------------------------------------ */
/* Орбита.                                                              */
/* ------------------------------------------------------------------ */

/**
 * Орбита вокруг байка. Угол orbitAngle НЕ сбрасывается при выключении
 * режима: орбита продолжается с того же места. Дистанция регулируется.
 */
function updateOrbit(f: RoadFrame, profile: ReplayCameraProfile, dt: number): void {
  const cam = camRef()!;
  void dt;
  const d = distance;
  orbitAngle += dt * ORBIT_SPEED;
  if (orbitAngle > Math.PI * 2) orbitAngle -= Math.PI * 2;
  cam.position.x = f.bx + Math.cos(orbitAngle) * d;
  cam.position.y = f.by + d * 0.45;
  cam.position.z = f.bz + Math.sin(orbitAngle) * d;
  cam.lookAt(f.bx, f.by + 0.8, f.bz);
  setFov(profile.fov ?? 70);
}

/* ------------------------------------------------------------------ */
/* Публичный API.                                                       */
/* ------------------------------------------------------------------ */

/**
 * Главный вызов воспроизведения: обновить камеру за dt по текущему режиму.
 * profile задаёт FOV / высоту глаза (кокпит) / стартовую дистанцию;
 * дистанция, выставленная через setReplayCameraDistance, приоритетнее.
 */
export function updateReplayCamera(dt: number, profile: ReplayCameraProfile = {}): void {
  const cam = camRef();
  if (!cam || !(dt > 0)) return;
  const step = Math.min(dt, 0.1);
  if (profile.distance !== undefined && !distanceTouched) {
    distance = clampDist(profile.distance);
  }
  const f = frame();
  switch (mode) {
    case 'cockpit':
      updateCockpit(f, profile, step);
      break;
    case 'third':
      updateThird(f, profile, step);
      break;
    case 'rearSide':
      updateRearSide(f, profile, step);
      break;
    case 'front':
      updateFront(f, profile, step);
      break;
    case 'fpv':
      ensureFpvInput();
      updateFpv(f, profile, step);
      break;
    case 'orbit':
      updateOrbit(f, profile, step);
      break;
  }
}

/** Текущий режим камеры воспроизведения. */
export function getReplayCameraMode(): ReplayCameraMode {
  return mode;
}

/** Сменить режим камеры воспроизведения. */
export function setReplayCameraMode(next: ReplayCameraMode): void {
  mode = next;
  if (next === 'fpv') {
    ensureFpvInput();
    fpv.init = false; // при входе дрон стартует над актуальной позицией байка
  }
  if (next === 'third') thirdPos.init = false;
}

/** Дистанция камеры воспроизведения, м (third / rearSide / orbit). */
export function getReplayCameraDistance(): number {
  return distance;
}

/** Отрегулировать дистанцию камеры воспроизведения. */
export function setReplayCameraDistance(d: number): void {
  distance = clampDist(d);
  distanceTouched = true;
}

/** Входы двух стиков FPV-дрона (вызывается из тач-UI/геймпада). */
export function setFpvStickInputs(stick: {
  moveX?: number;
  moveZ?: number;
  lift?: number;
  turnX?: number;
  bankY?: number;
}): void {
  const c = (v: number | undefined) => (v === undefined ? 0 : Math.max(-1, Math.min(1, v)));
  fpvInput.moveX = c(stick.moveX);
  fpvInput.moveZ = c(stick.moveZ);
  fpvInput.lift = c(stick.lift);
  fpvInput.turnX = c(stick.turnX);
  fpvInput.bankY = c(stick.bankY);
}

/** Сбросить FPV-дрон: при следующем включении стартует над байком. */
export function resetFpvDrone(): void {
  fpv.init = false;
  fpv.vx = 0;
  fpv.vy = 0;
  fpv.vz = 0;
  fpv.roll = 0;
  fpvInput.mouseDX = 0;
}

/** Полный сброс камер воспроизведения (например, при выходе из реплея). */
export function resetReplayCameras(): void {
  mode = 'third';
  distance = DEFAULT_DISTANCE;
  distanceTouched = false;
  thirdPos.init = false;
  orbitAngle = 0.6;
  resetFpvDrone();
  fpvInput.moveX = 0;
  fpvInput.moveZ = 0;
  fpvInput.lift = 0;
  fpvInput.turnX = 0;
  fpvInput.bankY = 0;
}