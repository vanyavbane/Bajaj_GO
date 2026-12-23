/** Базовая модель водителя: локальная посадка относительно 3D-модели и вероятностные дорожные события.
 *  Без привязки к типу транспорта и без зависимостей от Three.js / DOM. */

import { runStream } from '../random.ts';

/** Случайность подсистемы «driver»: свой поток от зерна заезда. */
const driverRandom = runStream('driver');

/** Локальные координаты посадки водителя относительно корневой точки 3D-модели транспорта. */
export interface DriverAnchor {
  x: number;
  y: number;
  z: number;
}

/** Базовые виды дорожных событий водителя (каркас и дорожные броски). */
export type DriverEventKind = 'none' | 'trash' | 'kettlebell' | 'maneuver' | 'brake' | 'door' | 'hazard';

/** Дорожное действие водителя при сближении с игроком. */
export type RoadDriverAction = 'none' | 'trash' | 'kettlebell' | 'door';

/** Вид брошенного водителем предмета. */
export type DriverProjectileKind = Exclude<RoadDriverAction, 'none' | 'door'>;

/** Результат столкновения игрока с брошенным предметом. */
export type DriverProjectileHit = 'crash' | 'graze' | null;

/** Параметры жизненного цикла событий водителя по умолчанию. */
export const DRIVER_PARAMS = Object.freeze({
  /** Базовая вероятность срабатывания дорожного события при броске. */
  defaultChance: 0.08,
  /** Пауза между событиями одного водителя, секунды. */
  cooldownS: 6,
  /** Длительность активного события водителя, секунды. */
  eventDurationS: 2.2,
  /** Базовая доля транспорта с водителем внутри. */
  presenceChance: 1,
  /** Скорость плавного открытия/закрытия водительской двери, долей/с. */
  doorOpenSpeed: 4,
  /** Угол полностью открытой двери, рад. */
  doorOpenRad: 1.15,
  /** Сколько секунд дверь стоит открытой: байк успевает доехать до неё. */
  doorHoldS: 5,
  /** Ближе этого дверь не открывают: игрок не успеет увернуться, м. */
  doorMinM: 45,
  /** Шанс открыть дверь на ходу и в пробке, на проезд машины. */
  doorChance: 0.13,
  doorJamChance: 0.4,
  /** Медленнее этого машина считается стоящей в пробке, км/ч. */
  doorJamKmh: 18,
  /** Минимальная дистанция впереди игрока для броска предмета, м. */
  roadActionMinM: 18,
  /** Максимальная дистанция впереди игрока для броска предмета, м. */
  roadActionMaxM: 85,
  /** Ультра-редкий шанс броска 15-килограммовой гири (только встречные). */
  kettlebellChance: 0.004,
  /** Умеренный шанс выбросить мусор из окна на проезд машины. */
  trashChance: 0.06,
  /** Ускорение свободного падения брошенного предмета, м/с². */
  gravityMps2: -18,
  /** Время жизни брошенного предмета, с. */
  projectileTtlS: 5,
  /** Упругость отскока мусора (пластик/банка). */
  trashRestitution: 0.58,
  /** Упругость отскока тяжёлой 15-килограммовой гири (глухой удар). */
  kettlebellRestitution: 0.22,
  /** Радиус коллизии мусора, м. */
  trashRadiusM: 0.18,
  /** Радиус коллизии гири, м. */
  kettlebellRadiusM: 0.24,
  /** Порог высоты прыжка для попадания гири, м. */
  kettlebellHitHeightM: 0.75,
  /** Минимальная скорость для летального удара гирей, км/ч. */
  kettlebellMinSpeedKmh: 22,
  /** Порог высоты прыжка для касания мусора на дороге, м. */
  trashHitHeightM: 0.6,
  /** Число визуальных вариантов мусора. */
  trashVariants: 3,
  /** Время плотного перекрытия визора мусором до начала схода, с. */
  trashVisorHoldS: 1.8,
  /** Время плавного исчезновения мусора с визора, с. */
  trashVisorFadeS: 0.6,
  /** Длительность коротких случайных рывков руля после попадания мусора, с. */
  trashNudgeDurationS: 1.0,
} as const);

/** Состояние водителя в объекте трафика: наличие, локальный якорь, шанс, таймеры и задел двери. */
export interface DriverState {
  present: boolean;
  seat: DriverAnchor;
  eventChance: number;
  cooldown: number;
  activeEvent: DriverEventKind;
  eventTimer: number;
  eventsTriggered: number;
  /** Бросок дорожного действия на текущем проезде уже проверялся. */
  roadActionRolled: boolean;
  /** Сторона водительской двери: -1 слева (по умолчанию), 1 справа. */
  doorSide: -1 | 1;
  /** Нормализованный угол открытия двери: 0 — закрыта, 1 — полностью открыта. */
  doorAngle: number;
  /** Целевое состояние двери: 0 — закрыть, 1 — открыть. */
  doorTarget: number;
}

