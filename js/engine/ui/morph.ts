/**
 * Чистая математика и карта якорей для эффекта PowerPoint «Трансформация» (Morph / FLIP).
 * Сопоставляет общие элементы между уходящим и входящим React+shadcn/ui экраном
 * через стабильные атрибуты `data-morph="..."` (не зависящие от CSS-классов)
 * и считает безопасные FLIP-дельты без искажения типографики.
 *
 * Чистый модуль без DOM — проверяется в Node (`morph.check.ts`).
 */

export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Режим масштабирования:
 * - `uniform` — единый коэффициент (для текста, заголовков, чипов и кнопок, без сплющивания);
 * - `stretch` — независимый `scale(sx, sy)` (для контейнеров 3D-сцены и панелей).
 */
export type MorphScaleMode = 'uniform' | 'stretch';

export interface MorphDelta {
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  /** true, если элемент реально сместился или изменил размер (иначе анимация не нужна). */
  significant: boolean;
}

export interface MorphAnchorPair {
  /** Имя якоря (для отладки и уникальности). */
  id: string;
  /** CSS-селектор исходного элемента на уходящем экране. */
  from: string;
  /** CSS-селектор целевого элемента на новом экране. */
  to: string;
  /** Правило масштабирования (uniform для текста/чипов, stretch для панелей/сцен). */
  scale: MorphScaleMode;
}

const MIN_MOVE_PX = 2;
const MIN_SCALE_DIFF = 0.02;

const M = (name: string) => `[data-morph="${name}"]`;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function validRect(r: RectBox): boolean {
  return (
    Number.isFinite(r.left) &&
    Number.isFinite(r.top) &&
    Number.isFinite(r.width) &&
    Number.isFinite(r.height) &&
    r.width >= 4 &&
    r.height >= 4
  );
}

/**
 * Вычисляет обратный FLIP-сдвиг (от `to` к `from`), с которого стартует целевой элемент,
 * чтобы плавно трансформироваться в свою финальную позицию (`translate(0,0) scale(1,1)`).
 * Возвращает null, если один из прямоугольников скрыт/вырожден.
 */
export function computeMorphDelta(from: RectBox, to: RectBox, mode: MorphScaleMode): MorphDelta | null {
  if (!validRect(from) || !validRect(to)) return null;

  let sx: number;
  let sy: number;
  let dx: number;
  let dy: number;

  if (mode === 'uniform') {
    const ratio = clamp(from.height / to.height, 0.55, 1.85);
    sx = ratio;
    sy = ratio;
    dx = from.left + from.width / 2 - (to.left + (to.width * ratio) / 2);
    dy = from.top + from.height / 2 - (to.top + (to.height * ratio) / 2);
  } else {
    sx = clamp(from.width / to.width, 0.25, 4);
    sy = clamp(from.height / to.height, 0.25, 4);
    dx = from.left - to.left;
    dy = from.top - to.top;
  }

  const significant =
    Math.abs(dx) >= MIN_MOVE_PX ||
    Math.abs(dy) >= MIN_MOVE_PX ||
    Math.abs(sx - 1) >= MIN_SCALE_DIFF ||
    Math.abs(sy - 1) >= MIN_SCALE_DIFF;

  return { dx, dy, sx, sy, significant };
}

/** Селектор пункта главного меню, открывающего конкретный раздел. */
const HUB_TRIGGER: Readonly<Record<string, string>> = {
  garage: '#mm-change-bike',
  outfit: '#mm-outfit',
  replay: '#mm-replay',
  achievements: '#mm-achievements',
  settings: '#mm-settings',
  seasonPass: M('hub-season'),
  quests: M('hub-quests'),
  shop: '#mm-change-bike',
  camsettings: '#mm-cam-settings',
  changelog: '#mm-changelog',
  credits: '#mm-credits',
};

/** Селектор 3D-витрины / сцены предпросмотра для разделов с моделью. */
const STAGE_SELECTOR: Readonly<Record<string, string>> = {
  garage: M('garage-stage'),
  customize: M('customize-stage'),
  shop: M('shop-stage'),
  outfit: M('outfit-stage'),
};

/** Селектор основной панели управления раздела. */
const PANEL_SELECTOR: Readonly<Record<string, string>> = {
  garage: M('garage-panel'),
  customize: M('customize-panel'),
  shop: M('shop-list'),
  outfit: M('outfit-panel'),
};

/**
 * Возвращает список пар общих якорей `(from → to)` для трансформации деталей
 * между уходящим экраном `prev` и входящим `next`.
 */
