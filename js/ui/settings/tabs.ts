/** Вкладки настроек: описание ручек, разметка и действия. Каркас экрана — index.ts. */
import { button, callout, choiceGrid, field, type Html, html, icon, inline, note, slider } from '@bajajgo/design';
import { resetSound, setVolume, soundSettings, toggleSound } from '../../audio/index.js';
import { toggleCameraMode } from '../../camera/follow.js';
import { renderCameraSettings } from '../../camera/settings.js';
import { setControlMode, setTiltInvert, setTiltSensitivity } from '../../controls/mode.js';
import { controlNotice, setControlNotice, tilt } from '../../controls/state.js';
import { calibrateTilt, probeTiltSensors, stopTilt } from '../../controls/tilt.js';
import type { BodycamSettings } from '../../engine/graphics/bodycam.js';
import type { GraphicsSettings } from '../../engine/graphics/quality.js';
import { type AudioBus, DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.js';
import { chooseGraphics, setBodycamValue, setGraphicsValue } from '../../graphics.js';
import { visual } from '../../postfx/visual.js';
import { bodycamSettings } from '../../render/graphicsState.js';
import { G } from '../../state.js';
import { renderGodRaysSettings, renderMotionBlurSettings } from './effects.js';
import { LOCALES, getLocale, localeInfo, t } from '../../i18n/index.js';

export type SettingsTab = 'graphics' | 'lighting' | 'camera' | 'controls' | 'sound' | 'lang';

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

const GRAPHICS_CONTROLS: readonly GfxControl[] = [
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
    key: 'roadReflections',
    label: 'Отражения на дороге',
    disabled: (g) => g.reflectionMode !== 'pmrem',
  },
  {
    kind: 'range',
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
    key: 'envIntensity',
    label: 'Интенсивность окружения',
    min: 0,
    max: 200,
    step: 5,
    reset: 100,
    fallback: 100,
    hint: 'IBL/отражения окружения · 100 — как в пресете',
  },
  { kind: 'toggle', key: 'fog', label: 'Туман', defaultOn: true },
  {
    kind: 'range',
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

const LIGHTING_CONTROLS: readonly GfxControl[] = [
  { kind: 'toggle', key: 'hdrPlus', label: 'HDR+' },
  { kind: 'toggle', key: 'postfx', label: 'Постобработка', defaultOn: true },
  { kind: 'toggle', key: 'reflections', label: 'Отражения дороги' },
  { kind: 'toggle', key: 'fxaa', label: 'FXAA' },
  { kind: 'toggle', key: 'bloom', label: 'Bloom' },
  {
    kind: 'range',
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

const BODYCAM_SLIDERS: readonly {
  key: Exclude<keyof BodycamSettings, 'firstPerson' | 'enabled'>;
  label: string;
  min: number;
  max: number;
  reset: number;
  fallback: number;
  hint: string;
}[] = [
  {
    key: 'fov',
    label: 'FOV бодикам',
    min: 60,
    max: 160,
    reset: 85,
    fallback: 85,
    hint: 'Широкий угол как у экшн-камеры. Двойной тап — 85.',
  },
  {
    key: 'shake',
    label: 'Тряска',
    min: 0,
    max: 100,
    reset: 28,
    fallback: 0,
    hint: 'Лёгкое дрожание камеры. Двойной тап — 28.',
  },
  {
    key: 'grain',
    label: 'Зерно',
    min: 0,
    max: 100,
    reset: 16,
    fallback: 0,
    hint: 'Плёночное зерно. Двойной тап — 16.',
  },
  {
    key: 'vignette',
    label: 'Виньетка бодикам',
    min: 0,
    max: 100,
    reset: 30,
    fallback: 0,
    hint: 'Затемнение краёв. Двойной тап — 30.',
  },
  {
    key: 'distortion',
    label: 'Дисторсия',
    min: 0,
    max: 100,
    reset: 18,
    fallback: 0,
    hint: 'Лёгкая бочкообразная линза. Двойной тап — 18.',
  },
  {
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

/** Что нужно вкладке от экрана: перерисовать его или вернуться на неё с подэкрана. */
export interface TabActions {
  redraw: () => void;
  reopen: () => void;
  /** Сразу в заезд — есть, если настройки открыты из паузы. */
  resume?: () => void;
}

/** Кнопка «Вкл / Выкл». */
const onOff = (label: string, on: boolean, onClick: () => void, disabled = false): Html =>
  inline(label, button({ variant: 'compact', label: on ? 'Вкл' : 'Выкл', pressed: on, disabled, onClick }));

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
    g.preset === 'custom' ? note('Свой набор настроек') : '',
    g.auto ? note(`Авто-качество: ${g.preset === 'custom' ? 'свой набор' : g.preset}. Можно выбрать вручную.`) : '',
    graphicsControls(GRAPHICS_CONTROLS, redraw),
  ];
}

export function lightingTab({ redraw, reopen, resume }: TabActions): Html {
  const openEffect = (label: string, on: boolean, open: (back: () => void, resume?: () => void) => void) =>
    inline(
      label,
      button({
        variant: 'compact',
        label: `${on ? 'Вкл' : 'Выкл'} ›`,
        pressed: on,
        title: 'Настроить',
        onClick: () => open(reopen, resume),
      })
    );
  return [
    graphicsControls(LIGHTING_CONTROLS, redraw),
    openEffect('Motion blur', visual.motionBlur, renderMotionBlurSettings),
    openEffect('Лучи от солнца', visual.godRays, renderGodRaysSettings),
    note('Эффекты применяются мгновенно и сохраняются в браузере. Bloom работает на ярких источниках.'),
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
      'Вид камеры',
      button({ variant: 'compact', label: G.cameraMode === 'cockpit' ? 'Кокпит' : '3-е лицо', onClick: switchCamera })
    ),
    inline(
      'Кокпит: FOV / высота',
      button({ variant: 'compact', icon: 'sliders', label: 'Настроить', onClick: () => renderCameraSettings(reopen) })
    ),
    onOff('Первое лицо (bodycam)', !!bc.firstPerson, flip('firstPerson')),
    onOff('Эффект бодикам', !!bc.enabled, flip('enabled')),
    BODYCAM_SLIDERS.map((s) =>
      slider({ ...s, value: bc[s.key] ?? s.fallback, onInput: (value) => setBodycamValue(s.key, value) })
    ),
    note('Профиль кокпита — свой у каждого мотоцикла'),
    note('Bodycam включается в кокпите/первом лице. На пешем варианте не применяется.'),
  ];
}

/** Ход калибровки: виден, пока не сменили способ управления. */
let calibrationInfo = '';

async function chooseControlMode(mode: 'stick' | 'buttons' | 'tilt', redraw: () => void): Promise<void> {
  if (mode === G.controlMode) return;
  calibrationInfo = '';
  const result = await setControlMode(mode);
  if (!result.ok) setControlNotice(result.message || 'Не удалось включить акселерометр.');
  redraw();
  if (mode !== 'tilt' || !result.ok) return;
  if (!(await probeTiltSensors(2200))) {
    await setControlMode('buttons');
    setControlNotice('Датчики не отвечают. Переключено на кнопки.');
  } else if (!(G.started && !G.ended)) stopTilt();
  redraw();
}

function startCalibration(redraw: () => void): void {
  const calibration = calibrateTilt();
  if (!calibration) return;
  calibrationInfo = 'Идёт калибровка — держите устройство ровно.';
  redraw();
  void calibration.then((ok) => {
    calibrationInfo = ok
      ? 'Калибровка сохранена. Наклон снова считается от текущего положения.'
      : 'Датчики не прислали показания. Попробуйте ещё раз на телефоне.';
    redraw();
  });
}

function calibrationText(): string {
  const cal = tilt.calibration;
  if (!cal) return 'Калибруется сама в начале заезда';
  const angle = cal.axis === 'beta' ? `β=${cal.beta.toFixed(1)}` : `γ=${cal.gamma.toFixed(1)}`;
  return `Калибровка: ${angle}° · ${new Date(cal.calibratedAt).toLocaleDateString('ru-RU')}`;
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
    choiceGrid('Способ управления', [
      card(
        'stick',
        'Джойстик',
        'Стик справа: руль, газ, тормоз',
        html`<span class="ds-choice-hero">${icon('joystick')}</span>`
      ),
      card(
        'buttons',
        'Кнопки',
        'Газ, тормоз и руль кнопками',
        html`<div class="ds-choice-keys">
          ${['left', 'down', 'up', 'right'].map((side) => html`<span>${icon(`arrow-${side}`)}</span>`)}
        </div>`
      ),
      card(
        'tilt',
        'Акселерометр',
        available ? 'Наклон — руль · экран — газ и тормоз' : 'Нет датчика на этом устройстве',
        html`<div class="ds-choice-phone">
          <span class="ds-choice-signal">${icon('lightbulb')}</span>
          <span class="ds-choice-steer">${icon('arrow-left')}${icon('arrow-right')}</span>
          <span class="ds-choice-pedals">${icon('arrow-up')}<br />${icon('arrow-down')}</span>
          <span class="ds-choice-mark"></span>
        </div>`,
        !available
      ),
    ]),
    note(
      'Трюки: быстро нажмите газ дважды и держите — вилли, тормоз дважды — стоппи. Отпускайте и снова нажимайте, чтобы удержать баланс. В полёте отпустите и снова нажмите газ — сальто назад, тормоз — вперёд. Занос ловят рулём в его сторону.'
    ),
    controlNotice ? callout(controlNotice, 'err') : '',
    calibrationInfo ? note(calibrationInfo) : '',
    mode === 'tilt' && available
      ? [
          slider({
            label: 'Чувствительность акселерометра',
            min: 50,
            max: 200,
            step: 5,
            reset: 100,
            value: tilt.sensitivity * 100,
            suffix: '%',
            hint: '50% — плавно · 200% — резко',
            onInput: (value) => setTiltSensitivity(value / 100),
          }),
          onOff('Инверсия наклона', tilt.invert, () => {
            setTiltInvert(!tilt.invert);
            redraw();
          }),
          button({
            variant: 'primary',
            icon: 'bullseye',
            label: 'Калибровать',
            onClick: () => startCalibration(redraw),
          }),
          note(calibrationText()),
          note('Держите телефон перед собой · наклон — руль'),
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
      'Весь звук',
      settings.soundOn,
      act(() => toggleSound())
    ),
    SOUND_SLIDERS.map(([bus, label, hint]) =>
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
      label: 'СБРОС К ЗНАЧЕНИЯМ ПО УМОЛЧАНИЮ',
      onClick: act(() => resetSound()),
    }),
  ];
}

/** Вкладка выбора языка */
export function languageTab(): Html {
  const current = getLocale();
  return [
    note(t('languageTitle')),
    choiceGrid(t('active'), [
      ...LOCALES.map((info) => ({
        on: info.code === current,
        disabled: false,
        label: `${info.flag} ${info.endonym}`,
        onClick: () => {
          setAppLocale(info.code as any);
        },
      })),
    ]),
  ];
}
