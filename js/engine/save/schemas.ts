/* =========================================================================
 * СХЕМЫ СОХРАНЕНИЙ
 * -------------------------------------------------------------------------
 * Форма данных в localStorage — одно описание (valibot): из него и проверка,
 * и тип. Битое или старое сохранение не превращается молча в объект не той
 * формы: readSave() в js/storage.ts проверяет по схеме, при несовпадении
 * берёт значение по умолчанию и кладёт исходник в резервный ключ.
 *
 * Чистый модуль: без DOM и localStorage, проверяется в Node (schemas.check.ts).
 * ========================================================================= */
import * as v from 'valibot';

/** Неотрицательное конечное число (метры, деньги). */
const meters = v.pipe(v.number(), v.finite(), v.minValue(0));

/*
 * Тип данных записан явно и привязан к схеме (as GenericSchema<unknown, T>):
 * нестрогий JS-код получает точный тип без перевывода — в нестрогом режиме
 * valibot не видит, что у поля со значением по умолчанию оно есть всегда.
 * Что умолчания подставляются, проверяет schemas.check.ts.
 */
export interface TuningRecordData {
  /** Накопленные покупки по id улучшения (до установки). */
  purchased: Record<string, number>;
  /** Установленные на мотоцикл улучшения: id → число установок (1 — установлено). */
  installed: Record<string, number>;
}
export interface WearData {
  pads: number;
  oil: number;
  plugs: number;
  filter: number;
}
export interface OrderData {
  restaurant: string;
  remainingM: number;
  timeLimit: number;
  timeLeft: number;
  baseReward: number;
  penaltyApplied: boolean;
}

/** Купленные мотоциклы: список id. */
export const OwnedBikes: v.GenericSchema<unknown, string[]> = v.array(v.string());

/** Тюнинг по id мотоцикла: накопленные покупки и установленные детали. */
const upgradeCounts = v.record(v.string(), v.fallback(v.optional(meters, 0), 0));
export const BikeTuning = v.record(
  v.string(),
  v.object({
    purchased: v.optional(upgradeCounts, () => ({})),
    installed: v.optional(upgradeCounts, () => ({})),
  })
) as v.GenericSchema<unknown, Record<string, TuningRecordData>>;

/** Универсальные ремонтные запчасти в общем запасе игрока. */
export const RepairParts: v.GenericSchema<unknown, number> = v.fallback(v.optional(meters, 0), 0);

/** Склад дорожного хлама и запчастей по семействам мотоциклов: id предмета → количество. */
export const LootStash: v.GenericSchema<unknown, Record<string, number>> = v.record(
  v.string(),
  v.fallback(v.optional(v.pipe(v.number(), v.integer(), v.minValue(0)), 0), 0)
);

/** Пробег по id мотоцикла, метры. */
export const Mileage: v.GenericSchema<unknown, Record<string, number>> = v.record(v.string(), meters);

/** Пройденные метры каждой детали с момента замены. */
export const Wear = v.object({
  pads: v.optional(meters, 0),
  oil: v.optional(meters, 0),
  plugs: v.optional(meters, 0),
  filter: v.optional(meters, 0),
}) as v.GenericSchema<unknown, WearData>;

/** Активный заказ на доставку. */
export const Order = v.nullable(
  v.object({
    restaurant: v.pipe(v.string(), v.minLength(1)),
    remainingM: v.optional(meters, 0),
    timeLimit: v.optional(v.pipe(v.number(), v.finite(), v.minValue(1)), 30),
    timeLeft: v.optional(v.pipe(v.number(), v.finite()), 0),
    baseReward: v.optional(v.pipe(v.number(), v.finite(), v.minValue(1)), 100),
    penaltyApplied: v.optional(v.boolean(), false),
  })
) as v.GenericSchema<unknown, OrderData | null>;

/** Счётчик: битое значение — ноль, остальные поля при этом целы. */
const counter = v.fallback(v.optional(meters, 0), 0);

/** Счётчики игрока за всё время: из них считаются достижения. */
export interface PlayerStats {
  flightDistanceM: number;
  wheelieDistanceM: number;
  stoppieDistanceM: number;
  /** Сальто с приземлением на колёса. */
  flips: number;
  /** Метры в тоннелях. */
  tunnelDistanceM: number;
  maxCombo: number;
  maxSpeedKmh: number;
  /** Самое долгое непрерывное удержание распердола на максимуме, с. */
  maxOverdriveHoldS: number;
  stoRepairs: number;
  fuelTowCalls: number;
  fuelTowRefusals: number;
  bikesBought: number;
  successfulDeliveries: number;
  /** Съезды на развязке. */
  rampChoices: number;
  /** Чирки о борта машин и кромку дороги. */
  chirks: number;
  /** Метры и посещения по id биома. */
  biomeDistanceM: Record<string, number>;
  biomesVisited: Record<string, boolean>;
}