/** Входные параметры оценки дорожного действия при сближении с машиной. */
export interface RoadDriverActionOpts {
  oncoming: boolean;
  aheadM: number;
  /** Скорость машины, км/ч, если у неё есть дверь. Без неё дверь не открыть. */
  doorSpeedKmh?: number;
}

/** Параметры создания брошенного водителем предмета. */
export interface DriverProjectileInit {
  kind: DriverProjectileKind;
  x: number;
  y: number;
  z: number;
  groundY?: number;
  dirX: number;
  dirZ: number;
  carryVx?: number;
  carryVz?: number;
  variant?: number;
}

/** Баллистическое состояние брошенного из окна предмета. */
export interface DriverProjectile {
  kind: DriverProjectileKind;
  variant: number;
  active: boolean;
  hitAwarded: boolean;
  x: number;
  y: number;
  z: number;
  groundY: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  radius: number;
  restitution: number;
  bounces: number;
  ttl: number;
  age: number;
}

/** Данные игрока для проверки столкновения с брошенным предметом. */
export interface ProjectilePlayerContact {
  x: number;
  z: number;
  height: number;
  speed: number;
  playerHalfW: number;
  cooldown?: number;
}

/** Один короткий боковой рывок руля после попадания мусора в визор. */
interface TrashSteerJab {
  startS: number;
  durationS: number;
  dir: -1 | 1;
  strength: number;
}

/** Состояние эффекта попадания мусора: перекрытие визора и короткие рывки управления. */
export interface TrashDisruptionState {
  visorTimer: number;
  visorDuration: number;
  variant: number;
  splatSeed: number;
  nudgeTimer: number;
  nudgeElapsed: number;
  jabs: TrashSteerJab[];
}

/** Результат шага эффекта мусора: непрозрачность оверлея и мгновенный импульс руля. */
export interface TrashDisruptionStep {
  visorOpacity: number;
  steerImpulse: number;
  active: boolean;
}

function copyAnchor(seat: DriverAnchor): DriverAnchor {
  return { x: seat.x, y: seat.y, z: seat.z };
}

function doorSideFor(seat: DriverAnchor): -1 | 1 {
  return seat.x > 0 ? 1 : -1;
}

function clampChance(value: number | undefined): number {
  if (value == null || !Number.isFinite(value)) return DRIVER_PARAMS.defaultChance;
  return Math.max(0, Math.min(1, value));
}

function defaultPresence(): boolean {
  return DRIVER_PARAMS.presenceChance >= 1 || driverRandom() < DRIVER_PARAMS.presenceChance;
}

/** Создаёт состояние водителя с локальными координатами посадки относительно модели. */
export function createDriverState(seat: DriverAnchor, opts?: { present?: boolean; eventChance?: number }): DriverState {
  const anchor = copyAnchor(seat);
  return {
    present: opts?.present ?? defaultPresence(),
    seat: anchor,
    eventChance: clampChance(opts?.eventChance),
    cooldown: 0,
    activeEvent: 'none',
    eventTimer: 0,
    eventsTriggered: 0,
    roadActionRolled: false,
    doorSide: doorSideFor(anchor),
    doorAngle: 0,
    doorTarget: 0,
  };
}

/** Сбрасывает состояние водителя на месте при возврате транспорта в пул. */
export function resetDriverState(state: DriverState, seat: DriverAnchor): void {
  Object.assign(state, createDriverState(seat));
}

/** Может ли водитель сейчас запустить новое дорожное событие. */
export function canTriggerDriverEvent(state: Readonly<DriverState>): boolean {
  return state.present && state.activeEvent === 'none' && state.cooldown <= 0;
}

function activateDriverEvent(state: DriverState, kind: Exclude<DriverEventKind, 'none'>): void {
  state.activeEvent = kind;
  state.eventTimer = DRIVER_PARAMS.eventDurationS;
  state.cooldown = DRIVER_PARAMS.cooldownS;
  state.eventsTriggered += 1;
  state.doorTarget = kind === 'door' ? 1 : 0;
}

/**
 * Вероятностный бросок дорожного события водителя.
 * Срабатывает только если водитель присутствует, нет активного события и прошёл cooldown.
 */
