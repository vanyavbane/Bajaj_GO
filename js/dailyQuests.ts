/* =========================================================================
 * ЕЖЕДНЕВНЫЕ ЗАДАНИЯ (DAILY QUESTS)
 * -------------------------------------------------------------------------
 * Раз в день из каждого из трёх пулов (дорога, гараж, сюрприз) выбирается
 * один квест. Выбор детерминирован от локальной даты YYYY-MM-DD (FNV-1a хеш,
 * без генераторов случайностей): один и тот же день во всех игроков даёт
 * задания, перемотка даты не ломает прогресс.
 *
 * Прогресс считается чтением состояния игры (G) — updateDailyQuestProgress()
 * лёгкий, вызывается из игрового цикла, ничего не пересчитывает лишнего.
 * События, которые нельзя увидеть в G (ремонт, заправка, кастомизация),
 * приходят через reportDailyQuestAction() — прямой вызов, без подписок.
 *
 * Награды: 40..90 ₽ за квест, сумма трёх за день ≤ 250 ₽ (максимум в таблице
 * ниже — 90+80+75 = 245). Забираются вручную: claimDailyQuest(id).
 * Серия: +1 день при закрытии ≥2 из 3; 5 дней за неделю → недельный сундук
 * (без рублей). Ежедневный бонус за вход: 10→15→20→25→30→35→50 ₽ (сумма
 * лестницы 185 ₽/неделю).
 *
 * Сохранение: bajajGO_dailyQuests (v1), схема в js/engine/save/schemas.ts,
 * миграция v6 в js/engine/save/migrations.ts.
 * ========================================================================= */
import type { DailyQuestDef, DailyQuestStateEntry, DailyQuestsState } from './game-state.js';
import type { DailyQuestProgressData } from './engine/save/schemas.js';
import { DailyQuestsSave, emptyDailyQuestsData } from './engine/save/schemas.js';
import { readSave, writeJsonStorage } from './storage.js';
import { earn } from './wallet.js';
import { G } from './state.js';
import { getUpgradeInstalledCount, selectedBike } from './catalog.js';
import { tuningCatalog } from './catalogData.js';
import { weather } from './weather.js';
import { world } from './roads/world.js';

const SAVE_KEY = 'bajajGO_dailyQuests';

/* ------------------------------------------------------------------ */
/* Пулы квестов                                                        */
/* ------------------------------------------------------------------ */

/**
 * Максимум в таблицах ниже: 90 + 80 + 75 = 245 ₽ — сумма трёх квестов дня
 * гарантированно не превышает 250 ₽ при любом выборе.
 */
/**
 * Тексты квестов — ключи i18n (js/i18n/ru.ts + локали). title/desc в
 * DailyQuestDef хранят именно ключи; экраны рендерят их через t().
 */
const ROAD_QUESTS: Omit<DailyQuestDef, 'reward'>[] = [
  {
    id: 'long_haul',
    category: 'road',
    title: 'questTitleLongHaul',
    desc: 'questDescLongHaul',
    target: 15,
    unit: 'km',
  },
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
  {
    id: 'in_flow',
    category: 'road',
    title: 'questTitleInFlow',
    desc: 'questDescInFlow',
    target: 10,
    unit: 'km',
  },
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
  {
    id: 'no_crash',
    category: 'road',
    title: 'questTitleNoCrash',
    desc: 'questDescNoCrash',
    target: 12,
    unit: 'km',
  },
];

