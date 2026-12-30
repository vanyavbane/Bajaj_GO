import { assert, log } from '../check.ts';
/** Проверки расчёта каличности водителя: лёгкое падение, добивание машиной, порог скорой. */
import { canCallAmbulance, INJURY, initialInjury, stepInjury } from './injury.ts';

assert(INJURY.EVAL_WINDOW_S === 3, 'окно оценки каличности — 3 секунды');
assert(INJURY.MAX === 100, 'максимум каличности — 100%');

const mild = initialInjury(50);
const fast = initialInjury(180);
assert(mild > 10 && mild < 40, `на 50 км/ч стартовая каличность умеренная (${mild.toFixed(1)}%)`);
assert(fast > 70 && fast < 100, `на 180 км/ч стартовая каличность высокая, но добирается ударом (${fast.toFixed(1)}%)`);

// Мягкое падение и скольжение без добивания машиной оставляют шанс на скорую.
let gentle = mild;
gentle = stepInjury(gentle, { dt: 1 / 60, impact: 5, hitByCar: false, grounded: true, speedMs: 10, spinRadS: 3 });
for (let i = 0; i < 120; i++) {
  gentle = stepInjury(gentle, { dt: 1 / 60, impact: 0, hitByCar: false, grounded: true, speedMs: 7, spinRadS: 2 });
}
assert(canCallAmbulance(gentle), `при мягком падении можно вызвать скорую (${gentle.toFixed(1)}%)`);

// Удар встречной машиной в полёте резко добивает каличность до максимума.
let crushed = initialInjury(110);
crushed = stepInjury(crushed, { dt: 1 / 60, impact: 12, hitByCar: true, grounded: false, speedMs: 22, spinRadS: 9 });
assert(crushed === INJURY.MAX && !canCallAmbulance(crushed), 'добивание машиной уводит каличность в 100% без скорой');

// На 100% каличность не переполняется и скорая недоступна.
assert(
  stepInjury(100, { dt: 0.1, impact: 20, hitByCar: true, grounded: true, speedMs: 30, spinRadS: 10 }) === 100,
  'каличность ограничена 100%'
);

log('injury ok');
