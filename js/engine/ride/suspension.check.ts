import { assert } from '../check.ts';
import { STATIC_SAG, impulseLanding, initialSuspensionState, stepSuspension } from './suspension.ts';
import { TWO_WHEEL_PROFILE } from './chassis.ts';

// 1. Статика: в покое подвеска остаётся на статическом прогибе без дрейфа.
let s = initialSuspensionState();
for (let i = 0; i < 60; i++) {
  s = stepSuspension(s, 1 / 60, { accelDelta: 0, speed: 0, airborne: false, profile: TWO_WHEEL_PROFILE });
}
assert(Math.abs(s.heave) < 0.002, 'в покое heave близок к нулю');
assert(Math.abs(s.pitch) < 0.002, 'в покое pitch близок к нулю');
assert(Math.abs(s.frontComp - STATIC_SAG) < 0.02, 'статическая просадка вилки');

// 2. Торможение: байк клюёт носом (pitch < 0), передняя вилка сжимается сильнее задней.
s = initialSuspensionState();
for (let i = 0; i < 30; i++) {
  s = stepSuspension(s, 1 / 60, { accelDelta: -60, speed: 90, airborne: false, profile: TWO_WHEEL_PROFILE });
}
assert(s.pitch < -0.04, `клевок при торможении: ${s.pitch}`);
assert(s.frontComp > s.rearComp + 0.15, 'передняя вилка сжата сильнее при торможении');

// 3. Разгон: хвост приседает (pitch > 0), задний амортизатор сжимается сильнее передней вилки.
s = initialSuspensionState();
for (let i = 0; i < 30; i++) {
  s = stepSuspension(s, 1 / 60, { accelDelta: 45, speed: 60, airborne: false, profile: TWO_WHEEL_PROFILE });
}
assert(s.pitch > 0.03, `приседание при разгоне: ${s.pitch}`);
assert(s.rearComp > s.frontComp + 0.1, 'задний амортизатор сжат сильнее при разгоне');

// 4. Приземление с трамплина: импульс сжимает подвеску, затем пружина возвращается к норме.
s = impulseLanding(initialSuspensionState(), -8, true);
assert(s.heaveVel < -0.5, 'удар посадки задаёт скорость сжатия вниз');
let minHeave = 0;
for (let i = 0; i < 120; i++) {
  s = stepSuspension(s, 1 / 60, { accelDelta: 0, speed: 100, airborne: false, profile: TWO_WHEEL_PROFILE });
  minHeave = Math.min(minHeave, s.heave);
}
assert(minHeave < -0.04, `просадка при приземлении: ${minHeave}`);
assert(Math.abs(s.heave) < 0.02, `подвеска успокоилась после посадки: ${s.heave}`);

// 5. В воздухе вилка и амортизатор разжимаются к нулю.
s = stepSuspension(s, 0.05, { accelDelta: 0, speed: 120, airborne: true, profile: TWO_WHEEL_PROFILE });
for (let i = 0; i < 20; i++) {
  s = stepSuspension(s, 1 / 60, { accelDelta: 0, speed: 120, airborne: true, profile: TWO_WHEEL_PROFILE });
}
assert(s.frontComp < 0.05 && s.rearComp < 0.05, 'в полёте подвеска разжата');

// 6. Реальный профиль стыков под передним/задним колесом и поджатие в повороте (latAccel).
s = initialSuspensionState();
for (let i = 0; i < 30; i++) {
  s = stepSuspension(s, 1 / 60, {
    accelDelta: 0,
    speed: 110,
    airborne: false,
    profile: TWO_WHEEL_PROFILE,
    frontBumpM: 0.03,
    rearBumpM: 0,
    latAccel: 0,
  });
}
assert(s.pitch > 0.01, `наезд передним колесом на стык поднимает нос (pitch=${s.pitch.toFixed(4)})`);

s = initialSuspensionState();
for (let i = 0; i < 40; i++) {
  s = stepSuspension(s, 1 / 60, {
    accelDelta: 0,
    speed: 120,
    airborne: false,
    profile: TWO_WHEEL_PROFILE,
    frontBumpM: 0,
    rearBumpM: 0,
    latAccel: 10,
  });
}
assert(s.heave < -0.01, `центробежная нагрузка в повороте поджимает подвеску (heave=${s.heave.toFixed(4)})`);
