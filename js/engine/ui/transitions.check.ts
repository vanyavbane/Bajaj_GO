import { assert } from '../check.ts';
import { pickScreenTransition, TRANSITION_DURATION_MS } from './transitions.ts';

// 1. Случаи без анимации: перерисовка на месте, шторки поверх заезда, старт заезда.
assert(pickScreenTransition('main', 'main', 'main') === 'none', 'повтор того же экрана без перехода');
assert(pickScreenTransition('playing', 'pause', 'sheet') === 'none', 'пауза поверх заезда без перехода');
assert(pickScreenTransition('playing', 'crash', 'sheet') === 'none', 'экран ДТП без перехода');
assert(pickScreenTransition('main', 'playing', 'main') === 'none', 'старт заезда без перехода');

// 2. Первый вход и возврат с трассы в меню — Box Out.
assert(pickScreenTransition(undefined, 'main', 'main') === 'box-out', 'первый вход — рамка из центра');
assert(pickScreenTransition('playing', 'main', 'main') === 'box-out', 'выход из заезда — рамка из центра');
assert(pickScreenTransition('crash', 'main', 'main') === 'box-out', 'выход после ДТП — рамка из центра');

// 3. Гараж и его подэкран кастомизации — PowerPoint «Трансформация» (Morph).
assert(pickScreenTransition('main', 'garage', 'page') === 'garage-up', 'вход в гараж — ворота вверх');
assert(pickScreenTransition('garage', 'customize', 'page') === 'morph', 'гараж → кастомизация — трансформация');
assert(pickScreenTransition('customize', 'garage', 'page') === 'morph', 'кастомизация → гараж — трансформация');
assert(pickScreenTransition('garage', 'main', 'main') === 'fall-over', 'гараж → меню — падение листа');

// 4. Витрины и прогресс — створки от центра (Split Out).
for (const screen of ['shop', 'outfit', 'seasonPass', 'achievements', 'quests']) {
  assert(pickScreenTransition('main', screen, 'page') === 'split-out', `вход в ${screen} — створки`);
  assert(pickScreenTransition(screen, 'main', 'main') === 'fall-over', `выход из ${screen} — падение листа`);
}
assert(pickScreenTransition('garage', 'quests', 'page') === 'morph', 'гараж → задания — трансформация');
assert(pickScreenTransition('quests', 'garage', 'page') === 'morph', 'задания → гараж — трансформация');

// 5. Системные/справочные экраны — шторка-сканер (Wipe Right) и вложенность настроек.
for (const screen of ['settings', 'changelog', 'credits']) {
  assert(pickScreenTransition('main', screen, 'page') === 'wipe-right', `вход в ${screen} — шторка слева направо`);
}
assert(pickScreenTransition('settings', 'effect', 'page') === 'morph', 'настройки → эффект — трансформация');
assert(pickScreenTransition('effect', 'settings', 'page') === 'morph', 'эффект → настройки — трансформация');
assert(pickScreenTransition('settings', 'camsettings', 'page') === 'morph', 'настройки → камера — трансформация');
assert(pickScreenTransition('camsettings', 'settings', 'page') === 'morph', 'камера → настройки — трансформация');
assert(pickScreenTransition('main', 'camsettings', 'page') === 'wipe-right', 'меню → камера — шторка');

// 6. Реплей.
assert(pickScreenTransition('main', 'replay', 'page') === 'push-left', 'вход в реплей — сдвиг влево');
assert(pickScreenTransition('replay', 'main', 'main') === 'fall-over', 'выход из реплея — падение листа');

// 7. Все длительности в разумных пределах (250–700 мс).
for (const [kind, ms] of Object.entries(TRANSITION_DURATION_MS)) {
  assert(ms >= 250 && ms <= 700, `длительность ${kind}: ${ms} мс`);
}
