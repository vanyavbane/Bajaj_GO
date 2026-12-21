/** Экран настроек и его подэкраны: куда ведёт «Назад» и как продолжить заезд. */
import { resumeGame } from '../../economy/pause.js';
import { G } from '../../state.js';

export type SettingsTab = 'graphics' | 'lighting' | 'camera' | 'controls' | 'sound';
export type SettingsOrigin = 'menu' | 'pause';

let settingsReturn: (() => void) | null = null;

export function setSettingsReturn(fn: () => void): void {
  settingsReturn = fn;
}

/** Открыт ли ещё экран, который поставил этот возврат. */
export function isSettingsReturn(fn: () => void): boolean {
  return settingsReturn === fn;
}

export function continueFromSettings(): void {
  if (G.paused) resumeGame();
}

/** Кнопка «Назад» и Escape любого экрана настроек: туда, откуда их открыли. */
export function leaveSettings(): void {
  const fn = settingsReturn;
  settingsReturn = null;
  fn?.();
}
