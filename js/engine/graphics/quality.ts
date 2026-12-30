/**
 * Качество графики: пресеты, автоопределение и снижение по FPS.
 * Чистый модуль: никаких Three.js и DOM, чтобы проверять правила Node.
 */

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
type ShadowQuality = 'off' | 'low' | 'high' | 'ultra';
type ReflectionMode = 'off' | 'static' | 'pmrem';
type DetailDensity = 'low' | 'medium' | 'high';
type ToneMappingMode = 'aces' | 'linear' | 'off';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  /** Пресет выбран автоматически; в UI показываем пометку «авто». */
  auto: boolean;
  shadows: ShadowQuality;
  shadowSize: 512 | 1024 | 2048 | 4096;
  shadowDistance: number;
  reflections: boolean;
  reflectionMode: ReflectionMode;
  drawDistance: number;
  lod: boolean;
  lodDistance: number;
  density: DetailDensity;
  pixelRatio: 1 | 1.5 | 2;
  lamps: number;
  exposure: number;
  hdrPlus: boolean;
  sharpness: number;
  brightness: number;
  bloom: boolean;
  vignette: number;
  colorGrade: number;
  trafficExhaust: boolean;
  toneMapping: ToneMappingMode;
  envIntensity: number;
  fog: boolean;
  fogDensity: number;
  fxaa: boolean;
  postfx: boolean;
  /** Экранное затенение (контактные тени): только medium и выше. */
  ao: boolean;
  roadReflections: boolean;
  reflectionStrength: number;
  puddleRipple: number;
  reflectionEvery: 1 | 2 | 3;
}

export interface DeviceHint {
  cores?: number;
  dpr?: number;
  coarse?: boolean;
  webgl2?: boolean;
}

type PresetName = Exclude<GraphicsPreset, 'custom'>;

const PRESET_DEFS: Record<PresetName, Omit<GraphicsSettings, 'preset' | 'auto'>> = {
  low: {
    shadows: 'off',
    shadowSize: 512,
    shadowDistance: 60,
    reflections: false,
    reflectionMode: 'static',
    drawDistance: 300,
    lod: true,
    lodDistance: 110,
    density: 'low',
    pixelRatio: 1,
    lamps: 6,
    exposure: 1,
    hdrPlus: false,
    sharpness: 0,
    brightness: 0,
    bloom: false,
    vignette: 0,
    colorGrade: 0,
    trafficExhaust: true,
    toneMapping: 'linear',
    envIntensity: 60,
    fog: true,
    fogDensity: 120,
    fxaa: false,
    postfx: true,
    ao: false,
    roadReflections: false,
    reflectionStrength: 0,
    puddleRipple: 0,
    reflectionEvery: 3,
  },
  medium: {
    shadows: 'low',
    shadowSize: 1024,
    shadowDistance: 90,
    reflections: true,
    reflectionMode: 'static',
    drawDistance: 600,
    lod: true,
    lodDistance: 145,
    density: 'medium',
    pixelRatio: 1.5,
    lamps: 6,
    exposure: 1,
    hdrPlus: false,
    sharpness: 0,
    brightness: 0,
    bloom: false,
    vignette: 0,
    colorGrade: 0,
    trafficExhaust: true,
    toneMapping: 'aces',
    envIntensity: 85,
    fog: true,
    fogDensity: 100,
    fxaa: false,
    postfx: true,
    ao: true,
    roadReflections: false,
    reflectionStrength: 45,
    puddleRipple: 35,
    reflectionEvery: 2,
  },
  high: {
    shadows: 'high',
    shadowSize: 2048,
    shadowDistance: 140,
    reflections: true,
    reflectionMode: 'pmrem',
    drawDistance: 1000,
    lod: true,
    lodDistance: 200,
    density: 'high',
    pixelRatio: 2,
    lamps: 6,
    exposure: 1.18,
    hdrPlus: false,
    sharpness: 0,
    brightness: 0,
    bloom: true,
    vignette: 14,
    colorGrade: 20,
    trafficExhaust: true,
    toneMapping: 'aces',
    envIntensity: 100,
    fog: true,
    fogDensity: 100,
    fxaa: true,
    postfx: true,
    ao: true,
    roadReflections: true,
    reflectionStrength: 60,
    puddleRipple: 50,
    reflectionEvery: 2,
  },
  ultra: {
    shadows: 'ultra',
    shadowSize: 4096,
    shadowDistance: 200,
    reflections: true,
    reflectionMode: 'pmrem',
    drawDistance: 1500,
    lod: true,
    lodDistance: 260,
    density: 'high',
    pixelRatio: 2,
    lamps: 6,
    exposure: 1.18,
    hdrPlus: false,
    sharpness: 0,
    brightness: 0,
    bloom: true,
    vignette: 20,
    colorGrade: 30,
    trafficExhaust: true,
    toneMapping: 'aces',
    envIntensity: 115,
    fog: true,
    fogDensity: 90,
    fxaa: true,
    postfx: true,
    ao: true,
    roadReflections: true,
    reflectionStrength: 75,
    puddleRipple: 60,
    reflectionEvery: 1,
  },
};

