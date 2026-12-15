/** Проверки пресетов графики: миграция, авто, адаптивное качество. */
import {
  DRAW_DISTANCES,
  SHADOW_SIZES,
  applyGraphicsValue,
  copyPreset,
  detectAutoPreset,
  detectPreset,
  effectiveGraphics,
  sanitizeGraphics
} from './quality.ts';

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

const low = copyPreset('low');
const medium = copyPreset('medium');
const high = copyPreset('high');
const ultra = copyPreset('ultra');

assert(low.shadows === 'off' && low.drawDistance === 300, 'низкий пресет остаётся дешёвым');
assert(medium.shadows === 'low' && medium.pixelRatio === 1.5, 'средний пресет включает лёгкие тени');
assert(high.reflectionMode === 'pmrem' && high.shadowSize === 2048, 'высокий пресет включает PMREM');
assert(ultra.shadowSize === 4096 && ultra.drawDistance === 1500, 'ультра получает максимум');
assert(high.drawDistance > medium.drawDistance && medium.drawDistance > low.drawDistance, 'дальность растёт по пресетам');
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

const s = copyPreset('ultra');
assert(applyGraphicsValue(s, 'preset', 'auto'), 'авто меняет настройки');
assert(s.auto === true, 'авто помечается');
const autoStrong = copyPreset('low');
assert(applyGraphicsValue(autoStrong, 'preset', 'auto', { cores: 8, dpr: 1, webgl2: true }) && autoStrong.preset === 'high', 'авто учитывает устройство');
assert(applyGraphicsValue(s, 'reflectionMode', 'off') && s.reflections === false, 'отражения выключаются парой');
assert(!applyGraphicsValue(s, 'reflectionMode', 'off'), 'повторное применение ничего не меняет');
assert(applyGraphicsValue(s, 'lodDistance', 9999) && s.lodDistance === 320, 'дистанция LOD ограничивается');
assert(!applyGraphicsValue(s, 'unknownKey', 1), 'неизвестный ключ игнорируется');
assert(low.trafficExhaust && high.trafficExhaust, 'выхлоп трафика включён по умолчанию');
assert(sanitizeGraphics({}).trafficExhaust === true, 'старые сохранения получают включённый выхлоп');
assert(applyGraphicsValue(s, 'trafficExhaust', 'false') && s.trafficExhaust === false, 'выхлоп трафика выключается');
assert(applyGraphicsValue(s, 'trafficExhaust', 'true') && s.trafficExhaust === true, 'выхлоп трафика включается обратно');

const half = effectiveGraphics(copyPreset('ultra'), 0.5);
assert(half.shadows === 'high' && half.shadowSize === 1024, 'половинный уровень снижает тени');
assert(half.reflectionMode === 'static' && half.bloom === false, 'половинный уровень снимает PMREM и bloom');
assert(half.drawDistance <= 600 && half.pixelRatio <= 1.5, 'половинный уровень снижает дальность и DPR');
assert(half.roadReflections === false && half.puddleRipple <= 25, 'половинный уровень убирает зеркальную камеру');

const zero = effectiveGraphics(copyPreset('ultra'), 0);
assert(zero.shadows === 'off' && zero.drawDistance === 300, 'нулевой уровень — запасной режим');
assert(zero.reflectionMode === 'off' && zero.pixelRatio === 1, 'нулевой уровень выключает отражения');
assert(zero.roadReflections === false && zero.puddleRipple === 0, 'нулевой уровень выключает рябь и planar');
assert(effectiveGraphics(copyPreset('low'), 0.5).drawDistance === 300, 'низкий пресет не повышается');
