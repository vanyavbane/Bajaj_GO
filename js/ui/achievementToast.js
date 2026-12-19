/* =========================================================================
 * UI: ТОСТ ДОСТИЖЕНИЯ
 * -------------------------------------------------------------------------
 * Фанфара и компактная плашка сверху по центру: дорогу не закрывает.
 * ========================================================================= */
import { icon } from '@bajajgo/design';
import { G } from '../state.js';

const achQueue = [];
let achShowing = false;
let achEl = null;

function ensureAchEl() {
  if (achEl) return achEl;
  achEl = document.createElement('div');
  achEl.className = 'ach-toast';
  achEl.innerHTML = `
    <span class="ach-toast-cup" aria-hidden="true">${icon('trophy')}</span>
    <span class="ach-toast-copy"><small>Достижение</small><b class="ach-toast-title"></b></span>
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
  const cup = el.querySelector('.ach-toast-cup');
  if (cup) {
    if (item.icon) cup.textContent = item.icon;
    else cup.innerHTML = icon('trophy');
  }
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
  }, 4000);
  el._doneTimer = setTimeout(() => {
    el.classList.remove('is-out');
    achShowing = false;
    showNextAchievement();
  }, 4500);
}

/** Очередь тостов: каждое новое достижение ждёт, пока уйдёт предыдущее. */
export function onAchievementUnlock(item) {
  if (!item) return;
  achQueue.push(item);
  showNextAchievement();
}
