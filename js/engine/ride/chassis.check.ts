import { assert } from '../check.ts';
import { type SteerBody, type SteerSpec, stepSteer } from './bike.ts';
import {
  FOUR_WHEEL_PROFILE,
  FOUR_WHEEL_SPORT_PROFILE,
  TWO_WHEEL_COMMUTER_PROFILE,
  TWO_WHEEL_CRUISER_PROFILE,
  TWO_WHEEL_PROFILE,
  WALKER_PROFILE,
  ackermannAngles,
  resolveVehicleProfile,
  vehicleKindOf,
} from './chassis.ts';
import { SHIFT_COOLDOWN, engineBrakeDecel, gearTorqueMultiplier } from './gearbox.ts';
import { blankStuntState, stepStunt } from './stunts.ts';
import { initialSuspensionState, stepSuspension } from './suspension.ts';
import { WALKER_ID } from './walker.ts';

const DT = 1 / 60;

/* ---------- 1. Классификация и выбор профиля ---------- */
assert(vehicleKindOf({ id: 'boxer100es' }) === 'two_wheel', 'мотоцикл — two_wheel');
assert(vehicleKindOf({ id: 'avenger220', variant: 'avenger' }) === 'two_wheel', 'круизёр — two_wheel');
assert(vehicleKindOf({ id: 'qute', vType: 'qute' }) === 'four_wheel', 'Qute — four_wheel');
assert(vehicleKindOf({ id: 'qute_yura', vType: 'yura' }) === 'four_wheel', 'Qute Юры — four_wheel');
assert(vehicleKindOf({ id: WALKER_ID }) === 'walker', 'пеший — walker');

assert(
  resolveVehicleProfile({ id: 'boxer100es', variant: 'boxer' }) === TWO_WHEEL_COMMUTER_PROFILE,
  'Boxer берёт TWO_WHEEL_COMMUTER_PROFILE'
);
assert(
  resolveVehicleProfile({ id: 'avenger220', variant: 'avenger' }) === TWO_WHEEL_CRUISER_PROFILE,
  'Avenger берёт TWO_WHEEL_CRUISER_PROFILE'
);
assert(
  resolveVehicleProfile({ id: 'ns200', variant: 'pulsar' }) === TWO_WHEEL_PROFILE,
  'Pulsar/Dominar берёт TWO_WHEEL_PROFILE'
);
assert(resolveVehicleProfile({ id: 'qute', vType: 'qute' }) === FOUR_WHEEL_PROFILE, 'Qute берёт FOUR_WHEEL_PROFILE');
assert(
  resolveVehicleProfile({ id: 'qute_yura', vType: 'yura' }) === FOUR_WHEEL_SPORT_PROFILE,
  'Qute Юры берёт FOUR_WHEEL_SPORT_PROFILE'
);
assert(resolveVehicleProfile({ id: WALKER_ID }) === WALKER_PROFILE, 'пеший берёт WALKER_PROFILE');

/* ---------- 2. Противоположный знак крена: 2 колеса внутрь, 4 колеса наружу ---------- */
{
  const runSteer = (spec: SteerSpec, frames = 40): SteerBody => {
    let body: SteerBody = {
      laneOffset: 0,
      lateralVelocity: 0,
      steerVisual: 0,
      slipDriftVel: 0,
      wobbleTimer: 0,
      leanAngle: 0,
    };
    for (let i = 0; i < frames; i++) body = stepSteer(body, DT, i * 16, spec);
    return body;
  };

  const base: Omit<SteerSpec, 'profile'> = {
    left: false,
    right: true,
    brake: false,
    speed: 120,
    airborne: false,
    curvature: 0.008,
    wideTires: false,
    upgradedBrakes: false,
    roadEdge: 20,
    roadEdgeMin: -20,
    roadEdgeMax: 20,
  };

  const bikeOut = runSteer({ ...base, profile: TWO_WHEEL_PROFILE });
  const carOut = runSteer({ ...base, profile: FOUR_WHEEL_PROFILE });

  assert((bikeOut.leanAngle ?? 0) > 0.15, `2 колеса закладываются внутрь поворота (${bikeOut.leanAngle?.toFixed(3)})`);
  assert((carOut.leanAngle ?? 0) < -0.02, `4 колеса кренятся наружу поворота (${carOut.leanAngle?.toFixed(3)})`);
  assert(
    Math.abs(carOut.leanAngle ?? 0) <= FOUR_WHEEL_PROFILE.maxRollRad + 1e-6,
    'крен автомобиля ограничен maxRollRad'
  );
  assert(
    Math.abs(carOut.leanAngle ?? 0) < Math.abs(bikeOut.leanAngle ?? 0) * 0.4,
    'крен авто существенно меньше заклада мотоцикла'
  );
}