export function rollDriverEvent(
  state: DriverState,
  kind: Exclude<DriverEventKind, 'none'>,
  rng: () => number = driverRandom
): boolean {
  if (!canTriggerDriverEvent(state)) return false;
  if (rng() >= state.eventChance) return false;
  activateDriverEvent(state, kind);
  return true;
}

/**
 * Взвешенный бросок дорожного действия водителя при входе машины в зону видимого сближения.
 * - `kettlebell` (15 кг чугунная гиря): ультра-редко и ТОЛЬКО со встречной полосы.
 * - `trash` (мусор из окна): умеренно, для любой машины с водителем.
 * - `door` (дверь настежь): только попутная и издалека, в пробке чаще.
 * Бросок выполняется не чаще раза за проезд машины (`roadActionRolled`), чтобы шанс не зависел от FPS.
 */
export function rollRoadDriverAction(
  state: DriverState,
  opts: RoadDriverActionOpts,
  rng: () => number = driverRandom
): RoadDriverAction {
  if (!canTriggerDriverEvent(state) || state.roadActionRolled) return 'none';
  if (
    !Number.isFinite(opts.aheadM) ||
    opts.aheadM < DRIVER_PARAMS.roadActionMinM ||
    opts.aheadM > DRIVER_PARAMS.roadActionMaxM
  ) {
    return 'none';
  }
  state.roadActionRolled = true;
  const roll = rng();
  let picked: RoadDriverAction = 'none';
  if (opts.oncoming) {
    if (roll < DRIVER_PARAMS.kettlebellChance) picked = 'kettlebell';
    else if (roll < DRIVER_PARAMS.kettlebellChance + DRIVER_PARAMS.trashChance) picked = 'trash';
  } else if (roll < DRIVER_PARAMS.trashChance) {
    picked = 'trash';
  } else if (opts.doorSpeedKmh != null && opts.aheadM >= DRIVER_PARAMS.doorMinM) {
    const chance =
      opts.doorSpeedKmh < DRIVER_PARAMS.doorJamKmh ? DRIVER_PARAMS.doorJamChance : DRIVER_PARAMS.doorChance;
    if (roll < DRIVER_PARAMS.trashChance + chance) picked = 'door';
  }
  if (picked === 'none') return 'none';
  activateDriverEvent(state, picked);
  if (picked === 'door') state.eventTimer = DRIVER_PARAMS.doorHoldS;
  return picked;
}

/** Продвигает таймеры события, cooldown и плавную анимацию двери на `dt` секунд. */
export function stepDriverState(state: DriverState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (state.cooldown > 0) state.cooldown = Math.max(0, state.cooldown - dt);
  if (state.eventTimer > 0) {
    state.eventTimer = Math.max(0, state.eventTimer - dt);
    if (state.eventTimer <= 0) state.activeEvent = 'none';
  } else if (state.activeEvent !== 'none') {
    state.activeEvent = 'none';
  }

  state.doorTarget = state.activeEvent === 'door' ? 1 : 0;
  const maxStep = DRIVER_PARAMS.doorOpenSpeed * dt;
  if (state.doorAngle < state.doorTarget) {
    state.doorAngle = Math.min(state.doorTarget, state.doorAngle + maxStep);
  } else if (state.doorAngle > state.doorTarget) {
    state.doorAngle = Math.max(state.doorTarget, state.doorAngle - maxStep);
  }
}

/** Создаёт баллистический снаряд (мусор или 15-килограммовую гирю), вылетевший из окна водителя. */
export function createDriverProjectile(init: DriverProjectileInit, rng: () => number = driverRandom): DriverProjectile {
  const isKettlebell = init.kind === 'kettlebell';
  const dirLen = Math.hypot(init.dirX, init.dirZ);
  const nx = dirLen > 1e-4 ? init.dirX / dirLen : 1;
  const nz = dirLen > 1e-4 ? init.dirZ / dirLen : 0;

  const throwSpeed = isKettlebell ? 5.0 + rng() * 1.6 : 4.2 + rng() * 2.2;
  const upSpeed = isKettlebell ? 3.6 + rng() * 1.0 : 3.2 + rng() * 1.4;
  const carryVx = Number.isFinite(init.carryVx) ? (init.carryVx ?? 0) : 0;
  const carryVz = Number.isFinite(init.carryVz) ? (init.carryVz ?? 0) : 0;
  const spinScale = isKettlebell ? 6.5 : 14;
  const variant = isKettlebell
    ? 0
    : init.variant != null
      ? Math.abs(Math.trunc(init.variant)) % DRIVER_PARAMS.trashVariants
      : Math.floor(rng() * DRIVER_PARAMS.trashVariants) % DRIVER_PARAMS.trashVariants;

  return {
    kind: init.kind,
    variant,
    active: true,
    hitAwarded: false,
    x: init.x,
    y: init.y,
    z: init.z,
    groundY: Number.isFinite(init.groundY) ? (init.groundY ?? 0) : 0,
    vx: nx * throwSpeed + carryVx,
    vy: upSpeed,
    vz: nz * throwSpeed + carryVz,
    rotX: rng() * Math.PI * 2,
    rotY: rng() * Math.PI * 2,
    rotZ: rng() * Math.PI * 2,
    spinX: (rng() - 0.5) * spinScale,
    spinY: (rng() - 0.5) * spinScale,
    spinZ: (rng() - 0.5) * spinScale,
    radius: isKettlebell ? DRIVER_PARAMS.kettlebellRadiusM : DRIVER_PARAMS.trashRadiusM,
    restitution: isKettlebell ? DRIVER_PARAMS.kettlebellRestitution : DRIVER_PARAMS.trashRestitution,
    bounces: 0,
    ttl: DRIVER_PARAMS.projectileTtlS,
    age: 0,
  };
}

