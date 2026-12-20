/* =========================================================================
 * UI: НАСТРОЙКИ
 * -------------------------------------------------------------------------
 * Общий экран с вкладками. Схема и разметка — tabs.ts, подэкраны эффектов —
 * effects.ts, возврат и сообщения — chrome.ts.
 * ========================================================================= */
import { button, page, tabs } from '@bajajgo/design';
import { BODYCAM_DEFAULTS } from '../../engine/graphics/bodycam.js';
import type { GraphicsSettings } from '../../engine/graphics/quality.js';
import { AUDIO_BUS_KEYS, DEFAULT_AUDIO_SETTINGS } from '../../engine/sound/audio.js';
import { G } from '../../state.js';
import { showScreen } from '../screen.js';
import {
  type SettingsOrigin,
  type SettingsTab,
  bindOpenSettings,
  setControlsInfo,
  setControlsNotice,
  setSettingsReturn,
} from './chrome.js';
import { renderGodRaysSettings, renderMotionBlurSettings } from './effects.js';
import {
  BODYCAM_SLIDERS,
  GRAPHICS_CONTROLS,
  type GfxControl,
  LIGHTING_CONTROLS,
  type OptionRenderer,
  settingsTabBody,
} from './tabs.js';

const $ = G.$;

const TAB_ITEMS: [SettingsTab, string][] = [
  ['graphics', 'Графика'],
  ['lighting', 'Освещение'],
  ['camera', 'Вид камеры'],
  ['controls', 'Управление'],
  ['sound', 'Звук'],
];

function createOptionRenderer(g: GraphicsSettings): OptionRenderer {
  return (key, value, label) => button({
    variant: 'choice',
    label,
    pressed: key === 'preset' ? (value === 'auto' ? g.auto : !g.auto && g.preset === value) : g[key] === value,
    data: { gfx: key, value },
  });
}

function owned(root: HTMLElement, id: string): HTMLElement | null {
  const el = document.getElementById(id);
  return el && root.contains(el) ? el : null;
}

function bindRange(
  root: HTMLElement,
  id: string,
  valId: string,
  min: number,
  max: number,
  reset: number,
  onChange: (value: number) => void
): void {
  const range = owned(root, id) as HTMLInputElement | null;
  if (!range) return;
  const valEl = owned(root, valId);
  range.addEventListener('input', () => {
    const value = G.clamp(Number(range.value), min, max);
    if (valEl) valEl.textContent = String(Math.round(value));
    onChange(value);
  });
  valEl?.addEventListener('dblclick', () => {
    range.value = String(reset);
    valEl.textContent = String(reset);
    onChange(reset);
  });
}

function bindSchema(root: HTMLElement, controls: readonly GfxControl[], tab: SettingsTab, from: SettingsOrigin): void {
  for (const item of controls) {
    if (item.kind === 'toggle') {
      owned(root, item.id)?.addEventListener('click', () => {
        G.chooseGraphics(item.key, G.graphics[item.key] ? 'false' : 'true');
        renderSettings(tab, from);
      });
    } else if (item.kind === 'range') {
      bindRange(root, item.id, item.valId, item.min, item.max, item.reset, (v) => G.setGraphicsValue(item.key, v));
    }
  }
}

