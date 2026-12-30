import { assert } from '../check.ts';
/** Проверки пресетов графики: миграция, авто, адаптивное качество. */
import {
  aoSamplesFor,
  applyGraphicsValue,
  copyPreset,
  createGovernor,
  DRAW_DISTANCES,
  detectAutoPreset,
  detectPreset,
  effectiveGraphics,
  materialTier,
  SHADOW_SIZES,
  sanitizeGraphics,
  shadowHalfWidth,
  stepGovernor,
} from './quality.ts';

const low = copyPreset('low');
const medium = copyPreset('medium');
const high = copyPreset('high');
const ultra = copyPreset('ultra');

assert(low.shadows === 'off' && low.drawDistance === 300, 'низкий пресет остаётся дешёвым');
assert(medium.shadows === 'low' && medium.pixelRatio === 1.5, 'средний пресет включает лёгкие тени');
assert(high.reflectionMode === 'pmrem' && high.shadowSize === 2048, 'высокий пресет включает PMREM');
assert(ultra.shadowSize === 4096 && ultra.drawDistance === 1500, 'ультра получает максимум');
assert(low.lamps === 6 && medium.lamps === 6 && high.lamps === 6, 'пресеты начинают с умеренного бюджета фонарей');
assert(
  high.drawDistance > medium.drawDistance && medium.drawDistance > low.drawDistance,
  'дальность растёт по пресетам'
);
assert(ultra.shadowSize > high.shadowSize, 'размер карты теней растёт');
assert(!low.roadReflections && !medium.roadReflections, 'planar reflection не включается на Low/Medium');
assert(high.roadReflections && ultra.roadReflections, 'planar reflection доступна на High/Ultra');
assert(ultra.reflectionEvery === 1 && high.reflectionEvery === 2, 'Ultra обновляет отражение чаще High');

assert(detectPreset(low) === 'low', 'низкий пресет узнаётся');
assert(detectPreset({ ...high, sharpness: 10 }) === 'high', 'резкость не делает пресет своим');
assert(detectPreset({ ...high, drawDistance: 300 }) === 'custom', 'ядро меняет пресет на свой');

assert(detectAutoPreset({ coarse: true, cores: 8 }) === 'low', 'мобильное устройство → низкое');
assert(detectAutoPreset({ cores: 4, dpr: 1 }) === 'low', 'слабый CPU → низкое');
assert(detectAutoPreset({ cores: 6, dpr: 2 }) === 'medium', 'середина → среднее');
assert(detectAutoPreset({ cores: 8, dpr: 1.5, webgl2: true }) === 'high', 'мощное устройство → высокое');

const migrated = sanitizeGraphics({ preset: 'fast', scale: 1.25, shadows: 'high' });
assert(migrated.preset === 'custom', 'старые смешанные настройки — свои');
assert(migrated.pixelRatio === 2, 'scale 1.25 мигрирует в pixelRatio 2');
assert(migrated.shadows === 'high', 'старый режим теней сохраняется');
assert(sanitizeGraphics({ preset: 'dlss' }).preset === 'high', 'dlss — старое имя высокого пресета');
assert(sanitizeGraphics({ drawDistance: 999 }).drawDistance === 600, 'неизвестная дальность отбрасывается');
assert(sanitizeGraphics({ shadowSize: 777 }).shadowSize === 1024, 'неизвестный размер карты отбрасывается');
assert(SHADOW_SIZES.includes(4096) && DRAW_DISTANCES.includes(1500), 'новые значения доступны в UI');
const lampSettings = copyPreset('low');
assert(applyGraphicsValue(lampSettings, 'lamps', 0) && lampSettings.lamps === 0, 'фонари можно полностью отключить');
assert(
  applyGraphicsValue(lampSettings, 'lamps', 17) && lampSettings.lamps === 17,
  'бюджет фонарей принимает целые значения 0–25'
);
assert(applyGraphicsValue(lampSettings, 'lamps', 99) && lampSettings.lamps === 25, 'бюджет фонарей ограничен 25');
assert(sanitizeGraphics({ lamps: 50 }).lamps === 6, 'старое значение 50 мигрирует в максимум 25');

const s = copyPreset('ultra');
assert(applyGraphicsValue(s, 'preset', 'auto'), 'авто меняет настройки');
assert(s.auto === true, 'авто помечается');
const autoStrong = copyPreset('low');
assert(
  applyGraphicsValue(autoStrong, 'preset', 'auto', { cores: 8, dpr: 1, webgl2: true }) && autoStrong.preset === 'high',
  'авто учитывает устройство'
);
assert(applyGraphicsValue(s, 'reflectionMode', 'off') && s.reflections === false, 'отражения выключаются парой');
assert(!applyGraphicsValue(s, 'reflectionMode', 'off'), 'повторное применение ничего не меняет');
assert(applyGraphicsValue(s, 'lodDistance', 9999) && s.lodDistance === 320, 'дистанция LOD ограничивается');
assert(!applyGraphicsValue(s, 'unknownKey', 1), 'неизвестный ключ игнорируется');
assert(low.trafficExhaust && high.trafficExhaust, 'выхлоп трафика включён по умолчанию');
assert(sanitizeGraphics({}).trafficExhaust === true, 'старые сохранения получают включённый выхлоп');
assert(applyGraphicsValue(s, 'trafficExhaust', 'false') && s.trafficExhaust === false, 'выхлоп трафика выключается');
assert(
  applyGraphicsValue(s, 'trafficExhaust', 'true') && s.trafficExhaust === true,
  'выхлоп трафика включается обратно'
);