export const PlayerStatsSave = v.object({
  flightDistanceM: counter,
  wheelieDistanceM: counter,
  stoppieDistanceM: counter,
  flips: counter,
  tunnelDistanceM: counter,
  maxCombo: counter,
  maxSpeedKmh: counter,
  maxOverdriveHoldS: counter,
  stoRepairs: counter,
  fuelTowCalls: counter,
  fuelTowRefusals: counter,
  bikesBought: counter,
  successfulDeliveries: counter,
  rampChoices: counter,
  chirks: counter,
  biomeDistanceM: v.fallback(
    v.optional(v.record(v.string(), counter), () => ({})),
    () => ({})
  ),
  biomesVisited: v.fallback(
    v.optional(v.record(v.string(), v.fallback(v.boolean(), false)), () => ({})),
    () => ({})
  ),
}) as v.GenericSchema<unknown, PlayerStats>;

export const emptyStats = (): PlayerStats => v.parse(PlayerStatsSave, {});

const DEFAULT_OUTFIT_HEX = '#111111';
const outfitHex = v.fallback(
  v.optional(v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/i), v.toLowerCase()), DEFAULT_OUTFIT_HEX),
  DEFAULT_OUTFIT_HEX
);

/** Цвета экипировки. */
export interface OutfitColors {
  helmet: string;
  jacket: string;
  pants: string;
  boots: string;
}
export const Outfit = v.object({
  helmet: outfitHex,
  jacket: outfitHex,
  pants: outfitHex,
  boots: outfitHex,
}) as v.GenericSchema<unknown, OutfitColors>;

export const defaultOutfit = (): OutfitColors => v.parse(Outfit, {});

/** Наклейка на мотоцикле: точка и нормаль в его локальных координатах. */
export interface StickerPlacement {
  uid: string;
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

/** Кастомизация мотоцикла: цвет кузова (null — заводской), наклейки и id деталей. */
export interface BikeCustomization {
  color: number | null;
  stickers: StickerPlacement[];
  exhaust: string;
  headlight: string;
  tires: string;
  smokeColor: string;
}

const coord = v.pipe(v.number(), v.finite());
const Sticker = v.object({
  uid: v.pipe(v.string(), v.minLength(1)),
  id: v.pipe(v.string(), v.minLength(1)),
  x: coord,
  y: coord,
  z: coord,
  nx: v.optional(coord, 1),
  ny: v.optional(coord, 0),
  nz: v.optional(coord, 0),
});
/** Список, где битая запись выпадает сама и не тянет за собой остальные. */
const listOf = <T>(item: v.GenericSchema<unknown, T>) =>
  v.pipe(
    v.array(v.fallback(v.nullable(item), null)),
    v.transform((items) => items.filter((x): x is NonNullable<typeof x> => x !== null))
  );
const idOr = (id: string) => v.fallback(v.optional(v.string(), id), id);

const BikeLook = v.object({
  color: v.fallback(
    v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(0xffffff))), null),
    null
  ),
  stickers: v.fallback(
    v.optional(listOf(Sticker), () => []),
    () => []
  ),
  exhaust: idOr('stock'),
  headlight: idOr('halogen'),
  tires: idOr('road'),
  smokeColor: idOr('gray'),
}) as v.GenericSchema<unknown, BikeCustomization>;

export const defaultLook = (): BikeCustomization => v.parse(BikeLook, {});

/** Кастомизация всех мотоциклов и купленные наклейки. */
export const CustomizationSave = v.object({
  bikeCustomization: v.optional(v.record(v.string(), BikeLook), () => ({})),
  ownedStickers: v.fallback(
    v.optional(listOf(v.string()), () => []),
    () => []
  ),
}) as v.GenericSchema<unknown, { bikeCustomization: Record<string, BikeCustomization>; ownedStickers: string[] }>;

/** Сезонный пропуск: уровень и метры внутри него, забранные награды, жетоны. */
export const SEASON_MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const SEASON_PASS_MAX_LEVEL = 21;

export interface SeasonPassState {
  level: number;
  progressM: number;
  /** Месяц сезона, «2026-12». Пустая строка — сезон ещё не начат. */
  lastResetMonth: string;
  claimed: Record<string, boolean>;
  freeTuningTokens: number;
  towTokens: number;
}
const whole = v.fallback(v.optional(v.pipe(v.number(), v.integer(), v.minValue(0)), 0), 0);
const clampedSeasonLevel = v.fallback(
  v.optional(
    v.pipe(
      v.number(),
      v.integer(),
      v.minValue(0),
      v.transform((n) => Math.min(SEASON_PASS_MAX_LEVEL, n))
    ),
    0
  ),
  0
);
export const SeasonPassSave = v.object({
  level: clampedSeasonLevel,
  progressM: counter,
  lastResetMonth: v.fallback(v.optional(v.pipe(v.string(), v.regex(SEASON_MONTH_KEY_RE)), ''), ''),
  claimed: v.fallback(
    v.optional(v.record(v.string(), v.fallback(v.boolean(), false)), () => ({})),
    () => ({})
  ),
  freeTuningTokens: whole,
  towTokens: whole,
}) as v.GenericSchema<unknown, SeasonPassState>;

export const emptySeason = (): SeasonPassState => v.parse(SeasonPassSave, {});

/* ------------------------------------------------------------------ */
/* Ежедневные задания (js/dailyQuests.ts)                              */
/* ------------------------------------------------------------------ */

