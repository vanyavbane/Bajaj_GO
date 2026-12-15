/**
 * Качество графики: пресеты, автоопределение и снижение по FPS.
 * Чистый модуль: никаких Three.js и DOM, чтобы проверять правила Node.
 */

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type ShadowQuality = 'off' | 'low' | 'high' | 'ultra';
export type ReflectionMode = 'off' | 'static' | 'pmrem';
export type DetailDensity = 'low' | 'medium' | 'high';
export type ToneMappingMode = 'aces' | 'linear' | 'off';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  /** Пресет выбран автоматически; в UI показываем пометку «авто». */
  auto: boolean;
  shadows: ShadowQuality;
  shadowSize: 512 | 1024 | 2048 | 4096;
  /** Дальность карты теней в метрах. */
  shadowDistance: number;
  reflections: boolean;
  reflectionMode: ReflectionMode;
  /** camera.far: 300 / 600 / 1000 / 1500 м. */
  drawDistance: number;
  lod: boolean;
  /** Переключение LOD трафика, м. */
  lodDistance: number;
  density: DetailDensity;
  /** Кэп devicePixelRatio. */
  pixelRatio: 1 | 1.5 | 2;
  lamps: number;
  exposure: number;
  hdrPlus: boolean;
  sharpness: number;
  brightness: number;
  bloom: boolean;
  vignette: number;
  colorGrade: number;
  /** Дым из выхлопных труб трафика. */
  trafficExhaust: boolean;
  /** Тонмаппинг: ACES (кинематограф), linear или выкл. */
  toneMapping: ToneMappingMode;
  /** Интенсивность IBL/окружения, %. */
  envIntensity: number;
  /** Атмосферный туман. */
  fog: boolean;
  /** Плотность тумана относительно базовой, %. */
  fogDensity: number;
  /** Лёгкое FXAA-сглаживание (через пост-цепочку). */
  fxaa: boolean;
  /** Общий тумблер постобработки. */
  postfx: boolean;
  /** Планарные отражения мокрой дороги (RT зеркальной камеры). */
  roadReflections: boolean;
  /** Сила отражений на мокрой дороге, %. */
  reflectionStrength: number;
  /** Рябь/круги на лужах, %. */
  puddleRipple: number;
  /** Обновлять отражение каждый N-й кадр. */
  reflectionEvery: 1 | 2 | 3;
}

export interface DeviceHint {
  cores?: number;
  dpr?: number;
  coarse?: boolean;
  webgl2?: boolean;
}

const PRESET_DEFS: Record<Exclude<GraphicsPreset, 'custom'>, Omit<GraphicsSettings, 'preset' | 'auto'>> = {
  low: {
    shadows: 'off', shadowSize: 512, shadowDistance: 60,
    reflections: false, reflectionMode: 'static', drawDistance: 300,
    lod: true, lodDistance: 110, density: 'low', pixelRatio: 1, lamps: 2, exposure: 1,
    hdrPlus: false, sharpness: 0, brightness: 0, bloom: false, vignette: 0, colorGrade: 0,
    trafficExhaust: true,
    toneMapping: 'linear', envIntensity: 60, fog: true, fogDensity: 120, fxaa: false, postfx: true,
    roadReflections: false, reflectionStrength: 0, puddleRipple: 0, reflectionEvery: 3
  },
  medium: {
    shadows: 'low', shadowSize: 1024, shadowDistance: 90,
    reflections: true, reflectionMode: 'static', drawDistance: 600,
    lod: true, lodDistance: 145, density: 'medium', pixelRatio: 1.5, lamps: 4, exposure: 1,
    hdrPlus: false, sharpness: 0, brightness: 0, bloom: false, vignette: 0, colorGrade: 0,
    trafficExhaust: true,
    toneMapping: 'aces', envIntensity: 85, fog: true, fogDensity: 100, fxaa: false, postfx: true,
    roadReflections: false, reflectionStrength: 45, puddleRipple: 35, reflectionEvery: 2
  },
  high: {
    shadows: 'high', shadowSize: 2048, shadowDistance: 140,
    reflections: true, reflectionMode: 'pmrem', drawDistance: 1000,
    lod: true, lodDistance: 200, density: 'high', pixelRatio: 2, lamps: 6, exposure: 1.18,
    hdrPlus: false, sharpness: 0, brightness: 0, bloom: true, vignette: 14, colorGrade: 20,
    trafficExhaust: true,
    toneMapping: 'aces', envIntensity: 100, fog: true, fogDensity: 100, fxaa: true, postfx: true,
    roadReflections: true, reflectionStrength: 60, puddleRipple: 50, reflectionEvery: 2
  },
  ultra: {
    shadows: 'ultra', shadowSize: 4096, shadowDistance: 200,
    reflections: true, reflectionMode: 'pmrem', drawDistance: 1500,
    lod: true, lodDistance: 260, density: 'high', pixelRatio: 2, lamps: 6, exposure: 1.18,
    hdrPlus: false, sharpness: 0, brightness: 0, bloom: true, vignette: 20, colorGrade: 30,
    trafficExhaust: true,
    toneMapping: 'aces', envIntensity: 115, fog: true, fogDensity: 90, fxaa: true, postfx: true,
    roadReflections: true, reflectionStrength: 75, puddleRipple: 60, reflectionEvery: 1
  }
};

