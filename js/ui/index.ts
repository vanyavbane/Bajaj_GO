/* =========================================================================
 * 14. ИГРОВОЕ СОСТОЯНИЕ, ГЛАВНОЕ МЕНЮ, МАГАЗИН, ТЮНИНГ И ОКНО СМЕРТИ
 * -------------------------------------------------------------------------
 * Сборка экранов и всё, что видят остальные модули через G:
 *   mainMenu.ts           — главное меню, центр всех экранов
 *   run.ts                — старт заезда
 *   crashScreen.ts        — окно аварии с итогами
 *   shop.ts               — магазин мотоциклов, тюнинг, покраска
 *   outfitScreen.ts       — экипировка и 3D-предпросмотр гонщика
 *   achievementsScreen.ts — сетка достижений
 *   toast.ts              — всплывающая плашка награды
 *   runEnd.ts             — общий конец заезда: авария и выход в меню
 *   screen.ts             — показ экрана и «Назад»
 *   settings/             — вкладки, подэкраны эффектов и возврат назад
 * ========================================================================= */

import { initPause } from '../economy/pause.js';
import { resetRun } from '../engine/ride/rules.js';
import { START_LANE } from '../roads/drive.js';
import { G } from '../state.js';
import { initCrashScreen } from './crashScreen.js';

export function initUi(): void {
  G.keys = { left: false, right: false, gas: false, brake: false };
  G.started = false;
  G.ended = false;
  resetRun(G, START_LANE);
  initCrashScreen();
  initPause();
}
