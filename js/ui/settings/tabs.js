/** Разметка вкладок экрана настроек. Слушатели живут в index.js. */
import { button, callout, choiceGrid, field, icon, inline, note, slider } from '@bajajgo/design';
import { DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.ts';
import { G } from '../../state.js';
import { clearControlNotices, fxState } from './chrome.js';

export function settingsTabBody(tab, g, v, option) {
  let body = '';
  if (tab === 'graphics') {
    const draw = G.graphics;
    body = `
      ${g.preset === 'custom' ? note('Свой набор настроек') : ''}
      ${draw.auto ? note(`Авто-качество: ${draw.preset === 'custom' ? 'свой набор' : draw.preset}. Можно выбрать вручную.`) : ''}
      ${field('Качество', option('preset', 'auto', 'Авто') + option('preset', 'low', 'Низкое') + option('preset', 'medium', 'Среднее') + option('preset', 'high', 'Высокое') + option('preset', 'ultra', 'Ультра'))}
      ${field('Тени', option('shadows', 'off', 'Нет') + option('shadows', 'low', 'Низ') + option('shadows', 'high', 'Выс') + option('shadows', 'ultra', 'Ультра'))}
      ${field('Размер теней', option('shadowSize', 512, '512') + option('shadowSize', 1024, '1024') + option('shadowSize', 2048, '2048') + option('shadowSize', 4096, '4096'))}
      ${field('Дальность теней', option('shadowDistance', 60, '60 м') + option('shadowDistance', 90, '90 м') + option('shadowDistance', 140, '140 м') + option('shadowDistance', 200, '200 м'))}
      ${field('Отражения', option('reflectionMode', 'off', 'Выкл') + option('reflectionMode', 'static', 'Статич.') + option('reflectionMode', 'pmrem', 'PMREM'))}
      ${field('Дальность прорисовки', option('drawDistance', 300, '300 м') + option('drawDistance', 600, '600 м') + option('drawDistance', 1000, '1000 м') + option('drawDistance', 1500, '1500 м'))}
      ${field('LOD', option('lod', 'true', 'Вкл') + option('lod', 'false', 'Выкл'))}
      ${field('Дистанция LOD', option('lodDistance', 110, '110 м') + option('lodDistance', 145, '145 м') + option('lodDistance', 200, '200 м') + option('lodDistance', 260, '260 м'))}
      ${field('Выхлоп трафика', option('trafficExhaust', true, 'Вкл') + option('trafficExhaust', false, 'Выкл'))}
      ${field('Плотность декора', option('density', 'low', 'Низк.') + option('density', 'medium', 'Средняя') + option('density', 'high', 'Высокая'))}
      ${field('Pixel Ratio', option('pixelRatio', 1, '1') + option('pixelRatio', 1.5, '1.5') + option('pixelRatio', 2, '2'))}
      ${inline('Отражения на дороге', button({
        id: 'fx-toggle-road-reflections',
        variant: 'compact',
        label: fxState(!!g.roadReflections),
        pressed: !!g.roadReflections,
        disabled: g.reflectionMode !== 'pmrem'
      }))}
      ${slider({
        id: 'gfx-reflection-range',
        valueId: 'gfx-reflection-val',
        label: 'Сила отражения',
        min: 0,
        max: 100,
        step: 5,
        value: Math.round(g.reflectionStrength ?? 0),
        hint: '0 — выкл · 60 — мокрый асфальт · 75 — ультра'
      })}
      ${slider({
        id: 'gfx-ripple-range',
        valueId: 'gfx-ripple-val',
        label: 'Рябь на лужах',
        min: 0,
        max: 100,
        step: 5,
        value: Math.round(g.puddleRipple ?? 0),
        hint: '0 — гладко · 50 — высокое · 60 — ультра'
      })}
      ${field('Частота отражения', option('reflectionEvery', 1, 'Каждый кадр') + option('reflectionEvery', 2, 'Каждый 2-й') + option('reflectionEvery', 3, 'Каждый 3-й'))}
      ${note('Planar-отражения доступны только на High/Ultra (режим отражений PMREM).')}
      ${field('Фонари', option('lamps', 0, '0') + option('lamps', 2, '2') + option('lamps', 4, '4') + option('lamps', 6, '6'))}
      ${field('Тонмаппинг', option('toneMapping', 'aces', 'ACES') + option('toneMapping', 'linear', 'Linear') + option('toneMapping', 'off', 'Выкл'))}
      ${slider({
        id: 'gfx-env-range',
        valueId: 'gfx-env-val',
        label: 'Интенсивность окружения',
        min: 0,
        max: 200,
        step: 5,
        value: Math.round(g.envIntensity ?? 100),
        hint: 'IBL/отражения окружения · 100 — как в пресете'
      })}
      ${inline('Туман', button({
        id: 'fx-toggle-fog',
        variant: 'compact',
        label: fxState(g.fog !== false),
        pressed: g.fog !== false
      }))}
      ${slider({
        id: 'gfx-fog-range',
        valueId: 'gfx-fog-val',
        label: 'Плотность тумана',
        min: 50,
        max: 200,
        step: 5,
        value: Math.round(g.fogDensity ?? 100),
        hint: '100 — базовая · больше = гуще'
      })}
      ${slider({
        id: 'gfx-sharp-range',
        valueId: 'gfx-sharp-val',
        label: 'Резкость',
        min: -100,
        max: 100,
        step: 1,
        value: Math.round(g.sharpness || 0),
        hint: '< 0 мягче · > 0 чётче · двойной тап — 0'
      })}
      ${slider({
        id: 'gfx-bright-range',
        valueId: 'gfx-bright-val',
        label: 'Яркость',
        min: -100,
        max: 100,
        step: 1,
        value: Math.round(g.brightness || 0),
        hint: '0 — как сейчас · мягкая регулировка · двойной тап — 0'
      })}
      ${note('HDR+ и тонмаппинг — здесь; planar-отражения дороги — во вкладке «Графика». При просадке FPS игра сама снижает тяжёлые фичи.')}
    `;
  } else if (tab === 'lighting') {
    body = `
      ${inline('HDR+', button({
        id: 'fx-toggle-hdr',
        variant: 'compact',
        label: fxState(!!g.hdrPlus),
        pressed: !!g.hdrPlus
      }))}
      ${inline('Постобработка', button({
        id: 'fx-toggle-postfx',
        variant: 'compact',
        label: fxState(g.postfx !== false),
        pressed: g.postfx !== false
      }))}
      ${inline('Отражения дороги', button({
        id: 'fx-toggle-reflections',
        variant: 'compact',
        label: fxState(g.reflections),
        pressed: !!g.reflections
      }))}
      ${inline('FXAA', button({
        id: 'fx-toggle-fxaa',
        variant: 'compact',
        label: fxState(!!g.fxaa),
        pressed: !!g.fxaa
      }))}
      ${inline('Bloom', button({
        id: 'fx-toggle-bloom',
        variant: 'compact',
        label: fxState(!!g.bloom),
        pressed: !!g.bloom
      }))}
      ${slider({
        id: 'fx-vignette-range',
        valueId: 'fx-vignette-val',
        label: 'Виньетка',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(g.vignette || 0),
        hint: '0 — выкл · сильнее затемняет края · двойной тап — 0'
      })}
      ${slider({
        id: 'fx-colorgrade-range',
        valueId: 'fx-colorgrade-val',
        label: 'Цветокоррекция',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(g.colorGrade || 0),
        hint: 'Тёплый/контрастный оттенок кадра · двойной тап — 0'
      })}
      ${inline('Motion blur', button({ id: 'fx-open-mb', variant: 'compact', label: `${fxState(v.motionBlur)} ›`, pressed: !!v.motionBlur, title: 'Настроить' }))}
      ${inline('Лучи от солнца', button({ id: 'fx-open-gr', variant: 'compact', label: `${fxState(v.godRays)} ›`, pressed: !!v.godRays, title: 'Настроить' }))}
      ${note('Эффекты применяются мгновенно и сохраняются в браузере. Bloom работает на ярких источниках.')}
    `;
  } else if (tab === 'camera') {
    const bc = G.bodycam || {};
    body = `
      ${inline('Вид камеры', button({ id: 'settings-cam', variant: 'compact', label: G.cameraMode === 'cockpit' ? 'Кокпит' : '3-е лицо' }))}
      ${inline('Кокпит: FOV / высота', button({ id: 'settings-cam-fov', variant: 'compact', icon: 'sliders', label: 'Настроить' }))}
      ${inline('Первое лицо (bodycam)', button({
        id: 'bc-first',
        variant: 'compact',
        label: fxState(!!bc.firstPerson),
        pressed: !!bc.firstPerson
      }))}
      ${inline('Эффект бодикам', button({
        id: 'bc-enabled',
        variant: 'compact',
        label: fxState(!!bc.enabled),
        pressed: !!bc.enabled
      }))}
      ${slider({
        id: 'bc-fov-range',
        valueId: 'bc-fov-val',
        label: 'FOV бодикам',
        min: 60,
        max: 160,
        step: 1,
        value: Math.round(bc.fov || 85),
        hint: 'Широкий угол как у экшн-камеры. Двойной тап — 85.'
      })}
      ${slider({
        id: 'bc-shake-range',
        valueId: 'bc-shake-val',
        label: 'Тряска',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(bc.shake || 0),
        hint: 'Лёгкое дрожание камеры. Двойной тап — 28.'
      })}
      ${slider({
        id: 'bc-grain-range',
        valueId: 'bc-grain-val',
        label: 'Зерно',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(bc.grain || 0),
        hint: 'Плёночное зерно. Двойной тап — 16.'
      })}
      ${slider({
        id: 'bc-vignette-range',
        valueId: 'bc-vignette-val',
        label: 'Виньетка бодикам',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(bc.vignette || 0),
        hint: 'Затемнение краёв. Двойной тап — 30.'
      })}
      ${slider({
        id: 'bc-distortion-range',
        valueId: 'bc-distortion-val',
        label: 'Дисторсия',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(bc.distortion || 0),
        hint: 'Лёгкая бочкообразная линза. Двойной тап — 18.'
      })}
      ${slider({
        id: 'bc-color-range',
        valueId: 'bc-color-val',
        label: 'Цвет бодикам',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(bc.color || 0),
        hint: 'Холодный контрастный оттенок. Двойной тап — 35.'
      })}
      ${note('Профиль кокпита — свой у каждого мотоцикла')}
      ${note('Bodycam включается в кокпите/первом лице. На пешем варианте не применяется.')}
    `;
  } else if (tab === 'controls') {
    const mode = G.controlMode === 'tilt' ? 'tilt' : (G.controlMode === 'stick' ? 'stick' : 'buttons');
    const tiltAvailable = !!G.tiltAvailable;
    const { noticeText, infoText } = clearControlNotices();
    const calibration = G.tiltCalibration || { beta: 0, gamma: 0, calibratedAt: 0, axis: '', angle: 0 };
    const calibrationAxis = calibration.axis === 'beta' ? 'β' : 'γ';
    const calibrationText = calibration.calibratedAt > 0
      ? `Калибровка: ${calibrationAxis}=${Number(calibration.axis === 'beta' ? calibration.beta : calibration.gamma).toFixed(1)}° · ${new Date(calibration.calibratedAt).toLocaleDateString('ru-RU')}`
      : 'Калибруется сама в начале заезда';

    const keyPreview = (names) => `<div class="ds-choice-keys">${names.map((name) => `<span>${icon(name)}</span>`).join('')}</div>`;
    body = `
      ${choiceGrid('Способ управления', [
        {
          on: mode === 'stick',
          data: { 'ctrl-mode': 'stick' },
          preview: `<span class="ds-choice-hero">${icon('joystick')}</span>`,
          label: 'Джойстик',
          detail: 'Стик справа: руль, газ, тормоз'
        },
        {
          on: mode === 'buttons',
          data: { 'ctrl-mode': 'buttons' },
          preview: keyPreview(['arrow-left', 'arrow-down', 'arrow-up', 'arrow-right']),
          label: 'Кнопки',
          detail: 'Газ, тормоз и руль кнопками'
        },
        {
          on: mode === 'tilt',
          disabled: !tiltAvailable,
          data: { 'ctrl-mode': 'tilt' },
          preview: `<div class="ds-choice-phone"><span class="ds-choice-signal">${icon('lightbulb')}</span><span class="ds-choice-steer">${icon('arrow-left')}${icon('arrow-right')}</span><span class="ds-choice-pedals">${icon('arrow-up')}<br>${icon('arrow-down')}</span><span class="ds-choice-mark"></span></div>`,
          label: 'Акселерометр',
          detail: tiltAvailable ? 'Наклон — руль · экран — газ и тормоз' : 'Нет датчика на этом устройстве'
        }
      ])}
      ${noticeText ? callout(noticeText, 'err') : ''}
      ${infoText ? note(infoText) : ''}
      ${mode === 'tilt' && tiltAvailable ? `
        ${slider({
          id: 'tilt-sens-range',
          valueId: 'tilt-sens-val',
          label: 'Чувствительность акселерометра',
          min: 50,
          max: 200,
          step: 5,
          value: Math.round(G.tiltSensitivity * 100),
          suffix: '%',
          hint: '50% — плавно · 200% — резко'
        })}
        ${inline('Инверсия наклона', button({ id: 'tilt-invert', variant: 'compact', label: G.tiltInvert ? 'Вкл' : 'Выкл', pressed: G.tiltInvert }))}
        ${button({ id: 'tilt-calibrate', variant: 'primary', icon: 'bullseye', label: 'Калибровать' })}
        ${note(calibrationText)}
        ${note('Держите телефон перед собой · наклон — руль')}
      ` : ''}
    `;
  } else if (tab === 'sound') {
    const audioSettings = G.audio ? G.audio.settings : { ...DEFAULT_AUDIO_SETTINGS };
    const volumeSlider = (bus, label, hint, accent) => `
      <div class="ds-slider audio-slider audio-slider--${accent}">
        <div class="ds-slider-head">
          <span>${label}</span>
          <b><span id="vol-${bus}-val">${audioSettings[bus]}</span>%</b>
        </div>
        <input id="vol-${bus}" class="audio-range" type="range" min="0" max="100" step="1" value="${audioSettings[bus]}">
        <p class="ds-slider-hint">${hint}</p>
      </div>
    `;
    body = `
      ${inline('Весь звук', button({
        id: 'sound-mute',
        variant: 'compact',
        label: audioSettings.soundOn ? 'Включён' : 'Выключен',
        pressed: audioSettings.soundOn
      }))}
      ${volumeSlider('engine', 'Громкость мотора мотоцикла', 'Двигатель выбранного байка.', 'engine')}
      ${volumeSlider('ambient', 'Громкость окружения (город + ветер)', 'Город днём и ночью, ветер на скорости.', 'ambient')}
      ${volumeSlider('sfx', 'Громкость эффектов (SFX)', 'Прыжки, аварии, заказы, покупки.', 'sfx')}
      ${volumeSlider('weather', 'Громкость погоды (дождь, гром)', 'Дождь звучит только в активном заезде.', 'weather')}
      ${volumeSlider('ui', 'Громкость интерфейса (клики)', 'Кнопки меню, магазина и паузы.', 'ui')}
      ${volumeSlider('master', 'Общая громкость', 'Обнуляет весь звук, не сбрасывая ползунки.', 'master')}
      ${button({ id: 'sound-reset', variant: 'compact', icon: 'arrow-counterclockwise', label: 'СБРОС К ЗНАЧЕНИЯМ ПО УМОЛЧАНИЮ' })}
    `;
  } else if (tab === 'debug') {
    body = `
      ${inline('Редактор локаций', button({ id: 'debug-open-loc-editor', variant: 'primary', icon: 'sliders', label: 'Открыть редактор' }))}
      ${note('Удобная работа с декорациями: выделение рамкой, перемещение, дублирование, удаление и изменение размера мышью или числами. Вкладка «Объекты карты» показывает готовые объекты плитками с миниатюрами — откройте нужную и правьте смещение, масштаб, поворот или скрывайте то, что мешает игре. Меню и HUD на время редактора скрываются и возвращаются при выходе.')}
      ${note('Изменения сохраняются в localStorage. Чтобы перенести их в сборку, экспортируйте JSON кнопкой в редакторе.')}
      ${import.meta.env?.DEV ? `
      ${inline('Развязка', button({ id: 'debug-open-interchange', variant: 'primary', icon: 'signpost-split', label: 'Открыть превью' }))}
      ${note('Отдельная страница dev/interchange.html: геометрия развязки сверху, клин, съезд и мост. Только при npm run dev.')}` : ''}
    `;
  }
  return body;
}
