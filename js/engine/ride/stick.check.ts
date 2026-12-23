/** Проверки широкой прямоугольной площадки джойстика: плавный газ 0…1, развязка осей и руль. */
import { assert, assertNear } from '../check.ts';
import { stepSpeed } from './bike.ts';
import { TWO_WHEEL_PROFILE } from './chassis.ts';
import {
  mapStickInput,
  STICK_COAST_FROM,
  STICK_COAST_Y,
  STICK_DEADZONE,
  STICK_ORIGIN_Y,
  STICK_RADIUS_X,
  STICK_RADIUS_Y,
  STICK_STEER_EXP,
  type StickDrive,
  type StickInput,
} from './stick.ts';

function expectDrive(out: StickInput, want: StickDrive, msg: string): void {
  assert(out.drive === want, `${msg} (получено: ${out.drive})`);
}

// Геометрия площадки: широкая по X, базовая линия чуть ниже середины, накат у нижнего края.
assert(STICK_RADIUS_X >= 90, 'площадка заметно расширена по горизонтали');
assert(STICK_ORIGIN_Y > 0.5 && STICK_ORIGIN_Y < 0.75, 'базовая линия площадки в нижней половине');
assert(STICK_COAST_FROM > 0 && STICK_COAST_FROM <= STICK_COAST_Y, 'порог наката лежит у нижнего края');

// Центр и плавный вертикальный ход газа от линии наката (0) до верхнего края (1).
{
  const center = mapStickInput(0, 0);
  assertNear(center.steer, 0, 'в центре руль на нуле');
  expectDrive(center, 'gas', 'касание по центру держит плавный газ');
  assert(center.throttle > 0 && center.throttle < 0.5, 'в центре газ плавный, не скачок в максимум');
  assertNear(center.knobX, 0, 'ручка в центре по X');
  assertNear(center.knobY, 0, 'ручка в центре по Y');

  const forward = mapStickInput(0, -STICK_RADIUS_Y);
  assertNear(forward.steer, 0, 'строго вверх — руль прямо');
  expectDrive(forward, 'gas', 'вверх — газ');
  assertNear(forward.throttle, 1, 'у верхнего края газ ровно 1');
  assertNear(forward.knobY, -STICK_RADIUS_Y, 'вверх до упора ручка на верхнем краю');

  const midUp = mapStickInput(0, -STICK_RADIUS_Y * 0.5);
  assert(
    midUp.throttle > center.throttle && midUp.throttle < 1,
    'между центром и верхом газ плавно растёт без ступенек'
  );

  // Строгая монотонность газа от линии наката вверх до потолка.
  let prevThrottle = 0;
  for (let dy = STICK_COAST_FROM; dy >= -STICK_RADIUS_Y; dy -= 2) {
    const out = mapStickInput(0, dy);
    assert(out.throttle >= prevThrottle, `газ не падает при движении вверх (dy=${dy})`);
    if (dy < STICK_COAST_FROM) {
      assert(out.throttle > prevThrottle, `газ строго растёт выше линии наката (dy=${dy})`);
    }
    prevThrottle = out.throttle;
  }
  assertNear(prevThrottle, 1, 'на верхнем краю газ достигает 1');
}

// Зона наката у нижнего края: тормоза на стике нет при любом отводе вниз.
{
  const justAboveCoast = mapStickInput(0, STICK_COAST_FROM - 0.5);
  expectDrive(justAboveCoast, 'gas', 'чуть выше линии наката газ ещё ненулевой');
  assert(justAboveCoast.throttle > 0 && justAboveCoast.throttle < 0.05, 'возле линии наката газ плавно сходит к нулю');

  const coastLine = mapStickInput(0, STICK_COAST_FROM);
  expectDrive(coastLine, 'coast', 'на линии наката газ сброшен');
  assertNear(coastLine.throttle, 0, 'на линии наката throttle = 0');

  const farDown = mapStickInput(0, 120);
  expectDrive(farDown, 'coast', 'даже сильный увод вниз даёт только накат, без тормоза');
  assertNear(farDown.throttle, 0, 'при сильном уводе вниз throttle = 0');
  assertNear(farDown.knobY, STICK_COAST_Y, 'ручка упирается в нижний край площадки');
}

