/**
 * Клавиши заезда.
 * Буквы EN и RU ведут в одно действие. Эту таблицу не дублируют в обработчике.
 */

/** Руль, газ и тормоз. Пробел — тоже газ. */
export const DRIVE_KEYS = {
  arrowleft: 'left', a: 'left', ф: 'left',
  arrowright: 'right', d: 'right', в: 'right',
  arrowup: 'gas', w: 'gas', ц: 'gas', ' ': 'gas',
  arrowdown: 'brake', s: 'brake', ы: 'brake'
};

export function isPauseKey(e) {
  const k = e.key.toLowerCase();
  return e.key === 'Escape' || e.code === 'KeyP' || k === 'p' || k === 'з';
}

export function isHighBeamKey(e) {
  const k = e.key.toLowerCase();
  return k === 'f' || e.code === 'KeyF';
}

function cameraLetter(e) {
  const k = e.key.toLowerCase();
  return k === 't' || k === 'c' || k === 'v' || k === 'е' || k === 'с' || k === 'м';
}

/** Буква T / C / V. На экране настроек камеры этих букв достаточно, код клавиши не нужен. */
export function isCameraLetter(e) {
  return cameraLetter(e);
}

/** T / C / V и те же физические клавиши переключают вид камеры. */
export function isCameraKey(e) {
  return cameraLetter(e) || e.code === 'KeyT' || e.code === 'KeyC' || e.code === 'KeyV';
}
