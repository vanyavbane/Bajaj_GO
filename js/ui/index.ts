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
import { START_LANE } from '../roads/drive.js';
import { bindOpenSettings } from './settings/chrome.js';
import { renderSettings } from './settings/index.js';

export function initUi(): void {
  G.keys = { left: false, right: false, gas: false, brake: false };
  G.currentScreen = 'main';
  G.started = false;
  G.ended = false;
  G.lastTime = performance.now();
  resetRun(G, START_LANE);
  bindOpenSettings(renderSettings);
}
