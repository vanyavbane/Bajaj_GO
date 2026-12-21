import { assert } from '../check.ts';
/**
 * Физика байка и правила очков: то, что игрок чувствует руками.
 * Проверяются договорённости, а не формулы: руль не выводит за кромку,
 * газ не разгоняет выше максимума, высокий прыжок не бьёт машину,
 * встречка удваивает очки, мягкая посадка выгоднее жёсткой.
 */
import { classifyCarContact } from '../traffic/contact.ts';
import { stepSpeed, stepSteer, velocityYaw, worldMeters } from './bike.ts';
import { TWO_WHEEL_PROFILE } from './chassis.ts';
import type { CarContact } from '../traffic/contact.ts';
import type { SteerBody, SteerSpec } from './bike.ts';
import { creditRun, latePenalty, shortfall } from '../economy/money.ts';
import { distancePoints, hardLandingSpeed, jumpBonus, oncomingMultiplier, scrapeSpeed } from './rules.ts';

const log = (globalThis as { console?: { log: (message: string) => void } }).console?.log;
const DT = 1 / 60;

/* ---------- Руль: кромки асфальта держат байк ---------- */
{
  const base: SteerSpec = {
    left: false,
    right: true,
    brake: false,
    speed: 120,
    airborne: false,
    curvature: 0,
    profile: TWO_WHEEL_PROFILE,
    wideTires: false,
    upgradedBrakes: false,
    roadEdge: 8,
  };
  for (const spec of [
    { ...base, roadEdgeMin: -6.1, roadEdgeMax: 9.4 },
    { ...base, right: false, left: true, roadEdgeMin: -6.1, roadEdgeMax: 9.4 },
    { ...base, speed: 30, roadEdgeMin: -1.5, roadEdgeMax: 1.5 },
    { ...base, curvature: 0.02, speed: 200, roadEdgeMin: -5, roadEdgeMax: 5 },
  ]) {
    let body: SteerBody = { laneOffset: 0, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 };
    let scraped = false;
    for (let i = 0; i < 600; i++) {
      const out = stepSteer(body, DT, i * 16, spec);
      scraped ||= out.scraped;
      body = out;
      assert(
        body.laneOffset >= spec.roadEdgeMin! - 1e-9 && body.laneOffset <= spec.roadEdgeMax! + 1e-9,
        `руль вывел за кромку: ${body.laneOffset.toFixed(2)} вне ${spec.roadEdgeMin}..${spec.roadEdgeMax}`
      );
      assert(Number.isFinite(body.laneOffset) && Number.isFinite(body.lateralVelocity), 'руль дал NaN');
    }
    assert(scraped, 'упёршись в кромку, байк её задевает (scraped)');
  }

  // Без руля на прямой байк не уплывает.
  let body: SteerBody = { laneOffset: 2, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 };
  for (let i = 0; i < 300; i++)
    body = stepSteer(body, DT, i * 16, { ...base, right: false, roadEdgeMin: -8, roadEdgeMax: 8 });
  assert(
    Math.abs(body.laneOffset - 2) < 0.05,
    `без руля на прямой байк стоит в полосе (${body.laneOffset.toFixed(3)})`
  );

  // Аналоговый наклон −1…1 сильнее 1 не рулит.
  const hard = stepSteer(
    { laneOffset: 0, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 },
    DT,
    0,
    { ...base, steer: 5, roadEdgeMin: -8, roadEdgeMax: 8 }
  );
  const full = stepSteer(
    { laneOffset: 0, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 },
    DT,
    0,
    { ...base, steer: 1, roadEdgeMin: -8, roadEdgeMax: 8 }
  );
  assert(Math.abs(hard.laneOffset - full.laneOffset) < 1e-12, 'наклон обрезается до ±1');
}

/* ---------- Руль на высокой скорости: резче, но без рывка ---------- */
{
  const baseHigh: SteerSpec = {
    left: false,
    right: true,
    steer: 1,
    brake: false,
    speed: 160,
    airborne: false,
    curvature: 0.012,
    profile: TWO_WHEEL_PROFILE,
    wideTires: false,
    upgradedBrakes: false,
    roadEdge: 20,
    roadEdgeMin: -20,
    roadEdgeMax: 20,
  };
  const run = (spec: SteerSpec): SteerBody => {
    let b: SteerBody = { laneOffset: 0, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 };
    for (let i = 0; i < 60; i++) b = stepSteer(b, DT, i * 16, spec);
    return b;
  };

  // Шпилька на 160: полный руль уверенно вводит в поворот, полруля держит дугу.
  const full = run(baseHigh);
  assert(full.laneOffset > 2, `на 160 км/ч полный руль входит в дугу (${full.laneOffset.toFixed(2)} м)`);
  const half = run({ ...baseHigh, steer: 0.5 });
  assert(half.laneOffset > -1, `на 160 км/ч полруля удерживает дугу (${half.laneOffset.toFixed(2)} м)`);
  // Без руля байк по-прежнему выносит наружу — руль обязателен.
  const none = run({ ...baseHigh, steer: 0 });
  assert(none.laneOffset < -1, `без руля на 160 км/ч байк выносит наружу (${none.laneOffset.toFixed(2)} м)`);
  // И на 200 руль остаётся рабочим, а не «ватным».
  const fast = run({ ...baseHigh, speed: 200 });
  assert(fast.laneOffset > 2, `на 200 км/ч руль закладывает дугу (${fast.laneOffset.toFixed(2)} м)`);

  // Формулы непрерывны: на границах режимов нет скачка отклика.
  const step = (speed: number): SteerBody =>
    stepSteer({ laneOffset: 0, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 }, DT, 0, {
      ...baseHigh,
      speed,
      curvature: 0.01,
      steer: 0.6,
    });
  for (const edge of [40, 90, 180]) {
    const lo = step(edge - 0.01);
    const hi = step(edge + 0.01);
    assert(
      Math.abs(lo.lateralVelocity - hi.lateralVelocity) < 0.01,
      `руль не прыгает на ${edge} км/ч (${lo.lateralVelocity.toFixed(3)} / ${hi.lateralVelocity.toFixed(3)})`
    );
    assert(Math.abs(lo.steerVisual - hi.steerVisual) < 0.001, `визуальный руль не прыгает на ${edge} км/ч`);
  }
}