export const GRAPHICS_LABELS: Record<GraphicsPreset, string> = {
  low: 'Низкое',
  medium: 'Среднее',
  high: 'Высокое',
  ultra: 'Ультра',
  custom: 'Свой'
};

export const SHADOW_SIZES = [512, 1024, 2048, 4096] as const;
export const DRAW_DISTANCES = [300, 600, 1000, 1500] as const;
export const PIXEL_RATIOS = [1, 1.5, 2] as const;

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function oneOf<T extends string | number>(value: unknown, list: readonly T[], fallback: T): T {
  return list.includes(value as T) ? value as T : fallback;
}

/** Авто-пресет без тяжёлых проверок: дешёвые сигналы доступны до создания рендерера. */
export function detectAutoPreset(hint: DeviceHint = {}): 'low' | 'medium' | 'high' {
  const cores = num(hint.cores, 4, 1, 64);
  const dpr = num(hint.dpr, 1, 0.5, 5);
  if (hint.coarse || cores <= 4) return 'low';
  if (cores >= 8 && dpr <= 2 && hint.webgl2 !== false) return 'high';
  return 'medium';
}

export function copyPreset(name: Exclude<GraphicsPreset, 'custom'>, auto = false): GraphicsSettings {
  return { preset: name, auto, ...PRESET_DEFS[name] };
}

/** Старые ключи `fast`/`balanced`/`sharp` и `scale` тихо мигрируют в новые пресеты. */
const LEGACY_PRESETS: Record<string, Exclude<GraphicsPreset, 'custom'>> = {
  fast: 'low', balanced: 'medium', sharp: 'high', normal: 'low', dlss: 'high'
};

export function sanitizeGraphics(raw: unknown): GraphicsSettings {
  const src = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const legacyPreset = typeof src.preset === 'string' ? LEGACY_PRESETS[src.preset] : undefined;
  const preset = oneOf<GraphicsPreset>(
    legacyPreset || src.preset,
    ['low', 'medium', 'high', 'ultra', 'custom'],
    'medium'
  );
  const base = copyPreset(preset === 'custom' ? 'medium' : preset);
  const legacyScale = Number(src.scale);
  const legacyPixel = legacyScale === 0.75 ? 1 : legacyScale === 1.25 ? 2 : null;

  const out: GraphicsSettings = {
    ...base,
    preset,
    auto: src.auto === true || src.auto === 'true',
    shadows: oneOf(src.shadows, ['off', 'low', 'high', 'ultra'] as const, base.shadows),
    shadowSize: oneOf(Number(src.shadowSize), SHADOW_SIZES, base.shadowSize),
    shadowDistance: num(src.shadowDistance, base.shadowDistance, 30, 300),
    reflections: src.reflections === undefined ? base.reflections : !!src.reflections,
    reflectionMode: oneOf(src.reflectionMode, ['off', 'static', 'pmrem'] as const, base.reflectionMode),
    drawDistance: oneOf(Number(src.drawDistance), DRAW_DISTANCES, base.drawDistance),
    lod: src.lod === undefined ? base.lod : !!src.lod,
    lodDistance: num(src.lodDistance, base.lodDistance, 60, 320),
    density: oneOf(src.density, ['low', 'medium', 'high'] as const, base.density),
    pixelRatio: oneOf(legacyPixel ?? Number(src.pixelRatio), PIXEL_RATIOS, base.pixelRatio),
    lamps: oneOf(Number(src.lamps), [0, 2, 4, 6] as const, base.lamps),
    exposure: oneOf(Number(src.exposure), [1, 1.18] as const, base.exposure),
    hdrPlus: !!src.hdrPlus,
    sharpness: num(src.sharpness, 0, -100, 100),
    brightness: num(src.brightness, 0, -100, 100),
    bloom: src.bloom === undefined ? base.bloom : !!src.bloom,
    vignette: num(src.vignette, base.vignette, 0, 100),
    colorGrade: num(src.colorGrade, base.colorGrade, 0, 100),
    trafficExhaust: src.trafficExhaust === undefined ? base.trafficExhaust : bool(src.trafficExhaust),
    toneMapping: oneOf(src.toneMapping, ['aces', 'linear', 'off'] as const, base.toneMapping),
    envIntensity: num(src.envIntensity, base.envIntensity, 0, 200),
    fog: src.fog === undefined ? base.fog : bool(src.fog),
    fogDensity: num(src.fogDensity, base.fogDensity, 50, 200),
    fxaa: src.fxaa === undefined ? base.fxaa : bool(src.fxaa),
    postfx: src.postfx === undefined ? base.postfx : bool(src.postfx),
    roadReflections: src.roadReflections === undefined ? base.roadReflections : bool(src.roadReflections),
    reflectionStrength: num(src.reflectionStrength, base.reflectionStrength, 0, 100),
    puddleRipple: num(src.puddleRipple, base.puddleRipple, 0, 100),
    reflectionEvery: oneOf(Number(src.reflectionEvery), [1, 2, 3] as const, base.reflectionEvery)
  };
  if (out.reflectionMode === 'off' && out.reflections) out.reflectionMode = 'static';
  out.preset = detectPreset(out);
  return out;
}

