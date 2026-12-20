/* =========================================================================
 * 14. ИГРОВОЕ СОСТОЯНИЕ, ГЛАВНОЕ МЕНЮ, МАГАЗИН, ТЮНИНГ И ОКНО СМЕРТИ
 * -------------------------------------------------------------------------
 * Сборка экранов и всё, что видят остальные модули через G:
 *   mainMenu.ts           — главное меню, центр всех экранов
 *   run.ts                — старт заезда и окно аварии
 *   shop.ts               — магазин мотоциклов, тюнинг, покраска
 *   outfitScreen.ts       — экипировка и 3D-предпросмотр гонщика
 *   achievementsScreen.ts — сетка достижений
 *   achievementToast.ts   — всплывающий тост нового достижения
 *   settings/             — вкладки, подэкраны эффектов и возврат назад
 * ========================================================================= */
import { resetRun } from '../engine/ride/rules.js';
import { G } from '../state.js';
import { onAchievementUnlock } from './achievementToast.js';
import { renderMainMenu } from './mainMenu.js';
import { crashGame, startGame } from './run.js';
import { leaveSettings } from './settings/chrome.js';
import { renderSettings } from './settings/index.js';

export function initUi(): void {
  G.keys = { left: false, right: false, gas: false, brake: false };
  G.currentScreen = 'main';
  G.started = false;
  G.ended = false;
  G.lastTime = performance.now();
  resetRun(G, G.START_LANE);

  G.onAchievementUnlock = onAchievementUnlock;
  G.leaveSettings = leaveSettings;
  G.renderSettings = renderSettings;
  G.renderMainMenu = renderMainMenu;
  G.startGame = startGame;
  G.crashGame = crashGame;
}
