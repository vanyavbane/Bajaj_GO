import { assert } from '../check.ts';
import {
  BIKE_PRESETS,
  applyLandingImpulse,
  clampFrictionCircle,
  createDynamicsState,
  stepDynamics,
} from './dynamics.ts';


const pulsar = BIKE_PRESETS.pulsar;

// 1. Независимость от FPS: 30 Гц, 60 Гц и 120 Гц дают идентичную траекторию за 3 с.
function runSim(hz: number) {
  let st = createDynamicsState(pulsar);
  const dt = 1 / hz;
  for (let i = 0; i < hz * 3; i++) {
    st = stepDynamics(st, { throttle: 1, brake: 0, steer: i > hz ? 0.5 : 0, curvature: 0, wet: 0, draft: 0 }, pulsar, dt);
  }
  return st;
}
const s30 = runSim(30);
const s60 = runSim(60);
const s120 = runSim(120);
assert(Math.abs(s30.vx - s120.vx) < 0.05, `FPS-независимость скорости: 30Hz=${s30.vx.toFixed(3)} vs 120Hz=${s120.vx.toFixed(3)}`);
assert(Math.abs(s60.s - s120.s) < 0.05, `FPS-независимость пути: 60Hz=${s60.s.toFixed(3)} vs 120Hz=${s120.s.toFixed(3)}`);
assert(Math.abs(s30.lat - s120.lat) < 0.05, `FPS-независимость бокового смещения: 30Hz=${s30.lat.toFixed(3)} vs 120Hz=${s120.lat.toFixed(3)}`);
assert(s120.telemetry.speedKmh > 60 && s120.gear >= 2, `разгон и переключение передач работают: ${s120.telemetry.speedKmh.toFixed(1)} км/ч, передача ${s120.gear}`);

// 2. Перенос веса при торможении и сохранение суммарной нагрузки N_f + N_r = m*g.
let brk = createDynamicsState(pulsar);
brk.vx = 100 / 3.6;
brk.gear = 4;
const totalWeight = pulsar.massKg * 9.81;
for (let i = 0; i < 30; i++) {
  brk = stepDynamics(brk, { throttle: 0, brake: 1, steer: 0, curvature: 0, wet: 0, draft: 0 }, pulsar, 1 / 60);
}
const sumLoad = brk.telemetry.frontLoadN + brk.telemetry.rearLoadN;
assert(Math.abs(sumLoad - totalWeight) < 1, `сумма нагрузок равна весу: ${sumLoad.toFixed(1)} vs ${totalWeight.toFixed(1)}`);
assert(brk.telemetry.frontLoadN > brk.telemetry.rearLoadN * 1.4, `при торможении вес уходит на переднее колесо: F=${brk.telemetry.frontLoadN.toFixed(0)} R=${brk.telemetry.rearLoadN.toFixed(0)}`);
assert(brk.telemetry.frontTravelMm > brk.telemetry.rearTravelMm + 15, `передняя вилка сжимается сильнее: F=${brk.telemetry.frontTravelMm.toFixed(1)} R=${brk.telemetry.rearTravelMm.toFixed(1)}`);

// 3. Круг сцепления никогда не превышается.
const clipped = clampFrictionCircle(3000, 3000, 2000);
assert(Math.hypot(clipped.fx, clipped.fy) <= 2000.001, 'суммарная сила шин в пределах круга сцепления');
assert(clipped.utilization === 1, 'utilization = 1 при насыщении');

// 4. Тормозной путь на мокром асфальте заметно длиннее, чем на сухом.
function brakeDist(wet: number) {
  let st = createDynamicsState(pulsar);
  st.vx = 100 / 3.6;
  st.gear = 4;
  for (let i = 0; i < 600 && st.vx > 0.2; i++) {
    st = stepDynamics(st, { throttle: 0, brake: 1, steer: 0, curvature: 0, wet, draft: 0 }, pulsar, 1 / 60);
  }
  return st.s;
}
const dryStop = brakeDist(0);
const wetStop = brakeDist(1);
assert(wetStop > dryStop * 1.3, `мокрый тормозной путь длиннее сухого: dry=${dryStop.toFixed(1)} м, wet=${wetStop.toFixed(1)} м`);