/* ---------- 3. Автомобиль устойчивее к боковому ветру ---------- */
{
  const runWind = (profile: typeof TWO_WHEEL_PROFILE | typeof FOUR_WHEEL_PROFILE) => {
    let body: SteerBody = { laneOffset: 0, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 };
    for (let i = 0; i < 60; i++) {
      body = stepSteer(body, DT, i * 16, {
        left: false,
        right: false,
        brake: false,
        speed: 120,
        airborne: false,
        curvature: 0,
        profile,
        wideTires: false,
        upgradedBrakes: false,
        crosswindMs: 18,
        roadEdge: 20,
        roadEdgeMin: -20,
        roadEdgeMax: 20,
      });
    }
    return body.laneOffset;
  };
  const bikeDrift = Math.abs(runWind(TWO_WHEEL_PROFILE));
  const carDrift = Math.abs(runWind(FOUR_WHEEL_PROFILE));
  assert(
    carDrift < bikeDrift * 0.75,
    `4 колеса устойчивее к боковому ветру (${carDrift.toFixed(2)} vs ${bikeDrift.toFixed(2)})`
  );
}

/* ---------- 4. Подвеска: автомобильный клевок при торможении меньше мотоциклетного ---------- */
{
  let sBike = initialSuspensionState();
  let sCar = initialSuspensionState();
  for (let i = 0; i < 30; i++) {
    sBike = stepSuspension(sBike, DT, { accelDelta: -60, speed: 90, airborne: false, profile: TWO_WHEEL_PROFILE });
    sCar = stepSuspension(sCar, DT, { accelDelta: -60, speed: 90, airborne: false, profile: FOUR_WHEEL_PROFILE });
  }
  assert(
    Math.abs(sCar.pitch) < Math.abs(sBike.pitch) * 0.5,
    `клевок 4 колёс меньше вилки байка (${sCar.pitch.toFixed(4)} vs ${sBike.pitch.toFixed(4)})`
  );
}

/* ---------- 5. Трюки управляются профилем шасси ---------- */
const alwaysTrigger = () => 0;

const stuntStoppieSport = stepStunt(blankStuntState(), {
  dt: DT,
  speed: 120,
  gas: false,
  brake: true,
  airborne: false,
  bike: { id: 'ns200', maxSpeed: 180, vType: 'bike', variant: 'pulsar' },
  profile: TWO_WHEEL_PROFILE,
  rand: alwaysTrigger,
});
assert(stuntStoppieSport.mode === 'stoppie', 'спорт-байк может встать в стоппи');

const stuntStoppieCruiser = stepStunt(blankStuntState(), {
  dt: DT,
  speed: 120,
  gas: false,
  brake: true,
  airborne: false,
  bike: { id: 'avenger220', maxSpeed: 165, vType: 'bike', variant: 'avenger' },
  profile: TWO_WHEEL_CRUISER_PROFILE,
  rand: alwaysTrigger,
});
assert(stuntStoppieCruiser.mode === 'none', 'круизёр с длинной базой не делает стоппи');

const stuntStartQute = stepStunt(blankStuntState(), {
  dt: DT,
  speed: 0,
  gas: true,
  brake: false,
  airborne: false,
  bike: { id: 'qute', maxSpeed: 170, vType: 'qute' },
  profile: FOUR_WHEEL_PROFILE,
  rand: alwaysTrigger,
});
assert(stuntStartQute.mode === 'none', 'обычный Qute не делает ни вили, ни дрифт-старт');

const stuntStartYura = stepStunt(blankStuntState(), {
  dt: DT,
  speed: 0,
  gas: true,
  brake: false,
  airborne: false,
  bike: { id: 'qute_yura', maxSpeed: 210, vType: 'yura' },
  profile: FOUR_WHEEL_SPORT_PROFILE,
  rand: alwaysTrigger,
});
assert(stuntStartYura.mode === 'drift', 'Qute Юры стартует в управляемый дрифт');

const stuntStartSport = stepStunt(blankStuntState(), {
  dt: DT,
  speed: 0,
  gas: true,
  brake: false,
  airborne: false,
  bike: { id: 'dominar400', maxSpeed: 195, vType: 'bike', variant: 'dominar' },
  profile: TWO_WHEEL_PROFILE,
  rand: alwaysTrigger,
});
assert(stuntStartSport.mode === 'wheelie', 'мощный 2-колёсный байк встаёт в вили');

/* ---------- 6. Трансмиссия: торможение двигателем и провал при переключении ---------- */
const shiftState = { gear: 2, rpmFrac: 0.75, cooldown: SHIFT_COOLDOWN };
assert(
  gearTorqueMultiplier(shiftState, FOUR_WHEEL_SPORT_PROFILE) > gearTorqueMultiplier(shiftState, TWO_WHEEL_PROFILE),
  'спортивный 4w имеет меньший провал тяги при переключении'
);
assert(
  engineBrakeDecel(shiftState, 90, FOUR_WHEEL_PROFILE) < engineBrakeDecel(shiftState, 90, TWO_WHEEL_PROFILE),
  'автомобиль мягче тормозит двигателем, чем мотоцикл'
);
assert(engineBrakeDecel(shiftState, 90, WALKER_PROFILE) === 0, 'пеший режим не имеет торможения двигателем');