export const SHADOW_SIZES = [512, 1024, 2048, 4096] as const;
export const DRAW_DISTANCES = [300, 600, 1000, 1500] as const;

const PRESET_NAMES = ['low', 'medium', 'high', 'ultra'] as const;
const CORE_PRESET_KEYS = [
  'shadows',
  'shadowSize',
  'shadowDistance',
  'reflectionMode',
  'drawDistance',
  'lod',
  'lodDistance',
  'density',
  'pixelRatio',
  'exposure',
  'toneMapping',
  'envIntensity',
  'fog',
  'fogDensity',
  'fxaa',
  'postfx',
  'ao',
  'roadReflections',
  'reflectionStrength',
  'puddleRipple',
  'reflectionEvery',
] as const;

/** Единые правила валидации полей для sanitizeGraphics и applyGraphicsValue. */
type BoolKey = 'lod' | 'hdrPlus' | 'bloom' | 'trafficExhaust' | 'fog' | 'fxaa' | 'postfx' | 'ao' | 'roadReflections';
const BOOL_KEYS: Record<BoolKey, true> = {
  lod: true,
  hdrPlus: true,
  bloom: true,
  trafficExhaust: true,
  fog: true,
  fxaa: true,
  postfx: true,
  ao: true,
  roadReflections: true,
};

type RangeKey =
  | 'shadowDistance'
  | 'lodDistance'
  | 'sharpness'
  | 'brightness'
  | 'vignette'
  | 'colorGrade'
  | 'envIntensity'
  | 'fogDensity'
  | 'reflectionStrength'
  | 'puddleRipple'
  | 'lamps';
const RANGE_RULES: Record<RangeKey, readonly [number, number]> = {
  shadowDistance: [30, 300],
  lodDistance: [60, 320],
  sharpness: [-100, 100],
  brightness: [-100, 100],
  vignette: [0, 100],
  colorGrade: [0, 100],
  envIntensity: [0, 200],
  fogDensity: [50, 200],
  reflectionStrength: [0, 100],
  puddleRipple: [0, 100],
  lamps: [0, 25],
};

type EnumKey =
  | 'shadows'
  | 'reflectionMode'
  | 'density'
  | 'toneMapping'
  | 'shadowSize'
  | 'drawDistance'
  | 'pixelRatio'
  | 'exposure'
  | 'reflectionEvery';
const ENUM_RULES: { [K in EnumKey]: { list: readonly GraphicsSettings[K][]; numeric?: boolean } } = {
  shadows: { list: ['off', 'low', 'high', 'ultra'] },
  reflectionMode: { list: ['off', 'static', 'pmrem'] },
  density: { list: ['low', 'medium', 'high'] },
  toneMapping: { list: ['aces', 'linear', 'off'] },
  shadowSize: { list: SHADOW_SIZES, numeric: true },
  drawDistance: { list: DRAW_DISTANCES, numeric: true },
  pixelRatio: { list: [1, 1.5, 2], numeric: true },
  exposure: { list: [1, 1.18], numeric: true },
  reflectionEvery: { list: [1, 2, 3], numeric: true },
};