// Полная развязка осей: верхние углы прямоугольника не режут ни руль, ни газ.
for (const dir of [-1, 1]) {
  const horiz = mapStickInput(dir * STICK_RADIUS_X, 0);
  assertNear(horiz.steer, dir, `горизонтальный упор (${dir}) даёт полный руль`);
  expectDrive(horiz, 'gas', `горизонтальный упор (${dir}) держит газ`);
  assertNear(horiz.throttle, mapStickInput(0, 0).throttle, `поворот (${dir}) не меняет газ на dy=0`);

  const topCorner = mapStickInput(dir * STICK_RADIUS_X, -STICK_RADIUS_Y);
  assertNear(topCorner.steer, dir, `верхний угол (${dir}) даёт полный руль`);
  assertNear(topCorner.throttle, 1, `верхний угол (${dir}) даёт полный газ без среза аркой`);
  assertNear(topCorner.knobX, dir * STICK_RADIUS_X, `в верхнем углу (${dir}) ручка доходит до края по X`);
  assertNear(topCorner.knobY, -STICK_RADIUS_Y, `в верхнем углу (${dir}) ручка доходит до верхнего края по Y`);
  expectDrive(topCorner, 'gas', `верхний угол (${dir}) держит газ`);

  const farDiagGas = mapStickInput(dir * 200, -140);
  assertNear(farDiagGas.steer, dir, `дальний увод вверх-вбок (${dir}) даёт полный руль`);
  assertNear(farDiagGas.throttle, 1, `дальний увод вверх-вбок (${dir}) даёт полный газ`);
  assertNear(farDiagGas.knobX, dir * STICK_RADIUS_X, `дальний увод (${dir}) зажат в прямоугольнике по X`);
  assertNear(farDiagGas.knobY, -STICK_RADIUS_Y, `дальний увод (${dir}) зажат в прямоугольнике по Y`);

  const diagCoast = mapStickInput(dir * STICK_RADIUS_X, STICK_COAST_Y);
  assertNear(diagCoast.steer, dir, `накат с полным поворотом (${dir}) не режет руль`);
  assertNear(diagCoast.throttle, 0, `накат с полным поворотом (${dir}) держит throttle = 0`);
  expectDrive(diagCoast, 'coast', `накат сохраняется при полном повороте (${dir})`);

  const farDownSide = mapStickInput(dir * 160, 90);
  assertNear(farDownSide.steer, dir, `дальний увод вниз-вбок (${dir}) даёт полный руль`);
  assertNear(farDownSide.throttle, 0, `дальний увод вниз-вбок (${dir}) держит throttle = 0`);
  expectDrive(farDownSide, 'coast', `дальний увод вниз-вбок (${dir}) даёт только накат`);
}

// Мёртвая зона без скачка, плавная прогрессивная кривая и симметрия руля.
{
  const inDeadzone = mapStickInput(STICK_RADIUS_X * STICK_DEADZONE, 0);
  assertNear(inDeadzone.steer, 0, 'на границе мёртвой зоны руль ровно 0');

  const justOutside = mapStickInput(STICK_RADIUS_X * (STICK_DEADZONE + 0.01), 0);
  assert(justOutside.steer > 0 && justOutside.steer < 0.01, 'сразу за мёртвой зоной нет скачка руля');

  const mid = mapStickInput(STICK_RADIUS_X * 0.5, 0);
  const expectedMid = ((0.5 - STICK_DEADZONE) / (1 - STICK_DEADZONE)) ** STICK_STEER_EXP;
  assertNear(mid.steer, expectedMid, 'середина хода следует прогрессивной кривой');
  assert(mid.steer < 0.5, 'прогрессивная кривая даёт более тонкую точность около центра');

  let prev = 0;
  for (let i = 1; i <= 50; i++) {
    const nx = i / 50;
    const right = mapStickInput(nx * STICK_RADIUS_X, 0);
    const left = mapStickInput(-nx * STICK_RADIUS_X, 0);
    assertNear(left.steer, -right.steer, `симметрия руля при nx=${nx}`);
    assert(right.steer >= prev, `руль не падает с ростом отклонения (nx=${nx})`);
    if (nx > STICK_DEADZONE) {
      assert(right.steer > prev, `руль строго растёт за мёртвой зоной (nx=${nx})`);
    }
    prev = right.steer;
  }
}

