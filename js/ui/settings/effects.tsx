/** Подэкраны Motion Blur и лучей от солнца на React + shadcn/ui. */
import { Play, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/ui/components/ui/button.js';
import { SettingSlider } from '@/ui/components/ui/slider.js';
import { SettingSwitch } from '@/ui/components/ui/switch.js';
import type { VisualSettings } from '../../game-state.d.ts';
import { t } from '../../i18n/index.js';
import { saveVisualSettings, visual } from '../../postfx/visual.js';
import { registerScreenRedraw, showReactPage } from '../screen.js';
import { SettingToggle } from './shared.js';

interface EffectPage {
  title: string;
  note: string;
  toggle: 'motionBlur' | 'godRays';
  defaults: () => Partial<VisualSettings>;
  sliders: { key: 'motionBlurIntensity' | 'godRaysIntensity' | 'godRaysLength'; label: string; hint?: string }[];
  extra?: (set: (patch: Partial<VisualSettings>) => void) => ReactNode;
}

function renderEffectPage(spec: EffectPage, back: () => void, resume?: () => void): void {
  registerScreenRedraw(() => renderEffectPage(spec, back, resume));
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

  showReactPage('effect', {
    title: spec.title,
    crumb: t('settings'),
    onBack: back,
    note: spec.note,
    actions: (
      <>
        <Button variant="secondary" size="sm" onClick={() => set(spec.defaults())}>
          <RotateCcw />
          <span>{t('reset')}</span>
        </Button>
        {resume ? (
          <Button variant="default" size="sm" onClick={resume}>
            <Play />
            <span>{t('continue')}</span>
          </Button>
        ) : null}
      </>
    ),
    body: (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
        <SettingToggle label={t('extEnable')} on={on} onToggle={() => set({ [spec.toggle]: !on })} />
        {spec.sliders.map((s) => (
          <SettingSlider
            key={s.key}
            label={s.label}
            hint={s.hint}
            min={0}
            max={100}
            suffix="%"
            value={v[s.key]}
            onInput={(value) => save({ [s.key]: value })}
          />
        ))}
        {spec.extra?.(set)}
      </div>
    ),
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
      extra: (set) => (
        <SettingSwitch
          label={t('extReduceMotion')}
          checked={visual.motionBlurComfort}
          onCheckedChange={(motionBlurComfort) => set({ motionBlurComfort })}
        />
      ),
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
