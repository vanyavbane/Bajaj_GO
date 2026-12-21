/** Подэкраны Motion Blur и лучей от солнца. */
import { type Html, button, check, html, inline, page, slider } from '@bajajgo/design';
import type { VisualSettings } from '../../game-state.d.ts';
import { saveVisualSettings } from '../../postfx/visual.js';
import { G } from '../../state.js';
import { showScreen } from '../screen.js';
import { continueFromSettings, leaveSettings, setSettingsReturn } from './chrome.js';

interface EffectPage {
  title: string;
  note: string;
  toggle: 'motionBlur' | 'godRays';
  defaults: () => Partial<VisualSettings>;
  sliders: { key: 'motionBlurIntensity' | 'godRaysIntensity' | 'godRaysLength'; label: string; hint?: string }[];
  extra?: (set: (patch: Partial<VisualSettings>) => void) => Html;
}

function renderEffectPage(spec: EffectPage, back: () => void, fromPause: boolean): void {
  G.currentScreen = 'settings';
  setSettingsReturn(back);
  const v = G.visual;
  const on = v[spec.toggle];
  const save = (patch: Partial<VisualSettings>) => {
    Object.assign(v, patch);
    saveVisualSettings();
  };
  const set = (patch: Partial<VisualSettings>) => {
    save(patch);
    renderEffectPage(spec, back, fromPause);
  };

  showScreen(
    'page',
    page({
      title: spec.title,
      crumb: 'Настройки',
      onBack: leaveSettings,
      note: spec.note,
      actions: [
        button({ icon: 'arrow-counterclockwise', label: 'Сбросить', onClick: () => set(spec.defaults()) }),
        fromPause
          ? button({ variant: 'primary', icon: 'play-fill', label: 'Продолжить', onClick: continueFromSettings })
          : '',
      ],
      body: html`<div class="ds-narrow">
        ${inline(
          'Включить эффект',
          button({
            variant: 'compact',
            label: on ? 'Вкл' : 'Выкл',
            pressed: on,
            onClick: () => set({ [spec.toggle]: !on }),
          })
        )}
        ${spec.sliders.map((s) =>
          slider({
            label: s.label,
            hint: s.hint,
            min: 0,
            max: 100,
            suffix: '%',
            value: v[s.key],
            onInput: (value) => save({ [s.key]: value }),
          })
        )}
        ${spec.extra?.(set)}
      </div>`,
    })
  );
}

export function renderMotionBlurSettings(back: () => void, fromPause: boolean): void {
  renderEffectPage(
    {
      title: 'Motion blur',
      note: 'Кинематографичное размытие на скорости',
      toggle: 'motionBlur',
      defaults: () => ({
        motionBlur: true,
        motionBlurIntensity: G.visual.weakDevice ? 36 : 60,
        motionBlurComfort: false,
      }),
      sliders: [{ key: 'motionBlurIntensity', label: 'Интенсивность', hint: 'с ~80 км/ч' }],
      extra: (set) =>
        check({
          label: 'Уменьшить укачивание',
          checked: G.visual.motionBlurComfort,
          onChange: (motionBlurComfort) => set({ motionBlurComfort }),
        }),
    },
    back,
    fromPause
  );
}

export function renderGodRaysSettings(back: () => void, fromPause: boolean): void {
  renderEffectPage(
    {
      title: 'Лучи от солнца',
      note: 'God rays · световые лучи сквозь облака',
      toggle: 'godRays',
      defaults: () => ({ godRays: true, godRaysIntensity: 55, godRaysLength: 50 }),
      sliders: [
        { key: 'godRaysIntensity', label: 'Интенсивность' },
        { key: 'godRaysLength', label: 'Длина лучей' },
      ],
    },
    back,
    fromPause
  );
}