/** Сохранение ежедневных заданий (bajajGO_dailyQuests, v1). */
export interface DailyQuestProgressData {
  /** Дата YYYY-MM-DD → id квеста → прогресс (км, Count, %). */
  progress: Record<string, Record<string, number>>;
  /** Забранные награды: дата YYYY-MM-DD → список id квестов. */
  claimed: Record<string, string[]>;
  /** Серия дней: +1 при закрытии ≥2 из 3 квестов за день. */
  streak: number;
  /** Дата, когда серия последний раз обновлялась (чтобы не начислять дважды). */
  streakDate: string;
  /** Дней подряд с входом (для лестницы ежедневного бонуса). */
  loginStreak: number;
  /** Дата последнего входа YYYY-MM-DD. */
  lastLoginDate: string;
  /** Дата забранного ежедневного бонуса YYYY-MM-DD (пустая — не сегодня). */
  loginBonusClaimed: string;
  /** Дни с ≥2 закрытыми квестами за текущую неделю (YYYY-MM-DD, до 7). */
  weekDays: string[];
  /** Неделя, к которой привязан weekDays (ISO-неделя, напр. 2026-W52). */
  weeklyKey: string;
  /** Максимальная скорость за день, км/ч (для рекордов). */
  maxSpeedToday: number;
  /** Дистанция за день, метры (для рекордов). */
  distanceToday: number;
  /** Личные рекорды за всё время (для квестов-сюрпризов). */
  bestDistanceM: number;
  bestSpeedKmh: number;
  bestRampHeightM: number;
  bestRampDistanceM: number;
}

/** Схема bajajGO_dailyQuests (v1). Все поля со значениями по умолчанию. */
export const DailyQuestsSave = v.object({
  progress: v.fallback(
    v.optional(v.record(v.string(), v.record(v.string(), v.fallback(v.optional(meters, 0), 0))), () => ({})),
    () => ({})
  ),
  claimed: v.fallback(
    v.optional(v.record(v.string(), v.fallback(v.optional(v.array(v.string()), []), [])), () => ({})),
    () => ({})
  ),
  streak: whole,
  streakDate: v.fallback(v.optional(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/)), ''), ''),
  loginStreak: whole,
  lastLoginDate: v.fallback(v.optional(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/)), ''), ''),
  loginBonusClaimed: v.fallback(v.optional(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/)), ''), ''),
  weekDays: v.fallback(
    v.optional(v.array(v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/))), () => []),
    () => []
  ),
  weeklyKey: v.fallback(v.optional(v.pipe(v.string(), v.regex(/^\d{4}-W\d{2}$/)), ''), ''),
  maxSpeedToday: v.fallback(v.optional(v.pipe(v.number(), v.finite()), 0), 0),
  distanceToday: counter,
  bestDistanceM: v.fallback(v.optional(v.pipe(v.number(), v.finite()), 0), 0),
  bestSpeedKmh: v.fallback(v.optional(v.pipe(v.number(), v.finite()), 0), 0),
  bestRampHeightM: v.fallback(v.optional(v.pipe(v.number(), v.finite()), 0), 0),
  bestRampDistanceM: v.fallback(v.optional(v.pipe(v.number(), v.finite()), 0), 0),
}) as v.GenericSchema<unknown, DailyQuestProgressData>;

export const emptyDailyQuestsData = (): DailyQuestProgressData => v.parse(DailyQuestsSave, {});

/** Угол обзора и высота глаза в кокпите. Нет поля — значение по умолчанию. */
export interface CamProfileData {
  fov?: number;
  height?: number;
}
const maybeNumber = v.fallback(v.optional(coord), undefined);
export const CamProfiles = v.record(v.string(), v.object({ fov: maybeNumber, height: maybeNumber })) as v.GenericSchema<
  unknown,
  Record<string, CamProfileData>
>;

/** Нулевое положение телефона для управления наклоном. */
export interface TiltCalibration {
  beta: number;
  gamma: number;
  /** Когда откалиброван, мс. */
  calibratedAt: number;
  axis: 'beta' | 'gamma';
  /** Поворот экрана, при котором калибровали. */
  angle: number;
}
export const Calibration = v.nullable(
  v.object({
    beta: coord,
    gamma: coord,
    calibratedAt: meters,
    axis: v.picklist(['beta', 'gamma']),
    angle: coord,
  })
) as v.GenericSchema<unknown, TiltCalibration | null>;

/** Результат проверки: данные по схеме или причина, почему не подошли. */
export type Checked<T> = { ok: true; value: T; reason?: undefined } | { ok: false; value?: undefined; reason: string };

/** Проверяет уже разобранный JSON по схеме. */
export function checkSave<S extends v.GenericSchema>(schema: S, data: unknown): Checked<v.InferOutput<S>> {
  const r = v.safeParse(schema, data);
  if (r.success) return { ok: true, value: r.output };
  const issue = r.issues[0];
  const where = issue.path?.map((p) => String(p.key)).join('.') || 'корень';
  return { ok: false, reason: `${where}: ${issue.message}` };
}