/** Пресет считается своим, если изменён один из «ядерных» параметров. */
export function detectPreset(s: GraphicsSettings): GraphicsPreset {
  for (const name of ['low', 'medium', 'high', 'ultra'] as const) {
    const p = PRESET_DEFS[name];
    if (s.shadows === p.shadows && s.shadowSize === p.shadowSize
      && s.shadowDistance === p.shadowDistance && s.reflectionMode === p.reflectionMode
      && s.drawDistance === p.drawDistance && s.lod === p.lod
      && s.lodDistance === p.lodDistance && s.density === p.density
      && s.pixelRatio === p.pixelRatio && s.exposure === p.exposure
      && s.toneMapping === p.toneMapping && s.envIntensity === p.envIntensity
      && s.fog === p.fog && s.fogDensity === p.fogDensity
      && s.fxaa === p.fxaa && s.postfx === p.postfx
      && s.roadReflections === p.roadReflections && s.reflectionStrength === p.reflectionStrength
      && s.puddleRipple === p.puddleRipple && s.reflectionEvery === p.reflectionEvery) return name;
  }
  return 'custom';
}

function bool(value: unknown): boolean {
  return value === true || value === 'true' || value === '1' || value === 1;
}

/** Обработчик всех ключей UI. Возвращает true, если значение действительно изменилось. */
export function applyGraphicsValue(s: GraphicsSettings, key: string, raw: unknown, hint: DeviceHint = {}): boolean {
  const before = JSON.stringify(s);
  if (key === 'preset') {
    const text = String(raw);
    if (text === 'auto') {
      Object.assign(s, copyPreset(detectAutoPreset(hint), true));
    } else if (text === 'low' || text === 'medium' || text === 'high' || text === 'ultra') {
      Object.assign(s, copyPreset(text));
    }
  } else if (key === 'shadows') {
    s.shadows = oneOf(raw, ['off', 'low', 'high', 'ultra'] as const, s.shadows);
  } else if (key === 'shadowSize') {
    s.shadowSize = oneOf(Number(raw), SHADOW_SIZES, s.shadowSize);
  } else if (key === 'shadowDistance') {
    s.shadowDistance = num(raw, s.shadowDistance, 30, 300);
  } else if (key === 'reflectionMode') {
    s.reflectionMode = oneOf(raw, ['off', 'static', 'pmrem'] as const, s.reflectionMode);
    s.reflections = s.reflectionMode !== 'off';
  } else if (key === 'reflections') {
    // Старый тумблер: выкл → off, вкл → static (PMREM выбирается пресетом).
    s.reflections = bool(raw);
    s.reflectionMode = s.reflections ? (s.reflectionMode === 'off' ? 'static' : s.reflectionMode) : 'off';
  } else if (key === 'drawDistance') {
    s.drawDistance = oneOf(Number(raw), DRAW_DISTANCES, s.drawDistance);
  } else if (key === 'lod') {
    s.lod = bool(raw);
  } else if (key === 'lodDistance') {
    s.lodDistance = num(raw, s.lodDistance, 60, 320);
  } else if (key === 'density') {
    s.density = oneOf(raw, ['low', 'medium', 'high'] as const, s.density);
  } else if (key === 'pixelRatio' || key === 'scale') {
    const legacy = key === 'scale' ? (Number(raw) === 0.75 ? 1 : Number(raw) === 1.25 ? 2 : null) : null;
    s.pixelRatio = oneOf(legacy ?? Number(raw), PIXEL_RATIOS, s.pixelRatio);
  } else if (key === 'lamps') {
    s.lamps = oneOf(Number(raw), [0, 2, 4, 6] as const, s.lamps);
  } else if (key === 'exposure') {
    s.exposure = oneOf(Number(raw), [1, 1.18] as const, s.exposure);
  } else if (key === 'hdrPlus') {
    s.hdrPlus = bool(raw);
  } else if (key === 'sharpness' || key === 'brightness') {
    s[key] = num(raw, s[key], -100, 100);
  } else if (key === 'bloom') {
    s.bloom = bool(raw);
  } else if (key === 'vignette') {
    s.vignette = num(raw, s.vignette, 0, 100);
  } else if (key === 'colorGrade') {
    s.colorGrade = num(raw, s.colorGrade, 0, 100);
  } else if (key === 'trafficExhaust') {
    s.trafficExhaust = bool(raw);
  } else if (key === 'toneMapping') {
    s.toneMapping = oneOf(raw, ['aces', 'linear', 'off'] as const, s.toneMapping);
  } else if (key === 'envIntensity') {
    s.envIntensity = num(raw, s.envIntensity, 0, 200);
  } else if (key === 'fog') {
    s.fog = bool(raw);
  } else if (key === 'fogDensity') {
    s.fogDensity = num(raw, s.fogDensity, 50, 200);
  } else if (key === 'fxaa') {
    s.fxaa = bool(raw);
  } else if (key === 'postfx') {
    s.postfx = bool(raw);
  } else if (key === 'roadReflections') {
    s.roadReflections = bool(raw);
  } else if (key === 'reflectionStrength') {
    s.reflectionStrength = num(raw, s.reflectionStrength, 0, 100);
  } else if (key === 'puddleRipple') {
    s.puddleRipple = num(raw, s.puddleRipple, 0, 100);
  } else if (key === 'reflectionEvery') {
    s.reflectionEvery = oneOf(Number(raw), [1, 2, 3] as const, s.reflectionEvery);
  } else {
    return false;
  }
  if (key !== 'preset') s.auto = false;
  s.preset = detectPreset(s);
  return JSON.stringify(s) !== before;
}