/**
 * Шаг баллистики брошенного предмета: гравитация, сопротивление воздуха, вращение,
 * отскок от асфальта и истечение TTL. Возвращает true, пока предмет активен.
 */
export function stepDriverProjectile(proj: DriverProjectile, dt: number, groundY?: number): boolean {
  if (!proj.active) return false;
  if (!Number.isFinite(dt) || dt <= 0) return true;

  proj.ttl -= dt;
  proj.age += dt;
  if (proj.ttl <= 0) {
    proj.ttl = 0;
    proj.active = false;
    return false;
  }

  if (groundY != null && Number.isFinite(groundY)) proj.groundY = groundY;

  const isKettlebell = proj.kind === 'kettlebell';
  proj.vy += DRIVER_PARAMS.gravityMps2 * dt;
  const airDrag = Math.exp(-(isKettlebell ? 0.25 : 0.9) * dt);
  proj.vx *= airDrag;
  proj.vz *= airDrag;

  proj.x += proj.vx * dt;
  proj.y += proj.vy * dt;
  proj.z += proj.vz * dt;

  proj.rotX += proj.spinX * dt;
  proj.rotY += proj.spinY * dt;
  proj.rotZ += proj.spinZ * dt;

  const floorY = proj.groundY + proj.radius;
  if (proj.y < floorY) {
    proj.y = floorY;
    if (proj.vy < -0.35) {
      proj.vy = -proj.vy * proj.restitution;
      proj.bounces += 1;
      const bounceFriction = isKettlebell ? 0.62 : 0.78;
      proj.vx *= bounceFriction;
      proj.vz *= bounceFriction;
      proj.spinX *= 0.75;
      proj.spinY *= 0.75;
      proj.spinZ *= 0.75;
    } else {
      proj.vy = 0;
      const rollDamp = Math.exp(-(isKettlebell ? 3.2 : 2.2) * dt);
      proj.vx *= rollDamp;
      proj.vz *= rollDamp;
      proj.spinX *= rollDamp;
      proj.spinY *= rollDamp;
      proj.spinZ *= rollDamp;
    }
  }

  return true;
}

/**
 * Проверяет столкновение игрока с брошенным предметом:
 * - 15-килограммовая гиря при `height < 0.75` и `speed > 22` → `'crash'` (летально).
 * - мусор при `height < 0.6` → `'graze'` (безобидный комичный контакт).
 */
export function classifyProjectileHit(
  proj: Readonly<DriverProjectile>,
  player: ProjectilePlayerContact
): DriverProjectileHit {
  if (!proj.active || proj.hitAwarded) return null;
  const distXZ = Math.hypot(proj.x - player.x, proj.z - player.z);
  const hitRadius = Math.max(0.2, player.playerHalfW) + proj.radius + 0.35;
  if (distXZ > hitRadius) return null;

  const relY = proj.y - proj.groundY;
  if (proj.kind === 'kettlebell') {
    if ((player.cooldown ?? 0) > 0) return null;
    if (player.speed <= DRIVER_PARAMS.kettlebellMinSpeedKmh) return null;
    if (player.height >= DRIVER_PARAMS.kettlebellHitHeightM) return null;
    if (relY > 2.1) return null;
    return 'crash';
  }

  if (player.height >= DRIVER_PARAMS.trashHitHeightM) return null;
  if (relY > 1.8) return null;
  return 'graze';
}

