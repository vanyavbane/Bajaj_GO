/** Подэкраны Motion Blur и лучей от солнца. */
import { button, check, inline, page, slider } from '@bajajgo/design';
import { G } from '../../state.js';
import { showScreen } from '../screen.js';
import {
  continueFromSettings,
  fxState,
  leaveSettings,
  openSettingsScreen,
  saveVisual,
  setSettingsReturn,
} from './chrome.js';
import { clamp } from '../../engine/math.js';
import { byId } from '../../el.js';

const $ = G.$;

interface EffectSliderSpec {
  id: string;
  valueId: string;
  label: string;
  hint?: string;
  get: () => number;
  set: (v: number) => void;
}

interface EffectPageSpec {
  prefix: string;
  title: string;
  note: string;
  enabled: () => boolean;
  toggle: () => void;
  reset: () => void;
  sliders: EffectSliderSpec[];
  extraHtml?: () => string;
  bindExtra?: () => void;
}

function renderEffectPage(spec: EffectPageSpec, backFn?: () => void, fromPause = false): void {
  G.currentScreen = 'settings';
  setSettingsReturn(backFn || (() => openSettingsScreen('lighting', 'menu')));
  const p = spec.prefix;
  const on = spec.enabled();
  const rerender = () => renderEffectPage(spec, backFn, fromPause);

  showScreen(
    'page',
    page({
      title: spec.title,
      crumb: 'Настройки',
      backId: `${p}-back`,
      note: spec.note,
      actions:
        button({ id: `${p}-reset`, icon: 'arrow-counterclockwise', label: 'Сбросить' }) +
        (fromPause ? button({ id: `${p}-continue`, variant: 'primary', icon: 'play-fill', label: 'Продолжить' }) : ''),
      body: `<div class="ds-narrow">
      ${inline('Включить эффект', button({ id: `${p}-toggle`, variant: 'compact', label: fxState(on), pressed: on }))}
      ${spec.sliders
        .map((s) =>
          slider({
            id: s.id,
            valueId: s.valueId,
            label: s.label,
            min: 0,
            max: 100,
            step: 1,
            value: Math.round(s.get()),
            suffix: '%',
            hint: s.hint,
          })
        )
        .join('')}
      ${spec.extraHtml ? spec.extraHtml() : ''}
    </div>`,
    })
  );

  for (const s of spec.sliders) {
    const range = byId(s.id, HTMLInputElement);
    const valEl = $(s.valueId);
    range.addEventListener('input', () => {
      const clamped = clamp(Number(range.value), 0, 100);
      s.set(clamped);
      valEl.textContent = String(Math.round(clamped));
      saveVisual();
    });
  }
  spec.bindExtra?.();
  $(`${p}-toggle`).addEventListener('click', () => {
    spec.toggle();
    saveVisual();
    rerender();
  });
  $(`${p}-reset`).addEventListener('click', () => {
    spec.reset();
    saveVisual();
    rerender();
  });
  $(`${p}-back`).addEventListener('click', () => leaveSettings());
  document.getElementById(`${p}-continue`)?.addEventListener('click', continueFromSettings);
}

export function renderMotionBlurSettings(backFn?: () => void, fromPause = false): void {
  const v = G.visual;
  renderEffectPage(
    {
      prefix: 'mb',
      title: 'Motion blur',
      note: 'Кинематографичное размытие на скорости',
      enabled: () => v.motionBlur,
      toggle: () => {
        v.motionBlur = !v.motionBlur;
      },
      reset: () => {
        v.motionBlur = true;
        v.motionBlurIntensity = v.weakDevice ? 36 : 60;
        v.motionBlurComfort = false;
      },
      sliders: [
        {
          id: 'mb-range',
          valueId: 'mb-val',
          label: 'Интенсивность',
          hint: 'с ~80 км/ч',
          get: () => v.motionBlurIntensity,
          set: (val) => {
            v.motionBlurIntensity = val;
          },
        },
      ],
      extraHtml: () => check({ id: 'mb-comfort', label: 'Уменьшить укачивание', checked: v.motionBlurComfort }),
      bindExtra: () => {
        const comfort = byId('mb-comfort', HTMLInputElement);
        comfort.addEventListener('change', () => {
          v.motionBlurComfort = !!comfort.checked;
          saveVisual();
        });
      },
    },
    backFn,
    fromPause
  );
}

export function renderGodRaysSettings(backFn?: () => void, fromPause = false): void {
  const v = G.visual;
  renderEffectPage(
    {
      prefix: 'gr',
      title: 'Лучи от солнца',
      note: 'God rays · световые лучи сквозь облака',
      enabled: () => v.godRays,
      toggle: () => {
        v.godRays = !v.godRays;
      },
      reset: () => {
        v.godRays = true;
        v.godRaysIntensity = 55;
        v.godRaysLength = 50;
      },
      sliders: [
        {
          id: 'gr-range',
          valueId: 'gr-val',
          label: 'Интенсивность',
          get: () => v.godRaysIntensity,
          set: (val) => {
            v.godRaysIntensity = val;
          },
        },
        {
          id: 'gr-len',
          valueId: 'gr-len-val',
          label: 'Длина лучей',
          get: () => v.godRaysLength,
          set: (val) => {
            v.godRaysLength = val;
          },
        },
      ],
    },
    backFn,
    fromPause
  );
}
