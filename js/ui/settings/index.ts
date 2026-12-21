/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками. Содержимое вкладок — tabs.ts, подэкраны эффектов —
 * effects.ts.
 * ========================================================================= */
import { tabs } from '@bajajgo/design';
import { renderPauseMenu } from '../../economy/pause.js';
import { G } from '../../state.js';
import { renderMainMenu } from '../mainMenu.js';
import { showPage } from '../screen.js';
import {
  type SettingsTab,
  type TabActions,
  cameraTab,
  controlsTab,
  graphicsTab,
  lightingTab,
  soundTab,
} from './tabs.js';

const TAB_ITEMS: [SettingsTab, string][] = [
  ['graphics', 'Графика'],
  ['lighting', 'Освещение'],
  ['camera', 'Вид камеры'],
  ['controls', 'Управление'],
  ['sound', 'Звук'],
];

let openTab: SettingsTab = 'graphics';

/** Настройки открывают из меню и из паузы: туда же ведёт «Назад». */
export function renderSettings(tab: SettingsTab = 'graphics'): void {
  openTab = tab;
  const leave = () => {
    G.controlModeNotice = '';
    if (G.paused) renderPauseMenu();
    else renderMainMenu();
  };

  const draw = (): void => {
    showPage('settings', {
      title: 'Настройки',
      crumb: G.paused ? 'Пауза' : 'Меню',
      onBack: leave,
      pad: false,
      body: tabs(
        TAB_ITEMS,
        openTab,
        {
          graphics: graphicsTab(actions),
          lighting: lightingTab(actions),
          camera: cameraTab(actions),
          controls: controlsTab(actions),
          sound: soundTab(actions),
        },
        (id) => {
          openTab = id;
          draw();
        }
      ),
    });
  };
  const actions: TabActions = {
    // Ответ датчиков может прийти, когда игрок уже ушёл отсюда или на подэкран.
    redraw: () => {
      if (G.currentScreen === 'settings') draw();
    },
    reopen: () => renderSettings(openTab),
  };
  draw();
}
