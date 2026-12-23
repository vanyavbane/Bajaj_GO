import { assert, log } from '../check.ts';
import { seedRun } from '../random.ts';
/** Проверки модели водителя: якорь, дверь, дорожные броски, баллистика снарядов и детерминизм. */
import {
  canTriggerDriverEvent,
  classifyProjectileHit,
  createDriverProjectile,
  createDriverState,
  createTrashDisruptionState,
  DRIVER_PARAMS,
  type DriverAnchor,
  type DriverEventKind,
  type DriverProjectile,
  type DriverProjectileHit,
  type DriverProjectileInit,
  type DriverProjectileKind,
  type DriverState,
  type ProjectilePlayerContact,
  type RoadDriverAction,
  type RoadDriverActionOpts,
  resetDriverState,
  resetTrashDisruption,
  rollDriverEvent,
  rollRoadDriverAction,
  stepDriverProjectile,
  stepDriverState,
  stepTrashDisruption,
  type TrashDisruptionState,
  triggerTrashDisruption,
} from './driver.ts';

/* ---------- Создание, локальный якорь и задел под дверь ---------- */
const rawSeat: DriverAnchor = { x: -0.42, y: 0.94, z: -0.25 };
const base: DriverState = createDriverState(rawSeat);
rawSeat.x = 99;
rawSeat.y = 99;
rawSeat.z = 99;

assert(base.present === true, 'по умолчанию водитель присутствует');
assert(
  base.seat.x === -0.42 && base.seat.y === 0.94 && base.seat.z === -0.25,
  'локальный якорь копируется и не зависит от исходного объекта'
);
assert(base.eventChance === DRIVER_PARAMS.defaultChance, 'вероятность по умолчанию из DRIVER_PARAMS');
assert(
  base.cooldown === 0 &&
    base.activeEvent === 'none' &&
    base.eventTimer === 0 &&
    base.eventsTriggered === 0 &&
    base.roadActionRolled === false,
  'начальные таймеры, флаг проезда и счётчик обнулены'
);
assert(base.doorSide === -1 && base.doorAngle === 0 && base.doorTarget === 0, 'дверь слева закрыта по умолчанию');
assert(createDriverState({ x: 0, y: 0.9, z: 0 }).doorSide === -1, 'при seat.x === 0 сторона двери по умолчанию -1');
assert(createDriverState({ x: 0.45, y: 0.9, z: 0 }).doorSide === 1, 'при правом руле (seat.x > 0) сторона двери +1');
assert(canTriggerDriverEvent(base), 'свежий водитель готов к событию');

/* ---------- Отсутствующий водитель блокирует события ---------- */
const emptySeat = createDriverState({ x: 0, y: 0.85, z: 0.1 }, { present: false, eventChance: 1 });
let absentRngCalls = 0;
const absentRng = () => {
  absentRngCalls += 1;
  return 0;
};
assert(!canTriggerDriverEvent(emptySeat), 'без водителя событие недоступно');
assert(
  rollDriverEvent(emptySeat, 'brake', absentRng) === false && absentRngCalls === 0,
  'без водителя бросок не тратит RNG и не срабатывает'
);
assert(
  rollRoadDriverAction(emptySeat, { oncoming: true, aheadM: 40 }, absentRng) === 'none' && absentRngCalls === 0,
  'без водителя дорожное действие не тратит RNG'
);
assert(emptySeat.activeEvent === 'none' && emptySeat.eventsTriggered === 0, 'состояние без водителя не меняется');

/* ---------- Вероятностный бросок: промах, попадание и плавная дверь ---------- */
const rolled = createDriverState({ x: -0.35, y: 1.1, z: -0.4 }, { eventChance: 0.25 });
assert(rollDriverEvent(rolled, 'maneuver', () => 0.25) === false, 'равное порогу значение не запускает событие');
assert(
  rolled.activeEvent === 'none' && rolled.cooldown === 0 && rolled.eventsTriggered === 0,
  'после промаха состояние остаётся чистым'
);

const firstKind: Exclude<DriverEventKind, 'none'> = 'door';
assert(rollDriverEvent(rolled, firstKind, () => 0.24) === true, 'значение ниже порога запускает событие');
assert(
  rolled.activeEvent === 'door' &&
    rolled.eventTimer === DRIVER_PARAMS.eventDurationS &&
    rolled.cooldown === DRIVER_PARAMS.cooldownS &&
    rolled.eventsTriggered === 1 &&
    rolled.doorTarget === 1 &&
    rolled.doorAngle === 0,
  'активное событие door выставляет вид, таймеры и цель открытия двери'
);

