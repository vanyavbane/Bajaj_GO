/* =========================================================================
 * UI: НАСТРОЙКИ — REACT + SHADCN/UI (RADIX TABS)
 * -------------------------------------------------------------------------
 * Общий экран с 6 вкладками: Графика, Освещение, Камера, Управление,
 * Звук и Язык. Подэкраны эффектов — effects.tsx.
 * ========================================================================= */
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/components/ui/tabs.js';
import { setControlNotice } from '../../controls/state.js';
import { t } from '../../i18n/index.js';
import { G } from '../../state.js';
import { registerScreenRedraw, showReactPage } from '../screen.js';
import { ControlsTabView } from './controlsTab.js';
import { GraphicsTabView, LightingTabView } from './graphicsTab.js';
import { LanguageTabView } from './language.js';
import { CameraTabView, SoundTabView } from './mediaTab.js';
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

    showReactPage('settings', {
      title: t('settings'),
      crumb: origin.crumb,
      onBack: leave,
      onRefresh: () => renderSettings(origin, 'controls'),
      pad: false,
      body: (
        <Tabs
          value={openTab}
          onValueChange={(value) => {
            openTab = value as SettingsTab;
            draw();
          }}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <TabsList>
            {tabItems.map(([id, label]) => (
              <TabsTrigger key={id} value={id} data-smoke-tab={id}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="mx-auto box-border flex w-full max-w-4xl flex-1 flex-col overflow-y-auto px-5 py-5 sm:px-7">
            <TabsContent value="graphics">
              <GraphicsTabView actions={actions} />
            </TabsContent>
            <TabsContent value="lighting">
              <LightingTabView actions={actions} />
            </TabsContent>
            <TabsContent value="camera">
              <CameraTabView actions={actions} />
            </TabsContent>
            <TabsContent value="controls">
              <ControlsTabView actions={actions} />
            </TabsContent>
            <TabsContent value="sound">
              <SoundTabView actions={actions} />
            </TabsContent>
            <TabsContent value="language">
              <LanguageTabView />
            </TabsContent>
          </div>
        </Tabs>
      ),
    });
  };

  const actions: TabActions = {
    redraw: () => {
      if (G.currentScreen === 'settings') draw();
    },
    reopen: () => renderSettings(origin, openTab),
    resume: origin.resume,
  };
  draw();
}