// Координаты ручки: прямоугольное ограничение без перекосов и непрерывность на dy = 0.
{
  const inside = mapStickInput(45, -20);
  assertNear(inside.knobX, 45, 'внутри площадки ручка следует за пальцем по X');
  assertNear(inside.knobY, -20, 'внутри площадки ручка следует за пальцем по Y');

  for (const dx of [-160, -40, 0, 40, 160]) {
    const above = mapStickInput(dx, -1e-4);
    const below = mapStickInput(dx, 1e-4);
    assertNear(above.knobX, below.knobX, `непрерывность knobX через dy=0 (dx=${dx})`, 1e-2);
    assertNear(above.knobY, below.knobY, `непрерывность knobY через dy=0 (dx=${dx})`, 1e-2);
    assertNear(above.throttle, below.throttle, `непрерывность throttle через dy=0 (dx=${dx})`, 1e-2);
  }

  for (const mult of [0.5, 1, 1.5, 3.5]) {
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const dx = Math.cos(rad) * STICK_RADIUS_X * mult;
      const dy = Math.sin(rad) * STICK_RADIUS_Y * mult;
      const out = mapStickInput(dx, dy);
      assert(Math.abs(out.knobX) <= STICK_RADIUS_X + 1e-9, 'knobX не выходит за STICK_RADIUS_X');
      assert(out.knobY >= -STICK_RADIUS_Y - 1e-9, 'knobY не выходит выше верхнего края площадки');
      assert(out.knobY <= STICK_COAST_Y + 1e-9, 'knobY не опускается ниже нижнего края площадки');
      assert(out.throttle >= 0 && out.throttle <= 1, 'throttle всегда в диапазоне 0…1');
    }
  }
}

// Аналоговый газ в stepSpeed: частичный газ держит промежуточный крейсер и плавно сбрасывает лишнюю скорость.
{
  const base = { gas: true, brake: false, maxSpeed: 140, accel: 40, brakeDecel: 90, profile: TWO_WHEEL_PROFILE };
  const dt = 1 / 60;

  let vHalf = 0;
  let vFull = 0;
  for (let i = 0; i < 60 * 20; i++) {
    vHalf = stepSpeed(vHalf, dt, { ...base, throttle: 0.5 }).speed;
    vFull = stepSpeed(vFull, dt, { ...base, throttle: 1 }).speed;
  }
  const expectedHalf = 140 * (0.25 + 0.75 * 0.5);
  assert(
    vHalf > expectedHalf - 2 && vHalf <= expectedHalf + 1e-6,
    `полгаза держит крейсер около ${expectedHalf} км/ч (${vHalf.toFixed(1)})`
  );
  assert(vHalf < vFull - 30, 'полгаза заметно спокойнее полного газа');

  // Прикрыли газ на высокой скорости: байк мягко сбавляет естественным накатом к целевой скорости.
  const eased = stepSpeed(130, 0.5, { ...base, throttle: 0.5 }).speed;
  assert(eased < 130 && eased > expectedHalf, `при сбросе газа скорость плавно падает (${eased.toFixed(1)})`);

  // По умолчанию throttle = 1: поведение полностью совпадает с явным throttle: 1.
  const implicitFull = stepSpeed(60, dt, base);
  const explicitFull = stepSpeed(60, dt, { ...base, throttle: 1 });
  assertNear(implicitFull.speed, explicitFull.speed, 'по умолчанию throttle ведёт себя как 1');
  assertNear(implicitFull.accelDelta, explicitFull.accelDelta, 'ускорение без throttle совпадает с throttle=1');
}

// Неконечные входные данные не ломают расчёт.
{
  const bad = mapStickInput(Number.NaN, Number.POSITIVE_INFINITY);
  assertNear(bad.steer, 0, 'NaN по X даёт нулевой руль');
  expectDrive(bad, 'gas', 'неконечный Y безопасно падает в центр');
  assert(Number.isFinite(bad.throttle) && bad.throttle >= 0 && bad.throttle <= 1, 'throttle всегда конечен');
  assert(Number.isFinite(bad.knobX) && Number.isFinite(bad.knobY), 'координаты ручки всегда конечны');
}