// Плавное открытие двери во время события 'door'.
stepDriverState(rolled, 0.1);
assert(
  rolled.doorTarget === 1 && rolled.doorAngle > 0 && rolled.doorAngle < 1,
  'дверь открывается плавно, а не скачком'
);
stepDriverState(rolled, 0.5);
assert(rolled.doorAngle === 1 && rolled.activeEvent === 'door', 'дверь доходит до 1 и держится открытой');

/* ---------- Повторный запуск блокируется активным событием и cooldown ---------- */
let blockedCalls = 0;
const blockedRng = () => {
  blockedCalls += 1;
  return 0;
};
assert(!canTriggerDriverEvent(rolled), 'во время активного события повтор невозможен');
assert(
  rollDriverEvent(rolled, 'hazard', blockedRng) === false && blockedCalls === 0,
  'повторный бросок во время события не вызывает RNG'
);

// Прокручиваем остаток длительности события: 'door' кончается, цель двери возвращается в 0.
stepDriverState(rolled, DRIVER_PARAMS.eventDurationS);
assert(rolled.activeEvent === 'none' && rolled.eventTimer === 0, 'после eventDurationS активное событие сбрасывается');
assert(rolled.doorTarget === 0 && rolled.doorAngle === 0, 'после завершения события door дверь закрывается обратно');
assert(rolled.cooldown > 0 && !canTriggerDriverEvent(rolled), 'пока cooldown не истёк, новое событие заблокировано');
assert(
  rollDriverEvent(rolled, 'brake', blockedRng) === false && blockedCalls === 0,
  'cooldown блокирует повторный бросок без вызова RNG'
);

// Отдельно проверим пошаговое закрытие двери сразу после окончания события 'door'.
const doorCloseCheck = createDriverState({ x: -0.4, y: 1.0, z: -0.2 }, { eventChance: 1 });
assert(rollDriverEvent(doorCloseCheck, 'door', () => 0) === true, 'запускаем событие двери');
stepDriverState(doorCloseCheck, DRIVER_PARAMS.eventDurationS - 0.05);
assert(
  doorCloseCheck.doorAngle === 1 && doorCloseCheck.doorTarget === 1,
  'перед концом события дверь полностью открыта'
);
stepDriverState(doorCloseCheck, 0.06);
assert(
  doorCloseCheck.activeEvent === 'none' &&
    doorCloseCheck.doorTarget === 0 &&
    doorCloseCheck.doorAngle < 1 &&
    doorCloseCheck.doorAngle > 0,
  'при завершении door дверь начинает плавно закрываться'
);
stepDriverState(doorCloseCheck, 0.5);
assert(doorCloseCheck.doorAngle === 0, 'дверь полностью закрывается до 0');

// Докручиваем оставшийся cooldown и проверяем новый запуск.
stepDriverState(rolled, DRIVER_PARAMS.cooldownS);
assert(rolled.cooldown === 0 && canTriggerDriverEvent(rolled), 'после истечения cooldown водитель снова готов');
assert(rollDriverEvent(rolled, 'hazard', () => 0.01) === true, 'после cooldown можно запустить новое событие');
assert(rolled.activeEvent === 'hazard' && rolled.eventsTriggered === 2, 'счётчик событий накапливается');

// Некорректный dt не ломает таймеры.
const timerBefore = rolled.eventTimer;
stepDriverState(rolled, 0);
stepDriverState(rolled, -1);
stepDriverState(rolled, Number.NaN);
assert(rolled.eventTimer === timerBefore, 'неположительный и NaN dt игнорируются');

/* ---------- Сброс при переиспользовании транспорта ---------- */
const nextAnchor: DriverAnchor = { x: 0.3, y: 0.72, z: 0.18 };
Object.assign(rolled, { doorAngle: 0.75, doorTarget: 1, roadActionRolled: true });
resetDriverState(rolled, nextAnchor);
nextAnchor.x = -5;
assert(
  rolled.present === true &&
    rolled.seat.x === 0.3 &&
    rolled.seat.y === 0.72 &&
    rolled.seat.z === 0.18 &&
    rolled.eventChance === DRIVER_PARAMS.defaultChance &&
    rolled.cooldown === 0 &&
    rolled.activeEvent === 'none' &&
    rolled.eventTimer === 0 &&
    rolled.eventsTriggered === 0 &&
    !rolled.roadActionRolled &&
    rolled.doorSide === 1 &&
    rolled.doorAngle === 0 &&
    rolled.doorTarget === 0,
  'resetDriverState полностью чистит состояние, дверь и обновляет локальный якорь'
);

