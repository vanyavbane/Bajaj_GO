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
  owned: string[];
  installed: string[];
}
export interface WearData {
  pads: number;
  oil: number;
  plugs: number;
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

/** Тюнинг по id мотоцикла: купленные и установленные детали. */
export const BikeTuning = v.record(
  v.string(),
  v.object({
    owned: v.optional(v.array(v.string()), []),
    installed: v.optional(v.array(v.string()), []),
  })
) as v.GenericSchema<unknown, Record<string, TuningRecordData>>;

/** Пробег по id мотоцикла, метры. */
export const Mileage: v.GenericSchema<unknown, Record<string, number>> = v.record(v.string(), meters);

/** Пройденные метры каждой детали с момента замены. */
export const Wear = v.object({
  pads: v.optional(meters, 0),
  oil: v.optional(meters, 0),
  plugs: v.optional(meters, 0),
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
  /** Метры в тоннелях. */
  tunnelDistanceM: number;
  maxCombo: number;
  maxSpeedKmh: number;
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
  tunnelDistanceM: counter,
  maxCombo: counter,
  maxSpeedKmh: counter,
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
