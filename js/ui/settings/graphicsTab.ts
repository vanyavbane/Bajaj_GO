/** Вкладки «Графика» и «Освещение» экрана настроек. */
import { button, field, type Html, inline, more, note, slider } from '@bajajgo/design';
import { meters } from '../../engine/economy/money.js';
import type { GraphicsSettings } from '../../engine/graphics/quality.js';
import { chooseGraphics, setGraphicsValue } from '../../graphics.js';
import { t } from '../../i18n/index.js';
import { visual } from '../../postfx/visual.js';
import { presetName } from '../../render/graphicsLabel.js';
import { G } from '../../state.js';
import { renderGodRaysSettings, renderMotionBlurSettings } from './effects.js';
import { onOff, type TabActions } from './shared.js';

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
    kind: 'range',
    key: 'lamps',
    label: t('gLamps'),
    min: 0,
    max: 25,
    step: 1,
    reset: 6,
    fallback: 6,
    hint: t('gLamps'),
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
  { kind: 'note', text: t('hdrPlusPostfxNote') },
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
