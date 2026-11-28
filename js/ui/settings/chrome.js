/** Общее состояние экрана настроек: куда вернуться и короткие сообщения вкладки управления. */
import { G } from '../../state.js';

const $ = G.$;

let settingsReturn = null;
let controlsNotice = '';
let controlsInfo = '';
let openSettings = (tab, from) => {
  void tab;
  void from;
};

export function bindOpenSettings(fn) {
  openSettings = fn;
}

export function openSettingsScreen(tab, from) {
  openSettings(tab, from);
}

export function setSettingsReturn(fn) {
  settingsReturn = fn;
}

export function setControlsNotice(text) {
  controlsNotice = text;
}

export function setControlsInfo(text) {
  controlsInfo = text;
}

/** Текст, который вкладка «Управление» показывает один раз и забывает. */
export function clearControlNotices() {
  const noticeText = controlsNotice || G.controlModeNotice || '';
  const infoText = controlsInfo;
  controlsNotice = '';
  controlsInfo = '';
  G.controlModeNotice = '';
  return { noticeText, infoText };
}

export function saveVisual() {
  if (G.saveVisualSettings) G.saveVisualSettings();
}

export function fxState(on) {
  return on ? 'Вкл' : 'Выкл';
}

export function continueFromSettings() {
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