const LEGACY_PRESETS: Record<string, PresetName> = {
  fast: 'low',
  balanced: 'medium',
  sharp: 'high',
  normal: 'low',
  dlss: 'high',
};

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function oneOf<T extends string | number>(value: unknown, list: readonly T[], fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

function bool(value: unknown): boolean {
  return value === true || value === 'true' || value === '1' || value === 1;
}

function legacyScaleToPixel(raw: unknown): number | null {
  const n = Number(raw);
  return n === 0.75 ? 1 : n === 1.25 ? 2 : null;
}

const isKeyOf = <T extends object>(table: T, key: string): key is Extract<keyof T, string> => Object.hasOwn(table, key);

function setEnum<K extends EnumKey>(s: GraphicsSettings, key: K, raw: unknown): void {
  const rule = ENUM_RULES[key];
  s[key] = oneOf<GraphicsSettings[K]>(rule.numeric ? Number(raw) : raw, rule.list, s[key]);
}

function setField(s: GraphicsSettings, key: string, raw: unknown): boolean {
  if (isKeyOf(BOOL_KEYS, key)) {
    s[key] = bool(raw);
    return true;
  }
  if (isKeyOf(RANGE_RULES, key)) {
    const [min, max] = RANGE_RULES[key];
    s[key] = num(raw, s[key], min, max);
    return true;
  }
  if (isKeyOf(ENUM_RULES, key)) {
    setEnum(s, key, raw);
    return true;
  }
  return false;
}

/** Авто-пресет без тяжёлых проверок: дешёвые сигналы доступны до создания рендерера. */
export function detectAutoPreset(hint: DeviceHint = {}): 'low' | 'medium' | 'high' {
  const cores = num(hint.cores, 4, 1, 64);
  const dpr = num(hint.dpr, 1, 0.5, 5);
  if (hint.coarse || cores <= 4) return 'low';
  if (cores >= 8 && dpr <= 2 && hint.webgl2 !== false) return 'high';
  return 'medium';
}

export function copyPreset(name: PresetName, auto = false): GraphicsSettings {
  return { preset: name, auto, ...PRESET_DEFS[name] };
}

export function sanitizeGraphics(raw: unknown): GraphicsSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const legacyPreset = typeof src.preset === 'string' ? LEGACY_PRESETS[src.preset] : undefined;
  const preset = oneOf<GraphicsPreset>(legacyPreset || src.preset, [...PRESET_NAMES, 'custom'], 'medium');
  const out = copyPreset(preset === 'custom' ? 'medium' : preset, src.auto === true || src.auto === 'true');

  for (const key of Object.keys(out)) {
    if (key === 'preset' || key === 'auto' || src[key] === undefined) continue;
    if (key === 'reflections') out.reflections = bool(src.reflections);
    else setField(out, key, key === 'lamps' && Number(src[key]) === 50 ? 6 : src[key]);
  }
  const legacyPixel = legacyScaleToPixel(src.scale);
  if (legacyPixel != null) setField(out, 'pixelRatio', legacyPixel);
  if (out.reflectionMode === 'off' && out.reflections) out.reflectionMode = 'static';
  out.preset = detectPreset(out);
  return out;
}

/** Пресет считается своим, если изменён один из «ядерных» параметров. */
export function detectPreset(s: GraphicsSettings): GraphicsPreset {
  for (const name of PRESET_NAMES) {
    if (CORE_PRESET_KEYS.every((k) => s[k] === PRESET_DEFS[name][k])) return name;
  }
  return 'custom';
}

/** Обработчик всех ключей UI. Возвращает true, если значение действительно изменилось. */
export function applyGraphicsValue(s: GraphicsSettings, key: string, raw: unknown, hint: DeviceHint = {}): boolean {
  const before = JSON.stringify(s);
  if (key === 'preset') {
    const text = String(raw);
    if (text === 'auto') Object.assign(s, copyPreset(detectAutoPreset(hint), true));
    else if (PRESET_NAMES.includes(text as PresetName)) Object.assign(s, copyPreset(text as PresetName));
  } else if (key === 'reflectionMode') {
    setField(s, 'reflectionMode', raw);
    s.reflections = s.reflectionMode !== 'off';
  } else if (key === 'reflections') {
    s.reflections = bool(raw);
    s.reflectionMode = s.reflections ? (s.reflectionMode === 'off' ? 'static' : s.reflectionMode) : 'off';
  } else if (key === 'scale') {
    setField(s, 'pixelRatio', legacyScaleToPixel(raw) ?? raw);
  } else if (!setField(s, key, raw)) {
    return false;
  }
  if (key !== 'preset') s.auto = false;
  s.preset = detectPreset(s);
  return JSON.stringify(s) !== before;
}

/**
 * Уровень адаптивного качества: 1 — как выбрано, 0.5 и 0 — снижаем нагрузку.
 * Снижение трогает ТОЛЬКО то, что меняется на ходу без пересборки шейдеров.
 */
