/* =========================================================================
 * UI: ТОСТ ДОСТИЖЕНИЯ
 * -------------------------------------------------------------------------
 * Фанфара и компактная плашка сверху по центру: дорогу не закрывает.
 * ========================================================================= */
import { icon } from '@bajajgo/design';
import { G } from '../state.js';

interface AchievementToastItem {
  title?: string;
  icon?: string;
}

const achQueue: AchievementToastItem[] = [];
let achShowing = false;
let achEl: HTMLDivElement | null = null;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let doneTimer: ReturnType<typeof setTimeout> | undefined;

function ensureAchEl(): HTMLDivElement {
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

function playAchievementSound(): void {
  if (!G.audio) return;
  // Короткая фанфара на «трубах» через шину ui, чтобы слушалась громкость интерфейса.
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((freq, i) => {
    const dur = i === notes.length - 1 ? 0.45 : 0.12;
    G.audio.playTone({
      freq,
      dur,
      type: 'sawtooth',
      level: 0.12,
      delay: i * 0.08,
      bus: 'ui',
      filterFrom: 1800,
      filterTo: 900,
    });
    G.audio.playTone({ freq: freq * 1.002, dur, type: 'square', level: 0.03, delay: i * 0.08, bus: 'ui' });
  });
}

function showNextAchievement(): void {
  if (achShowing || achQueue.length === 0) return;
  const item = achQueue.shift();
  if (!item) return;
  achShowing = true;
  const el = ensureAchEl();
  const titleEl = el.querySelector('.ach-toast-title');
  if (titleEl) titleEl.textContent = item.title || 'Достижение';
  const cup = el.querySelector('.ach-toast-cup');
  if (cup) {
    if (item.icon) cup.textContent = item.icon;
    else cup.innerHTML = icon('trophy');
  }
  el.classList.remove('is-in', 'is-out');
  // перезапуск анимации
  void el.offsetWidth;
  el.classList.add('is-in');
  playAchievementSound();
  clearTimeout(hideTimer);
  clearTimeout(doneTimer);
  hideTimer = setTimeout(() => {
    el.classList.remove('is-in');
    el.classList.add('is-out');
  }, 4000);
  doneTimer = setTimeout(() => {
    el.classList.remove('is-out');
    achShowing = false;
    showNextAchievement();
  }, 4500);
}

/** Очередь тостов: каждое новое достижение ждёт, пока уйдёт предыдущее. */
export function onAchievementUnlock(item: AchievementToastItem | null | undefined): void {
  if (!item) return;
  achQueue.push(item);
  showNextAchievement();
}
