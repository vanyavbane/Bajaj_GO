/** Разметка вкладок экрана настроек. Слушатели живут в index.js. */
import { button, callout, choiceGrid, field, icon, inline, note, slider } from '@bajajgo/design';
import { DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.ts';
import { G } from '../../state.js';
import { clearControlNotices, fxState } from './chrome.js';

export function settingsTabBody(tab, g, v, option) {
  let body = '';
  if (tab === 'graphics') {
    body = `
      ${g.preset === 'custom' ? note('Свой набор. Экспозиция 1.18 включается только режимом «Чётко».') : ''}
      ${field('Режим', option('preset', 'fast', 'Быстро') + option('preset', 'balanced', 'Ровно') + option('preset', 'sharp', 'Чётко'))}
      ${field('Тени', option('shadows', 'off', 'Нет') + option('shadows', 'low', 'Рядом') + option('shadows', 'high', 'Чётче'))}
      ${field('Масштаб кадра', option('scale', 0.75, '0.75') + option('scale', 1, '1') + option('scale', 1.25, '1.25'))}
      ${field('Фонари', option('lamps', 0, '0') + option('lamps', 2, '2') + option('lamps', 4, '4') + option('lamps', 6, '6'))}
      ${slider({
        id: 'gfx-sharp-range',
        valueId: 'gfx-sharp-val',
        label: 'Резкость',
        min: -100,
        max: 100,
        step: 1,
        value: Math.round(g.sharpness || 0),
        hint: '0 — как сейчас · < 0 мягче · > 0 чётче. Двойной тап по значению — сброс в 0.'
      })}
      ${slider({
        id: 'gfx-bright-range',
        valueId: 'gfx-bright-val',
        label: 'Яркость',
        min: -100,
        max: 100,
        step: 1,
        value: Math.round(g.brightness || 0),
        hint: '0 — как сейчас · мягкая регулировка без пересветов. Двойной тап по значению — сброс в 0.'
      })}
      ${note('Отражения и HDR+ — во вкладке «Освещение».')}
    `;
  } else if (tab === 'lighting') {
    body = `
      ${inline('HDR+', button({
        id: 'fx-toggle-hdr',
        variant: 'compact',
        label: fxState(!!g.hdrPlus),
        pressed: !!g.hdrPlus
      }))}
      ${inline('Отражения', button({
        id: 'fx-toggle-reflections',
        variant: 'compact',
        label: fxState(g.reflections),
        pressed: !!g.reflections
      }))}
      ${inline('Motion Blur', button({ id: 'fx-open-mb', variant: 'compact', label: fxState(v.motionBlur) }))}
      ${inline('Лучи от солнца', button({ id: 'fx-open-gr', variant: 'compact', label: fxState(v.godRays) }))}
      ${note('Эффекты применяются мгновенно и сохраняются в браузере.')}
    `;
  } else if (tab === 'camera') {
    body = `
      ${inline('Вид камеры', button({ id: 'settings-cam', variant: 'compact', label: G.cameraMode === 'cockpit' ? 'Кокпит' : '3-е лицо' }))}
      ${inline('Кокпит: FOV / высота', button({ id: 'settings-cam-fov', variant: 'compact', icon: 'sliders', label: 'Настроить' }))}
      ${note('Вид от третьего лица фиксированный. Профиль камеры хранится отдельно для каждого мотоцикла.')}
    `;
  } else if (tab === 'controls') {
    const mode = G.controlMode === 'tilt' ? 'tilt' : (G.controlMode === 'stick' ? 'stick' : 'buttons');
    const tiltAvailable = !!G.tiltAvailable;
    const { noticeText, infoText } = clearControlNotices();
    const calibration = G.tiltCalibration || { beta: 0, gamma: 0, calibratedAt: 0, axis: '', angle: 0 };
    const calibrationAxis = calibration.axis === 'beta' ? 'β' : 'γ';
    const calibrationText = calibration.calibratedAt > 0
      ? `Калибровка: ${calibrationAxis}=${Number(calibration.axis === 'beta' ? calibration.beta : calibration.gamma).toFixed(1)}° · ${new Date(calibration.calibratedAt).toLocaleDateString('ru-RU')}`
      : 'Калибровка ещё не выполнена — она пройдёт автоматически в первые секунды заезда.';

    const keyPreview = (names) => `<div class="ds-choice-keys">${names.map((name) => `<span>${icon(name)}</span>`).join('')}</div>`;
    body = `
      ${choiceGrid('Способ управления', [
        {
          on: mode === 'stick',
          data: { 'ctrl-mode': 'stick' },
          preview: `<span class="ds-choice-hero">${icon('joystick')}</span>`,
          label: 'Джойстик',
          detail: 'Стик справа вместо кнопок: влево и вправо — руль, вверх — газ, вниз — тормоз. Клавиатура работает вместе с ним.'
        },
        {
          on: mode === 'buttons',
          data: { 'ctrl-mode': 'buttons' },
          preview: keyPreview(['arrow-left', 'arrow-down', 'arrow-up', 'arrow-right']),
          label: 'Кнопки',
          detail: 'Экранные кнопки газа, тормоза и поворота. Работает на любом устройстве.'
        },
        {
          on: mode === 'tilt',
          disabled: !tiltAvailable,
          data: { 'ctrl-mode': 'tilt' },
          preview: `<div class="ds-choice-phone"><span class="ds-choice-signal">${icon('lightbulb')}</span><span class="ds-choice-steer">${icon('arrow-left')}${icon('arrow-right')}</span><span class="ds-choice-pedals">${icon('arrow-up')}<br>${icon('arrow-down')}</span><span class="ds-choice-mark"></span></div>`,
          label: 'Акселерометр',
          detail: 'Наклон устройства — руление. Правая часть экрана — газ, левая — тормоз. Кнопка «Сигнал» справа. Для мобильных.'
        }
      ])}
      ${noticeText ? callout(noticeText, 'err') : ''}
      ${infoText ? note(infoText) : ''}
      ${!tiltAvailable ? callout('Акселерометр недоступен на этом устройстве. Используйте кнопки.', 'err') : ''}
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
          hint: '50% — плавное руление (нужен большой наклон) · 200% — резкое (маленький наклон)'
        })}
        ${inline('Инверсия наклона', button({ id: 'tilt-invert', variant: 'compact', label: G.tiltInvert ? 'Вкл' : 'Выкл', pressed: G.tiltInvert }))}
        ${button({ id: 'tilt-calibrate', variant: 'primary', icon: 'bullseye', label: 'КАЛИБРОВАТЬ (ДЕРЖИТЕ РОВНО)' })}
        ${note(calibrationText)}
        ${note('Держите устройство перед собой, как при съёмке. Наклон влево/вправо — руление. Ось выбирается автоматически: в портрете — γ, в ландшафте — β; при повороте телефона калибровка обновляется сама.')}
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
      ${note('Значения сохраняются в браузере и применяются сразу. Если папка sounds/ пуста, игра работает тихо и продолжается без ошибок.')}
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
