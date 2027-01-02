/* =========================================================================
 * ЕЖЕДНЕВНЫЕ ЗАДАНИЯ (DAILY QUESTS — РАНТАЙМ И СОХРАНЕНИЕ)
 * -------------------------------------------------------------------------
 * Чистый каталог, выбор дня, лестница бонусов, серия и прунинг живут в
 * js/engine/economy/dailyQuests.ts. Здесь — кэшированное состояние в памяти,
 * снятие дельт из G с реальным троттлингом записи (≤1 раз/с) и выплаты.
 * ========================================================================= */
import { hasUpgradeInstalled, selectedBike } from './catalog.js';
import { tuningCatalog } from './catalogData.js';
import {
  DAILY_QUEST_REWARDS,
  dailyQuestsForDate,
  isoWeekKey,
  localDateKey,
  loginBonusForDay,
  nextLoginStreakDay,
  pruneOldQuestDays,
  updateStreakAndWeek,
} from './engine/economy/dailyQuests.js';
import { SAVE_KEYS } from './engine/save/keys.js';
import { type DailyQuestProgressData, DailyQuestsSave, emptyDailyQuestsData } from './engine/save/schemas.js';
import { createStoreSignal } from './engine/store.js';
import type { DailyQuestStateEntry, DailyQuestsState } from './game-state.d.ts';
import { world } from './roads/world.js';
import { G } from './state.js';
import { readSave, writeJsonStorage } from './storage.js';
import { earn } from './wallet.js';
import { weather } from './environment/weather.js';

const SAVE_KEY = SAVE_KEYS.dailyQuests;
const SAVE_THROTTLE_MS = 1000;

export const dailyQuestsSignal = createStoreSignal();

/** Кэш сохранения в памяти: не парсит localStorage и Valibot на каждом тике. */
let cachedSave: DailyQuestProgressData | null = null;
let savePending = false;
let lastSaveAt = 0;

function loadState(): DailyQuestProgressData {
  if (!cachedSave) cachedSave = readSave(SAVE_KEY, DailyQuestsSave, emptyDailyQuestsData());
  return cachedSave;
}

function flushState(date: string, force = false): void {
  if (!cachedSave) return;
  const now = Date.now();
  if (!force && (!savePending || now - lastSaveAt < SAVE_THROTTLE_MS)) return;
  pruneOldQuestDays(cachedSave, date);
  writeJsonStorage(SAVE_KEY, cachedSave);
  savePending = false;
  lastSaveAt = now;
  dailyQuestsSignal.notify();
}

/** Снимок ежедневных заданий для UI. */
export function getDailyQuestsState(): DailyQuestsState {
  const date = localDateKey();
  const saved = loadState();
  const quests = dailyQuestsForDate(date);
  const claimedToday = saved.claimed[date] ?? [];
  const entries: DailyQuestStateEntry[] = quests.map((def) => {
    const progress = saved.progress[date]?.[def.id] ?? 0;
    return {
      def,
      progress,
      completed: progress >= def.target,
      claimed: claimedToday.includes(def.id),
    };
  });

  const weekKey = isoWeekKey();
  const weekDays = saved.weeklyKey === weekKey ? saved.weekDays : [];
  const yesterday = localDateKey(new Date(Date.now() - 86400000));
  const bonusDay = nextLoginStreakDay(saved, date, yesterday);

  return {
    date,
    quests: entries,
    streak: saved.streak,
    weekDays,
    weeklyChestAvailable: weekDays.length >= 5,
    loginBonusToday: loginBonusForDay(bonusDay),
    loginBonusClaimed: saved.loginBonusClaimed === date,
    maxSpeedToday: saved.maxSpeedToday,
    distanceToday: saved.distanceToday,
  };
}

/* ------------------------------------------------------------------ */
/* Память цикла заезда                                                */
/* ------------------------------------------------------------------ */