/* ---------- Дорожные броски: мусор и ультра-редкая гиря 15 кг ---------- */
const sameDirOpts: RoadDriverActionOpts = { oncoming: false, aheadM: 45 };
const oncomingOpts: RoadDriverActionOpts = { oncoming: true, aheadM: 45 };

// Вне диапазона видимого сближения бросок не делается и не расходует попытку.
const outOfRange = createDriverState({ x: -0.4, y: 1.0, z: -0.2 });
let outCalls = 0;
const countingZeroRng = () => {
  outCalls += 1;
  return 0;
};
assert(
  rollRoadDriverAction(outOfRange, { oncoming: true, aheadM: DRIVER_PARAMS.roadActionMaxM + 5 }, countingZeroRng) ===
    'none' &&
    outCalls === 0 &&
    outOfRange.roadActionRolled === false,
  'слишком далёкая машина не бросает дорожное действие и не тратит попытку'
);
assert(
  rollRoadDriverAction(outOfRange, { oncoming: true, aheadM: DRIVER_PARAMS.roadActionMinM - 1 }, countingZeroRng) ===
    'none' &&
    outCalls === 0 &&
    outOfRange.roadActionRolled === false,
  'слишком близкая машина не бросает дорожное действие'
);

// Попутная машина НИКОГДА не бросает гирю, даже при rng() === 0.
const sameDir = createDriverState({ x: -0.4, y: 1.0, z: -0.2 });
const sameDirRes: RoadDriverAction = rollRoadDriverAction(sameDir, sameDirOpts, () => 0);
assert(sameDirRes === 'trash', 'попутная машина при rng=0 бросает мусор, но никогда не гирю');
assert(sameDir.activeEvent === 'trash' && sameDir.eventsTriggered === 1, 'мусор активирует событие водителя');

const sameDirMiss = createDriverState({ x: -0.4, y: 1.0, z: -0.2 });
assert(
  rollRoadDriverAction(sameDirMiss, sameDirOpts, () => DRIVER_PARAMS.trashChance) === 'none',
  'на границе trashChance попутная машина ничего не бросает'
);
// Повторный вызов на том же проезде не спамит RNG (защита от 60x/с).
let repeatCalls = 0;
assert(
  rollRoadDriverAction(sameDirMiss, sameDirOpts, () => {
    repeatCalls += 1;
    return 0;
  }) === 'none' && repeatCalls === 0,
  'после промаха повторный вызов на том же проезде не тратит RNG'
);

// Встречная машина при ультра-редком пороге бросает 15-килограммовую гирю.
const oncomingKb = createDriverState({ x: -0.4, y: 1.0, z: -0.2 });
assert(
  rollRoadDriverAction(oncomingKb, oncomingOpts, () => 0) === 'kettlebell',
  'встречная машина при rng=0 бросает гирю'
);
assert(
  oncomingKb.activeEvent === 'kettlebell' && oncomingKb.eventsTriggered === 1,
  'гиря выставляет activeEvent="kettlebell"'
);

const oncomingKbEdge = createDriverState({ x: -0.4, y: 1.0, z: -0.2 });
assert(
  rollRoadDriverAction(oncomingKbEdge, oncomingOpts, () => DRIVER_PARAMS.kettlebellChance * 0.99) === 'kettlebell',
  'встречная машина ниже kettlebellChance бросает гирю'
);

// Выше порога гири, но внутри порога мусора встречная бросает мусор.
const oncomingTrash = createDriverState({ x: -0.4, y: 1.0, z: -0.2 });
assert(
  rollRoadDriverAction(oncomingTrash, oncomingOpts, () => DRIVER_PARAMS.kettlebellChance) === 'trash',
  'на границе kettlebellChance встречная машина бросает мусор'
);
const oncomingMiss = createDriverState({ x: -0.4, y: 1.0, z: -0.2 });
assert(
  rollRoadDriverAction(oncomingMiss, oncomingOpts, () => DRIVER_PARAMS.kettlebellChance + DRIVER_PARAMS.trashChance) ===
    'none',
  'выше суммарного порога гири и мусора встречная ничего не бросает'
);

/* ---------- Баллистика снарядов: дуга, отскок, TTL и классификация ударов ---------- */
const kbInit: DriverProjectileInit = {
  kind: 'kettlebell',
  x: 0,
  y: 1.2,
  z: 20,
  groundY: 0,
  dirX: 1,
  dirZ: -0.4,
  carryVx: 0,
  carryVz: -10,
};
const kbProj: DriverProjectile = createDriverProjectile(kbInit, () => 0.5);
assert(kbProj.kind === 'kettlebell' && kbProj.active === true, 'снаряд гири создаётся активным');
assert(kbProj.vy > 0 && kbProj.ttl === DRIVER_PARAMS.projectileTtlS, 'начальная дуга вверх и полный TTL');