/* ---------- 7. Явный handlingProfile из каталога имеет приоритет ---------- */
assert(
  resolveVehicleProfile({ id: 'custom_id', handlingProfile: TWO_WHEEL_CRUISER_PROFILE }) === TWO_WHEEL_CRUISER_PROFILE,
  'явный handlingProfile перекрывает эвристику по id'
);
assert(
  vehicleKindOf({ id: 'custom_car', handlingProfile: FOUR_WHEEL_SPORT_PROFILE }) === 'four_wheel',
  'vehicleKindOf читает kind из handlingProfile'
);
assert(
  FOUR_WHEEL_PROFILE.baseBrakeDecel < TWO_WHEEL_PROFILE.baseBrakeDecel,
  'базовое замедление Qute мягче мотоциклетного'
);

/* ---------- 8. Рулевая трапеция Аккермана для 4-колёсной передней оси ---------- */
const ackStraight = ackermannAngles(0, 1.92, 1.4);
assert(ackStraight.left === 0 && ackStraight.right === 0, 'при прямом руле оба колеса в 0');

const ackRight = ackermannAngles(-0.32, 1.92, 1.4);
assert(
  ackRight.right < ackRight.left && ackRight.left < 0,
  'при повороте направо правое (внутреннее) колесо повернуто сильнее левого'
);

const ackLeft = ackermannAngles(0.32, 1.92, 1.4);
assert(
  ackLeft.left > ackLeft.right && ackLeft.right > 0,
  'при повороте налево левое (внутреннее) колесо повернуто сильнее правого'
);
assert(Math.abs(ackLeft.left + ackRight.right) < 1e-6, 'геометрия Аккермана симметрична по сторонам');

/* ---------- 9. Обычный Qute: занос от маятниковой раскачки (Scandinavian flick) ---------- */
const quteBase: SteerSpec = {
  left: false,
  right: false,
  brake: false,
  speed: 95,
  airborne: false,
  curvature: 0,
  profile: FOUR_WHEEL_PROFILE,
  wideTires: false,
  upgradedBrakes: false,
  roadEdge: 25,
  roadEdgeMin: -25,
  roadEdgeMax: 25,
};

// Плавный поворот в одну сторону не даёт раскачки и не срывает обычный Qute.
const quteSmooth: SteerBody = { laneOffset: 0, lateralVelocity: 0, steerVisual: 0, slipDriftVel: 0, wobbleTimer: 0 };
let quteSmoothStep = stepSteer(quteSmooth, DT, 0, { ...quteBase, right: true });
for (let i = 1; i < 45; i++) {
  quteSmoothStep = stepSteer(quteSmoothStep, DT, i * 16, { ...quteBase, right: true });
}
assert(quteSmoothStep.swayEnergy === 0, 'плавный поворот не копит энергию раскачки');
assert(!quteSmoothStep.sliding, 'обычный Qute стабилен в обычном повороте');

// Быстрая раскачка влево → вправо → влево срывает корму обычного Qute в управляемый занос.
let quteFlick = stepSteer(quteSmooth, DT, 0, { ...quteBase, left: true });
let peakSway = 0;
let peakSlip = 0;
let flickSlid = false;
for (let i = 1; i < 90; i++) {
  const phase = Math.floor(i / 22) % 2;
  quteFlick = stepSteer(quteFlick, DT, i * 16, { ...quteBase, left: phase === 0, right: phase === 1 });
  peakSway = Math.max(peakSway, quteFlick.swayEnergy);
  peakSlip = Math.max(peakSlip, Math.abs(quteFlick.rearSlipAngle));
  if (quteFlick.sliding) flickSlid = true;
}
assert(peakSway > 0.4, `раскачка копит энергию маятника (peakSway=${peakSway.toFixed(2)})`);
assert(flickSlid && peakSlip > 0.08, `обычный Qute срывается в занос от раскачки (peakSlip=${peakSlip.toFixed(3)})`);

// После прекращения раскачки (ровный руль) занос и раскачка гаснут.
let quteRecovered = quteFlick;
for (let i = 0; i < 75; i++) {
  quteRecovered = stepSteer(quteRecovered, DT, (90 + i) * 16, quteBase);
}
assert(quteRecovered.swayEnergy < 0.15 && !quteRecovered.sliding, 'после выравнивания раскачка и занос гаснут');

// На малой скорости (25 км/ч) раскачка не срывает машину.
let quteSlow = stepSteer(quteSmooth, DT, 0, { ...quteBase, speed: 25, left: true });
for (let i = 1; i < 60; i++) {
  const phase = Math.floor(i / 20) % 2;
  quteSlow = stepSteer(quteSlow, DT, i * 16, { ...quteBase, speed: 25, left: phase === 0, right: phase === 1 });
}
assert(quteSlow.swayEnergy === 0 && !quteSlow.sliding, 'на малой скорости раскачка не вызывает занос');