const mem = {
  date: '',
  lastPlayerS: 0,
  lastSpeed: 0,
  lastBankPoints: 0,
  lastBiome: -1,
  lastAirborne: false,
  lastAccidentCooldown: 0,
  /** Рубли, выплаченные нами (квесты, бонус) — не считать заработком заезда. */
  paidOutToday: 0,
  /** Км без аварий с момента последней аварии. */
  crashFreeKm: 0,
  /** Км рядом с трафиком вне маршрута. */
  nearTrafficKm: 0,
  /** Биомы за текущую поездку (сбрасываются при новом заезде). */
  tripBiomes: new Set<number>(),
  /** Пиковая высота и дальность текущего прыжка. */
  jumpMaxHeight: 0,
  jumpDistance: 0,
  /** Байк сейчас на съезде развязки. */
  lastOnRamp: false,
  /** Км подряд по мостам. */
  bridgeStreakKm: 0,
};

/** Сброс дневных полей при смене календарных суток. */
function syncCalendarDay(saved: DailyQuestProgressData, date: string): void {
  if (mem.date === date) return;
  if (mem.date && mem.date !== date) {
    saved.maxSpeedToday = 0;
    saved.distanceToday = 0;
    mem.paidOutToday = 0;
    savePending = true;
  }
  mem.date = date;
}

/** Инициализация памяти под текущий заезд (вызывается при старте игры). */
export function resetDailyQuestRunMemory(): void {
  mem.date = localDateKey();
  mem.lastPlayerS = G.playerS;
  mem.lastSpeed = G.speed;
  mem.lastBankPoints = G.bankPoints;
  mem.lastBiome = G.currentBiome;
  mem.lastAirborne = false;
  mem.lastAccidentCooldown = G.accidentCooldown;
  mem.tripBiomes = new Set([G.currentBiome]);
  mem.jumpMaxHeight = 0;
  mem.jumpDistance = 0;
  mem.lastOnRamp = false;
  mem.bridgeStreakKm = 0;
  mem.crashFreeKm = 0;
  mem.nearTrafficKm = 0;
}

/**
 * Обновление прогресса квестов: накапливает дельты в памяти и сбрасывает на диск
 * не чаще раза в секунду (или сразу при `forceSave` — например, при паузе/выходе).
 */