const ultraSet = copyPreset('ultra');
const half = effectiveGraphics(ultraSet, 0.5);
assert(
  half.pixelRatio <= 1.5 && half.bloom === false && half.reflectionEvery >= 2,
  'половинный уровень снижает разрешение, bloom и частоту зеркала'
);
const zero = effectiveGraphics(ultraSet, 0);
assert(
  zero.pixelRatio === 1 && zero.fxaa === false && zero.reflectionEvery === 3,
  'нулевой уровень — минимум разрешения и обновлений'
);
// То, что пересобирает шейдеры или меняет картинку, автоснижение не трогает.
for (const lvl of [0.5, 0]) {
  const e = effectiveGraphics(ultraSet, lvl);
  for (const key of [
    'shadows',
    'shadowSize',
    'shadowDistance',
    'reflectionMode',
    'reflections',
    'roadReflections',
    'fog',
    'fogDensity',
    'drawDistance',
    'lamps',
    'toneMapping',
    'density',
    'postfx',
    'envIntensity',
  ] as const) {
    assert(e[key] === ultraSet[key], `уровень ${lvl} не меняет ${key}`);
  }
}

// Регулятор: не дёргается от разовой заминки, снижает после устойчивой просадки,
// повышает не сразу и держит паузу после смены.
const gov = createGovernor(1);
const run = (fps: number, seconds: number) => {
  const changes: number[] = [];
  for (let t = 0; t < seconds; t += 1 / fps) {
    const next = stepGovernor(gov, 1 / fps);
    if (next != null) changes.push(next);
  }
  return changes;
};
assert(run(60, 10).length === 0, 'на 60 FPS уровень не меняется');
assert(stepGovernor(gov, 1.4) === null, 'одиночный долгий кадр не считается');
const drop = run(25, 6);
assert(drop.length === 1 && drop[0] === 0.5, 'устойчивые 25 FPS снижают на один шаг');
assert(run(25, 6).length === 0, 'пауза после смены: второго шага сразу нет');
const drop2 = run(25, 8);
assert(drop2.length === 1 && drop2[0] === 0, 'после паузы — следующий шаг');
assert(run(60, 9).length === 0, 'хорошие окна копятся, а не поднимают сразу');
assert(run(60, 4).length === 1 && gov.level === 0.5, 'после 5 хороших окон — шаг вверх');
const flap = createGovernor(1);
let flaps = 0;
for (let i = 0; i < 60; i++) {
  // Чередование 30/60 FPS каждые 2 с: старая логика переключалась бы каждый раз.
  const fps = i % 2 ? 30 : 60;
  for (let t = 0; t < 2; t += 1 / fps) if (stepGovernor(flap, 1 / fps) != null) flaps += 1;
}
assert(flaps <= 1, 'пилообразный FPS не раскачивает уровень');

// Ярус материалов: дешёвый Lambert там, где PBR не виден.
assert(materialTier(copyPreset('low')) === 'lite', 'низкий пресет — дешёвые материалы');
assert(materialTier(copyPreset('medium')) === 'pbr', 'средний (с тенями) — PBR');
assert(
  materialTier(copyPreset('high')) === 'pbr' && materialTier(copyPreset('ultra')) === 'pbr',
  'высокий и ультра — PBR'
);
assert(materialTier({ ...copyPreset('low'), shadows: 'low' }) === 'pbr', 'свой набор с тенями — PBR');
for (const lvl of [0.5, 0]) {
  assert(materialTier(effectiveGraphics(copyPreset('high'), lvl)) === 'pbr', 'регулятор не меняет ярус материалов');
}

// Число образцов AO и покрытие ортокамеры теней.
assert(aoSamplesFor(medium) === 16, 'на среднем пресете 16 образцов AO');
assert(aoSamplesFor(high) === 32 && aoSamplesFor(ultra) === 32, 'на высоком и ультра 32 образца AO');
assert(
  aoSamplesFor({ ...ultra, preset: 'custom', drawDistance: 600 }) === 32,
  'custom на базе ультра не роняет качество AO до 16'
);
assert(
  aoSamplesFor({ ...medium, preset: 'custom', drawDistance: 300 }) === 16,
  'custom на базе среднего держит 16 образцов AO'
);
assert(
  shadowHalfWidth(60) < shadowHalfWidth(90) &&
    shadowHalfWidth(90) < shadowHalfWidth(140) &&
    shadowHalfWidth(140) < shadowHalfWidth(200),
  'shadowDistance монотонно расширяет область теней солнца'
);
assert(shadowHalfWidth(0) === shadowHalfWidth(90), 'некорректная дальность теней падает на 90 м');