// 5. Слипстрим снижает аэросопротивление и повышает скорость.
function topSpeed(draft: number) {
  let st = createDynamicsState(pulsar);
  st.vx = 140 / 3.6;
  st.gear = 6;
  for (let i = 0; i < 360; i++) {
    st = stepDynamics(st, { throttle: 1, brake: 0, steer: 0, curvature: 0, wet: 0, draft }, pulsar, 1 / 60);
  }
  return st.telemetry;
}
const noDraft = topSpeed(0);
const inDraft = topSpeed(1);
assert(inDraft.speedKmh > noDraft.speedKmh + 5, `слипстрим увеличивает скорость: ${inDraft.speedKmh.toFixed(1)} vs ${noDraft.speedKmh.toFixed(1)}`);
assert(inDraft.dragForceN < noDraft.dragForceN, 'в мешке аэросопротивление ниже');

// 6. Посадка с трамплина: удар сжимает подвеску и гасится без расхождения.
let land = createDynamicsState(pulsar);
const staticFront = land.frontTravel;
land = applyLandingImpulse(land, -7, pulsar);
let peakFront = staticFront;
for (let i = 0; i < 180; i++) {
  land = stepDynamics(land, { throttle: 0.3, brake: 0, steer: 0, curvature: 0, wet: 0, draft: 0 }, pulsar, 1 / 60);
  peakFront = Math.max(peakFront, land.frontTravel);
}
assert(peakFront > staticFront + 0.02, `вилка сжалась при посадке: peak=${(peakFront * 1000).toFixed(1)} мм vs static=${(staticFront * 1000).toFixed(1)} мм`);
assert(Math.abs(land.frontTravel - staticFront) < 0.012, 'подвеска стабилизировалась после посадки');

// 7. Уклон дороги (подъём замедляет, спуск ускоряет) и боковой ветер сносят байк.
let uphill = createDynamicsState(pulsar);
uphill.vx = 25;
uphill.gear = 4;
let downhill = createDynamicsState(pulsar);
downhill.vx = 25;
downhill.gear = 4;
for (let i = 0; i < 120; i++) {
  uphill = stepDynamics(uphill, { throttle: 0.5, brake: 0, steer: 0, curvature: 0, wet: 0, draft: 0, grade: 0.12 }, pulsar, 1 / 60);
  downhill = stepDynamics(downhill, { throttle: 0.5, brake: 0, steer: 0, curvature: 0, wet: 0, draft: 0, grade: -0.12 }, pulsar, 1 / 60);
}
assert(downhill.vx > uphill.vx + 3, `спуск быстрее подъёма: down=${downhill.vx.toFixed(1)} vs up=${uphill.vx.toFixed(1)}`);

let windBike = createDynamicsState(pulsar);
windBike.vx = 28;
windBike.gear = 4;
for (let i = 0; i < 90; i++) {
  windBike = stepDynamics(windBike, { throttle: 0.5, brake: 0, steer: 0, curvature: 0, wet: 0, draft: 0, crosswindMs: 12 }, pulsar, 1 / 60);
}
assert(windBike.lat > 0.15, `сильный боковой ветер смещает байк вправо: lat=${windBike.lat.toFixed(2)}`);

// 8. Защита от NaN/Infinity.
const extreme = stepDynamics(createDynamicsState(pulsar), { throttle: 99, brake: -5, steer: 50, curvature: 0, wet: 2, draft: -1 }, pulsar, Number.NaN);
assert(Number.isFinite(extreme.vx) && Number.isFinite(extreme.lean) && Number.isFinite(extreme.frontTravel), 'нет NaN при битых входах');
