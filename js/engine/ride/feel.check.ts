import { assert, log } from '../check.ts';
/** Проверки знаков у джойстика: стрелка, запас сцепления, подсказка контрруля, вибрация. */
import { type FeelInput, type FeelMood, noPulse, readFeel, stepPulse } from './feel.ts';

const calm: FeelInput = {
  lateralMs: 0,
  accelKmhS: 0,
  tractionRatio: 0,
  sliding: false,
  slipAngle: 0,
  counterSteer: false,
  balance: null,
  landing: null,
};
const feel = (change: Partial<FeelInput>) => readFeel({ ...calm, ...change });

assert(feel({}).going === 0 && feel({}).mood === 'calm', 'по прямой байк спокоен');
assert(feel({ lateralMs: 3 }).going > 0 && feel({ lateralMs: -3 }).going < 0, 'стрелка смотрит туда, куда сносит');
assert(feel({ lateralMs: 90 }).going === 1 && feel({ accelKmhS: -900 }).thrust === -1, 'стрелка не уходит за край');
assert(feel({ tractionRatio: 0.9 }).mood === 'edge', 'предупреждает до срыва');
assert(feel({ tractionRatio: 3 }).load === 1, 'дуга не длиннее полной');

const slide = { sliding: true, tractionRatio: 1.2, slipAngle: -0.2 };
assert(feel(slide).mood === 'slide' && feel(slide).catchTo === -1, 'хвост влево — ловить влево');
assert(feel({ ...slide, slipAngle: 0.2 }).catchTo === 1, 'хвост вправо — ловить вправо');
assert(feel({ ...slide, counterSteer: true }).catchTo === 0, 'уже ловит — подсказка не нужна');

const balance = { at: 0.55, zoneFrom: 0.45, zoneTo: 0.68, danger: 0.76 };
assert(feel({ balance }).mood === 'ok', 'в трюке дуга показывает баланс');
assert(feel({ balance: { ...balance, at: 0.8 } }).mood === 'edge', 'перебор в трюке виден');

assert(
  feel({ landing: 'perfect' }).mood === 'ok' && feel({ landing: 'hard' }).mood === 'edge',
  'в полёте дуга судит посадку'
);

/** Толчки за полсекунды одного настроения после другого. */
function pulses(moods: FeelMood[], counterSteer = false): string[] {
  let state = noPulse();
  const out: string[] = [];
  for (const mood of moods) {
    for (let i = 0; i < 30; i++) {
      const next = stepPulse(state, 1 / 60, { mood, counterSteer, stunt: false });
      state = next.state;
      if (next.pulse) out.push(next.pulse);
    }
  }
  return out;
}
assert(pulses(['calm']).length === 0, 'спокойная езда не вибрирует');
assert(pulses(['edge']).join() === 'edge', 'предел — один толчок');
const sliding = pulses(['slide']);
assert(sliding.length >= 3 && sliding.length <= 5, `занос толкает ритмично: ${sliding.length}`);
assert(pulses(['slide', 'calm'], true).at(-1) === 'caught', 'пойманный занос — двойной щелчок');
assert(pulses(['slide', 'calm']).at(-1) === 'slide', 'сам погас — без похвалы');

log('Проверка пройдена: знаки джойстика');
