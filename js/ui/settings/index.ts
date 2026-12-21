/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками. Содержимое вкладок — tabs.ts, подэкраны эффектов —
 * effects.ts, возврат — chrome.ts.
 * ========================================================================= */
import { page, tabs } from '@bajajgo/design';
import { renderPauseMenu } from '../../economy/pause.js';
import { G } from '../../state.js';
import { renderMainMenu } from '../mainMenu.js';
import { showScreen } from '../screen.js';
import { type SettingsOrigin, type SettingsTab, isSettingsReturn, leaveSettings, setSettingsReturn } from './chrome.js';
import { type TabActions, cameraTab, controlsTab, graphicsTab, lightingTab, soundTab } from './tabs.js';

const TAB_ITEMS: [SettingsTab, string][] = [
  ['graphics', 'Графика'],
  ['lighting', 'Освещение'],
  ['camera', 'Вид камеры'],
  ['controls', 'Управление'],
  ['sound', 'Звук'],
];

let openTab: SettingsTab = 'graphics';

export function renderSettings(tab: SettingsTab = 'graphics', from: SettingsOrigin = 'menu'): void {
  openTab = tab;
  G.currentScreen = 'settings';
  const back = from === 'pause' ? renderPauseMenu : renderMainMenu;
  const leave = () => {
    G.controlModeNotice = '';
    back();
  };
  setSettingsReturn(leave);

  const draw = (): void => {
    showScreen(
      'page',
      page({
        title: 'Настройки',
        crumb: from === 'pause' ? 'Пауза' : 'Меню',
        onBack: leaveSettings,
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
      })
    );
  };
  const actions: TabActions = {
    // Ответ датчиков может прийти, когда игрок уже ушёл отсюда или на подэкран.
    redraw: () => {
      if (G.currentScreen === 'settings' && isSettingsReturn(leave)) draw();
    },
    reopen: () => renderSettings(openTab, from),
    fromPause: from === 'pause',
  };
  draw();
}