/* ---------- Скорость: газ, тормоз, накат ---------- */
{
  const spec = { gas: true, brake: false, maxSpeed: 140, accel: 40, brakeDecel: 90, profile: TWO_WHEEL_PROFILE };
  let v = 0;
  for (let i = 0; i < 60 * 30; i++) v = stepSpeed(v, DT, spec).speed;
  assert(v <= 140 + 1e-9 && v > 130, `газ разгоняет до максимума и не выше (${v.toFixed(1)})`);
  // Тюнинг сняли, максимум упал: скорость сходит вниз, а не держится.
  const after = stepSpeed(160, 0.5, spec).speed;
  assert(after < 160 && after >= 140, 'выше максимума скорость сбрасывается к нему');
  let brake = 140;
  for (let i = 0; i < 60 * 3; i++) brake = stepSpeed(brake, DT, { ...spec, gas: false, brake: true }).speed;
  assert(brake === 0, 'тормоз останавливает и не уводит в минус');
  const coast = stepSpeed(100, 1, { ...spec, gas: false }).speed;
  assert(coast < 100 && coast > 60, 'без газа накат, а не мгновенная остановка');
  assert(scrapeSpeed(100, 1) < 100 && scrapeSpeed(1, 10) === 0, 'отбойник гасит скорость, но не ниже нуля');
  assert(Math.abs(worldMeters(36, 1) - 10 * 1.45) < 1e-9, '36 км/ч за секунду — 10 м мира × масштаб');
  // Курс по вектору скорости: движение строго вперёд = 0, вправо = отрицательный yaw, влево = положительный.
  assert(Math.abs(velocityYaw(0, -10, 0, -1, 1, 0)) < 1e-9, 'прямо вдоль −Z: yaw = 0');
  assert(
    Math.abs(velocityYaw(2, -10, 0, -1, 1, 0) + Math.atan2(2, 10)) < 1e-6,
    'смещение вправо: нос поворачивает вправо'
  );
  assert(
    Math.abs(velocityYaw(-2, -10, 0, -1, 1, 0) - Math.atan2(2, 10)) < 1e-6,
    'смещение влево: нос поворачивает влево'
  );
  assert(velocityYaw(0, 0, 0, -1, 1, 0) === 0, 'на месте yaw = 0');

  // Физика круга сцепления, ветра и реального угла заклада в повороте.
  const neutral: SteerBody = {
    laneOffset: 0,
    lateralVelocity: 0,
    steerVisual: 0,
    slipDriftVel: 0,
    wobbleTimer: 0,
    leanAngle: 0,
  };
  const curveSpec: SteerSpec = {
    left: false,
    right: false,
    brake: false,
    speed: 120,
    airborne: false,
    curvature: 0.008,
    profile: TWO_WHEEL_PROFILE,
    wideTires: false,
    upgradedBrakes: false,
    roadEdge: 20,
  };
  let coasting = neutral;
  let braking = neutral;
  for (let i = 0; i < 40; i++) {
    coasting = stepSteer(coasting, DT, i * 16, { ...curveSpec, longAccel: 0 });
    braking = stepSteer(braking, DT, i * 16, { ...curveSpec, brake: true, longAccel: -75 });
  }
  assert(
    Math.abs(braking.slipDriftVel) > Math.abs(coasting.slipDriftVel),
    'круг сцепления: резкое торможение в дуге усиливает снос'
  );
  assert(
    (coasting.leanAngle ?? 0) > 0.25,
    `в правом повороте на 120 км/ч байк физически закладывается внутрь (${(coasting.leanAngle ?? 0).toFixed(2)} рад)`
  );

  let windy = neutral;
  for (let i = 0; i < 60; i++) {
    windy = stepSteer(windy, DT, i * 16, { ...curveSpec, curvature: 0, crosswindMs: 10.5 });
  }
  assert(windy.laneOffset > 0.08, `боковой ветер на мосту смещает байк вправо (${windy.laneOffset.toFixed(3)} м)`);

  // Подскальзывание: резкое торможение в дуге на мокром асфальте срывает заднее колесо,
  // а отпускание тормоза + контрруление возвращает сцепление.
  let wetSlide = stepSteer(neutral, DT, 0, {
    ...curveSpec,
    right: true,
    brake: true,
    speed: 135,
    wet: 1,
    longAccel: -80,
    tireGrip: 0.9,
  });
  for (let i = 1; i < 35; i++) {
    wetSlide = stepSteer(wetSlide, DT, i * 16, {
      ...curveSpec,
      right: true,
      brake: true,
      speed: 135,
      wet: 1,
      longAccel: -80,
      tireGrip: 0.9,
    });
  }
  assert(
    wetSlide.tractionRatio > 1.0,
    `мокрый тормоз в дуге перегружает круг сцепления (${wetSlide.tractionRatio.toFixed(2)})`
  );
  assert(
    wetSlide.sliding && Math.abs(wetSlide.rearSlipAngle) > 0.1,
    `байк реально подскальзывается (rearSlip=${wetSlide.rearSlipAngle.toFixed(3)})`
  );
  assert(wetSlide.tireSlip > 0.25, `при срыве tireSlip > 0.25 (${wetSlide.tireSlip.toFixed(2)})`);

  // Стабилизация: отпустили тормоз, выровняли траекторию — срыв затухает.
  let recovered = wetSlide;
  for (let i = 0; i < 90; i++) {
    recovered = stepSteer(recovered, DT, (40 + i) * 16, {
      ...curveSpec,
      curvature: 0,
      left: false,
      right: false,
      brake: false,
      speed: 100,
      wet: 0,
      longAccel: 0,
    });
  }
  assert(
    !recovered.sliding && Math.abs(recovered.rearSlipAngle) < 0.03,
    `после стабилизации срыв гаснет (rearSlip=${recovered.rearSlipAngle.toFixed(3)})`
  );
}

