/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками (графика, свет, камера, управление, звук,
 * отладка) и подэкраны размытия и god rays. «Назад» возвращает туда,
 * откуда открыли: в главное меню или в паузу.
 * ========================================================================= */
import { button, callout, check, choiceGrid, field, heading, icon, inline, note, panel, slider, tabs } from '@bajajgo/design';
import { DEFAULT_AUDIO_SETTINGS } from '../engine/audio.ts';
import { G } from '../state.js';

const $ = G.$;

let settingsReturn = null;
let controlsNotice = '';
let controlsInfo = '';

function saveVisual() {
  if (G.saveVisualSettings) G.saveVisualSettings();
}

function fxState(on) {
  return on ? 'Вкл' : 'Выкл';
}

function fxOpenModal(render) {
  G.currentScreen = 'settings';
  render();
}

function continueFromSettings() {
  if (!G.paused) return;
  G.currentScreen = (G.started && !G.ended) ? 'playing' : 'main';
  if (G.resumeGame) G.resumeGame();
  else {
    G.paused = false;
    const overlay = $('overlay');
    overlay.style.display = 'none';
    overlay.innerHTML = '';
  }
}

/** Кнопка «Назад» любого экрана настроек: туда, откуда их открыли. */
export function leaveSettings() {
  const fn = settingsReturn;
  if (!fn) return;
  settingsReturn = null;
  fn();
}