export function updateDailyQuestProgress(forceSave = false): void {
  if (!G.started || G.paused || G.ended) {
    if (forceSave) flushState(localDateKey(), true);
    return;
  }
  if (G.currentScreen !== 'playing') return;

  const date = localDateKey();
  const saved = loadState();
  syncCalendarDay(saved, date);
  const dayProgress = (saved.progress[date] ??= {});
  let dirty = false;

  const add = (key: string, delta: number) => {
    dayProgress[key] = (dayProgress[key] ?? 0) + delta;
    dirty = true;
  };

  /* --- Дистанция: дельта одометра за шаг --------------------------- */
  const deltaS = G.playerS - mem.lastPlayerS;
  mem.lastPlayerS = G.playerS;
  if (deltaS > 0 && deltaS < 5000) {
    const deltaKm = deltaS / 1000;
    add('long_haul', deltaKm);
    saved.distanceToday += deltaKm;

    // no_crash и near_traffic: сброс при новой аварии.
    if (G.accidentCooldown > mem.lastAccidentCooldown) {
      mem.crashFreeKm = 0;
      mem.nearTrafficKm = 0;
      dayProgress.no_crash = 0;
      dayProgress.near_traffic = 0;
    }
    mem.lastAccidentCooldown = G.accidentCooldown;
    mem.crashFreeKm += deltaKm;
    dayProgress.no_crash = Math.max(dayProgress.no_crash ?? 0, mem.crashFreeKm);

    if (G.roads.roof(G.playerS) > 0) add('tunnel_day', deltaKm);

    if (G.roads.bridgeWeight(G.playerS) > 0) {
      add('bridge_run', deltaKm);
      mem.bridgeStreakKm += deltaKm;
      dayProgress.bridge_streak = Math.max(dayProgress.bridge_streak ?? 0, mem.bridgeStreakKm);
    } else {
      mem.bridgeStreakKm = 0;
    }

    if (G.roads.cityWeight(G.playerS) > 0) add('city_patrol', deltaKm);
    if (G.roads.mkadWeight(G.playerS) > 0) add('mkad_marathon', deltaKm);
    if (G.roads.embankmentWeight(G.playerS) > 0) add('embankment', deltaKm);

    const bike = selectedBike();
    if (bike && tuningCatalog.some((upg) => hasUpgradeInstalled(bike.id, upg.id))) {
      add('tuning_exp', deltaKm);
    }

    // Поток: без выезда за кромку.
    const sec = G.roads.section(G.playerS);
    const off = Math.max(0, sec.left - G.laneOffset, G.laneOffset - sec.right);
    if (off === 0) add('in_flow', deltaKm);

    // Рядом с трафиком вне маршрута.
    if (G.trafficPool.length > 0) {
      const bikePos = G.bikeRoot.position;
      const near = G.trafficPool.some(
        (car) =>
          car.s === null &&
          car.active &&
          Math.hypot(car.model.root.position.x - bikePos.x, car.model.root.position.z - bikePos.z) < 40
      );
      if (near) {
        mem.nearTrafficKm += deltaKm;
        dayProgress.near_traffic = Math.max(dayProgress.near_traffic ?? 0, mem.nearTrafficKm);
      }
    }

    // Съезд на рампу развязки.
    const onRamp = world.route.at(G.playerS).road.kind === 'ramp';
    if (onRamp && !mem.lastOnRamp) add('interchange', 1);
    mem.lastOnRamp = onRamp;

    // Погода: тоннель в дождь и мокрый асфальт.
    if (weather.rain > 0.5 && G.roads.roof(G.playerS) > 0) add('rain_tunnel', deltaKm);
    if (weather.wet > 0.5) add('wet_asphalt', deltaKm);

    // Личный рекорд дистанции за заезд (переводим G.distance из км в метры).
    const runMeters = G.distance * 1000;
    if (runMeters > saved.bestDistanceM) {
      saved.bestDistanceM = Math.round(runMeters);
      dayProgress.personal_best = 1;
      dirty = true;
    }
  }

  /* --- Скорость: достижение максимума ------------------------------ */
  if (G.speed > mem.lastSpeed) {
    mem.lastSpeed = G.speed;
    const bike = selectedBike();
    if (bike && G.speed >= bike.maxSpeed - 0.5) add('top_speed', 1);
    if (G.speed > saved.maxSpeedToday) {
      saved.maxSpeedToday = G.speed;
      dirty = true;
    }
  } else if (G.speed < mem.lastSpeed - 1) {
    mem.lastSpeed = G.speed;
  }

  /* --- Биомы: смена и 3 биома за одну поездку ---------------------- */
  if (G.currentBiome !== mem.lastBiome) {
    mem.lastBiome = G.currentBiome;
    mem.tripBiomes.add(G.currentBiome);
    add('biome_shift', 1);
    dayProgress.biome_cross = Math.max(dayProgress.biome_cross ?? 0, mem.tripBiomes.size);
  }

  /* --- Прыжки и рекорд высоты/дальности ---------------------------- */
  if (G.jumpState.airborne && !mem.lastAirborne) {
    mem.jumpMaxHeight = G.jumpState.height;
    mem.jumpDistance = 0;
    add('jump_ramp', 1);
  }
  if (G.jumpState.airborne) {
    if (G.jumpState.height > mem.jumpMaxHeight) mem.jumpMaxHeight = G.jumpState.height;
    mem.jumpDistance = Math.max(mem.jumpDistance, G.playerS - G.jumpState.startS);
    if (mem.jumpMaxHeight > saved.bestRampHeightM) {
      saved.bestRampHeightM = Number(mem.jumpMaxHeight.toFixed(2));
      dayProgress.ramp_record = 1;
      dirty = true;
    }
    if (mem.jumpDistance > saved.bestRampDistanceM) {
      saved.bestRampDistanceM = Number(mem.jumpDistance.toFixed(1));
      dayProgress.ramp_record = 1;
      dirty = true;
    }
  }
  mem.lastAirborne = G.jumpState.airborne;

  /* --- Заработок: дельта баланса минус выплаты квестов ------------- */
  const bankDelta = G.bankPoints - mem.lastBankPoints;
  if (bankDelta > 0) {
    const gain = bankDelta - mem.paidOutToday;
    mem.paidOutToday = 0;
    if (gain > 0) add('economist', gain);
  }
  mem.lastBankPoints = G.bankPoints;

  if (updateStreakAndWeek(saved, date, isoWeekKey(), dayProgress)) dirty = true;
  if (dirty) savePending = true;
  flushState(date, forceSave);
}

