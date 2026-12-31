/* =========================================================================
 * ПРОГРЕСС ЗАЕЗДА: ЧТО ОСТАЁТСЯ У ИГРОКА
 * -------------------------------------------------------------------------
 * Метры заезда раздаются счётчикам (пробег мотоцикла, биом, сезон, общий
 * одометр дорог) в одном месте, и сохраняется всё тоже здесь: на ходу раз в
 * SAVE_EVERY_S, в конце заезда и когда вкладку закрыли или спрятали. Сами
 * счётчики о заезде и о закрытии страницы не знают.
 * ========================================================================= */
import { biomeDominant } from './biomeState.js';
import { resetDailyQuestRunMemory, updateDailyQuestProgress } from './dailyQuests.js';
import { saveEco } from './economy/store.js';
import { BIOMES, biomeRewardMultiplier } from './engine/world/biomes.js';
import { addMileage, saveMileage } from './mileage.js';
import { addBiomeMeters, savePlayerStats } from './playerStats.js';
import { addOdometer, persist } from './roads/save.js';
import { addSeasonMeters, saveSeasonPass } from './seasonPass.js';
import { G } from './state.js';
import { bankRun } from './wallet.js';

/** Чаще сохранения: метры должны достаться биому, где их проехали. */
const CREDIT_EVERY_S = 0.5;
const SAVE_EVERY_S = 2.5;

/** Сколько метров этого заезда счётчики уже получили. */
let creditedM = 0;
let creditTimer = 0;
let saveTimer = 0;

/** Раздаёт счётчикам метры, которых они ещё не видели. Повторный вызов ничего не добавляет. */
function creditDistance(): void {
  const meters = G.distance * 1000 - creditedM;
  if (meters <= 0) return;
  creditedM += meters;
  addMileage(meters);
  addBiomeMeters(meters);
  addSeasonMeters(meters);
  addOdometer(meters);
  const biome = BIOMES[biomeDominant] ?? BIOMES[0];
  const extraMult = biomeRewardMultiplier(biome.difficulty) - 1;
  // distancePoints даёт meters * 0.6 базовых очков; доначисляем долю за сложность текущего биома.
  if (extraMult > 0) G.score += meters * 0.6 * extraMult;
}

export function saveProgress(): void {
  creditDistance();
  updateDailyQuestProgress(true);
  saveMileage();
  savePlayerStats();
  saveSeasonPass();
  persist();
  saveEco();
}

/** Новый заезд: метры считаются с нуля. Вызывать вместе с обнулением G.distance. */
export function resetProgress(): void {
  creditedM = 0;
  creditTimer = 0;
  saveTimer = 0;
  resetDailyQuestRunMemory();
}

/** Шаг заезда. */
export function tickProgress(dt: number): void {
  creditTimer += dt;
  saveTimer += dt;
  if (creditTimer >= CREDIT_EVERY_S) {
    creditTimer = 0;
    creditDistance();
    updateDailyQuestProgress();
  }
  if (saveTimer >= SAVE_EVERY_S) {
    saveTimer = 0;
    saveProgress();
  }
}

/** Вкладку закрыли или спрятали: телефон может больше её не показать, поэтому и деньги — сейчас. */
function leavePage(): void {
  if (G.started && !G.ended) bankRun();
  saveProgress();
}

export function initProgress(): void {
  addEventListener('pagehide', leavePage);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leavePage();
  });
}