export function renderSettings(tab = 'graphics', from = 'menu') {
  const overlay = $('overlay');
  const tabGroup = overlay.querySelector('sl-tab-group.ds-tabs');
  const stay = G.currentScreen === 'settings'
    && overlay.classList.contains('mode-shop')
    && !!tabGroup
    && !!overlay.querySelector('#settings-back');

  G.currentScreen = 'settings';
  settingsReturn = () => {
    if (from === 'pause') G.renderPauseMenu();
    else G.renderMainMenu();
  };

  if (!stay) {
    overlay.style.display = 'flex';
    overlay.className = 'mode-shop';
  }

  const g = G.graphics;
  const v = G.visual;
  const option = (key, value, label) => button({
    variant: 'choice',
    label,
    pressed: g[key] === value,
    data: { gfx: key, value }
  });

  /** @type {[string, string][]} */
  const tabItems = [
    ['graphics', 'Графика'],
    ['lighting', 'Освещение'],
    ['camera', 'Вид камеры'],
    ['controls', 'Управление'],
    ['sound', 'Звук'],
    ['debug', 'Отладка']
  ];

  function settingsTabBody(tab) {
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
    const noticeText = controlsNotice || G.controlModeNotice || '';
    const infoText = controlsInfo;
    controlsNotice = '';
    controlsInfo = '';
    G.controlModeNotice = '';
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

  const settingsMarkup = () => panel(`
      ${heading('НАСТРОЙКИ', 'ГРАФИКА · ОСВЕЩЕНИЕ · КАМЕРА · УПРАВЛЕНИЕ · ЗВУК · ОТЛАДКА')}
      ${tabs(tabItems, tab, {
        graphics: settingsTabBody('graphics'),
        lighting: settingsTabBody('lighting'),
        camera: settingsTabBody('camera'),
        controls: settingsTabBody('controls'),
        sound: settingsTabBody('sound'),
        debug: settingsTabBody('debug')
      })}
      ${button({ id: 'settings-back', icon: 'arrow-left', label: 'НАЗАД' })}
  `, { size: 'narrow' });

  let root = overlay;
  if (!stay) {
    overlay.innerHTML = settingsMarkup();
    $('settings-back').addEventListener('click', () => G.leaveSettings());
  } else {
    const card = overlay.querySelector('sl-card.ds-panel');
    const scroll = card ? card.scrollTop : 0;
    const host = overlay.querySelector(`sl-tab-panel[name="${tab}"] .ds-tab-body`);
    if (host) host.innerHTML = settingsTabBody(tab);
    else overlay.innerHTML = settingsMarkup();
    root = /** @type {HTMLElement} */ (host) || overlay;
    const tabs = /** @type {any} */ (tabGroup);
    if (host && tabs && typeof tabs.show === 'function') tabs.show(tab);
    if (card) card.scrollTop = scroll;
    if (!host) $('settings-back').addEventListener('click', () => G.leaveSettings());
  }

  const owned = (id) => {
    const el = document.getElementById(id);
    return el && root.contains(el) ? el : null;
  };

  root.querySelectorAll('[data-gfx]').forEach(btn => {
    if (!(btn instanceof HTMLElement)) return;
    btn.addEventListener('click', () => {
      G.chooseGraphics(btn.dataset.gfx, btn.dataset.value);
      renderSettings('graphics', from);
    });
  });

  const openMb = owned('fx-open-mb');
  if (openMb) {
    openMb.addEventListener('click', () => {
      fxOpenModal(() => renderMotionBlurSettings(() => renderSettings('lighting', from), from === 'pause'));
    });
  }
  const openGr = owned('fx-open-gr');
  if (openGr) {
    openGr.addEventListener('click', () => {
      fxOpenModal(() => renderGodRaysSettings(() => renderSettings('lighting', from), from === 'pause'));
    });
  }
  const toggleHdr = owned('fx-toggle-hdr');
  if (toggleHdr) {
    toggleHdr.addEventListener('click', () => {
      G.chooseGraphics('hdrPlus', g.hdrPlus ? 'false' : 'true');
      renderSettings('lighting', from);
    });
  }
  const toggleReflections = owned('fx-toggle-reflections');
  if (toggleReflections) {
    toggleReflections.addEventListener('click', () => {
      G.chooseGraphics('reflections', g.reflections ? 'false' : 'true');
      renderSettings('lighting', from);
    });
  }

  const sharpRange = /** @type {HTMLInputElement|null} */ (owned('gfx-sharp-range'));
  if (sharpRange) {
    const valEl = owned('gfx-sharp-val');
    sharpRange.addEventListener('sl-input', () => {
      const v = G.clamp(Number(sharpRange.value), -100, 100);
      if (valEl) valEl.textContent = String(Math.round(v));
      if (G.setGraphicsValue) G.setGraphicsValue('sharpness', v);
    });
    if (valEl) {
      valEl.addEventListener('dblclick', () => {
        sharpRange.value = '0';
        valEl.textContent = '0';
        if (G.setGraphicsValue) G.setGraphicsValue('sharpness', 0);
      });
    }
  }
  const brightRange = /** @type {HTMLInputElement|null} */ (owned('gfx-bright-range'));
  if (brightRange) {
    const valEl = owned('gfx-bright-val');
    brightRange.addEventListener('sl-input', () => {
      const v = G.clamp(Number(brightRange.value), -100, 100);
      if (valEl) valEl.textContent = String(Math.round(v));
      if (G.setGraphicsValue) G.setGraphicsValue('brightness', v);
    });
    if (valEl) {
      valEl.addEventListener('dblclick', () => {
        brightRange.value = '0';
        valEl.textContent = '0';
        if (G.setGraphicsValue) G.setGraphicsValue('brightness', 0);
      });
    }
  }
  const cam = owned('settings-cam');
  if (cam) {
    cam.addEventListener('click', () => {
      G.toggleCameraMode();
      renderSettings('camera', from);
    });
  }
  const camFov = owned('settings-cam-fov');
  if (camFov) {
    camFov.addEventListener('click', () => {
      G.renderCameraSettings(() => renderSettings('camera', from));
    });
  }

  root.querySelectorAll('[data-ctrl-mode]').forEach(btn => {
    if (!(btn instanceof HTMLElement) || btn.hasAttribute('disabled')) return;
    btn.addEventListener('click', async () => {
      const next = btn.dataset.ctrlMode;
      if (next === G.controlMode) return;

      if (next === 'buttons' || next === 'stick') {
        await G.setControlMode(next);
        renderSettings('controls', from);
        return;
      }

      if (!G.tiltAvailable) {
        controlsNotice = 'Акселерометр недоступен на этом устройстве. Используйте кнопки.';
        renderSettings('controls', from);
        return;
      }

      const result = await G.setControlMode('tilt');
      if (!result.ok) {
        controlsNotice = result.message;
        renderSettings('controls', from);
        return;
      }
      renderSettings('controls', from);

      const alive = await G.probeTiltSensors(2200);
      if (!alive) {
        await G.setControlMode('buttons');
        G.controlModeNotice = 'Датчики не отвечают. Переключено на кнопки.';
        if (G.currentScreen === 'settings') renderSettings('controls', from);
        return;
      }
      if (!(G.started && !G.ended)) G.stopTilt();
      const activeTab = overlay.querySelector('sl-tab[active]');
      if (G.currentScreen === 'settings' && activeTab instanceof HTMLElement && activeTab.dataset.tab === 'controls') {
        renderSettings('controls', from);
      }
    });
  });

  const soundMute = owned('sound-mute');
  if (soundMute) {
    soundMute.addEventListener('click', () => {
      if (G.audio) G.audio.toggleSound();
      else if (G.setSoundMuted) G.setSoundMuted(!G.soundMuted);
      renderSettings('sound', from);
    });
  }
  for (const bus of ['engine', 'ambient', 'sfx', 'weather', 'ui', 'master']) {
    const range = /** @type {HTMLInputElement|null} */ (owned(`vol-${bus}`));
    if (!range) continue;
    const valueEl = owned(`vol-${bus}-val`);
    range.addEventListener('input', () => {
      const value = G.clamp(Number(range.value), 0, 100);
      if (valueEl) valueEl.textContent = String(Math.round(value));
      if (G.audio) G.audio.setVolume(bus, value);
    });
    if (valueEl) {
      valueEl.addEventListener('dblclick', () => {
        range.value = String(DEFAULT_AUDIO_SETTINGS[bus] || 0);
        valueEl.textContent = range.value;
        if (G.audio) G.audio.setVolume(bus, Number(range.value));
      });
    }
  }
  const soundReset = owned('sound-reset');
  if (soundReset) {
    soundReset.addEventListener('click', () => {
      if (G.audio) G.audio.reset();
      renderSettings('sound', from);
    });
  }

  const openLocEditor = owned('debug-open-loc-editor');
  if (openLocEditor) {
    openLocEditor.addEventListener('click', () => {
      if (G.openLocationEditor) {
        if (G.leaveSettings) G.leaveSettings();
        else { const ov = $('overlay'); if (ov) ov.style.display = 'none'; }
        G.openLocationEditor({ from });
      } else alert('Редактор локаций не загружен.');
    });
  }

  const openInterchange = owned('debug-open-interchange');
  if (openInterchange) {
    openInterchange.addEventListener('click', () => {
      location.href = new URL('dev/interchange.html', location.href).toString();
    });
  }

  const tiltRange = /** @type {HTMLInputElement} */ (owned('tilt-sens-range'));
  if (tiltRange) {
    const valueEl = document.getElementById('tilt-sens-val');
    tiltRange.addEventListener('sl-input', () => {
      const percent = G.clamp(Number(tiltRange.value), 50, 200);
      G.setTiltSensitivity(percent / 100);
      if (valueEl) valueEl.textContent = String(Math.round(percent));
    });
  }

  const tiltInvert = owned('tilt-invert');
  if (tiltInvert) {
    tiltInvert.addEventListener('click', () => {
      G.setTiltInvert(!G.tiltInvert);
      renderSettings('controls', from);
    });
  }

  const tiltCalibrate = owned('tilt-calibrate');
  if (tiltCalibrate) {
    tiltCalibrate.addEventListener('click', () => {
      if (!G.calibrateTilt()) return;
      controlsInfo = 'Идёт калибровка — держите устройство ровно.';
      renderSettings('controls', from);
      setTimeout(() => {
        if (G.currentScreen !== 'settings') return;
        controlsInfo = G.tiltCalibration.calibratedAt > 0
          ? 'Калибровка сохранена. Наклон снова считается от текущего положения.'
          : 'Датчики не прислали показания. Попробуйте ещё раз на телефоне.';
        renderSettings('controls', from);
      }, 1600);
    });
  }
}

function renderMotionBlurSettings(backFn, fromPause) {
  G.currentScreen = 'settings';
  settingsReturn = backFn || (() => renderSettings('lighting', 'menu'));
  const v = G.visual;

  const overlay = $('overlay');
  overlay.style.display = 'flex';
  overlay.className = 'mode-shop';
  overlay.innerHTML = panel(`
      ${heading('MOTION BLUR', 'КИНЕМАТОГРАФИЧНОЕ РАЗМЫТИЕ НА СКОРОСТИ', 'wind')}
      ${inline('Включить эффект', button({ id: 'mb-toggle', variant: 'compact', label: fxState(v.motionBlur), pressed: v.motionBlur }))}
      ${slider({
        id: 'mb-range',
        valueId: 'mb-val',
        label: 'Интенсивность',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(v.motionBlurIntensity),
        suffix: '%',
        hint: 'Проявляется от ~35% максимальной скорости (≈80 км/ч) и плавно усиливается.'
      })}
      ${check({ id: 'mb-comfort', label: 'Уменьшить укачивание', checked: v.motionBlurComfort })}
      ${note('Размытие сильнее по краям, центр и полосы сверху/снизу остаются чёткими. HUD и мотоцикл игрока не размываются.')}
      ${callout('Авто-режим: на слабых устройствах эффект снижается или отключается автоматически.', '')}
      ${button({ id: 'mb-reset', icon: 'arrow-counterclockwise', label: 'СБРОСИТЬ' })}
      ${button({ id: 'mb-back', icon: 'arrow-left', label: 'НАЗАД' })}
      ${fromPause ? button({ id: 'mb-continue', variant: 'primary', icon: 'play-fill', label: 'ПРОДОЛЖИТЬ' }) : ''}
  `, { size: 'narrow' });

  const range = /** @type {HTMLInputElement} */ ($('mb-range'));
  const valueEl = $('mb-val');
  range.addEventListener('sl-input', () => {
    v.motionBlurIntensity = G.clamp(Number(range.value), 0, 100);
    valueEl.textContent = String(Math.round(v.motionBlurIntensity));
    saveVisual();
  });

  $('mb-toggle').addEventListener('click', () => {
    v.motionBlur = !v.motionBlur;
    saveVisual();
    renderMotionBlurSettings(backFn, fromPause);
  });

  const comfort = /** @type {HTMLInputElement} */ ($('mb-comfort'));
  comfort.addEventListener('sl-change', () => {
    v.motionBlurComfort = !!comfort.checked;
    saveVisual();
  });

  $('mb-reset').addEventListener('click', () => {
    v.motionBlur = true;
    v.motionBlurIntensity = v.weakDevice ? 36 : 60;
    v.motionBlurComfort = false;
    saveVisual();
    renderMotionBlurSettings(backFn, fromPause);
  });
  $('mb-back').addEventListener('click', () => G.leaveSettings());
  const cont = document.getElementById('mb-continue');
  if (cont) cont.addEventListener('click', continueFromSettings);
}

function renderGodRaysSettings(backFn, fromPause) {
  G.currentScreen = 'settings';
  settingsReturn = backFn || (() => renderSettings('lighting', 'menu'));
  const v = G.visual;

  const overlay = $('overlay');
  overlay.style.display = 'flex';
  overlay.className = 'mode-shop';
  overlay.innerHTML = panel(`
      ${heading('ЛУЧИ ОТ СОЛНЦА', 'GOD RAYS · СВЕТОВЫЕ ЛУЧИ СКВОЗЬ ОБЛАКА', 'sun')}
      ${inline('Включить эффект', button({ id: 'gr-toggle', variant: 'compact', label: fxState(v.godRays), pressed: v.godRays }))}
      ${slider({
        id: 'gr-range',
        valueId: 'gr-val',
        label: 'Интенсивность',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(v.godRaysIntensity),
        suffix: '%'
      })}
      ${slider({
        id: 'gr-len',
        valueId: 'gr-len-val',
        label: 'Длина лучей',
        min: 0,
        max: 100,
        step: 1,
        value: Math.round(v.godRaysLength),
        suffix: '%'
      })}
      ${note('Лучи видны только днём и на закате, когда солнце не закрыто тучами. Во время дождя, ночью и в тоннеле лучи автоматически скрываются.')}
      ${callout('Авто-режим: на слабых устройствах эффект снижается или отключается автоматически.', '')}
      ${button({ id: 'gr-reset', icon: 'arrow-counterclockwise', label: 'СБРОСИТЬ' })}
      ${button({ id: 'gr-back', icon: 'arrow-left', label: 'НАЗАД' })}
      ${fromPause ? button({ id: 'gr-continue', variant: 'primary', icon: 'play-fill', label: 'ПРОДОЛЖИТЬ' }) : ''}
  `, { size: 'narrow' });

  const range = /** @type {HTMLInputElement} */ ($('gr-range'));
  const valueEl = $('gr-val');
  range.addEventListener('sl-input', () => {
    v.godRaysIntensity = G.clamp(Number(range.value), 0, 100);
    valueEl.textContent = String(Math.round(v.godRaysIntensity));
    saveVisual();
  });

  const lenRange = /** @type {HTMLInputElement} */ ($('gr-len'));
  const lenValueEl = $('gr-len-val');
  lenRange.addEventListener('sl-input', () => {
    v.godRaysLength = G.clamp(Number(lenRange.value), 0, 100);
    lenValueEl.textContent = String(Math.round(v.godRaysLength));
    saveVisual();
  });

  $('gr-toggle').addEventListener('click', () => {
    v.godRays = !v.godRays;
    saveVisual();
    renderGodRaysSettings(backFn, fromPause);
  });

  $('gr-reset').addEventListener('click', () => {
    v.godRays = true;
    v.godRaysIntensity = 55;
    v.godRaysLength = 50;
    saveVisual();
    renderGodRaysSettings(backFn, fromPause);
  });
  $('gr-back').addEventListener('click', () => G.leaveSettings());
  const cont = document.getElementById('gr-continue');
  if (cont) cont.addEventListener('click', continueFromSettings);
}
