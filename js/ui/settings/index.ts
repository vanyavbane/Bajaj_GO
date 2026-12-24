/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками. Содержимое вкладок — tabs.ts, подэкраны эффектов —
 * effects.ts.
 * ========================================================================= */
import { tabs } from '@bajajgo/design';
import { G } from '../../state.js';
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
import { setControlNotice } from '../../controls/state.js';
import { LOCALES, getLocale, setAppLocale } from '../../i18n/index.js';

const TAB_ITEMS: [SettingsTab, string][] = [
  ['graphics', 'Графика'],
  ['lighting', 'Освещение'],
  ['camera', 'Вид камеры'],
  ['controls', 'Управление'],
  ['sound', 'Звук'],
  ['lang', 'Язык'],
];

let openTab: SettingsTab = 'graphics';

/** Откуда открыли настройки: туда ведёт «Назад». Из паузы можно сразу вернуться в заезд. */
interface SettingsOrigin {
  crumb: string;
  back: () => void;
  resume?: () => void;
}

export function renderSettings(origin: SettingsOrigin, tab: SettingsTab = 'graphics'): void {
  openTab = tab;
  const leave = () => {
    setControlNotice('');
    origin.back();
  };

  const draw = (): void => {
    showPage('settings', {
      title: 'Настройки',
      crumb: origin.crumb,
      onBack: leave,
      onRefresh: () => renderSettings(origin, 'controls'),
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
          lang: languageTab(), // выбор языка с эмодзи-флагами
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
    reopen: () => renderSettings(origin, openTab),
    resume: origin.resume,
  };
  draw();
}
