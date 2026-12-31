/**
 * Клавиши заезда.
 * Буквы EN и RU ведут в одно действие. Эту таблицу не дублируют в обработчике.
 */

export type DriveKey = 'left' | 'right' | 'gas' | 'brake';

/** Руль, газ и тормоз. Пробел — тоже газ. */
export const DRIVE_KEYS: Readonly<Record<string, DriveKey>> = {
  arrowleft: 'left',
  a: 'left',
  ф: 'left',
  arrowright: 'right',
  d: 'right',
  в: 'right',
  arrowup: 'gas',
  w: 'gas',
  ц: 'gas',
  ' ': 'gas',
  arrowdown: 'brake',
  s: 'brake',
  ы: 'brake',
};

export function isPauseKey(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase();
  return e.key === 'Escape' || e.code === 'KeyP' || k === 'p' || k === 'з';
}

export function isHighBeamKey(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase();
  return k === 'f' || k === 'а' || e.code === 'KeyF';
}

/** H (или русская «р») — гудок / сигнал. */
export function isHornKey(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase();
  return k === 'h' || k === 'р' || e.code === 'KeyH';
}

/** B (или русская «и») — взгляд назад, пока клавиша зажата. */
export function isLookBackKey(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase();
  return k === 'b' || k === 'и' || e.code === 'KeyB';
}

function cameraLetter(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase();
  return k === 't' || k === 'c' || k === 'v' || k === 'е' || k === 'с' || k === 'м';
}

/** T / C / V и те же физические клавиши переключают вид камеры. */
export function isCameraKey(e: KeyboardEvent): boolean {
  return cameraLetter(e) || e.code === 'KeyT' || e.code === 'KeyC' || e.code === 'KeyV';
}

/** Shift — «пихнуть / раскачать» мотик корпусом (не мешает рулю и вилли). */
export function isPumpKey(e: KeyboardEvent): boolean {
  return e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight';
}
