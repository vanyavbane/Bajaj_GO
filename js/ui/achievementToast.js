/* =========================================================================
 * UI: ТОСТ ДОСТИЖЕНИЯ
 * -------------------------------------------------------------------------
 * Фанфара и плашка с флагами поверх любого экрана.
 * ========================================================================= */
import { G } from '../state.js';

const achQueue = [];
let achShowing = false;
let achEl = null;

function ensureAchEl() {
  if (achEl) return achEl;
  achEl = document.createElement('div');
  achEl.className = 'ach-toast';
  achEl.innerHTML = `
    <div class="ach-toast-rays" aria-hidden="true"></div>
    <div class="ach-toast-flags" aria-hidden="true">
      <svg class="ach-flag ach-flag-l" viewBox="0 0 64 96"><defs><pattern id="achChkL" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#fff"/><rect width="8" height="8" fill="#111"/><rect x="8" y="8" width="8" height="8" fill="#111"/></pattern></defs><rect x="6" y="8" width="6" height="84" fill="#d0d4dc"/><path d="M12 10 L58 22 L12 38 Z" fill="url(#achChkL)" stroke="#e8ecf2" stroke-width="2"/></svg>
      <svg class="ach-flag ach-flag-r" viewBox="0 0 64 96"><defs><pattern id="achChkR" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#fff"/><rect width="8" height="8" fill="#111"/><rect x="8" y="8" width="8" height="8" fill="#111"/></pattern></defs><rect x="52" y="8" width="6" height="84" fill="#d0d4dc"/><path d="M52 10 L6 22 L52 38 Z" fill="url(#achChkR)" stroke="#e8ecf2" stroke-width="2"/></svg>
    </div>
    <div class="ach-toast-cup" aria-hidden="true">🏆</div>
    <div class="ach-toast-title"></div>
  `;
  document.body.appendChild(achEl);
  return achEl;
}

function playAchievementSound() {
  if (!G.audio) return;
  // Короткая фанфара на «трубах» через шину ui, чтобы слушалась громкость интерфейса.
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((freq, i) => {
    const dur = i === notes.length - 1 ? 0.45 : 0.12;
    G.audio.playTone({
      freq, dur, type: 'sawtooth', level: 0.12, delay: i * 0.08,
      bus: 'ui', filterFrom: 1800, filterTo: 900,
    });
    G.audio.playTone({ freq: freq * 1.002, dur, type: 'square', level: 0.03, delay: i * 0.08, bus: 'ui' });
  });
}

function showNextAchievement() {
  if (achShowing || achQueue.length === 0) return;
  achShowing = true;
  const item = achQueue.shift();
  const el = ensureAchEl();
  el.querySelector('.ach-toast-title').textContent = item.title || 'Достижение';
  el.classList.remove('is-in', 'is-out');
  // перезапуск анимации
  void el.offsetWidth; // eslint-disable-line no-unused-expressions
  el.classList.add('is-in');
  playAchievementSound();
  clearTimeout(el._hideTimer);
  clearTimeout(el._doneTimer);
  el._hideTimer = setTimeout(() => {
    el.classList.remove('is-in');
    el.classList.add('is-out');
  }, 2500);
  el._doneTimer = setTimeout(() => {
    el.classList.remove('is-out');
    achShowing = false;
    showNextAchievement();
  }, 3100);
}

/** Очередь тостов: каждое новое достижение ждёт, пока уйдёт предыдущее. */
export function onAchievementUnlock(item) {
  if (!item) return;
  achQueue.push(item);
  showNextAchievement();
}
