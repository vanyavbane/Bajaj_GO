/**
 * Чистая логика ежедневных заданий: пулы из 27 квестов, детерминированный выбор
 * по дате (FNV-1a), лестница бонусов за вход, серия дней, ISO-неделя и очистка
 * устаревших записей. Без DOM и localStorage — проверяется в Node (`dailyQuests.check.ts`).
 */

import type { DailyQuestProgressData } from '../save/schemas.ts';

type DailyQuestCategory = 'road' | 'garage' | 'surprise';
type DailyQuestUnit = 'km' | 'count' | 'pct' | 'trip';

export interface DailyQuestCatalogDef {
  id: string;
  category: DailyQuestCategory;
  title: string;
  desc: string;
  reward: number;
  target: number;
  unit: DailyQuestUnit;
}

type RawQuest = Omit<DailyQuestCatalogDef, 'reward'>;

const ROAD_QUESTS: readonly RawQuest[] = [
  { id: 'long_haul', category: 'road', title: 'questTitleLongHaul', desc: 'questDescLongHaul', target: 15, unit: 'km' },
  {
    id: 'biome_shift',
    category: 'road',
    title: 'questTitleBiomeShift',
    desc: 'questDescBiomeShift',
    target: 3,
    unit: 'count',
  },
  {
    id: 'tunnel_day',
    category: 'road',
    title: 'questTitleTunnelDay',
    desc: 'questDescTunnelDay',
    target: 5,
    unit: 'km',
  },
  {
    id: 'bridge_run',
    category: 'road',
    title: 'questTitleBridgeRun',
    desc: 'questDescBridgeRun',
    target: 8,
    unit: 'km',
  },
  {
    id: 'city_patrol',
    category: 'road',
    title: 'questTitleCityPatrol',
    desc: 'questDescCityPatrol',
    target: 10,
    unit: 'km',
  },
  {
    id: 'mkad_marathon',
    category: 'road',
    title: 'questTitleMkadMarathon',
    desc: 'questDescMkadMarathon',
    target: 20,
    unit: 'km',
  },
  {
    id: 'embankment',
    category: 'road',
    title: 'questTitleEmbankment',
    desc: 'questDescEmbankment',
    target: 6,
    unit: 'km',
  },
  {
    id: 'interchange',
    category: 'road',
    title: 'questTitleInterchange',
    desc: 'questDescInterchange',
    target: 3,
    unit: 'count',
  },
  { id: 'in_flow', category: 'road', title: 'questTitleInFlow', desc: 'questDescInFlow', target: 10, unit: 'km' },
  {
    id: 'near_traffic',
    category: 'road',
    title: 'questTitleNearTraffic',
    desc: 'questDescNearTraffic',
    target: 4,
    unit: 'km',
  },
  {
    id: 'top_speed',
    category: 'road',
    title: 'questTitleTopSpeed',
    desc: 'questDescTopSpeed',
    target: 3,
    unit: 'count',
  },
  {
    id: 'jump_ramp',
    category: 'road',
    title: 'questTitleJumpRamp',
    desc: 'questDescJumpRamp',
    target: 2,
    unit: 'count',
  },
  { id: 'no_crash', category: 'road', title: 'questTitleNoCrash', desc: 'questDescNoCrash', target: 12, unit: 'km' },
];

const GARAGE_QUESTS: readonly RawQuest[] = [
  {
    id: 'planned_to',
    category: 'garage',
    title: 'questTitlePlannedTo',
    desc: 'questDescPlannedTo',
    target: 1,
    unit: 'count',
  },
  {
    id: 'clean_bike',
    category: 'garage',
    title: 'questTitleCleanBike',
    desc: 'questDescCleanBike',
    target: 100,
    unit: 'pct',
  },
  {
    id: 'handyman',
    category: 'garage',
    title: 'questTitleHandyman',
    desc: 'questDescHandyman',
    target: 2,
    unit: 'count',
  },
  {
    id: 'new_look',
    category: 'garage',
    title: 'questTitleNewLook',
    desc: 'questDescNewLook',
    target: 1,
    unit: 'count',
  },
  { id: 'fitting', category: 'garage', title: 'questTitleFitting', desc: 'questDescFitting', target: 1, unit: 'count' },
  {
    id: 'economist',
    category: 'garage',
    title: 'questTitleEconomist',
    desc: 'questDescEconomist',
    target: 500,
    unit: 'pct',
  },
  {
    id: 'tuning_exp',
    category: 'garage',
    title: 'questTitleTuningExp',
    desc: 'questDescTuningExp',
    target: 5,
    unit: 'km',
  },
  {
    id: 'full_tank',
    category: 'garage',
    title: 'questTitleFullTank',
    desc: 'questDescFullTank',
    target: 1,
    unit: 'count',
  },
];

const SURPRISE_QUESTS: readonly RawQuest[] = [
  {
    id: 'rain_tunnel',
    category: 'surprise',
    title: 'questTitleRainTunnel',
    desc: 'questDescRainTunnel',
    target: 2,
    unit: 'km',
  },
  {
    id: 'wet_asphalt',
    category: 'surprise',
    title: 'questTitleWetAsphalt',
    desc: 'questDescWetAsphalt',
    target: 6,
    unit: 'km',
  },
  {
    id: 'bridge_streak',
    category: 'surprise',
    title: 'questTitleBridgeStreak',
    desc: 'questDescBridgeStreak',
    target: 5,
    unit: 'km',
  },
  {
    id: 'biome_cross',
    category: 'surprise',
    title: 'questTitleBiomeCross',
    desc: 'questDescBiomeCross',
    target: 3,
    unit: 'count',
  },
  {
    id: 'personal_best',
    category: 'surprise',
    title: 'questTitlePersonalBest',
    desc: 'questDescPersonalBest',
    target: 1,
    unit: 'trip',
  },
  {
    id: 'ramp_record',
    category: 'surprise',
    title: 'questTitleRampRecord',
    desc: 'questDescRampRecord',
    target: 1,
    unit: 'trip',
  },
];

