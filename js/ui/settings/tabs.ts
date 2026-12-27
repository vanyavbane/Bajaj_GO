/** Вкладки настроек: описание ручек, разметка и действия. Каркас экрана — index.ts. */

import { button, callout, choiceGrid, field, type Html, html, icon, inline, more, note, slider } from '@bajajgo/design';
import { resetSound, setVolume, soundSettings, toggleSound } from '../../audio/index.js';
import { toggleCameraMode } from '../../camera/follow.js';
import { renderCameraSettings } from '../../camera/settings.js';
import {
  setAutoGas,
  setControlMode,
  setSteerNonlinear,
  setTiltInvert,
  setTiltSensitivity,
} from '../../controls/mode.js';
import { assist, controlNotice, setControlNotice, tilt } from '../../controls/state.js';
import { calibrateTilt, probeTiltSensors, stopTilt } from '../../controls/tilt.js';
import { meters } from '../../engine/economy/money.js';
import type { BodycamSettings } from '../../engine/graphics/bodycam.js';
import type { GraphicsSettings } from '../../engine/graphics/quality.js';
import { STEER_NONLINEAR_DEFAULT, STEER_NONLINEAR_MAX, STEER_NONLINEAR_MIN } from '../../engine/ride/steer.js';
import { type AudioBus, DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.js';
import { chooseGraphics, setBodycamValue, setGraphicsValue } from '../../graphics.js';
import { getLocale, localeInfo, t } from '../../i18n/index.js';
import { visual } from '../../postfx/visual.js';
import { presetName } from '../../render/graphicsLabel.js';
import { bodycamSettings } from '../../render/graphicsState.js';
import { stopRecording } from '../../replay/record.js';
import { isReplayAutoSaveEnabled, setReplayAutoSaveEnabled } from '../../replay/settings.js';
import { G } from '../../state.js';
import { renderGodRaysSettings, renderMotionBlurSettings } from './effects.js';

export type SettingsTab = 'graphics' | 'lighting' | 'camera' | 'controls' | 'sound' | 'language';

type GfxControl =
  | { kind: 'choice'; key: keyof GraphicsSettings; label: string; options: [string | number | boolean, string][] }
  | {
      kind: 'toggle';
      key: keyof GraphicsSettings;
      label: string;
      defaultOn?: boolean;
      disabled?: (g: GraphicsSettings) => boolean;
    }
  | {
      kind: 'range';
      key: keyof GraphicsSettings;
      label: string;
      min: number;
      max: number;
      step: number;
      reset: number;
      fallback: number;
      hint: string;
    }
  | { kind: 'note'; text: string };

/** Видно сразу. */
const graphicsMain = (): GfxControl[] => [
  {
    kind: 'choice',
    key: 'preset',
    label: t('gQuality'),
    options: [
      ['auto', t('gQualityAuto')],
      ['low', t('gQualityLow')],
      ['medium', t('gQualityMedium')],
      ['high', t('gQualityHigh')],
      ['ultra', t('gQualityUltra')],
    ],
  },
  {
    kind: 'choice',
    key: 'drawDistance',
    label: t('gDrawDistance'),
    options: [
      [300, meters(300)],
      [600, meters(600)],
      [1000, meters(1000)],
      [1500, meters(1500)],
    ],
  },
  {
    kind: 'range',
    key: 'brightness',
    label: t('gBrightness'),
    min: -100,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: t('gBrightnessHint'),
  },
];

/** Остальное — за «Тонкой настройкой»: большинству хватает качества. */
const graphicsFine = (): GfxControl[] => [
  {
    kind: 'choice',
    key: 'shadows',
    label: t('gShadows'),
    options: [
      ['off', t('gShadowsOff')],
      ['low', t('gShadowsLow')],
      ['high', t('gShadowsHigh')],
      ['ultra', t('gQualityUltra')],
    ],
  },
  {
    kind: 'choice',
    key: 'shadowSize',
    label: t('gShadowSize'),
    options: [
      [512, '512'],
      [1024, '1024'],
      [2048, '2048'],
      [4096, '4096'],
    ],
  },
  {
    kind: 'choice',
    key: 'shadowDistance',
    label: t('gShadowDistance'),
    options: [
      [60, meters(60)],
      [90, meters(90)],
      [140, meters(140)],
      [200, meters(200)],
    ],
  },
  {
    kind: 'choice',
    key: 'reflectionMode',
    label: t('gReflections'),
    options: [
      ['off', t('gReflectionsOff')],
      ['static', t('gReflectionsStatic')],
      ['pmrem', 'PMREM'],
    ],
  },
  {
    kind: 'choice',
    key: 'lod',
    label: 'LOD',
    options: [
      [true, t('on')],
      [false, t('gReflectionsOff')],
    ],
  },
  {
    kind: 'choice',
    key: 'lodDistance',
    label: t('gLodDistance'),
    options: [
      [110, meters(110)],
      [145, meters(145)],
      [200, meters(200)],
      [260, meters(260)],
    ],
  },
  {
    kind: 'choice',
    key: 'trafficExhaust',
    label: t('gTrafficExhaust'),
    options: [
      [true, t('on')],
      [false, t('gReflectionsOff')],
    ],
  },
  {
    kind: 'choice',
    key: 'density',
    label: t('gDensity'),
    options: [
      ['low', t('gDensityLow')],
      ['medium', t('gDensityMedium')],
      ['high', t('gDensityHigh')],
    ],
  },
  {
    kind: 'choice',
    key: 'pixelRatio',
    label: 'Pixel Ratio',
    options: [
      [1, '1'],
      [1.5, '1.5'],
      [2, '2'],
    ],
  },
  {
    kind: 'toggle',
    key: 'roadReflections',
    label: t('gRoadReflections'),
    disabled: (g) => g.reflectionMode !== 'pmrem',
  },
  {
    kind: 'range',
    key: 'reflectionStrength',
    label: t('gReflectionStrength'),
    min: 0,
    max: 100,
    step: 5,
    reset: 60,
    fallback: 0,
    hint: t('gReflectionStrengthHint'),
  },
  {
    kind: 'range',
    key: 'puddleRipple',
    label: t('gPuddleRipple'),
    min: 0,
    max: 100,
    step: 5,
    reset: 50,
    fallback: 0,
    hint: t('gPuddleRippleHint'),
  },
  {
    kind: 'choice',
    key: 'reflectionEvery',
    label: t('gReflectionEvery'),
    options: [
      [1, t('gEveryFrame')],
      [2, t('gEverySecond')],
      [3, t('gEveryThird')],
    ],
  },
  { kind: 'note', text: t('planarNote') },
  {
    kind: 'choice',
    key: 'lamps',
    label: t('gLamps'),
    options: [
      [0, '0'],
      [2, '2'],
      [4, '4'],
      [6, '6'],
    ],
  },
  {
    kind: 'choice',
    key: 'toneMapping',
    label: t('gToneMapping'),
    options: [
      ['aces', 'ACES'],
      ['linear', 'Linear'],
      ['off', t('gReflectionsOff')],
    ],
  },
  {
    kind: 'range',
    key: 'envIntensity',
    label: t('gEnvIntensity'),
    min: 0,
    max: 200,
    step: 5,
    reset: 100,
    fallback: 100,
    hint: t('gEnvIntensityHint'),
  },
  { kind: 'toggle', key: 'fog', label: t('gFog'), defaultOn: true },
  {
    kind: 'range',
    key: 'fogDensity',
    label: t('gFogDensity'),
    min: 50,
    max: 200,
    step: 5,
    reset: 100,
    fallback: 100,
    hint: t('gFogDensityHint'),
  },
  {
    kind: 'range',
    key: 'sharpness',
    label: t('gSharpness'),
    min: -100,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: t('gSharpnessHint'),
  },
  {
    kind: 'note',
    text: t('hdrPlusPostfxNote'),
  },
];

const lightingControls = (): GfxControl[] => [
  { kind: 'toggle', key: 'hdrPlus', label: 'HDR+' },
  { kind: 'toggle', key: 'postfx', label: t('gPostfx'), defaultOn: true },
  { kind: 'toggle', key: 'reflections', label: t('gReflectionsRoad') },
  { kind: 'toggle', key: 'fxaa', label: 'FXAA' },
  { kind: 'toggle', key: 'bloom', label: 'Bloom' },
  {
    kind: 'range',
    key: 'vignette',
    label: t('gVignette'),
    min: 0,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: t('gVignetteHint'),
  },
  {
    kind: 'range',
    key: 'colorGrade',
    label: t('gColorGrade'),
    min: 0,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: t('gColorGradeHint'),
  },
];

const bodycamSliders = (): {
  key: Exclude<keyof BodycamSettings, 'firstPerson' | 'enabled'>;
  label: string;
  min: number;
  max: number;
  reset: number;
  fallback: number;
  hint: string;
}[] => [
  {
    key: 'fov',
    label: t('camFov'),
    min: 60,
    max: 160,
    reset: 85,
    fallback: 85,
    hint: t('camFovHint'),
  },
  {
    key: 'shake',
    label: t('camShake'),
    min: 0,
    max: 100,
    reset: 28,
    fallback: 0,
    hint: t('camShakeHint'),
  },
  {
    key: 'grain',
    label: t('camGrain'),
    min: 0,
    max: 100,
    reset: 16,
    fallback: 0,
    hint: t('camGrainHint'),
  },
  {
    key: 'vignette',
    label: t('camVignette'),
    min: 0,
    max: 100,
    reset: 30,
    fallback: 0,
    hint: t('camVignetteHint'),
  },
  {
    key: 'distortion',
    label: t('camDistortion'),
    min: 0,
    max: 100,
    reset: 18,
    fallback: 0,
    hint: t('camDistortionHint'),
  },
  {
    key: 'color',
    label: t('camColor'),
    min: 0,
    max: 100,
    reset: 35,
    fallback: 0,
    hint: t('camColorHint'),
  },
];

const soundSliders = (): [AudioBus, string, string][] => [
  ['engine', t('sndEngine'), t('sndEngineHint')],
  ['ambient', t('sndAmbient'), t('sndAmbientHint')],
  ['sfx', t('sndSfx'), t('sndSfxHint')],
  ['weather', t('sndWeather'), t('sndWeatherHint')],
  ['ui', t('sndUi'), t('sndUiHint')],
  ['master', t('sndMaster'), t('sndMasterHint')],
];

/** Что нужно вкладке от экрана: перерисовать его или вернуться на неё с подэкрана. */
export interface TabActions {
  redraw: () => void;
  reopen: () => void;
  /** Сразу в заезд — есть, если настройки открыты из паузы. */
  resume?: () => void;
}

/** Кнопка «Вкл / Выкл». */
const onOff = (label: string, on: boolean, onClick: () => void, disabled = false): Html =>
  inline(
    label,
    button({ variant: 'compact', label: on ? t('on') : t('gReflectionsOff'), pressed: on, disabled, onClick })
  );

function graphicsControls(list: readonly GfxControl[], redraw: () => void): Html {
  const g = G.graphics;
  const choose = (key: keyof GraphicsSettings, value: string | number | boolean) => () => {
    chooseGraphics(key, String(value));
    redraw();
  };
  return list.map((item) => {
    if (item.kind === 'note') return note(item.text);
    if (item.kind === 'toggle') {
      const on = item.defaultOn ? g[item.key] !== false : !!g[item.key];
      return onOff(item.label, on, choose(item.key, !on), item.disabled?.(g));
    }
    if (item.kind === 'range') {
      const raw = g[item.key];
      return slider({
        ...item,
        value: typeof raw === 'number' ? raw : item.fallback,
        onInput: (value) => setGraphicsValue(item.key, value),
      });
    }
    const chosen = (value: string | number | boolean) =>
      item.key !== 'preset' ? g[item.key] === value : value === 'auto' ? g.auto : !g.auto && g.preset === value;
    return field(
      item.label,
      item.options.map(([value, label]) =>
        button({ variant: 'choice', label, pressed: chosen(value), onClick: choose(item.key, value) })
      )
    );
  });
}

export function graphicsTab({ redraw }: TabActions): Html {
  const g = G.graphics;
  return [
    note(t(g.auto ? 'presetNowAuto' : 'presetNow', { preset: presetName() })),
    graphicsControls(graphicsMain(), redraw),
    more(t('fineTuning'), graphicsControls(graphicsFine(), redraw)),
  ];
}

export function lightingTab({ redraw, reopen, resume }: TabActions): Html {
  const openEffect = (label: string, on: boolean, open: (back: () => void, resume?: () => void) => void) =>
    inline(
      label,
      button({
        variant: 'compact',
        label: `${on ? t('on') : t('gReflectionsOff')} ›`,
        pressed: on,
        title: t('configure'),
        onClick: () => open(reopen, resume),
      })
    );
  return [
    graphicsControls(lightingControls(), redraw),
    openEffect('Motion blur', visual.motionBlur, renderMotionBlurSettings),
    openEffect(t('extGodRays'), visual.godRays, renderGodRaysSettings),
    note(t('effectsNote')),
  ];
}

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

/** Ход калибровки: виден, пока не сменили способ управления. */
let calibrationInfo = '';

async function chooseControlMode(mode: 'stick' | 'buttons' | 'tilt', redraw: () => void): Promise<void> {
  if (mode === G.controlMode) return;
  calibrationInfo = '';
  const result = await setControlMode(mode);
  if (!result.ok) setControlNotice(result.message || t('ctrlTiltFail'));
  redraw();
  if (mode !== 'tilt' || !result.ok) return;
  if (!(await probeTiltSensors(2200))) {
    await setControlMode('buttons');
    setControlNotice(t('ctrlNoSensors'));
  } else if (!(G.started && !G.ended)) stopTilt();
  redraw();
}

function startCalibration(redraw: () => void): void {
  const calibration = calibrateTilt();
  if (!calibration) return;
  calibrationInfo = t('ctrlCalibrating');
  redraw();
  void calibration.then((ok) => {
    calibrationInfo = ok ? t('ctrlCalibrated') : t('ctrlNoReadings');
    redraw();
  });
}

function calibrationText(): string {
  const cal = tilt.calibration;
  if (!cal) return t('ctrlAutoCal');
  const angle = cal.axis === 'beta' ? `β=${cal.beta.toFixed(1)}` : `γ=${cal.gamma.toFixed(1)}`;
  const date = new Date(cal.calibratedAt).toLocaleDateString(localeInfo(getLocale()).intl);
  return t('ctrlCalibration', { angle, date });
}

export function controlsTab({ redraw }: TabActions): Html {
  const mode = G.controlMode;
  const available = !!tilt.available;
  const card = (id: 'stick' | 'buttons' | 'tilt', label: string, detail: string, preview: Html, disabled = false) => ({
    on: mode === id,
    disabled,
    label,
    detail,
    preview,
    onClick: () => void chooseControlMode(id, redraw),
  });
  return [
    choiceGrid(t('ctrlMethod'), [
      card(
        'stick',
        t('ctrlStick'),
        t('ctrlStickDetail'),
        html`<span class="ds-choice-hero">${icon('joystick')}</span>`
      ),
      card(
        'buttons',
        t('ctrlButtons'),
        t('ctrlButtonsDetail'),
        html`<div class="ds-choice-keys" dir="ltr">
          ${['left', 'down', 'up', 'right'].map((side) => html`<span>${icon(`arrow-${side}`)}</span>`)}
        </div>`
      ),
      card(
        'tilt',
        t('ctrlTilt'),
        available ? t('ctrlTiltDetail') : t('ctrlNoSensor'),
        html`<div class="ds-choice-phone" dir="ltr">
          <span class="ds-choice-signal">${icon('lightbulb')}</span>
          <span class="ds-choice-steer">${icon('arrow-left')}${icon('arrow-right')}</span>
          <span class="ds-choice-pedals">${icon('arrow-up')}<br />${icon('arrow-down')}</span>
          <span class="ds-choice-mark"></span>
        </div>`,
        !available
      ),
    ]),
    onOff(t('autoGas'), assist.autoGas, () => {
      setAutoGas(!assist.autoGas);
      redraw();
    }),
    note(t('autoGasNote')),
    slider({
      label: t('ctrlNonlinear'),
      min: STEER_NONLINEAR_MIN,
      max: STEER_NONLINEAR_MAX,
      step: 0.05,
      reset: STEER_NONLINEAR_DEFAULT,
      value: assist.steerNonlinear,
      format: (v) => v.toFixed(2),
      hint: t('ctrlNonlinearHint'),
      onInput: (value) => setSteerNonlinear(value),
    }),
    note(t('ctrlTricksNote')),
    controlNotice ? callout(controlNotice, 'err') : '',
    calibrationInfo ? note(calibrationInfo) : '',
    mode === 'tilt' && available
      ? [
          slider({
            label: t('ctrlSensitivity'),
            min: 50,
            max: 200,
            step: 5,
            reset: 100,
            value: tilt.sensitivity * 100,
            suffix: '%',
            hint: t('ctrlSensitivityHint'),
            onInput: (value) => setTiltSensitivity(value / 100),
          }),
          onOff(t('ctrlInvert'), tilt.invert, () => {
            setTiltInvert(!tilt.invert);
            redraw();
          }),
          button({
            variant: 'primary',
            icon: 'bullseye',
            label: t('ctrlCalibrate'),
            onClick: () => startCalibration(redraw),
          }),
          note(calibrationText()),
          note(t('ctrlHoldPhone')),
        ]
      : '',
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
