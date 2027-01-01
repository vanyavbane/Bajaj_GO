/* =========================================================================
 * UI: ТОСТ НАГРАДЫ
 * -------------------------------------------------------------------------
 * Компактная плашка сверху по центру: достижение (с фанфарой) или уровень
 * сезонного пропуска. Дорогу не закрывает, плашки ждут друг друга.
 * Очередь ограничена и отсекает дубликаты подряд.
 * ========================================================================= */

import { playTone } from '../audio/sfx.js';
import { t } from '../i18n/index.js';

interface Toast {
  kicker: string;
  title: string;
  icon?: string;
  fanfare?: boolean;
}

const MAX_TOAST_QUEUE = 8;

const queue: Toast[] = [];
let el: HTMLElement | null = null;
let showing = false;
let activeKey = '';

const toastKey = (item: Toast): string => `${item.kicker}\0${item.title}`;

function playFanfare(): void {
  // Короткая фанфара на «трубах» через шину ui, чтобы слушалась громкость интерфейса.
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((freq, i) => {
    const dur = i === notes.length - 1 ? 0.45 : 0.12;
    playTone({
      freq,
      dur,
      type: 'sawtooth',
      level: 0.12,
      delay: i * 0.08,
      bus: 'ui',
      filterFrom: 1800,
      filterTo: 900,
    });
    playTone({ freq: freq * 1.002, dur, type: 'square', level: 0.03, delay: i * 0.08, bus: 'ui' });
  });
}

function buildToastNodes(item: Toast): [HTMLSpanElement, HTMLSpanElement] {
  const cup = document.createElement('span');
  cup.className = 'ach-toast-cup';
  cup.setAttribute('aria-hidden', 'true');
  if (item.icon) {
    cup.textContent = item.icon;
  } else {
    const ico = document.createElement('wa-icon');
    ico.setAttribute('name', 'trophy');
    cup.appendChild(ico);
  }

  const copy = document.createElement('span');
  copy.className = 'ach-toast-copy';
  const kicker = document.createElement('small');
  kicker.textContent = item.kicker;
  const title = document.createElement('b');
  title.className = 'ach-toast-title';
  title.textContent = item.title;
  copy.append(kicker, title);
  return [cup, copy];
}

function showNext(): void {
  const item = showing ? undefined : queue.shift();
  if (!item) return;
  showing = true;
  activeKey = toastKey(item);
  if (!el) {
    el = document.createElement('div');
    document.body.appendChild(el);
  }
  const toast = el;
  toast.replaceChildren(...buildToastNodes(item));
  toast.className = 'ach-toast';
  // перезапуск анимации
  void toast.offsetWidth;
  toast.className = 'ach-toast is-in';
  if (item.fanfare) playFanfare();
  setTimeout(() => {
    toast.className = 'ach-toast is-out';
  }, 4000);
  setTimeout(() => {
    toast.className = 'ach-toast';
    showing = false;
    activeKey = '';
    showNext();
  }, 4500);
}

/** Каждая плашка ждёт, пока уйдёт предыдущая; дубликаты и переполнение отсекаются. */
export function showToast(item: Toast): void {
  const key = toastKey(item);
  if (key === activeKey || queue.some((queued) => toastKey(queued) === key)) return;
  if (queue.length >= MAX_TOAST_QUEUE) queue.shift();
  queue.push(item);
  showNext();
}

export function onAchievementUnlock(item: { title: string; icon?: string }): void {
  showToast({ kicker: t('achUnlockToast'), fanfare: true, ...item });
}
