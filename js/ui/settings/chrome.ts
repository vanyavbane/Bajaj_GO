/** Общее состояние экрана настроек: куда вернуться и короткие сообщения вкладки управления. */
import { G } from '../../state.js';
import { resumeGame } from '../../economy/pause.js';
import { saveVisualSettings } from '../../postfx/visual.js';

export type SettingsTab = 'graphics' | 'lighting' | 'camera' | 'controls' | 'sound';
export type SettingsOrigin = 'menu' | 'pause';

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
  saveVisualSettings();
}

export function fxState(on: boolean): string {
  return on ? 'Вкл' : 'Выкл';
}

export function continueFromSettings(): void {
  if (!G.paused) return;
  G.currentScreen = G.started && !G.ended ? 'playing' : 'main';
  resumeGame();
}

/** Кнопка «Назад» любого экрана настроек: туда, откуда их открыли. */
export function leaveSettings(): void {
  const fn = settingsReturn;
  if (!fn) return;
  settingsReturn = null;
  fn();
}