// Шаг вверх в начале дуги.
const y0 = kbProj.y;
assert(stepDriverProjectile(kbProj, 0.05) === true, 'снаряд активен после первого шага');
assert(kbProj.y > y0, 'в начале полёта гиря поднимается по дуге');

// Симулируем до отскока о землю и сравниваем с мусором.
const trashKind: DriverProjectileKind = 'trash';
const trashProj = createDriverProjectile(
  { kind: trashKind, x: 0, y: 1.2, z: 20, groundY: 0, dirX: 1, dirZ: 0 },
  () => 0.5
);
assert(trashProj.restitution > kbProj.restitution, 'мусор отскакивает упругее тяжёлой чугунной гири');

let kbMaxBounceVy = 0;
let trashMaxBounceVy = 0;
for (let i = 0; i < 120; i += 1) {
  const prevKbBounces = kbProj.bounces;
  const prevTrashBounces = trashProj.bounces;
  stepDriverProjectile(kbProj, 1 / 60);
  stepDriverProjectile(trashProj, 1 / 60);
  if (kbProj.bounces > prevKbBounces && kbMaxBounceVy === 0) kbMaxBounceVy = kbProj.vy;
  if (trashProj.bounces > prevTrashBounces && trashMaxBounceVy === 0) trashMaxBounceVy = trashProj.vy;
}
assert(kbProj.bounces >= 1 && trashProj.bounces >= 1, 'оба снаряда успевают коснуться асфальта и отскочить');
assert(trashMaxBounceVy > kbMaxBounceVy, 'после удара о дорогу мусор подскакивает выше тяжёлой гири');
assert(kbProj.y >= kbProj.groundY + kbProj.radius - 1e-6, 'снаряд не проваливается под асфальт');

// Классификация столкновений.
const hitKb = createDriverProjectile(
  { kind: 'kettlebell', x: 3, y: 0.24, z: 10, groundY: 0, dirX: 1, dirZ: 0 },
  () => 0.5
);
const playerBase: ProjectilePlayerContact = { x: 3.1, z: 10, height: 0, speed: 60, playerHalfW: 0.45 };
const kbCrash: DriverProjectileHit = classifyProjectileHit(hitKb, playerBase);
assert(kbCrash === 'crash', 'попадание 15-килограммовой гири на скорости > 22 км/ч — летальный crash');
assert(
  classifyProjectileHit(hitKb, { ...playerBase, height: 0.85 }) === null,
  'перепрыгивание выше 0.75 м спасает от гири'
);
assert(
  classifyProjectileHit(hitKb, { ...playerBase, speed: 22 }) === null,
  'на скорости <= 22 км/ч гиря не вызывает crash'
);
assert(
  classifyProjectileHit(hitKb, { ...playerBase, cooldown: 0.2 }) === null,
  'cooldown неуязвимости защищает от повторного удара гирей'
);
assert(classifyProjectileHit(hitKb, { ...playerBase, x: 8 }) === null, 'далёкая гиря не засчитывает попадание');

const hitTrash = createDriverProjectile(
  { kind: 'trash', x: 3, y: 0.18, z: 10, groundY: 0, dirX: 1, dirZ: 0 },
  () => 0.5
);
assert(classifyProjectileHit(hitTrash, playerBase) === 'graze', 'мусор на дороге даёт безобидный graze');
assert(
  classifyProjectileHit(hitTrash, { ...playerBase, height: 0.65 }) === null,
  'перепрыгивание выше 0.6 м избегает контакта с мусором'
);
hitTrash.hitAwarded = true;
assert(classifyProjectileHit(hitTrash, playerBase) === null, 'повторное касание того же мусора игнорируется');

// Истечение TTL деактивирует снаряд.
assert(stepDriverProjectile(kbProj, DRIVER_PARAMS.projectileTtlS + 1) === false, 'по истечении TTL снаряд гаснет');
assert(kbProj.active === false && kbProj.ttl === 0, 'после TTL active === false и ttl === 0');
assert(
  classifyProjectileHit(kbProj, { ...playerBase, x: kbProj.x, z: kbProj.z }) === null,
  'неактивный снаряд не бьёт'
);

