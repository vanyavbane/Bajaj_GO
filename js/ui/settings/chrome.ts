/** Общее состояние экрана настроек: куда вернуться и короткие сообщения вкладки управления. */
import { G } from '../../state.js';

export type SettingsTab = 'graphics' | 'lighting' | 'camera' | 'controls' | 'sound';
export type SettingsOrigin = 'menu' | 'pause';

const $ = G.$;

let settingsReturn: (() => void) | null = null;
let controlsNotice = '';
let controlsInfo = '';
let openSettings: (tab?: SettingsTab, from?: SettingsOrigin) => void = (tab, from) => {
  void tab;
  void from;
};

export function bindOpenSettings(fn: (tab?: SettingsTab, from?: SettingsOrigin) => void): void {
  openSettings = fn;
}

export function openSettingsScreen(tab?: SettingsTab, from?: SettingsOrigin): void {
  openSettings(tab, from);
}

export function setSettingsReturn(fn: (() => void) | null): void {
  settingsReturn = fn;
}

export function setControlsNotice(text: string): void {
  controlsNotice = text;
}

export function setControlsInfo(text: string): void {
  controlsInfo = text;
}

/** Текст, который вкладка «Управление» показывает один раз и забывает. */
export function clearControlNotices(): { noticeText: string; infoText: string } {
  const noticeText = controlsNotice || G.controlModeNotice || '';
  const infoText = controlsInfo;
  controlsNotice = '';
  controlsInfo = '';
  G.controlModeNotice = '';
  return { noticeText, infoText };
}

export function saveVisual(): void {
  G.saveVisualSettings();
}

export function fxState(on: boolean): string {
  return on ? 'Вкл' : 'Выкл';
}

export function continueFromSettings(): void {
  if (!G.paused) return;
  G.currentScreen = G.started && !G.ended ? 'playing' : 'main';
  if (G.resumeGame) G.resumeGame();
  else {
    G.paused = false;
    const overlay = $('overlay');
    overlay.style.display = 'none';
    overlay.innerHTML = '';
  }
}

/** Кнопка «Назад» любого экрана настроек: туда, откуда их открыли. */
export function leaveSettings(): void {
  const fn = settingsReturn;
  if (!fn) return;
  settingsReturn = null;
  fn();
}