/**
 * Уровень адаптивного качества: 1 — как выбрано, 0.5 и 0 — сбрасываем самые
 * дорогие фичи. Пользовательские настройки при этом не перезаписываются.
 */
export function effectiveGraphics(s: GraphicsSettings, level: number): GraphicsSettings {
  const out: GraphicsSettings = { ...s };
  if (level >= 1) return out;
  if (level <= 0) {
    out.shadows = 'off';
    out.shadowSize = 512;
    out.reflectionMode = 'off';
    out.reflections = false;
    out.drawDistance = Math.min(out.drawDistance, 300);
    out.lod = true;
    out.lodDistance = Math.min(out.lodDistance, 110);
    out.density = 'low';
    out.pixelRatio = 1;
    out.lamps = Math.min(out.lamps, 2);
    out.bloom = false;
    out.vignette = 0;
    out.colorGrade = 0;
    out.envIntensity = Math.min(out.envIntensity, 40);
    out.fogDensity = Math.max(out.fogDensity, 130);
    out.fxaa = false;
    out.postfx = false;
    out.roadReflections = false;
    out.puddleRipple = 0;
  } else {
    if (out.shadows === 'ultra') out.shadows = 'high';
    out.shadowSize = Math.min(out.shadowSize, 1024) as GraphicsSettings['shadowSize'];
    out.shadowDistance = Math.min(out.shadowDistance, 90);
    if (out.reflectionMode === 'pmrem') out.reflectionMode = 'static';
    out.drawDistance = Math.min(out.drawDistance, 600);
    out.lodDistance = Math.min(out.lodDistance, 145);
    out.density = out.density === 'high' ? 'medium' : out.density;
    out.pixelRatio = Math.min(out.pixelRatio, 1.5) as GraphicsSettings['pixelRatio'];
    out.lamps = Math.min(out.lamps, 4);
    out.bloom = false;
    out.envIntensity = Math.min(out.envIntensity, 80);
    out.fxaa = false;
    out.roadReflections = false;
    out.puddleRipple = Math.min(out.puddleRipple, 25);
  }
  return out;
}
