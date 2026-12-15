/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками. Разметка вкладок — tabs.js, подэкраны эффектов —
 * effects.js, возврат и сообщения — chrome.js.
 * ========================================================================= */
import { button, page, tabs } from '@bajajgo/design';
import { DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.ts';
import { G } from '../../state.js';
import { showScreen } from '../screen.js';
import {
  bindOpenSettings,
  setControlsInfo,
  setControlsNotice,
  setSettingsReturn
} from './chrome.js';
import { renderGodRaysSettings, renderMotionBlurSettings } from './effects.js';
import { settingsTabBody } from './tabs.js';

const $ = G.$;

function fxOpenModal(render) {
  G.currentScreen = 'settings';
  render();
}

export function renderSettings(tab = 'graphics', from = 'menu') {
  const overlay = $('overlay');
  const tabGroup = overlay.querySelector('wa-tab-group.ds-tabs');
  const stay = G.currentScreen === 'settings'
    && overlay.classList.contains('mode-page')
    && !!tabGroup
    && !!overlay.querySelector('#settings-back');

  G.currentScreen = 'settings';
  setSettingsReturn(() => {
    if (from === 'pause') G.renderPauseMenu();
    else G.renderMainMenu();
  });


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
    ['sound', 'Звук']
  ];

  const settingsMarkup = () => page({
    title: 'Настройки',
    crumb: from === 'pause' ? 'Пауза' : 'Меню',
    backId: 'settings-back',
    pad: false,
    body: tabs(tabItems, tab, {
      graphics: settingsTabBody('graphics', g, v, option),
      lighting: settingsTabBody('lighting', g, v, option),
      camera: settingsTabBody('camera', g, v, option),
      controls: settingsTabBody('controls', g, v, option),
      sound: settingsTabBody('sound', g, v, option)
    })
  });

  let root = overlay;
  if (!stay) {
    showScreen('page', settingsMarkup());
    $('settings-back').addEventListener('click', () => G.leaveSettings());
  } else {
    const card = overlay.querySelector('.ds-page-body');
    const scroll = card ? card.scrollTop : 0;
    const host = overlay.querySelector(`wa-tab-panel[name="${tab}"] .ds-tab-body`);
    if (host) host.innerHTML = settingsTabBody(tab, g, v, option);
    else showScreen('page', settingsMarkup());
    root = /** @type {HTMLElement} */ (host) || overlay;
    const tabs = /** @type {any} */ (tabGroup);
    if (host && tabs) tabs.active = tab;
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
  const toggleBloom = owned('fx-toggle-bloom');
  if (toggleBloom) {
    toggleBloom.addEventListener('click', () => {
      G.chooseGraphics('bloom', g.bloom ? 'false' : 'true');
      renderSettings('lighting', from);
    });
  }
  const toggleFog = owned('fx-toggle-fog');
  if (toggleFog) {
    toggleFog.addEventListener('click', () => {
      G.chooseGraphics('fog', g.fog ? 'false' : 'true');
      renderSettings('graphics', from);
    });
  }
  const toggleFxaa = owned('fx-toggle-fxaa');
  if (toggleFxaa) {
    toggleFxaa.addEventListener('click', () => {
      G.chooseGraphics('fxaa', g.fxaa ? 'false' : 'true');
      renderSettings('lighting', from);
    });
  }
  const togglePostfx = owned('fx-toggle-postfx');
  if (togglePostfx) {
    togglePostfx.addEventListener('click', () => {
      G.chooseGraphics('postfx', g.postfx ? 'false' : 'true');
      renderSettings('lighting', from);
    });
  }
  const toggleRoadReflections = owned('fx-toggle-road-reflections');
  if (toggleRoadReflections) {
    toggleRoadReflections.addEventListener('click', () => {
      G.chooseGraphics('roadReflections', g.roadReflections ? 'false' : 'true');
      renderSettings('graphics', from);
    });
  }

  const bindRange = (id, valId, key, min, max, reset, onChange) => {
    const range = /** @type {HTMLInputElement|null} */ (owned(id));
    if (!range) return;
    const valEl = owned(valId);
    range.addEventListener('input', () => {
      const v = G.clamp(Number(range.value), min, max);
      if (valEl) valEl.textContent = String(Math.round(v));
      if (onChange) onChange(v);
    });
    if (valEl) {
      valEl.addEventListener('dblclick', () => {
        range.value = String(reset);
        valEl.textContent = String(reset);
        if (onChange) onChange(reset);
      });
    }
  };

  bindRange('gfx-sharp-range', 'gfx-sharp-val', 'sharpness', -100, 100, 0, (v) => G.setGraphicsValue && G.setGraphicsValue('sharpness', v));
  bindRange('gfx-bright-range', 'gfx-bright-val', 'brightness', -100, 100, 0, (v) => G.setGraphicsValue && G.setGraphicsValue('brightness', v));
  bindRange('fx-vignette-range', 'fx-vignette-val', 'vignette', 0, 100, 0, (v) => G.setGraphicsValue && G.setGraphicsValue('vignette', v));
  bindRange('fx-colorgrade-range', 'fx-colorgrade-val', 'colorGrade', 0, 100, 0, (v) => G.setGraphicsValue && G.setGraphicsValue('colorGrade', v));
  bindRange('gfx-env-range', 'gfx-env-val', 'envIntensity', 0, 200, 100, (v) => G.setGraphicsValue && G.setGraphicsValue('envIntensity', v));
  bindRange('gfx-fog-range', 'gfx-fog-val', 'fogDensity', 50, 200, 100, (v) => G.setGraphicsValue && G.setGraphicsValue('fogDensity', v));
  bindRange('gfx-reflection-range', 'gfx-reflection-val', 'reflectionStrength', 0, 100, 60, (v) => G.setGraphicsValue && G.setGraphicsValue('reflectionStrength', v));
  bindRange('gfx-ripple-range', 'gfx-ripple-val', 'puddleRipple', 0, 100, 50, (v) => G.setGraphicsValue && G.setGraphicsValue('puddleRipple', v));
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

  const bc = G.bodycam || {};
  const bcFirst = owned('bc-first');
  if (bcFirst) bcFirst.addEventListener('click', () => {
    if (G.setBodycamValue) G.setBodycamValue('firstPerson', !bc.firstPerson);
    renderSettings('camera', from);
  });
  const bcEnabled = owned('bc-enabled');
  if (bcEnabled) bcEnabled.addEventListener('click', () => {
    if (G.setBodycamValue) G.setBodycamValue('enabled', !bc.enabled);
    renderSettings('camera', from);
  });
  bindRange('bc-fov-range', 'bc-fov-val', 'fov', 60, 160, 85, (v) => G.setBodycamValue && G.setBodycamValue('fov', v));
  bindRange('bc-shake-range', 'bc-shake-val', 'shake', 0, 100, 28, (v) => G.setBodycamValue && G.setBodycamValue('shake', v));
  bindRange('bc-grain-range', 'bc-grain-val', 'grain', 0, 100, 16, (v) => G.setBodycamValue && G.setBodycamValue('grain', v));
  bindRange('bc-vignette-range', 'bc-vignette-val', 'vignette', 0, 100, 30, (v) => G.setBodycamValue && G.setBodycamValue('vignette', v));
  bindRange('bc-distortion-range', 'bc-distortion-val', 'distortion', 0, 100, 18, (v) => G.setBodycamValue && G.setBodycamValue('distortion', v));
  bindRange('bc-color-range', 'bc-color-val', 'color', 0, 100, 35, (v) => G.setBodycamValue && G.setBodycamValue('color', v));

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
        setControlsNotice('Акселерометр недоступен на этом устройстве. Используйте кнопки.');
        renderSettings('controls', from);
        return;
      }

      const result = await G.setControlMode('tilt');
      if (!result.ok) {
        setControlsNotice(result.message);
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
      const group = /** @type {any} */ (overlay.querySelector('wa-tab-group.ds-tabs'));
      if (G.currentScreen === 'settings' && group && group.active === 'controls') {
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
    tiltRange.addEventListener('input', () => {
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
      setControlsInfo('Идёт калибровка — держите устройство ровно.');
      renderSettings('controls', from);
      setTimeout(() => {
        if (G.currentScreen !== 'settings') return;
        setControlsInfo(G.tiltCalibration.calibratedAt > 0
          ? 'Калибровка сохранена. Наклон снова считается от текущего положения.'
          : 'Датчики не прислали показания. Попробуйте ещё раз на телефоне.');
        renderSettings('controls', from);
      }, 1600);
    });
  }
}

bindOpenSettings(renderSettings);