export function effectiveGraphics(s: GraphicsSettings, level: number): GraphicsSettings {
  const out: GraphicsSettings = { ...s };
  if (level >= 1) return out;
  out.bloom = false;
  if (level <= 0) {
    out.pixelRatio = 1;
    out.fxaa = false;
    out.reflectionEvery = 3;
    out.lodDistance = Math.min(out.lodDistance, 110);
  } else {
    out.pixelRatio = Math.min(out.pixelRatio, 1.5) as GraphicsSettings['pixelRatio'];
    out.reflectionEvery = Math.max(out.reflectionEvery, 2) as GraphicsSettings['reflectionEvery'];
    out.lodDistance = Math.min(out.lodDistance, 145);
  }
  return out;
}

/* ---------- Ярус материалов ---------- */

export type MaterialTier = 'lite' | 'pbr';

/** 'lite' — Lambert без окружения (где нет ни теней, ни PMREM), 'pbr' — MeshStandard. */
export function materialTier(s: GraphicsSettings): MaterialTier {
  return s.shadows === 'off' && s.reflectionMode !== 'pmrem' ? 'lite' : 'pbr';
}

/** Число образцов SSAO: 32 для High/Ultra (и custom с high/ultra тенями или PMREM), 16 для Medium. */
export function aoSamplesFor(s: GraphicsSettings): 16 | 32 {
  if (s.preset === 'high' || s.preset === 'ultra') return 32;
  if (s.preset === 'custom' && (s.shadows === 'high' || s.shadows === 'ultra' || s.reflectionMode === 'pmrem')) {
    return 32;
  }
  return 16;
}

/** Полуширина ортокамеры теней солнца по настройке shadowDistance (60…200 м). */
export function shadowHalfWidth(shadowDistance: number): number {
  const dist = Number.isFinite(shadowDistance) && shadowDistance > 0 ? shadowDistance : 90;
  return Math.min(68, Math.max(24, dist * 0.34));
}

/* ---------- Регулятор нагрузки (автокачество) ---------- */

const GOVERNOR_WINDOW_S = 2;
const GOVERNOR_LOW_FPS = 40;
const GOVERNOR_HIGH_FPS = 55;
const GOVERNOR_DOWN_AFTER = 2;
const GOVERNOR_UP_AFTER = 5;
const GOVERNOR_COOLDOWN_S = 8;
const GOVERNOR_HITCH_S = 0.25;

export type LoadLevel = 0 | 0.5 | 1;

export interface GovernorState {
  level: LoadLevel;
  time: number;
  frames: number;
  low: number;
  high: number;
  cooldown: number;
}

export function createGovernor(level: LoadLevel = 1): GovernorState {
  return { level, time: 0, frames: 0, low: 0, high: 0, cooldown: GOVERNOR_COOLDOWN_S };
}

/** Шаг регулятора на кадр с гистерезисом и паузой после смены уровня. */
export function stepGovernor(g: GovernorState, dt: number): LoadLevel | null {
  if (!(dt > 0) || dt > GOVERNOR_HITCH_S) return null;
  g.time += dt;
  g.frames += 1;
  if (g.cooldown > 0) g.cooldown -= dt;
  if (g.time < GOVERNOR_WINDOW_S) return null;
  const fps = g.frames / g.time;
  g.time = 0;
  g.frames = 0;
  if (fps < GOVERNOR_LOW_FPS) {
    g.low += 1;
    g.high = 0;
  } else if (fps > GOVERNOR_HIGH_FPS) {
    g.high += 1;
    g.low = 0;
  } else {
    g.low = 0;
    g.high = 0;
  }
  if (g.cooldown > 0) return null;
  let next: LoadLevel | null = null;
  if (g.low >= GOVERNOR_DOWN_AFTER && g.level > 0) next = g.level === 1 ? 0.5 : 0;
  else if (g.high >= GOVERNOR_UP_AFTER && g.level < 1) next = g.level === 0 ? 0.5 : 1;
  if (next == null) return null;
  g.level = next;
  g.low = 0;
  g.high = 0;
  g.cooldown = GOVERNOR_COOLDOWN_S;
  return next;
}

/** Сброс замера (пауза, меню, вкладка скрыта): старые кадры не в счёт. */
export function resetGovernorWindow(g: GovernorState): void {
  g.time = 0;
  g.frames = 0;
}