/** Создаёт чистое (неактивное) состояние эффекта попадания мусора в визор. */
export function createTrashDisruptionState(): TrashDisruptionState {
  return {
    visorTimer: 0,
    visorDuration: DRIVER_PARAMS.trashVisorHoldS + DRIVER_PARAMS.trashVisorFadeS,
    variant: 0,
    splatSeed: 0,
    nudgeTimer: 0,
    nudgeElapsed: 0,
    jabs: [],
  };
}

/** Мгновенно сбрасывает оверлей мусора и случайные рывки руля (при рестарте или аварии). */
export function resetTrashDisruption(state: TrashDisruptionState): void {
  state.visorTimer = 0;
  state.visorDuration = DRIVER_PARAMS.trashVisorHoldS + DRIVER_PARAMS.trashVisorFadeS;
  state.variant = 0;
  state.splatSeed = 0;
  state.nudgeTimer = 0;
  state.nudgeElapsed = 0;
  state.jabs.length = 0;
}

/**
 * Запускает эффект попадания брошенного мусора:
 * - перекрытие визора на `trashVisorHoldS` + плавное затухание за `trashVisorFadeS`;
 * - 2–3 быстрых случайных рывка руля влево/вправо в течение `trashNudgeDurationS`.
 */
export function triggerTrashDisruption(
  state: TrashDisruptionState,
  variant: number,
  rng: () => number = driverRandom
): void {
  const hold = DRIVER_PARAMS.trashVisorHoldS;
  const fade = DRIVER_PARAMS.trashVisorFadeS;
  const totalNudge = DRIVER_PARAMS.trashNudgeDurationS;

  state.visorDuration = hold + fade;
  state.visorTimer = state.visorDuration;
  state.variant = Math.abs(Math.trunc(variant)) % DRIVER_PARAMS.trashVariants;
  state.splatSeed = rng();
  state.nudgeTimer = totalNudge;
  state.nudgeElapsed = 0;

  const jabCount = rng() < 0.45 ? 2 : 3;
  const firstDir: -1 | 1 = rng() < 0.5 ? -1 : 1;
  const jabs: TrashSteerJab[] = [];
  if (jabCount === 2) {
    jabs.push(
      { startS: 0.02 + rng() * 0.05, durationS: 0.28 + rng() * 0.08, dir: firstDir, strength: 0.8 + rng() * 0.2 },
      {
        startS: 0.46 + rng() * 0.08,
        durationS: 0.28 + rng() * 0.08,
        dir: firstDir === 1 ? -1 : 1,
        strength: 0.72 + rng() * 0.24,
      }
    );
  } else {
    const thirdDir: -1 | 1 = rng() < 0.75 ? firstDir : firstDir === 1 ? -1 : 1;
    jabs.push(
      { startS: 0.02 + rng() * 0.04, durationS: 0.22 + rng() * 0.06, dir: firstDir, strength: 0.78 + rng() * 0.22 },
      {
        startS: 0.34 + rng() * 0.06,
        durationS: 0.22 + rng() * 0.06,
        dir: firstDir === 1 ? -1 : 1,
        strength: 0.74 + rng() * 0.24,
      },
      { startS: 0.67 + rng() * 0.06, durationS: 0.2 + rng() * 0.06, dir: thirdDir, strength: 0.62 + rng() * 0.24 }
    );
  }
  state.jabs = jabs;
}

/** Продвигает таймеры мусора на визоре и вычисляет текущий гладкий импульс руля. */
export function stepTrashDisruption(state: TrashDisruptionState, dt: number): TrashDisruptionStep {
  const validDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  let steerImpulse = 0;

  if (state.nudgeTimer > 0) {
    const sampleT = state.nudgeElapsed + validDt * 0.5;
    for (const jab of state.jabs) {
      const u = (sampleT - jab.startS) / jab.durationS;
      if (u > 0 && u < 1) {
        steerImpulse += jab.dir * jab.strength * Math.sin(Math.PI * u);
      }
    }
    state.nudgeElapsed += validDt;
    state.nudgeTimer = Math.max(0, state.nudgeTimer - validDt);
    if (state.nudgeTimer === 0) state.jabs.length = 0;
  }

  let visorOpacity = 0;
  if (state.visorTimer > 0) {
    state.visorTimer = Math.max(0, state.visorTimer - validDt);
    if (state.visorTimer > DRIVER_PARAMS.trashVisorFadeS) {
      visorOpacity = 1;
    } else if (state.visorTimer > 0) {
      const t = state.visorTimer / DRIVER_PARAMS.trashVisorFadeS;
      visorOpacity = t * t * (3 - 2 * t);
    }
  }

  return {
    visorOpacity,
    steerImpulse,
    active: state.visorTimer > 0 || state.nudgeTimer > 0,
  };
}