function bindTabEvents(root: HTMLElement, tab: SettingsTab, from: SettingsOrigin, overlay: HTMLElement): void {
  if (tab === 'graphics') {
    root.querySelectorAll('[data-gfx]').forEach((btn) => {
      if (!(btn instanceof HTMLElement)) return;
      btn.addEventListener('click', () => {
        if (!btn.dataset.gfx) return;
        G.chooseGraphics(btn.dataset.gfx, btn.dataset.value);
        renderSettings('graphics', from);
      });
    });
    bindSchema(root, GRAPHICS_CONTROLS, 'graphics', from);
    return;
  }

  if (tab === 'lighting') {
    const openSub = (render: () => void) => () => { G.currentScreen = 'settings'; render(); };
    owned(root, 'fx-open-mb')?.addEventListener('click', openSub(() => renderMotionBlurSettings(() => renderSettings('lighting', from), from === 'pause')));
    owned(root, 'fx-open-gr')?.addEventListener('click', openSub(() => renderGodRaysSettings(() => renderSettings('lighting', from), from === 'pause')));
    bindSchema(root, LIGHTING_CONTROLS, 'lighting', from);
    return;
  }

  if (tab === 'camera') {
    owned(root, 'settings-cam')?.addEventListener('click', () => { G.toggleCameraMode(); renderSettings('camera', from); });
    owned(root, 'settings-cam-fov')?.addEventListener('click', () => G.renderCameraSettings(() => renderSettings('camera', from)));
    const bc = G.bodycam || BODYCAM_DEFAULTS;
    owned(root, 'bc-first')?.addEventListener('click', () => { G.setBodycamValue('firstPerson', !bc.firstPerson); renderSettings('camera', from); });
    owned(root, 'bc-enabled')?.addEventListener('click', () => { G.setBodycamValue('enabled', !bc.enabled); renderSettings('camera', from); });
    for (const s of BODYCAM_SLIDERS) {
      bindRange(root, s.id, s.valId, s.min, s.max, s.reset, (v) => G.setBodycamValue(s.key, v));
    }
    return;
  }

  if (tab === 'controls') {
    root.querySelectorAll('[data-ctrl-mode]').forEach((btn) => {
      if (!(btn instanceof HTMLElement) || btn.hasAttribute('disabled')) return;
      btn.addEventListener('click', async () => {
        const next = btn.dataset.ctrlMode;
        if ((next !== 'buttons' && next !== 'stick' && next !== 'tilt') || next === G.controlMode) return;
        if (next !== 'tilt') {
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
          setControlsNotice(result.message || 'Не удалось включить акселерометр.');
          renderSettings('controls', from);
          return;
        }
        renderSettings('controls', from);
        if (!(await G.probeTiltSensors(2200))) {
          await G.setControlMode('buttons');
          G.controlModeNotice = 'Датчики не отвечают. Переключено на кнопки.';
          if (G.currentScreen === 'settings') renderSettings('controls', from);
          return;
        }
        if (!(G.started && !G.ended)) G.stopTilt();
        const group = overlay.querySelector<WaTabGroupElement>('wa-tab-group.ds-tabs');
        if (G.currentScreen === 'settings' && group?.active === 'controls') renderSettings('controls', from);
      });
    });

    const tiltRange = owned(root, 'tilt-sens-range') as HTMLInputElement | null;
    if (tiltRange) {
      const valueEl = owned(root, 'tilt-sens-val');
      tiltRange.addEventListener('input', () => {
        const percent = G.clamp(Number(tiltRange.value), 50, 200);
        G.setTiltSensitivity(percent / 100);
        if (valueEl) valueEl.textContent = String(Math.round(percent));
      });
    }
    owned(root, 'tilt-invert')?.addEventListener('click', () => { G.setTiltInvert(!G.tiltInvert); renderSettings('controls', from); });
    owned(root, 'tilt-calibrate')?.addEventListener('click', () => {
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
    return;
  }

  owned(root, 'sound-mute')?.addEventListener('click', () => {
    if (G.audio) G.audio.toggleSound();
    else G.setSoundMuted(!G.soundMuted);
    renderSettings('sound', from);
  });
  for (const bus of AUDIO_BUS_KEYS) {
    bindRange(root, `vol-${bus}`, `vol-${bus}-val`, 0, 100, DEFAULT_AUDIO_SETTINGS[bus] || 0, (v) => G.audio?.setVolume(bus, v));
  }
  owned(root, 'sound-reset')?.addEventListener('click', () => { G.audio?.reset(); renderSettings('sound', from); });
}

function panelBody(overlay: HTMLElement, tab: SettingsTab): HTMLElement | null {
  return overlay.querySelector<HTMLElement>(`wa-tab-panel[name="${tab}"] .ds-tab-body`);
}

function refreshTabPanel(overlay: HTMLElement, tab: SettingsTab, from: SettingsOrigin, option: OptionRenderer): boolean {
  const host = panelBody(overlay, tab);
  if (!host) return false;
  host.innerHTML = settingsTabBody(tab, G.graphics, G.visual, option);
  bindTabEvents(host, tab, from, overlay);
  return true;
}

export function renderSettings(tab: SettingsTab = 'graphics', from: SettingsOrigin = 'menu'): void {
  const overlay = $('overlay');
  const tabGroup = overlay.querySelector<WaTabGroupElement>('wa-tab-group.ds-tabs');
  const stay = G.currentScreen === 'settings'
    && overlay.classList.contains('mode-page')
    && !!tabGroup
    && !!overlay.querySelector('#settings-back');

  G.currentScreen = 'settings';
  setSettingsReturn(() => (from === 'pause' ? G.renderPauseMenu() : G.renderMainMenu()));

  const g = G.graphics;
  const v = G.visual;
  const option = createOptionRenderer(g);

  const renderFull = (): void => {
    const bodies = Object.fromEntries(TAB_ITEMS.map(([id]) => [id, settingsTabBody(id, g, v, option)]));
    showScreen('page', page({
      title: 'Настройки',
      crumb: from === 'pause' ? 'Пауза' : 'Меню',
      backId: 'settings-back',
      pad: false,
      body: tabs(TAB_ITEMS, tab, bodies),
    }));
    $('settings-back').addEventListener('click', () => G.leaveSettings());
    for (const [panelTab] of TAB_ITEMS) bindTabEvents(panelBody(overlay, panelTab) || overlay, panelTab, from, overlay);
    overlay.querySelector<WaTabGroupElement>('wa-tab-group.ds-tabs')?.addEventListener('wa-tab-show', (event) => {
      const shown = (event as CustomEvent<{ name?: string }>).detail?.name;
      if (shown === 'graphics' || shown === 'lighting') {
        refreshTabPanel(overlay, shown, from, createOptionRenderer(G.graphics));
      }
    });
  };

  if (!stay) { renderFull(); return; }

  const card = overlay.querySelector<HTMLElement>('.ds-page-body');
  const scroll = card ? card.scrollTop : 0;
  // «Графика» и «Освещение» делят состояние G.graphics: обновляем обе вкладки.
  const toRefresh: SettingsTab[] = tab === 'graphics' || tab === 'lighting' ? ['graphics', 'lighting'] : [tab];
  if (!toRefresh.every((t) => refreshTabPanel(overlay, t, from, option))) { renderFull(); return; }
  if (tabGroup) tabGroup.active = tab;
  if (card) card.scrollTop = scroll;
}

bindOpenSettings(renderSettings);