/* ------------------------------------------------------------------ */
/* События вне G: ремонт, заправка, кастомизация, съезды, аварии       */
/* ------------------------------------------------------------------ */

export type DailyQuestAction =
  | 'repair'
  | 'selfRepair'
  | 'refuel'
  | 'customChange'
  | 'garageVisit'
  | 'installUpgrade'
  | 'exitRamp'
  | 'cleanBike'
  | 'crash';

export function reportDailyQuestAction(action: DailyQuestAction, amount: number = 1): void {
  const date = localDateKey();
  const saved = loadState();
  syncCalendarDay(saved, date);
  const dayProgress = (saved.progress[date] ??= {});
  let dirty = false;

  switch (action) {
    case 'repair':
      dayProgress.planned_to = 1;
      dirty = true;
      break;
    case 'selfRepair':
      dayProgress.handyman = (dayProgress.handyman ?? 0) + Math.max(1, amount);
      dirty = true;
      break;
    case 'refuel':
      dayProgress.full_tank = 1;
      dirty = true;
      break;
    case 'customChange':
      dayProgress.new_look = 1;
      dirty = true;
      break;
    case 'garageVisit':
      dayProgress.fitting = 1;
      dirty = true;
      break;
    case 'installUpgrade':
      // Установка не обнуляет уже накопленные километры с тюнингом.
      dayProgress.tuning_exp ??= 0;
      dirty = true;
      break;
    case 'cleanBike':
      // Цель clean_bike — 100% техсостояния (СТО обнуляет износ всех деталей).
      dayProgress.clean_bike = 100;
      dirty = true;
      break;
    case 'exitRamp':
      dayProgress.interchange = (dayProgress.interchange ?? 0) + Math.max(1, amount);
      dirty = true;
      break;
    case 'crash':
      dayProgress.no_crash = 0;
      dayProgress.near_traffic = 0;
      mem.crashFreeKm = 0;
      mem.nearTrafficKm = 0;
      dirty = true;
      break;
  }

  if (!dirty) return;
  updateStreakAndWeek(saved, date, isoWeekKey(), dayProgress);
  savePending = true;
  flushState(date, true);
}

/* ------------------------------------------------------------------ */
/* Получение наград                                                    */
/* ------------------------------------------------------------------ */

/** Забрать награду за выполненный квест. false — не выполнен или уже забран. */
export function claimDailyQuest(id: string): boolean {
  const date = localDateKey();
  const saved = loadState();
  const quest = dailyQuestsForDate(date).find((q) => q.id === id);
  if (!quest) return false;

  const progress = saved.progress[date]?.[id] ?? 0;
  if (progress < quest.target) return false;

  const claimed = (saved.claimed[date] ??= []);
  if (claimed.includes(id)) return false;

  claimed.push(id);
  const reward = DAILY_QUEST_REWARDS[id] ?? 40;
  mem.paidOutToday += reward;
  savePending = true;
  flushState(date, true);
  earn(reward);
  return true;
}

/** Забрать ежедневный бонус за вход. false — уже забран сегодня. */
export function claimDailyLoginBonus(): boolean {
  const date = localDateKey();
  const saved = loadState();
  if (saved.loginBonusClaimed === date) return false;

  const yesterday = localDateKey(new Date(Date.now() - 86400000));
  saved.loginStreak = nextLoginStreakDay(saved, date, yesterday);
  saved.lastLoginDate = date;
  saved.loginBonusClaimed = date;

  const bonus = loginBonusForDay(saved.loginStreak);
  mem.paidOutToday += bonus;
  savePending = true;
  flushState(date, true);
  earn(bonus);
  return true;
}
