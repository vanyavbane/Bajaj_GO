import { assert } from '../check.ts';
import { computeMorphDelta, morphAnchorPairs } from './morph.ts';

// 1. FLIP-математика: stretch-режим точно повторяет исходный прямоугольник.
const stretch = computeMorphDelta(
  { left: 100, top: 50, width: 200, height: 100 },
  { left: 400, top: 150, width: 400, height: 200 },
  'stretch'
);
assert(stretch !== null && stretch.significant, 'смещённый прямоугольник требует анимации');
assert(stretch?.dx === -300 && stretch?.dy === -100, 'корректный сдвиг stretch');
assert(stretch?.sx === 0.5 && stretch?.sy === 0.5, 'корректный масштаб stretch');

// 2. Uniform-режим: не сплющивает типографику (sx === sy) и ограничивает крайние масштабы.
const uni = computeMorphDelta(
  { left: 20, top: 300, width: 180, height: 48 },
  { left: 120, top: 20, width: 90, height: 24 },
  'uniform'
);
assert(uni !== null && uni.significant, 'uniform-трансформация активна');
assert(uni?.sx === uni?.sy && uni?.sx === 1.85, 'единый масштаб ограничен 1.85 без искажения пропорций');

// 3. Неподвижный элемент помечается significant = false, скрытый — null.
const same = computeMorphDelta(
  { left: 50, top: 50, width: 120, height: 40 },
  { left: 51, top: 50.5, width: 120, height: 40 },
  'uniform'
);
assert(same !== null && !same.significant, 'мелкий сдвиг < 2px игнорируется');
assert(
  computeMorphDelta(
    { left: 0, top: 0, width: 0, height: 40 },
    { left: 10, top: 10, width: 100, height: 40 },
    'stretch'
  ) === null,
  'вырожденный прямоугольник не анимируется'
);

// 4. Карта data-morph якорей для ключевых маршрутов React+shadcn/ui.
const g2c = morphAnchorPairs('garage', 'customize');
assert(
  g2c.some(
    (p) => p.id === 'stage' && p.from === '[data-morph="garage-stage"]' && p.to === '[data-morph="customize-stage"]'
  ),
  'гараж → кастомизация: 3D-сцена трансформируется'
);
assert(
  g2c.some((p) => p.id === 'crumb' && p.from === '[data-morph="page-title"]' && p.to === '[data-morph="page-crumb"]'),
  'гараж → кастомизация: заголовок уходит в хлебные крошки'
);

const c2g = morphAnchorPairs('customize', 'garage');
assert(
  c2g.some((p) => p.id === 'crumb' && p.from === '[data-morph="page-crumb"]' && p.to === '[data-morph="page-title"]'),
  'кастомизация → гараж: крошка возвращается в заголовок'
);

const g2q = morphAnchorPairs('garage', 'quests');
assert(
  g2q.some(
    (p) => p.id === 'title' && p.from === '[data-morph="garage-quests"]' && p.to === '[data-morph="page-title"]'
  ),
  'гараж → задания: кнопка заданий перетекает в заголовок'
);

const m2g = morphAnchorPairs('main', 'garage');
assert(
  m2g.some((p) => p.id === 'title' && p.from === '#mm-change-bike' && p.to === '[data-morph="page-title"]'),
  'меню → гараж: кнопка меню перетекает в заголовок'
);
assert(
  m2g.some((p) => p.id === 'stage' && p.from === '[data-morph="hub-bike"]' && p.to === '[data-morph="garage-stage"]'),
  'меню → гараж: карточка байка трансформируется в 3D-сцену'
);

const g2m = morphAnchorPairs('garage', 'main');
assert(
  g2m.some((p) => p.id === 'title' && p.from === '[data-morph="page-title"]' && p.to === '#mm-change-bike'),
  'гараж → меню: обратный морф заголовка в кнопку'
);

assert(morphAnchorPairs('main', 'main').length === 0, 'повторный экран без морфа');
assert(morphAnchorPairs('main', 'playing').length === 0, 'старт заезда без морфа');
