/** Вкладки «Камера» и «Звук» экрана настроек. */
import { button, type Html, inline, note, slider } from '@bajajgo/design';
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
import { onOff, type TabActions } from './shared.js';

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

export function cameraTab({ redraw, reopen }: TabActions): Html {
  const bc = bodycamSettings;
  const flip = (key: 'firstPerson' | 'enabled') => () => {
    setBodycamValue(key, !bc[key]);
    redraw();
  };
  const switchCamera = () => {
    toggleCameraMode();
    redraw();
  };
  return [
    inline(
      t('cameraView'),
      button({
        variant: 'compact',
        label: G.cameraMode === 'cockpit' ? t('cameraCockpit') : t('cameraThird'),
        onClick: switchCamera,
      })
    ),
    inline(
      t('cameraCockpitFov'),
      button({
        variant: 'compact',
        icon: 'sliders',
        label: t('configure'),
        onClick: () => renderCameraSettings(reopen),
      })
    ),
    onOff(t('cameraFirstPerson'), !!bc.firstPerson, flip('firstPerson')),
    onOff(t('cameraBodycamFx'), !!bc.enabled, flip('enabled')),
    bodycamSliders().map((s) =>
      slider({ ...s, value: bc[s.key] ?? s.fallback, onInput: (value) => setBodycamValue(s.key, value) })
    ),
    note(t('camProfileNote')),
    note(t('camBodycamNote')),
    onOff(t('replayAutoSave'), isReplayAutoSaveEnabled(), () => {
      const next = !isReplayAutoSaveEnabled();
      setReplayAutoSaveEnabled(next);
      if (!next) stopRecording(false);
      redraw();
    }),
    note(t('replayAutoSaveNote')),
  ];
}

export function soundTab({ redraw }: TabActions): Html {
  const settings = soundSettings();
  const act = (change: () => void) => () => {
    change();
    redraw();
  };
  return [
    onOff(
      t('sndAll'),
      settings.soundOn,
      act(() => toggleSound())
    ),
    soundSliders().map(([bus, label, hint]) =>
      slider({
        label,
        hint,
        min: 0,
        max: 100,
        suffix: '%',
        value: settings[bus],
        reset: DEFAULT_AUDIO_SETTINGS[bus],
        onInput: (value) => setVolume(bus, value),
      })
    ),
    button({
      variant: 'compact',
      icon: 'arrow-counterclockwise',
      label: t('sndReset'),
      onClick: act(() => resetSound()),
    }),
  ];
}