export function morphAnchorPairs(prev: string | undefined, next: string): MorphAnchorPair[] {
  if (!prev || prev === next || next === 'playing') return [];

  // 1. Гараж ↔ Кастомизация: трансформация 3D-сцены, панели, подписи, крошек и шапки.
  if (prev === 'garage' && next === 'customize') {
    return [
      { id: 'stage', from: M('garage-stage'), to: M('customize-stage'), scale: 'stretch' },
      { id: 'panel', from: M('garage-panel'), to: M('customize-panel'), scale: 'stretch' },
      { id: 'stageNote', from: M('garage-note'), to: M('customize-note'), scale: 'uniform' },
      { id: 'crumb', from: M('page-title'), to: M('page-crumb'), scale: 'uniform' },
      { id: 'aside', from: M('page-aside'), to: M('page-aside'), scale: 'uniform' },
    ];
  }
  if (prev === 'customize' && next === 'garage') {
    return [
      { id: 'stage', from: M('customize-stage'), to: M('garage-stage'), scale: 'stretch' },
      { id: 'panel', from: M('customize-panel'), to: M('garage-panel'), scale: 'stretch' },
      { id: 'stageNote', from: M('customize-note'), to: M('garage-note'), scale: 'uniform' },
      { id: 'crumb', from: M('page-crumb'), to: M('page-title'), scale: 'uniform' },
      { id: 'aside', from: M('page-aside'), to: M('page-aside'), scale: 'uniform' },
    ];
  }

  // 2. Гараж ↔ Ежедневные задания.
  if (prev === 'garage' && next === 'quests') {
    return [
      { id: 'title', from: M('garage-quests'), to: M('page-title'), scale: 'uniform' },
      { id: 'crumb', from: M('page-title'), to: M('page-crumb'), scale: 'uniform' },
      { id: 'aside', from: M('page-aside'), to: M('page-aside'), scale: 'uniform' },
    ];
  }
  if (prev === 'quests' && next === 'garage') {
    return [
      { id: 'title', from: M('page-title'), to: M('garage-quests'), scale: 'uniform' },
      { id: 'crumb', from: M('page-crumb'), to: M('page-title'), scale: 'uniform' },
      { id: 'aside', from: M('page-aside'), to: M('page-aside'), scale: 'uniform' },
    ];
  }

  // 3. Настройки ↔ подэкраны (эффект / камера): трансформация крошек, шапки и тела страницы.
  if (prev === 'settings' && (next === 'effect' || next === 'camsettings')) {
    return [
      { id: 'crumb', from: M('page-title'), to: M('page-crumb'), scale: 'uniform' },
      { id: 'aside', from: M('page-aside'), to: M('page-aside'), scale: 'uniform' },
      { id: 'body', from: M('page-body'), to: M('page-body'), scale: 'stretch' },
    ];
  }
  if ((prev === 'effect' || prev === 'camsettings') && next === 'settings') {
    return [
      { id: 'crumb', from: M('page-crumb'), to: M('page-title'), scale: 'uniform' },
      { id: 'aside', from: M('page-aside'), to: M('page-aside'), scale: 'uniform' },
      { id: 'body', from: M('page-body'), to: M('page-body'), scale: 'stretch' },
    ];
  }

  // 4. Главное меню → раздел: кнопка меню перетекает в заголовок, баланс — в шапку, карточка байка — в 3D-витрину.
  if (prev === 'main') {
    const pairs: MorphAnchorPair[] = [];
    const trigger = HUB_TRIGGER[next];
    if (trigger) pairs.push({ id: 'title', from: trigger, to: M('page-title'), scale: 'uniform' });
    pairs.push({ id: 'aside', from: M('hub-status'), to: M('page-aside'), scale: 'uniform' });
    const stage = STAGE_SELECTOR[next];
    if (stage) pairs.push({ id: 'stage', from: M('hub-bike'), to: stage, scale: 'stretch' });
    const panel = PANEL_SELECTOR[next];
    if (panel) pairs.push({ id: 'panel', from: M('hub-nav'), to: panel, scale: 'stretch' });
    return pairs;
  }

  // 5. Раздел → главное меню: обратная трансформация заголовка, баланса и карточки байка.
  if (next === 'main') {
    const pairs: MorphAnchorPair[] = [];
    const trigger = HUB_TRIGGER[prev];
    if (trigger) pairs.push({ id: 'title', from: M('page-title'), to: trigger, scale: 'uniform' });
    pairs.push({ id: 'aside', from: M('page-aside'), to: M('hub-status'), scale: 'uniform' });
    const stage = STAGE_SELECTOR[prev];
    if (stage) pairs.push({ id: 'stage', from: stage, to: M('hub-bike'), scale: 'stretch' });
    return pairs;
  }

  // 6. Переход между двумя полноценными разделами напрямую.
  const pairs: MorphAnchorPair[] = [{ id: 'aside', from: M('page-aside'), to: M('page-aside'), scale: 'uniform' }];
  const fromStage = STAGE_SELECTOR[prev];
  const toStage = STAGE_SELECTOR[next];
  if (fromStage && toStage) pairs.push({ id: 'stage', from: fromStage, to: toStage, scale: 'stretch' });
  const fromPanel = PANEL_SELECTOR[prev];
  const toPanel = PANEL_SELECTOR[next];
  if (fromPanel && toPanel) pairs.push({ id: 'panel', from: fromPanel, to: toPanel, scale: 'stretch' });
  return pairs;
}
