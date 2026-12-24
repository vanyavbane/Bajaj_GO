/** Подэкраны Motion Blur и лучей от солнца. */

import { button, check, type Html, html, inline, slider } from '@bajajgo/design';
import type { VisualSettings } from '../../game-state.d.ts';
import { t } from '../../i18n/index.js';
import { saveVisualSettings, visual } from '../../postfx/visual.js';
import { showPage } from '../screen.js';

interface EffectPage {
  title: string;
  note: string;
  toggle: 'motionBlur' | 'godRays';
  defaults: () => Partial<VisualSettings>;
  sliders: { key: 'motionBlurIntensity' | 'godRaysIntensity' | 'godRaysLength'; label: string; hint?: string }[];
  extra?: (set: (patch: Partial<VisualSettings>) => void) => Html;
}

function renderEffectPage(spec: EffectPage, back: () => void, resume?: () => void): void {
  const v = visual;
  const on = v[spec.toggle];
  const save = (patch: Partial<VisualSettings>) => {
    Object.assign(v, patch);
    saveVisualSettings();
  };
  const set = (patch: Partial<VisualSettings>) => {
    save(patch);
    renderEffectPage(spec, back, resume);
  };

  showPage('effect', {
    title: spec.title,
    crumb: t('settings'),
    onBack: back,
    note: spec.note,
    actions: [
      button({ icon: 'arrow-counterclockwise', label: t('reset'), onClick: () => set(spec.defaults()) }),
      resume ? button({ variant: 'primary', icon: 'play-fill', label: t('continue'), onClick: resume }) : '',
    ],
    body: html`<div class="ds-narrow">
        ${inline(
          t('extEnable'),
          button({
            variant: 'compact',
            label: on ? t('on') : t('off'),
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
  });
}

export function renderMotionBlurSettings(back: () => void, resume?: () => void): void {
  renderEffectPage(
    {
      title: 'Motion blur',
      note: t('effectMotionBlurNote'),
      toggle: 'motionBlur',
      defaults: () => ({
        motionBlur: true,
        motionBlurIntensity: visual.weakDevice ? 36 : 60,
        motionBlurComfort: false,
      }),
      sliders: [{ key: 'motionBlurIntensity', label: t('extIntensity'), hint: t('extFromSpeed') }],
      extra: (set) =>
        check({
          label: t('extReduceMotion'),
          checked: visual.motionBlurComfort,
          onChange: (motionBlurComfort) => set({ motionBlurComfort }),
        }),
    },
    back,
    resume
  );
}

export function renderGodRaysSettings(back: () => void, resume?: () => void): void {
  renderEffectPage(
    {
      title: t('extGodRays'),
      note: t('effectGodRaysNote'),
      toggle: 'godRays',
      defaults: () => ({ godRays: true, godRaysIntensity: 55, godRaysLength: 50 }),
      sliders: [
        { key: 'godRaysIntensity', label: t('extIntensity') },
        { key: 'godRaysLength', label: t('extRayLength') },
      ],
    },
    back,
    resume
  );
}
