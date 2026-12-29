import { assert, log } from '../check.ts';
/** Проверки правил электросамокатов в потоке: доли спавна, сценарии, скорости и cut-in. */
import {
  isTrafficScooter,
  pickScooterKind,
  scooterSpeed,
  scooterWantsCutIn,
  SCOOTER_AGGRESSIVE_BONUS_KMH,
  SCOOTER_AGGRESSIVE_SHARE,
  SCOOTER_CUTIN_DIST,
  SCOOTER_FAST_SHARE,
  SCOOTER_FAST_SPEED_KMH,
  SCOOTER_MIN_SPEED_KMH,
  SCOOTER_SLOW_PENALTY_KMH,
  SCOOTER_SPAWN_SHARE,
} from './scooter.ts';

/* ---------- тип и доли ---------- */

assert(
  isTrafficScooter('scooter') && !isTrafficScooter('sedan') && !isTrafficScooter('moto'),
  'тип scooter отделён от машин и мото'
);
assert(SCOOTER_SPAWN_SHARE >= 0 && SCOOTER_SPAWN_SHARE <= 0.2, 'доля спавна самокатов в разумном диапазоне');
assert(SCOOTER_FAST_SHARE === 0.05, 'доля быстрых 5%');
assert(SCOOTER_AGGRESSIVE_SHARE === 0.15, 'доля агрессивных 15%');
assert(SCOOTER_FAST_SHARE + SCOOTER_AGGRESSIVE_SHARE < 1, 'быстрые и агрессивные не перекрывают весь пул');

/* ---------- выбор сценария по броску ---------- */

assert(pickScooterKind(0) === 'fast', 'бросок 0 — быстрый');
assert(pickScooterKind(SCOOTER_FAST_SHARE - 1e-6) === 'fast', 'чуть ниже порога быстрых — быстрый');
assert(pickScooterKind(SCOOTER_FAST_SHARE) === 'aggressive', 'порог быстрых — уже агрессивный');
assert(
  pickScooterKind(SCOOTER_FAST_SHARE + SCOOTER_AGGRESSIVE_SHARE - 1e-6) === 'aggressive',
  'чуть ниже порога агрессивных — агрессивный'
);
assert(pickScooterKind(SCOOTER_FAST_SHARE + SCOOTER_AGGRESSIVE_SHARE) === 'basic', 'порог агрессивных — базовый');
assert(pickScooterKind(0.999) === 'basic', 'высокий бросок — базовый');

// Распределение на большом выборке: быстрых ~5%, агрессивных ~15%, базовых ~80%.
let fast = 0;
let aggressive = 0;
let basic = 0;
const N = 20000;
for (let i = 0; i < N; i++) {
  const kind = pickScooterKind(i / N);
  if (kind === 'fast') fast++;
  else if (kind === 'aggressive') aggressive++;
  else basic++;
}
assert(fast / N > 0.03 && fast / N < 0.08, 'доля быстрых около 5%');
assert(aggressive / N > 0.12 && aggressive / N < 0.18, 'доля агрессивных около 15%');
assert(basic / N > 0.75 && basic / N < 0.85, 'доля базовых около 80%');

/* ---------- скорости по сценарию ---------- */

// Быстрые: не медленнее потока и не ниже целевой ~80 км/ч.
assert(scooterSpeed('fast', 60) === SCOOTER_FAST_SPEED_KMH, 'быстрый на медленной полосе разгоняется до 80');
assert(scooterSpeed('fast', 90) === 90, 'быстрый на быстрой полосе не тормозит');

// Агрессивные: быстрее скорости полосы на бонус.
assert(scooterSpeed('aggressive', 60) === 60 + SCOOTER_AGGRESSIVE_BONUS_KMH, 'агрессивный быстрее полосы на бонус');

// Базовые: медленнее машин, но не ниже минимума (быстрее пешеходов).
assert(scooterSpeed('basic', 60) === 60 - SCOOTER_SLOW_PENALTY_KMH, 'базовый медленнее полосы на штраф');
assert(scooterSpeed('basic', 20) === SCOOTER_MIN_SPEED_KMH, 'базовый не падает ниже минимума');
assert(scooterSpeed('basic', 60) > 12, 'базовый быстрее пешеходного шага');
assert(SCOOTER_MIN_SPEED_KMH > 12, 'минимум базового выше пешеходного шага');

/* ---------- окно резкого перестроения ---------- */

assert(SCOOTER_CUTIN_DIST === 60, 'окно cut-in 60 м');
assert(scooterWantsCutIn(30, 0), 'игрок в окне и кулдаун прошёл — режет');
assert(scooterWantsCutIn(SCOOTER_CUTIN_DIST, 0), 'на границе окна ещё режет');
assert(!scooterWantsCutIn(SCOOTER_CUTIN_DIST + 1, 0), 'дальше окна не режет');
assert(!scooterWantsCutIn(30, 3), 'пока кулдаун не прошёл — не режет');
assert(!scooterWantsCutIn(5, 0), 'слишком близко — не режет (запас на безопасную дистанцию)');

log('scooter ok');
