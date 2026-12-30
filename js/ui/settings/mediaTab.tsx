/** Вкладки «Камера» и «Звук» экрана настроек на React + shadcn/ui. */
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/ui/components/ui/button.js';
import { SettingSlider } from '@/ui/components/ui/slider.js';
import { resetSound, setVolume, soundSettings, toggleSound } from '../../audio/index.js';
import { toggleCameraMode } from '../../camera/follow.js';
import { renderCameraSettings } from '../../camera/settings.js';
import type { BodycamSettings } from '../../engine/graphics/bodycam.js';
import { type AudioBus, DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.js';
import { setBodycamValue } from '../../graphics.js';
import { t } from '../../i18n/index.js';
import { bodycamSettings } from '../../render/graphicsState.js';
import { stopRecording } from '../../replay/record.js';
import { isReplayAutoSaveEnabled, setReplayAutoSaveEnabled } from '../../replay/settings.js';
import { G } from '../../state.js';
import { SettingNote, SettingRow, SettingToggle, type TabActions } from './shared.js';

const bodycamSliders = (): {
  key: Exclude<keyof BodycamSettings, 'firstPerson' | 'enabled'>;
  label: string;
  min: number;
  max: number;
  reset: number;
  fallback: number;
  hint: string;
}[] => [
  { key: 'fov', label: t('camFov'), min: 60, max: 160, reset: 85, fallback: 85, hint: t('camFovHint') },
  { key: 'shake', label: t('camShake'), min: 0, max: 100, reset: 28, fallback: 0, hint: t('camShakeHint') },
  { key: 'grain', label: t('camGrain'), min: 0, max: 100, reset: 16, fallback: 0, hint: t('camGrainHint') },
  { key: 'vignette', label: t('camVignette'), min: 0, max: 100, reset: 30, fallback: 0, hint: t('camVignetteHint') },
  {
    key: 'distortion',
    label: t('camDistortion'),
    min: 0,
    max: 100,
    reset: 18,
    fallback: 0,
    hint: t('camDistortionHint'),
  },
  { key: 'color', label: t('camColor'), min: 0, max: 100, reset: 35, fallback: 0, hint: t('camColorHint') },
];

const soundSliders = (): [AudioBus, string, string][] => [
  ['engine', t('sndEngine'), t('sndEngineHint')],
  ['ambient', t('sndAmbient'), t('sndAmbientHint')],
  ['sfx', t('sndSfx'), t('sndSfxHint')],
  ['weather', t('sndWeather'), t('sndWeatherHint')],
  ['ui', t('sndUi'), t('sndUiHint')],
  ['master', t('sndMaster'), t('sndMasterHint')],
];

export function CameraTabView({ actions }: { actions: TabActions }) {
  const bc = bodycamSettings;
  const flip = (key: 'firstPerson' | 'enabled') => () => {
    setBodycamValue(key, !bc[key]);
    actions.redraw();
  };

  return (
    <div className="flex flex-col gap-3">
      <SettingRow
        label={t('cameraView')}
        control={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              toggleCameraMode();
              actions.redraw();
            }}
          >
            {G.cameraMode === 'cockpit' ? t('cameraCockpit') : t('cameraThird')}
          </Button>
        }
      />
      <SettingRow
        label={t('cameraCockpitFov')}
        control={
          <Button size="sm" variant="secondary" onClick={() => renderCameraSettings(actions.reopen)}>
            <SlidersHorizontal />
            <span>{t('configure')}</span>
          </Button>
        }
      />
      <SettingToggle label={t('cameraFirstPerson')} on={!!bc.firstPerson} onToggle={flip('firstPerson')} />
      <SettingToggle label={t('cameraBodycamFx')} on={!!bc.enabled} onToggle={flip('enabled')} />
      {bodycamSliders().map((s) => (
        <SettingSlider
          key={s.key}
          label={s.label}
          min={s.min}
          max={s.max}
          reset={s.reset}
          hint={s.hint}
          value={bc[s.key] ?? s.fallback}
          onInput={(value) => setBodycamValue(s.key, value)}
        />
      ))}
      <SettingNote>{t('camProfileNote')}</SettingNote>
      <SettingNote>{t('camBodycamNote')}</SettingNote>
      <SettingToggle
        label={t('replayAutoSave')}
        on={isReplayAutoSaveEnabled()}
        onToggle={() => {
          const next = !isReplayAutoSaveEnabled();
          setReplayAutoSaveEnabled(next);
          if (!next) stopRecording(false);
          actions.redraw();
        }}
      />
      <SettingNote>{t('replayAutoSaveNote')}</SettingNote>
    </div>
  );
}

export function SoundTabView({ actions }: { actions: TabActions }) {
  const settings = soundSettings();
  const act = (change: () => void) => () => {
    change();
    actions.redraw();
  };

  return (
    <div className="flex flex-col gap-3">
      <SettingToggle label={t('sndAll')} on={settings.soundOn} onToggle={act(() => toggleSound())} />
      {soundSliders().map(([bus, label, hint]) => (
        <SettingSlider
          key={bus}
          label={label}
          hint={hint}
          min={0}
          max={100}
          suffix="%"
          value={settings[bus]}
          reset={DEFAULT_AUDIO_SETTINGS[bus]}
          onInput={(value) => setVolume(bus, value)}
        />
      ))}
      <div>
        <Button size="sm" variant="secondary" onClick={act(() => resetSound())}>
          <RotateCcw />
          <span>{t('sndReset')}</span>
        </Button>
      </div>
    </div>
  );
}