/* ---------- Детерминизм потока runStream("driver") ---------- */
function sampleSequence(seed: number): boolean[] {
  seedRun(seed);
  const out: boolean[] = [];
  for (let i = 0; i < 40; i += 1) {
    const state = createDriverState({ x: -0.4, y: 1.0, z: -0.2 }, { eventChance: 0.35 });
    out.push(rollDriverEvent(state, 'maneuver'));
  }
  return out;
}

const seqA = sampleSequence(424242);
const seqB = sampleSequence(424242);
assert(
  seqA.length === seqB.length && seqA.every((v, i) => v === seqB[i]),
  'одинаковое зерно заезда даёт идентичную серию событий водителя'
);
assert(seqA.some(Boolean) && seqA.some((v) => !v), 'поток runStream("driver") выдаёт и срабатывания, и пропуски');

/* ---------- Эффект мусора: визор (hold + fade) и случайные рывки руля ---------- */
const disruption: TrashDisruptionState = createTrashDisruptionState();
assert(
  stepTrashDisruption(disruption, 0.1).active === false && stepTrashDisruption(disruption, 0.1).visorOpacity === 0,
  'до попадания мусора эффект визора и руля неактивен'
);

seedRun(77777);
triggerTrashDisruption(disruption, 2);
assert(
  disruption.variant === 2 &&
    disruption.jabs.length >= 2 &&
    disruption.jabs.length <= 3 &&
    disruption.visorTimer === DRIVER_PARAMS.trashVisorHoldS + DRIVER_PARAMS.trashVisorFadeS &&
    disruption.nudgeTimer === DRIVER_PARAMS.trashNudgeDurationS,
  'попадание мусора запускает визор и 2–3 коротких рывка руля'
);

let sawLeft = false;
let sawRight = false;
let opacityDuringHold = 0;
for (let i = 0; i < 60; i += 1) {
  const s = stepTrashDisruption(disruption, 1 / 60);
  if (s.steerImpulse < -0.1) sawLeft = true;
  if (s.steerImpulse > 0.1) sawRight = true;
  opacityDuringHold = s.visorOpacity;
}
assert(sawLeft && sawRight, 'за 1.0 с рывки руля толкают в обе стороны');
assert(opacityDuringHold === 1, 'через 1.0 с пятно на визоре ещё держится на полной непрозрачности');
assert(disruption.nudgeTimer === 0, 'через 1.0 с рывки руля завершаются');

// Прокручиваем до середины плавного затухания (1.8 с + 0.3 с = 2.1 с, уже прошло 1.0 с).
const midFade = stepTrashDisruption(disruption, 1.1);
assert(midFade.visorOpacity > 0 && midFade.visorOpacity < 1, 'в фазе fade-out пятно плавно тускнеет');
assert(midFade.steerImpulse === 0, 'после завершения nudgeTimer руль больше не дёргается');

// Докручиваем до конца fade-out.
const afterFade = stepTrashDisruption(disruption, 0.5);
assert(afterFade.visorOpacity === 0 && afterFade.active === false, 'после fade-out визор полностью чист');

// Мгновенный сброс на рестарт/аварию.
triggerTrashDisruption(disruption, 1, () => 0.2);
resetTrashDisruption(disruption);
assert(
  disruption.visorTimer === 0 && disruption.nudgeTimer === 0 && disruption.jabs.length === 0,
  'resetTrashDisruption мгновенно очищает визор и рывки'
);

/* ---------- Дверь настежь: попутная, издалека, в пробке чаще ---------- */
const doorRoll = (opts: RoadDriverActionOpts, roll: number) => {
  const state = createDriverState({ x: -0.4, y: 1, z: 0 });
  return { state, action: rollRoadDriverAction(state, opts, () => roll) };
};
const far = { oncoming: false, aheadM: 80 };
const opened = doorRoll({ ...far, doorSpeedKmh: 60 }, 0.08);
assert(opened.action === 'door' && opened.state.eventTimer === DRIVER_PARAMS.doorHoldS, 'дверь держится до байка');
assert(doorRoll({ ...far, doorSpeedKmh: 60 }, 0.3).action === 'none', 'на ходу дверь открывают редко');
assert(doorRoll({ ...far, doorSpeedKmh: 5 }, 0.3).action === 'door', 'в пробке — чаще');
assert(
  doorRoll({ ...far, aheadM: 30, doorSpeedKmh: 5 }, 0.3).action === 'none',
  'перед носом байка дверь не открывают'
);
assert(doorRoll({ ...far, oncoming: true, doorSpeedKmh: 5 }, 0.3).action === 'none', 'встречная дверь не открывает');
assert(doorRoll(far, 0.08).action === 'none', 'без двери открывать нечего');

log('driver ok');
