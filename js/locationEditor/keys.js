/**
 * Клавиши редактора локаций.
 * V G B T меняют инструмент, R крутит выделение, Ctrl+D копирует, Delete прячет.
 */

const LETTERS = {
  w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD',
  q: 'KeyQ', e: 'KeyE', c: 'KeyC', f: 'KeyF',
  v: 'KeyV', g: 'KeyG', b: 'KeyB', t: 'KeyT', r: 'KeyR'
};

/** Код клавиши, даже если браузер не прислал e.code. */
export function editorKeyCode(e) {
  if (e.code) return e.code;
  const k = String(e.key || '').toLowerCase();
  if (LETTERS[k]) return LETTERS[k];
  if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright') {
    return k.replace('arrow', 'Arrow');
  }
  return e.key;
}

/** Клавиша включает инструмент. Остальные команды сюда не входят. */
export const EDITOR_TOOLS = {
  KeyV: 'select',
  KeyG: 'move',
  KeyB: 'scale',
  KeyT: 'tilt'
};

export function isEditorDuplicate(e, code) {
  return (e.ctrlKey || e.metaKey) && (code === 'KeyD' || e.key?.toLowerCase() === 'd');
}

export function isEditorDelete(e, code) {
  return code === 'Delete' || code === 'Backspace' || e.key === 'Delete' || e.key === 'Backspace';
}

export function isEditorRotate(code) {
  return code === 'KeyR';
}
