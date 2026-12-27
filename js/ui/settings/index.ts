/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками. Вкладки разнесены по доменам (graphicsTab,
 * controlsTab, mediaTab, language), подэкраны эффектов — effects.ts.
 * ========================================================================= */
import { tabs } from '@bajajgo/design';
import { setControlNotice } from '../../controls/state.js';
import { t } from '../../i18n/index.js';
import { G } from '../../state.js';
import { registerScreenRedraw, showPage } from '../screen.js';
import { controlsTab } from './controlsTab.js';
import { graphicsTab, lightingTab } from './graphicsTab.js';
import { languageTab } from './language.js';
import { cameraTab, soundTab } from './mediaTab.js';
import type { SettingsTab, TabActions } from './shared.js';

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
    registerScreenRedraw(draw);
    const tabItems: [SettingsTab, string][] = [
      ['graphics', t('tabGraphics')],
      ['lighting', t('tabLighting')],
      ['camera', t('tabCamera')],
      ['controls', t('tabControls')],
      ['sound', t('tabSound')],
      ['language', t('tabLanguage')],
    ];
    showPage('settings', {
      title: t('settings'),
      crumb: origin.crumb,
      onBack: leave,
      onRefresh: () => renderSettings(origin, 'controls'),
      pad: false,
      body: tabs(
        tabItems,
        openTab,
        {
          graphics: graphicsTab(actions),
          lighting: lightingTab(actions),
          camera: cameraTab(actions),
          controls: controlsTab(actions),
          sound: soundTab(actions),
          language: languageTab(),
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