/** Награда квеста: 40..90 ₽. Сумма трёх за день гарантированно ≤ 250 ₽ (макс. 75+70+90 = 235). */
export const DAILY_QUEST_REWARDS: Readonly<Record<string, number>> = {
  long_haul: 60,
  biome_shift: 50,
  tunnel_day: 55,
  bridge_run: 65,
  city_patrol: 60,
  mkad_marathon: 75,
  embankment: 50,
  interchange: 45,
  in_flow: 65,
  near_traffic: 70,
  top_speed: 55,
  jump_ramp: 60,
  no_crash: 75,
  planned_to: 50,
  clean_bike: 40,
  handyman: 55,
  new_look: 45,
  fitting: 40,
  economist: 60,
  tuning_exp: 70,
  full_tank: 45,
  rain_tunnel: 75,
  wet_asphalt: 65,
  bridge_streak: 75,
  biome_cross: 70,
  personal_best: 90,
  ramp_record: 80,
};

/** Все 27 квестов каталога (для валидации и тестов). */
export const ALL_DAILY_QUESTS: readonly DailyQuestCatalogDef[] = [
  ...ROAD_QUESTS,
  ...GARAGE_QUESTS,
  ...SURPRISE_QUESTS,
].map((q) => ({ ...q, reward: DAILY_QUEST_REWARDS[q.id] ?? 40 }));

/** Лестница ежедневного бонуса за вход: дни 1..7 → 10→15→20→25→30→35→50 ₽ (сумма 185). */
export const LOGIN_BONUS_LADDER: readonly number[] = [10, 15, 20, 25, 30, 35, 50];

/** Храним историю прогресса не дольше 14 дней, чтобы сохранение не росло бесконечно. */
const HISTORY_KEEP_DAYS = 14;

/** Детерминированный хеш строки (FNV-1a 32 бита). */
function hashDateKey(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Локальная дата YYYY-MM-DD. */
export function localDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** ISO-неделя YYYY-Www — для недельного прогресса. */
export function isoWeekKey(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Квесты дня: по одному из каждой категории, детерминированно от даты. */
export function dailyQuestsForDate(date: string): DailyQuestCatalogDef[] {
  const h = hashDateKey(date);
  const road = ROAD_QUESTS[h % ROAD_QUESTS.length];
  const garage = GARAGE_QUESTS[(h >>> 5) % GARAGE_QUESTS.length];
  const surprise = SURPRISE_QUESTS[(h >>> 11) % SURPRISE_QUESTS.length];
  return [road, garage, surprise].map((q) => ({ ...q, reward: DAILY_QUEST_REWARDS[q.id] ?? 40 }));
}

/**
 * Бонус за вход для 1-based дня серии (`1 → 10 ₽`, `2 → 15 ₽`, …, `7+ → 50 ₽`).
 * Индекс зажат в `[0, LOGIN_BONUS_LADDER.length - 1]`.
 */
export function loginBonusForDay(dayNumber: number): number {
  const idx = Math.min(Math.max(Math.floor(dayNumber) - 1, 0), LOGIN_BONUS_LADDER.length - 1);
  return LOGIN_BONUS_LADDER[idx];
}

/** Какой день серии входов будет засчитан сегодня (для точного совпадения превью в UI и выплаты). */
export function nextLoginStreakDay(
  saved: Pick<DailyQuestProgressData, 'lastLoginDate' | 'loginStreak' | 'loginBonusClaimed'>,
  date: string,
  yesterday: string
): number {
  if (saved.loginBonusClaimed === date) return Math.max(saved.loginStreak, 1);
  if (saved.lastLoginDate === yesterday) return Math.max(saved.loginStreak, 0) + 1;
  if (saved.lastLoginDate === date) return Math.max(saved.loginStreak, 1);
  return 1;
}

/** Пересчитывает серию и ISO-неделю: +1 день при закрытии ≥2 из 3 квестов дня. */
export function updateStreakAndWeek(
  saved: DailyQuestProgressData,
  date: string,
  weekKey: string,
  dayProgress: Readonly<Record<string, number>>
): boolean {
  let changed = false;
  const quests = dailyQuestsForDate(date);
  const completed = quests.filter((q) => (dayProgress[q.id] ?? 0) >= q.target).length;

  if (completed >= 2 && saved.streakDate !== date) {
    saved.streak += 1;
    saved.streakDate = date;
    changed = true;
  }

  if (saved.weeklyKey !== weekKey) {
    saved.weeklyKey = weekKey;
    saved.weekDays = [];
    changed = true;
  }
  if (completed >= 2 && !saved.weekDays.includes(date)) {
    saved.weekDays.push(date);
    if (saved.weekDays.length > 7) saved.weekDays.shift();
    changed = true;
  }
  return changed;
}

/** Удаляет из сохранения даты старше последних HISTORY_KEEP_DAYS (сохраняя `today`). */
export function pruneOldQuestDays(saved: DailyQuestProgressData, today: string): void {
  const pruneMap = (map: Record<string, unknown>) => {
    const keys = Object.keys(map).sort();
    if (keys.length <= HISTORY_KEEP_DAYS) return;
    const drop = keys.length - HISTORY_KEEP_DAYS;
    for (let i = 0; i < drop; i += 1) {
      if (keys[i] !== today) delete map[keys[i]];
    }
  };
  pruneMap(saved.progress);
  pruneMap(saved.claimed);
}
