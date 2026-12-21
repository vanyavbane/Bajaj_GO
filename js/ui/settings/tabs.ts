/** Декларативная схема и разметка вкладок настроек. Слушатели — в index.ts. */
import { button, callout, choiceGrid, field, icon, inline, note, slider } from '@bajajgo/design';
import { BODYCAM_DEFAULTS, type BodycamSettings } from '../../engine/graphics/bodycam.js';
import type { GraphicsSettings } from '../../engine/graphics/quality.js';
import { type AudioBus, DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.js';
import type { VisualSettings } from '../../game-state.d.ts';
import { G } from '../../state.js';
import { type SettingsTab, clearControlNotices, fxState } from './chrome.js';
import { tilt } from '../../controls/state.js';

export type OptionRenderer = (key: keyof GraphicsSettings, value: string | number | boolean, label: string) => string;

export type GfxControl =
  | { kind: 'choice'; key: keyof GraphicsSettings; label: string; options: [string | number | boolean, string][] }
  | {
      kind: 'toggle';
      id: string;
      key: keyof GraphicsSettings;
      label: string;
      defaultOn?: boolean;
      disabled?: (g: GraphicsSettings) => boolean;
    }
  | {
      kind: 'range';
      id: string;
      valId: string;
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

export const GRAPHICS_CONTROLS: readonly GfxControl[] = [
  {
    kind: 'choice',
    key: 'preset',
    label: 'Качество',
    options: [
      ['auto', 'Авто'],
      ['low', 'Низкое'],
      ['medium', 'Среднее'],
      ['high', 'Высокое'],
      ['ultra', 'Ультра'],
    ],
  },
  {
    kind: 'choice',
    key: 'shadows',
    label: 'Тени',
    options: [
      ['off', 'Нет'],
      ['low', 'Низ'],
      ['high', 'Выс'],
      ['ultra', 'Ультра'],
    ],
  },
  {
    kind: 'choice',
    key: 'shadowSize',
    label: 'Размер теней',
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
    label: 'Дальность теней',
    options: [
      [60, '60 м'],
      [90, '90 м'],
      [140, '140 м'],
      [200, '200 м'],
    ],
  },
  {
    kind: 'choice',
    key: 'reflectionMode',
    label: 'Отражения',
    options: [
      ['off', 'Выкл'],
      ['static', 'Статич.'],
      ['pmrem', 'PMREM'],
    ],
  },
  {
    kind: 'choice',
    key: 'drawDistance',
    label: 'Дальность прорисовки',
    options: [
      [300, '300 м'],
      [600, '600 м'],
      [1000, '1000 м'],
      [1500, '1500 м'],
    ],
  },
  {
    kind: 'choice',
    key: 'lod',
    label: 'LOD',
    options: [
      [true, 'Вкл'],
      [false, 'Выкл'],
    ],
  },
  {
    kind: 'choice',
    key: 'lodDistance',
    label: 'Дистанция LOD',
    options: [
      [110, '110 м'],
      [145, '145 м'],
      [200, '200 м'],
      [260, '260 м'],
    ],
  },
  {
    kind: 'choice',
    key: 'trafficExhaust',
    label: 'Выхлоп трафика',
    options: [
      [true, 'Вкл'],
      [false, 'Выкл'],
    ],
  },
  {
    kind: 'choice',
    key: 'density',
    label: 'Плотность декора',
    options: [
      ['low', 'Низк.'],
      ['medium', 'Средняя'],
      ['high', 'Высокая'],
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
    id: 'fx-toggle-road-reflections',
    key: 'roadReflections',
    label: 'Отражения на дороге',
    disabled: (g) => g.reflectionMode !== 'pmrem',
  },
  {
    kind: 'range',
    id: 'gfx-reflection-range',
    valId: 'gfx-reflection-val',
    key: 'reflectionStrength',
    label: 'Сила отражения',
    min: 0,
    max: 100,
    step: 5,
    reset: 60,
    fallback: 0,
    hint: '0 — выкл · 60 — мокрый асфальт · 75 — ультра',
  },
  {
    kind: 'range',
    id: 'gfx-ripple-range',
    valId: 'gfx-ripple-val',
    key: 'puddleRipple',
    label: 'Рябь на лужах',
    min: 0,
    max: 100,
    step: 5,
    reset: 50,
    fallback: 0,
    hint: '0 — гладко · 50 — высокое · 60 — ультра',
  },
  {
    kind: 'choice',
    key: 'reflectionEvery',
    label: 'Частота отражения',
    options: [
      [1, 'Каждый кадр'],
      [2, 'Каждый 2-й'],
      [3, 'Каждый 3-й'],
    ],
  },
  { kind: 'note', text: 'Planar-отражения доступны только на High/Ultra (режим отражений PMREM).' },
  {
    kind: 'choice',
    key: 'lamps',
    label: 'Фонари',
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
    label: 'Тонмаппинг',
    options: [
      ['aces', 'ACES'],
      ['linear', 'Linear'],
      ['off', 'Выкл'],
    ],
  },
  {
    kind: 'range',
    id: 'gfx-env-range',
    valId: 'gfx-env-val',
    key: 'envIntensity',
    label: 'Интенсивность окружения',
    min: 0,
    max: 200,
    step: 5,
    reset: 100,
    fallback: 100,
    hint: 'IBL/отражения окружения · 100 — как в пресете',
  },
  { kind: 'toggle', id: 'fx-toggle-fog', key: 'fog', label: 'Туман', defaultOn: true },
  {
    kind: 'range',
    id: 'gfx-fog-range',
    valId: 'gfx-fog-val',
    key: 'fogDensity',
    label: 'Плотность тумана',
    min: 50,
    max: 200,
    step: 5,
    reset: 100,
    fallback: 100,
    hint: '100 — базовая · больше = гуще',
  },
  {
    kind: 'range',
    id: 'gfx-sharp-range',
    valId: 'gfx-sharp-val',
    key: 'sharpness',
    label: 'Резкость',
    min: -100,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: '< 0 мягче · > 0 чётче · двойной тап — 0',
  },
  {
    kind: 'range',
    id: 'gfx-bright-range',
    valId: 'gfx-bright-val',
    key: 'brightness',
    label: 'Яркость',
    min: -100,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: '0 — как сейчас · мягкая регулировка · двойной тап — 0',
  },
  {
    kind: 'note',
    text: 'HDR+, постобработка и эффекты — во вкладке «Освещение». При просадке FPS игра сама снижает тяжёлые фичи.',
  },
];

export const LIGHTING_CONTROLS: readonly GfxControl[] = [
  { kind: 'toggle', id: 'fx-toggle-hdr', key: 'hdrPlus', label: 'HDR+' },
  { kind: 'toggle', id: 'fx-toggle-postfx', key: 'postfx', label: 'Постобработка', defaultOn: true },
  { kind: 'toggle', id: 'fx-toggle-reflections', key: 'reflections', label: 'Отражения дороги' },
  { kind: 'toggle', id: 'fx-toggle-fxaa', key: 'fxaa', label: 'FXAA' },
  { kind: 'toggle', id: 'fx-toggle-bloom', key: 'bloom', label: 'Bloom' },
  {
    kind: 'range',
    id: 'fx-vignette-range',
    valId: 'fx-vignette-val',
    key: 'vignette',
    label: 'Виньетка',
    min: 0,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: '0 — выкл · сильнее затемняет края · двойной тап — 0',
  },
  {
    kind: 'range',
    id: 'fx-colorgrade-range',
    valId: 'fx-colorgrade-val',
    key: 'colorGrade',
    label: 'Цветокоррекция',
    min: 0,
    max: 100,
    step: 1,
    reset: 0,
    fallback: 0,
    hint: 'Тёплый/контрастный оттенок кадра · двойной тап — 0',
  },
];

export const BODYCAM_SLIDERS: readonly {
  id: string;
  valId: string;
  key: Exclude<keyof BodycamSettings, 'firstPerson' | 'enabled'>;
  label: string;
  min: number;
  max: number;
  reset: number;
  fallback: number;
  hint: string;
}[] = [
  {
    id: 'bc-fov-range',
    valId: 'bc-fov-val',
    key: 'fov',
    label: 'FOV бодикам',
    min: 60,
    max: 160,
    reset: 85,
    fallback: 85,
    hint: 'Широкий угол как у экшн-камеры. Двойной тап — 85.',
  },
  {
    id: 'bc-shake-range',
    valId: 'bc-shake-val',
    key: 'shake',
    label: 'Тряска',
    min: 0,
    max: 100,
    reset: 28,
    fallback: 0,
    hint: 'Лёгкое дрожание камеры. Двойной тап — 28.',
  },
  {
    id: 'bc-grain-range',
    valId: 'bc-grain-val',
    key: 'grain',
    label: 'Зерно',
    min: 0,
    max: 100,
    reset: 16,
    fallback: 0,
    hint: 'Плёночное зерно. Двойной тап — 16.',
  },
  {
    id: 'bc-vignette-range',
    valId: 'bc-vignette-val',
    key: 'vignette',
    label: 'Виньетка бодикам',
    min: 0,
    max: 100,
    reset: 30,
    fallback: 0,
    hint: 'Затемнение краёв. Двойной тап — 30.',
  },
  {
    id: 'bc-distortion-range',
    valId: 'bc-distortion-val',
    key: 'distortion',
    label: 'Дисторсия',
    min: 0,
    max: 100,
    reset: 18,
    fallback: 0,
    hint: 'Лёгкая бочкообразная линза. Двойной тап — 18.',
  },
  {
    id: 'bc-color-range',
    valId: 'bc-color-val',
    key: 'color',
    label: 'Цвет бодикам',
    min: 0,
    max: 100,
    reset: 35,
    fallback: 0,
    hint: 'Холодный контрастный оттенок. Двойной тап — 35.',
  },
];

const SOUND_SLIDERS: readonly [AudioBus, string, string][] = [
  ['engine', 'Громкость мотора мотоцикла', 'Двигатель выбранного байка.'],
  ['ambient', 'Громкость окружения (город + ветер)', 'Город днём и ночью, ветер на скорости.'],
  ['sfx', 'Громкость эффектов (SFX)', 'Прыжки, аварии, заказы, покупки.'],
  ['weather', 'Громкость погоды (дождь, гром)', 'Дождь звучит только в активном заезде.'],
  ['ui', 'Громкость интерфейса (клики)', 'Кнопки меню, магазина и паузы.'],
  ['master', 'Общая громкость', 'Обнуляет весь звук, не сбрасывая ползунки.'],
];

function renderControls(list: readonly GfxControl[], g: GraphicsSettings, option: OptionRenderer): string {
  return list
    .map((item) => {
      if (item.kind === 'choice') {
        return field(item.label, item.options.map(([val, lbl]) => option(item.key, val, lbl)).join(''));
      }
      if (item.kind === 'toggle') {
        const on = item.defaultOn ? g[item.key] !== false : !!g[item.key];
        return inline(
          item.label,
          button({
            id: item.id,
            variant: 'compact',
            label: fxState(on),
            pressed: on,
            disabled: item.disabled?.(g),
          })
        );
      }
      if (item.kind === 'range') {
        const raw = g[item.key];
        const val = typeof raw === 'number' ? raw : item.fallback;
        return slider({
          id: item.id,
          valueId: item.valId,
          label: item.label,
          min: item.min,
          max: item.max,
          step: item.step,
          value: Math.round(val),
          hint: item.hint,
        });
      }
      return note(item.text);
    })
    .join('');
}

function cameraTabBody(): string {
  const bc = G.bodycam || BODYCAM_DEFAULTS;
  return [
    inline(
      'Вид камеры',
      button({ id: 'settings-cam', variant: 'compact', label: G.cameraMode === 'cockpit' ? 'Кокпит' : '3-е лицо' })
    ),
    inline(
      'Кокпит: FOV / высота',
      button({ id: 'settings-cam-fov', variant: 'compact', icon: 'sliders', label: 'Настроить' })
    ),
    inline(
      'Первое лицо (bodycam)',
      button({ id: 'bc-first', variant: 'compact', label: fxState(!!bc.firstPerson), pressed: !!bc.firstPerson })
    ),
    inline(
      'Эффект бодикам',
      button({ id: 'bc-enabled', variant: 'compact', label: fxState(!!bc.enabled), pressed: !!bc.enabled })
    ),
    ...BODYCAM_SLIDERS.map((s) =>
      slider({
        id: s.id,
        valueId: s.valId,
        label: s.label,
        min: s.min,
        max: s.max,
        step: 1,
        value: Math.round(bc[s.key] || s.fallback),
        hint: s.hint,
      })
    ),
    note('Профиль кокпита — свой у каждого мотоцикла'),
    note('Bodycam включается в кокпите/первом лице. На пешем варианте не применяется.'),
  ].join('');
}

function controlsTabBody(): string {
  const mode = G.controlMode === 'tilt' ? 'tilt' : G.controlMode === 'stick' ? 'stick' : 'buttons';
  const tiltAvailable = !!tilt.available;
  const { noticeText, infoText } = clearControlNotices();
  const cal = tilt.calibration || { beta: 0, gamma: 0, calibratedAt: 0, axis: '', angle: 0 };
  const calText =
    cal.calibratedAt > 0
      ? `Калибровка: ${cal.axis === 'beta' ? 'β' : 'γ'}=${Number(cal.axis === 'beta' ? cal.beta : cal.gamma).toFixed(1)}° · ${new Date(cal.calibratedAt).toLocaleDateString('ru-RU')}`
      : 'Калибруется сама в начале заезда';
  const keys = ['arrow-left', 'arrow-down', 'arrow-up', 'arrow-right'].map((n) => `<span>${icon(n)}</span>`).join('');

  return (
    choiceGrid('Способ управления', [
      {
        on: mode === 'stick',
        data: { 'ctrl-mode': 'stick' },
        preview: `<span class="ds-choice-hero">${icon('joystick')}</span>`,
        label: 'Джойстик',
        detail: 'Стик справа: руль, газ, тормоз',
      },
      {
        on: mode === 'buttons',
        data: { 'ctrl-mode': 'buttons' },
        preview: `<div class="ds-choice-keys">${keys}</div>`,
        label: 'Кнопки',
        detail: 'Газ, тормоз и руль кнопками',
      },
      {
        on: mode === 'tilt',
        disabled: !tiltAvailable,
        data: { 'ctrl-mode': 'tilt' },
        preview: `<div class="ds-choice-phone"><span class="ds-choice-signal">${icon('lightbulb')}</span><span class="ds-choice-steer">${icon('arrow-left')}${icon('arrow-right')}</span><span class="ds-choice-pedals">${icon('arrow-up')}<br>${icon('arrow-down')}</span><span class="ds-choice-mark"></span></div>`,
        label: 'Акселерометр',
        detail: tiltAvailable ? 'Наклон — руль · экран — газ и тормоз' : 'Нет датчика на этом устройстве',
      },
    ]) +
    (noticeText ? callout(noticeText, 'err') : '') +
    (infoText ? note(infoText) : '') +
    (mode === 'tilt' && tiltAvailable
      ? slider({
          id: 'tilt-sens-range',
          valueId: 'tilt-sens-val',
          label: 'Чувствительность акселерометра',
          min: 50,
          max: 200,
          step: 5,
          value: Math.round(tilt.sensitivity * 100),
          suffix: '%',
          hint: '50% — плавно · 200% — резко',
        }) +
        inline(
          'Инверсия наклона',
          button({ id: 'tilt-invert', variant: 'compact', label: tilt.invert ? 'Вкл' : 'Выкл', pressed: tilt.invert })
        ) +
        button({ id: 'tilt-calibrate', variant: 'primary', icon: 'bullseye', label: 'Калибровать' }) +
        note(calText) +
        note('Держите телефон перед собой · наклон — руль')
      : '')
  );
}

function soundTabBody(): string {
  const audio = G.audio ? G.audio.settings : { ...DEFAULT_AUDIO_SETTINGS };
  return (
    inline(
      'Весь звук',
      button({
        id: 'sound-mute',
        variant: 'compact',
        label: audio.soundOn ? 'Включён' : 'Выключен',
        pressed: audio.soundOn,
      })
    ) +
    SOUND_SLIDERS.map(
      ([bus, label, hint]) => `
      <div class="ds-slider audio-slider audio-slider--${bus}">
        <div class="ds-slider-head"><span>${label}</span><b><span id="vol-${bus}-val">${audio[bus]}</span>%</b></div>
        <input id="vol-${bus}" class="audio-range" type="range" min="0" max="100" step="1" value="${audio[bus]}">
        <p class="ds-slider-hint">${hint}</p>
      </div>`
    ).join('') +
    button({
      id: 'sound-reset',
      variant: 'compact',
      icon: 'arrow-counterclockwise',
      label: 'СБРОС К ЗНАЧЕНИЯМ ПО УМОЛЧАНИЮ',
    })
  );
}

export function settingsTabBody(
  tab: SettingsTab,
  g: GraphicsSettings,
  v: VisualSettings,
  option: OptionRenderer
): string {
  if (tab === 'graphics') {
    return (
      (g.preset === 'custom' ? note('Свой набор настроек') : '') +
      (g.auto
        ? note(`Авто-качество: ${g.preset === 'custom' ? 'свой набор' : g.preset}. Можно выбрать вручную.`)
        : '') +
      renderControls(GRAPHICS_CONTROLS, g, option)
    );
  }
  if (tab === 'lighting') {
    return (
      renderControls(LIGHTING_CONTROLS, g, option) +
      inline(
        'Motion blur',
        button({
          id: 'fx-open-mb',
          variant: 'compact',
          label: `${fxState(v.motionBlur)} ›`,
          pressed: !!v.motionBlur,
          title: 'Настроить',
        })
      ) +
      inline(
        'Лучи от солнца',
        button({
          id: 'fx-open-gr',
          variant: 'compact',
          label: `${fxState(v.godRays)} ›`,
          pressed: !!v.godRays,
          title: 'Настроить',
        })
      ) +
      note('Эффекты применяются мгновенно и сохраняются в браузере. Bloom работает на ярких источниках.')
    );
  }
  if (tab === 'camera') return cameraTabBody();
  if (tab === 'controls') return controlsTabBody();
  return soundTabBody();
}