const GARAGE_QUESTS: Omit<DailyQuestDef, 'reward'>[] = [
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
  {
    id: 'fitting',
    category: 'garage',
    title: 'questTitleFitting',
    desc: 'questDescFitting',
    target: 1,
    unit: 'count',
  },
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

const SURPRISE_QUESTS: Omit<DailyQuestDef, 'reward'>[] = [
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

/** Награда квеста: 40..90 ₽. */
const REWARDS: Record<string, number> = {
  // Дорога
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
  // Гараж
  planned_to: 50,
  clean_bike: 40,
  handyman: 55,
  new_look: 45,
  fitting: 40,
  economist: 60,
  tuning_exp: 70,
  full_tank: 45,
  // Сюрприз
  rain_tunnel: 75,
  wet_asphalt: 65,
  bridge_streak: 75,
  biome_cross: 70,
  personal_best: 90,
  ramp_record: 80,
};

/** Детерминированный хеш строки (FNV-1a 32 бита). */
function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Локальная дата YYYY-MM-DD. */
function localDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** ISO-неделя YYYY-Www — для недельного прогресса. */
function isoWeekKey(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Квесты дня: по одному из каждой категории, детерминированно от даты. */
function dailyQuestsForDate(date: string): DailyQuestDef[] {
  const h = hashString(date);
  const road = ROAD_QUESTS[h % ROAD_QUESTS.length];
  const garage = GARAGE_QUESTS[(h >>> 5) % GARAGE_QUESTS.length];
  const surprise = SURPRISE_QUESTS[(h >>> 11) % SURPRISE_QUESTS.length];
  return withRewards([road, garage, surprise]);
}

/** Проставляет награды из таблицы (для проверки сумм и UI). */
function withRewards(quests: Omit<DailyQuestDef, 'reward'>[]): DailyQuestDef[] {
  return quests.map((q) => ({ ...q, reward: REWARDS[q.id] ?? 40 }));
}

/* ------------------------------------------------------------------ */
/* Состояние                                                          */
/* ------------------------------------------------------------------ */

/** Лестница ежедневного бонуса за вход: 10→15→20→25→30→35→50 ₽, сумма 185. */
const LOGIN_BONUS_LADDER = [10, 15, 20, 25, 30, 35, 50];

/** Бонус за вход сегодня: индекс лестницы по серии входом. */
function loginBonusForStreak(loginStreak: number): number {
  const idx = Math.min(Math.max(loginStreak, 0), LOGIN_BONUS_LADDER.length - 1);
  return LOGIN_BONUS_LADDER[idx];
}

/** Снимок ежедневных заданий для UI. */
export function getDailyQuestsState(): DailyQuestsState {
  const date = localDateKey();
  const saved = readSave(SAVE_KEY, DailyQuestsSave, emptyDailyQuestsData());
  const quests = withRewards(dailyQuestsForDate(date));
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
  const lastLogin = saved.lastLoginDate;
  const yesterday = localDateKey(new Date(Date.now() - 86400000));
  const consecutive = lastLogin === yesterday || lastLogin === date;
  const bonusStreak = consecutive ? Math.max(saved.loginStreak, 1) : 1;

  return {
    date,
    quests: entries,
    streak: saved.streak,
    weekDays,
    weeklyChestAvailable: weekDays.length >= 5,
    loginBonusToday: loginBonusForStreak(bonusStreak),
    loginBonusClaimed: saved.loginBonusClaimed === date,
    maxSpeedToday: saved.maxSpeedToday,
    distanceToday: saved.distanceToday,
  };
}

/* ------------------------------------------------------------------ */
/* Обновление прогресса: лёгкий выбор из G, без подписок               */
/* ------------------------------------------------------------------ */

/** Память цикла: дельты между кадрами, сбрасывается при старте заезда. */
const mem = {
  lastPlayerS: 0,
  lastSpeed: 0,
  lastBankPoints: 0,
  lastBiome: -1,
  lastAirborne: false,
  lastAccidentCooldown: 0,
  /** Рубли, выплаченные нами (квесты, бонус) — не считать заработком. */
  paidOutToday: 0,
  /** Рубли, уже начисленные в economist за сегодня. */
  earnedToday: 0,
  /** Км без аварий с момента последней аварии. */
  crashFreeKm: 0,
  /** Км рядом с трафиком вне маршрута. */
  nearTrafficKm: 0,
  /** Биомы за текущую поездку (сбрасываются при новом заезде). */
  tripBiomes: new Set<number>(),
  /** Максимальная высота прыжка и дальность за текущий прыжок. */
  jumpMaxHeight: 0,
  jumpDistance: 0,
  /** Байк сейчас на съезде развязки (для подсчёта exits). */
  lastOnRamp: false,
  /** Км подряд по мостам (сбрасывается вне моста). */
  bridgeStreakKm: 0,
  /** Троттлер записи: не чаще раза в секунду. */
  lastSaveAt: 0,
};

/** Инициализация памяти под текущий заезд (вызывается при старте игры). */
export function resetDailyQuestRunMemory(): void {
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
 * Обновление прогресса квестов. Вызывается из игрового цикла: только чтение
 * G и накопление дельт, запись в хранилище — не чаще раза в секунду.
 */
export function updateDailyQuestProgress(): void {
  if (!G.started || G.paused || G.ended) return;
  if (G.currentScreen !== 'playing') return;

  const date = localDateKey();
  const saved = readSave(SAVE_KEY, DailyQuestsSave, emptyDailyQuestsData());
  const dayProgress = { ...(saved.progress[date] ?? {}) };
  let dirty = false;

  /* --- Дистанция: дельта одометра за кадр ------------------------- */
  const deltaS = G.playerS - mem.lastPlayerS;
  mem.lastPlayerS = G.playerS;
  if (deltaS > 0 && deltaS < 5000) {
    const deltaKm = deltaS / 1000;

    // long_haul: любые км за день.
    dayProgress.long_haul = (dayProgress.long_haul ?? 0) + deltaKm;
    dirty = true;

    // no_crash: км без аварий; при аварии обнуляется.
    if (G.accidentCooldown > mem.lastAccidentCooldown) {
      // Авария: сброс.
      mem.crashFreeKm = 0;
      dayProgress.no_crash = 0;
      dayProgress.near_traffic = 0;
      mem.nearTrafficKm = 0;
    }
    mem.lastAccidentCooldown = G.accidentCooldown;
    mem.crashFreeKm += deltaKm;
    dayProgress.no_crash = mem.crashFreeKm;

    // Тоннель: свод > 0.
    if (G.roads.roof(G.playerS) > 0) {
      dayProgress.tunnel_day = (dayProgress.tunnel_day ?? 0) + deltaKm;
    }

    // Мост: bridgeWeight > 0; подряд — отдельная серия для bridge_streak.
    if (G.roads.bridgeWeight(G.playerS) > 0) {
      dayProgress.bridge_run = (dayProgress.bridge_run ?? 0) + deltaKm;
      mem.bridgeStreakKm += deltaKm;
      dayProgress.bridge_streak = mem.bridgeStreakKm;
      dirty = true;
    } else {
      mem.bridgeStreakKm = 0;
    }

    // Город.
    if (G.roads.cityWeight(G.playerS) > 0) {
      dayProgress.city_patrol = (dayProgress.city_patrol ?? 0) + deltaKm;
    }

    // МКАД.
    if (G.roads.mkadWeight(G.playerS) > 0) {
      dayProgress.mkad_marathon = (dayProgress.mkad_marathon ?? 0) + deltaKm;
    }

    // Набережная.
    if (G.roads.embankmentWeight(G.playerS) > 0) {
      dayProgress.embankment = (dayProgress.embankment ?? 0) + deltaKm;
    }

    // Тюнинг-опыт: км с установленным хотя бы одним улучшением.
    const bike = selectedBike();
    if (bike && tuningCatalog.some((upg) => getUpgradeInstalledCount(bike.id, upg.id) > 0)) {
      dayProgress.tuning_exp = (dayProgress.tuning_exp ?? 0) + deltaKm;
      dirty = true;
    }

    // Поток: без выезда за кромку.
    const sec = G.roads.section(G.playerS);
    const off = Math.max(0, sec.left - G.laneOffset, G.laneOffset - sec.right);
    if (off === 0) {
      dayProgress.in_flow = (dayProgress.in_flow ?? 0) + deltaKm;
    }

    // Рядом с трафиком вне маршрута: машины с s === null близко к байку.
    if (G.trafficPool.length > 0) {
      const bike = G.bikeRoot.position;
      const near = G.trafficPool.some(
        (car) =>
          car.s === null &&
          car.active &&
          Math.hypot(car.model.root.position.x - bike.x, car.model.root.position.z - bike.z) < 40
      );
      if (near) {
        mem.nearTrafficKm += deltaKm;
        dayProgress.near_traffic = mem.nearTrafficKm;
      }
    }
  }

  /* --- Съезды: байк ушёл с шоссе на рампу развязки ------------------- */
  if (deltaS > 0 && deltaS < 5000) {
    const onRamp = world.route.at(G.playerS).road.kind === 'ramp';
    if (onRamp && !mem.lastOnRamp) {
      dayProgress.interchange = (dayProgress.interchange ?? 0) + 1;
      dirty = true;
    }
    mem.lastOnRamp = onRamp;
  }

  /* --- Скорость: до максимума -------------------------------------- */
  if (G.speed > mem.lastSpeed) {
    mem.lastSpeed = G.speed;
    const bike = selectedBike();
    if (bike && G.speed >= bike.maxSpeed - 0.5) {
      dayProgress.top_speed = (dayProgress.top_speed ?? 0) + 1;
      dirty = true;
    }
    if (G.speed > saved.maxSpeedToday) {
      saved.maxSpeedToday = G.speed;
      dirty = true;
    }
  } else if (G.speed < mem.lastSpeed - 1) {
    mem.lastSpeed = G.speed;
  }

  /* --- Биомы: смена и кросс ---------------------------------------- */
  if (G.currentBiome !== mem.lastBiome) {
    mem.lastBiome = G.currentBiome;
    mem.tripBiomes.add(G.currentBiome);
    // biome_shift: любая смена биома за день (счётчик по дням, не по заездам).
    dayProgress.biome_shift = (dayProgress.biome_shift ?? 0) + 1;
    dirty = true;
    if (mem.tripBiomes.size >= 3) {
      dayProgress.biome_cross = 1;
      dirty = true;
    }
  }

  /* --- Прыжки и рекорды -------------------------------------------- */
  if (G.jumpState.airborne && !mem.lastAirborne) {
    // Новый прыжок: считаем высоту и дальность.
    mem.jumpMaxHeight = G.jumpState.height;
    mem.jumpDistance = 0;
    dayProgress.jump_ramp = (dayProgress.jump_ramp ?? 0) + 1;
    dirty = true;
    if (mem.jumpMaxHeight > saved.bestRampHeightM) {
      saved.bestRampHeightM = mem.jumpMaxHeight;
      dayProgress.ramp_record = 1;
      dirty = true;
    }
  }
  if (G.jumpState.airborne) {
    mem.jumpDistance = Math.max(mem.jumpDistance, G.playerS - G.jumpState.startS);
    if (mem.jumpDistance > saved.bestRampDistanceM) {
      saved.bestRampDistanceM = mem.jumpDistance;
    }
  }
  mem.lastAirborne = G.jumpState.airborne;

  /* --- Погода: тоннель в дождь, мокрый асфальт --------------------- */
  if (deltaS > 0 && deltaS < 5000) {
    const deltaKm = deltaS / 1000;
    if (weather.rain > 0.5 && G.roads.roof(G.playerS) > 0) {
      dayProgress.rain_tunnel = (dayProgress.rain_tunnel ?? 0) + deltaKm;
    }
    if (weather.wet > 0.5) {
      dayProgress.wet_asphalt = (dayProgress.wet_asphalt ?? 0) + deltaKm;
    }
  }

  /* --- Заработок: дельта баланса минус наши выплаты ---------------- */
  const bankDelta = G.bankPoints - mem.lastBankPoints;
  if (bankDelta > 0) {
    const gain = bankDelta - mem.paidOutToday;
    mem.paidOutToday = 0;
    if (gain > 0) {
      mem.earnedToday += gain;
      dayProgress.economist = mem.earnedToday;
      dirty = true;
    }
  }
  mem.lastBankPoints = G.bankPoints;

  /* --- Личный рекорд дистанции ------------------------------------- */
  if (deltaS > 0 && G.distance > saved.bestDistanceM) {
    saved.bestDistanceM = G.distance;
    dayProgress.personal_best = 1;
    dirty = true;
  }

  /* --- Серия и неделя: пересчёт при смене дня ---------------------- */
  updateStreakAndWeek(saved, date, dayProgress);

  /* --- Запись: не чаще раза в секунду ------------------------------ */
  const now = Date.now();
  if (dirty || now - mem.lastSaveAt >= 1000) {
    saved.progress[date] = dayProgress;
    saved.distanceToday = G.distance;
    writeJsonStorage(SAVE_KEY, saved);
    mem.lastSaveAt = now;
  }
}

/** Серия: +1 за день с ≥2 закрытыми квестами; недельный счёт по ISO-неделе. */
function updateStreakAndWeek(saved: DailyQuestProgressData, date: string, dayProgress: Record<string, number>): void {
  const quests = dailyQuestsForDate(date);
  const completed = quests.filter((q) => (dayProgress[q.id] ?? 0) >= q.target).length;

  if (completed >= 2 && saved.streakDate !== date) {
    saved.streak += 1;
    saved.streakDate = date;
  }

  const weekKey = isoWeekKey();
  if (saved.weeklyKey !== weekKey) {
    saved.weeklyKey = weekKey;
    saved.weekDays = [];
  }
  if (completed >= 2 && !saved.weekDays.includes(date)) {
    saved.weekDays.push(date);
    if (saved.weekDays.length > 7) saved.weekDays.shift();
  }
}

/* ------------------------------------------------------------------ */
/* События вне G: ремонт, заправка, кастомизация, съезды, аварии       */
/* ------------------------------------------------------------------ */

/** Действия, которые не видно в G: вызываются прямо из соответствующих мест. */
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

/**
 * Учёт события, не читаемого из G. amount — сколько happened (деталей, раз).
 * Для 'crash' прогресс no_crash и near_traffic обнуляется.
 */
export function reportDailyQuestAction(action: DailyQuestAction, amount: number = 1): void {
  const date = localDateKey();
  const saved = readSave(SAVE_KEY, DailyQuestsSave, emptyDailyQuestsData());
  const dayProgress = { ...(saved.progress[date] ?? {}) };
  let dirty = false;

  switch (action) {
    case 'repair':
      // Плановое ТО: СТО или саморемонт.
      dayProgress.planned_to = 1;
      dirty = true;
      break;
    case 'selfRepair':
      // Саморемонт деталей: Handyman.
      dayProgress.handyman = Math.max(dayProgress.handyman ?? 0, amount);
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
      dayProgress.tuning_exp = 0; // Установка засчитана; км едут в update.
      dirty = true;
      break;
    case 'cleanBike':
      // Состояние доведено до 100% (СТО обнуляет износ всех деталей).
      dayProgress.clean_bike = 1;
      dirty = true;
      break;
    case 'exitRamp':
      dayProgress.interchange = Math.max(dayProgress.interchange ?? 0, amount);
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
  saved.progress[date] = dayProgress;
  writeJsonStorage(SAVE_KEY, saved);
}

/* ------------------------------------------------------------------ */
/* Получение наград                                                    */
/* ------------------------------------------------------------------ */

/** Забрать награду за выполненный квест. false — не выполнен или уже забран. */
export function claimDailyQuest(id: string): boolean {
  const date = localDateKey();
  const saved = readSave(SAVE_KEY, DailyQuestsSave, emptyDailyQuestsData());
  const quest = dailyQuestsForDate(date).find((q) => q.id === id);
  if (!quest) return false;

  const progress = saved.progress[date]?.[id] ?? 0;
  if (progress < quest.target) return false;

  const claimed = saved.claimed[date] ?? [];
  if (claimed.includes(id)) return false;

  claimed.push(id);
  saved.claimed[date] = claimed;

  const reward = REWARDS[id] ?? 40;
  mem.paidOutToday += reward;
  writeJsonStorage(SAVE_KEY, saved);
  earn(reward);
  return true;
}

/** Забрать ежедневный бонус за вход. false — уже забран сегодня. */
export function claimDailyLoginBonus(): boolean {
  const date = localDateKey();
  const saved = readSave(SAVE_KEY, DailyQuestsSave, emptyDailyQuestsData());
  if (saved.loginBonusClaimed === date) return false;

  const yesterday = localDateKey(new Date(Date.now() - 86400000));
  const consecutive = saved.lastLoginDate === yesterday || saved.lastLoginDate === date;
  saved.loginStreak = consecutive ? saved.loginStreak + 1 : 1;
  saved.lastLoginDate = date;
  saved.loginBonusClaimed = date;

  const bonus = loginBonusForStreak(saved.loginStreak);
  mem.paidOutToday += bonus;
  writeJsonStorage(SAVE_KEY, saved);
  earn(bonus);
  return true;
}
