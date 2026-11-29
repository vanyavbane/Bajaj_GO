/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками. Разметка вкладок — tabs.js, подэкраны эффектов —
 * effects.js, возврат и сообщения — chrome.js.
 * ========================================================================= */
import { button, heading, panel, tabs } from '@bajajgo/design';
import { DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.ts';
import { G } from '../../state.js';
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
  const tabGroup = overlay.querySelector('sl-tab-group.ds-tabs');
  const stay = G.currentScreen === 'settings'
    && overlay.classList.contains('mode-shop')
    && !!tabGroup
    && !!overlay.querySelector('#settings-back');

  G.currentScreen = 'settings';
  setSettingsReturn(() => {
    if (from === 'pause') G.renderPauseMenu();
    else G.renderMainMenu();
  });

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

  const settingsMarkup = () => panel(`
      ${heading('НАСТРОЙКИ', 'ГРАФИКА · ОСВЕЩЕНИЕ · КАМЕРА · УПРАВЛЕНИЕ · ЗВУК · ОТЛАДКА')}
      ${tabs(tabItems, tab, {
        graphics: settingsTabBody('graphics', g, v, option),
        lighting: settingsTabBody('lighting', g, v, option),
        camera: settingsTabBody('camera', g, v, option),
        controls: settingsTabBody('controls', g, v, option),
        sound: settingsTabBody('sound', g, v, option),
        debug: settingsTabBody('debug', g, v, option)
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
    if (host) host.innerHTML = settingsTabBody(tab, g, v, option);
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
