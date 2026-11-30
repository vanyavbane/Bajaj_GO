/**
 * Бодикам: настройки первого лица и лёгкого «рукопожатия» камеры.
 * Чистый модуль: значения и границы, без DOM и Three.js.
 */

export interface BodycamSettings {
  /** Форсировать вид от первого лица, даже если выбран third. */
  firstPerson: boolean;
  /** Включать эффекты бодикама в первом лице. */
  enabled: boolean;
  fov: number;
  shake: number;
  grain: number;
  vignette: number;
  distortion: number;
  color: number;
}

export const BODYCAM_DEFAULTS: BodycamSettings = {
  firstPerson: false,
  enabled: false,
  fov: 85,
  shake: 28,
  grain: 16,
  vignette: 30,
  distortion: 18,
  color: 35
};

export const BODYCAM_LIMITS = {
  fov: [60, 160],
  shake: [0, 100],
  grain: [0, 100],
  vignette: [0, 100],
  distortion: [0, 100],
  color: [0, 100]
} as const;

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function bool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === 'true' || value === '1' || value === 1) return true;
  if (value === false || value === 'false' || value === '0' || value === 0) return false;
  return fallback;
}

export function sanitizeBodycam(raw: unknown): BodycamSettings {
  const src = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    firstPerson: bool(src.firstPerson, BODYCAM_DEFAULTS.firstPerson),
    enabled: bool(src.enabled, BODYCAM_DEFAULTS.enabled),
    fov: num(src.fov, BODYCAM_DEFAULTS.fov, BODYCAM_LIMITS.fov[0], BODYCAM_LIMITS.fov[1]),
    shake: num(src.shake, BODYCAM_DEFAULTS.shake, 0, 100),
    grain: num(src.grain, BODYCAM_DEFAULTS.grain, 0, 100),
    vignette: num(src.vignette, BODYCAM_DEFAULTS.vignette, 0, 100),
    distortion: num(src.distortion, BODYCAM_DEFAULTS.distortion, 0, 100),
    color: num(src.color, BODYCAM_DEFAULTS.color, 0, 100)
  };
}

/** Возвращает true, если значение изменилось. */
export function applyBodycamValue(s: BodycamSettings, key: string, raw: unknown): boolean {
  if (!(key in BODYCAM_DEFAULTS)) return false;
  const next = sanitizeBodycam({ ...s, [key]: raw });
  const changed = JSON.stringify(next) !== JSON.stringify(s);
  Object.assign(s, next);
  return changed;
}

/** Амплитуды подобраны так, чтобы дрожание не укачивало. */
export function bodycamShake(shake: number) {
  return {
    pos: (shake / 100) * 0.012,
    rot: (shake / 100) * 0.0032,
    breath: (shake / 100) * 0.004
  };
}