/* ---------- Контакт с машиной ---------- */
{
  const hit: CarContact = {
    airborne: false,
    height: 0,
    roofHeight: 1.6,
    oncoming: false,
    alreadyJumped: false,
    dS: 0.5,
    dLat: 0.3,
    halfLength: 2.2,
    halfWidth: 0.9,
    playerHalfW: 0.4,
    speed: 100,
    cooldown: 0,
    nearMissAwarded: false,
  };
  assert(classifyCarContact(hit) === 'crash', 'вплотную на скорости — авария');
  assert(classifyCarContact({ ...hit, cooldown: 1 }) !== 'crash', 'после лекарств передышка: аварии нет');
  assert(classifyCarContact({ ...hit, speed: 10 }) == null, 'шагом в машину — не авария');
  assert(classifyCarContact({ ...hit, airborne: true, height: 1.2 }) === 'overfly', 'выше крыши — перелёт');
  assert(
    classifyCarContact({ ...hit, airborne: true, height: 1.2, oncoming: true }) == null,
    'встречную в полёте не засчитывают'
  );
  assert(
    classifyCarContact({ ...hit, airborne: true, height: 1.2, alreadyJumped: true }) == null,
    'одну машину дважды за прыжок не засчитывают'
  );
  assert(classifyCarContact({ ...hit, dLat: 1.9 }) === 'near', 'рядом на скорости — near miss');
  assert(classifyCarContact({ ...hit, dLat: 1.9, nearMissAwarded: true }) == null, 'near miss один раз на машину');
}

/* ---------- Очки и деньги ---------- */
{
  assert(
    Math.abs(oncomingMultiplier('against') - 1.3) < 1e-9 && oncomingMultiplier('with') === 1,
    'встречка даёт бонус x1.3'
  );
  const withP = distancePoints(120, 1, 'with', 0);
  assert(Math.abs(distancePoints(120, 1, 'against', 0) - withP * 1.3) < 1e-9, 'очки за дистанцию на встречке ×1.3');
  assert(
    distancePoints(120, 1, 'with', 3) > withP &&
      distancePoints(120, 1, 'with', 99) === distancePoints(120, 1, 'with', 5),
    'комбо растит очки до потолка ×5'
  );
  assert(jumpBonus(2, 30, true) > jumpBonus(2, 30, false), 'мягкая посадка выгоднее жёсткой');
  assert(jumpBonus(0, 10, true) === 0, 'короткий прыжок без машин — без бонуса');
  assert(jumpBonus(3, 12, false) === 3 * 25 * 2, 'три машины — двойной множитель');
  assert(hardLandingSpeed(100) < 100, 'жёсткая посадка режет скорость');
  assert(
    creditRun(1234.9, 200) === 293 && creditRun(100, 500) === 0,
    'в банк — заработанное (x0.4) за вычетом зачисленного, не в минус'
  );
  assert(
    latePenalty(50, 1000) === 50 && latePenalty(10000, 200) === 100,
    'штраф за опоздание: не больше банка и не меньше 100'
  );
  assert(shortfall(250, 300) === 0 && shortfall(250, 100.5) === 150, 'нехватка денег округляется вверх');
}

log?.('motion ok');
