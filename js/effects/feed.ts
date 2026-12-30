import { playTone } from '../audio/sfx.js';
import { G } from '../state.js';

export interface FeedEvent {
  kind?: string;
  value: string;
  label?: string;
  key?: string;
  level?: number;
  long?: boolean;
  silent?: boolean;
}

interface FeedItem {
  el: HTMLElement;
  life: number;
  key: string;
}

/*
 * Лента событий заезда. Событие — одна плашка «значение + подпись»: крупное
 * значение («+120 ₽», «×5») читается краем глаза, подпись — не больше двух
 * слов. Плашка висит FEED_LIFE секунд (важные — дольше); событие с тем же
 * `key` не добавляет новую плашку, а обновляет старую и продлевает её.
 */
const FEED_LIFE = 3.6;
const FEED_LIFE_LONG = 5;
const FEED_OUT = 0.35;
const FEED_MAX = 3;
const feedItems: FeedItem[] = [];

function feedTone(freq: number, dur: number, type: OscillatorType, level: number, delay?: number): void {
  playTone({ freq, dur, type, level, delay });
}

function playFeedSound(kind: string, level: number): void {
  if (kind === 'land') {
    feedTone(520, 0.16, 'sine', 0.035);
    feedTone(780, 0.18, 'sine', 0.025, 0.08);
    return;
  }
  if (kind === 'hard') {
    feedTone(180, 0.22, 'sine', 0.08);
    feedTone(110, 0.26, 'triangle', 0.06, 0.06);
    return;
  }
  if (kind === 'upgrade') {
    feedTone(523, 0.14, 'sine', 0.06);
    feedTone(659, 0.14, 'sine', 0.05, 0.09);
    feedTone(784, 0.2, 'sine', 0.05, 0.18);
    return;
  }
  if (kind === 'remove' || kind === 'bad') {
    feedTone(392, 0.12, 'sine', 0.05);
    feedTone(262, 0.2, 'sine', 0.05, 0.08);
    return;
  }
  feedTone(360 + Math.min(level, 6) * 70, 0.12, 'triangle', 0.07);
}

export function pushEvent(ev: FeedEvent): void {
  const kind = ev.kind || 'combo';
  if (!ev.silent) playFeedSound(kind, ev.level || 1);
  const feed = G.$('event-feed');
  const life = ev.long ? FEED_LIFE_LONG : FEED_LIFE;
  const key = ev.key || '';
  let item = key ? feedItems.find((it) => it.key === key) : undefined;
  if (!item) {
    const el = document.createElement('div');
    el.className = 'feed-item ' + kind;
    feed.appendChild(el);
    item = { el, life, key };
    feedItems.push(item);
    while (feedItems.length > FEED_MAX) feedItems.shift()?.el.remove();
    requestAnimationFrame(() => el.classList.add('in'));
  } else {
    item.life = life;
    item.el.className = 'feed-item in ' + kind;
    item.el.classList.remove('bump');
    void item.el.offsetWidth;
    item.el.classList.add('bump');
  }
  const valEl = document.createElement('b');
  valEl.textContent = ev.value;
  if (ev.label) {
    const labelEl = document.createElement('span');
    labelEl.textContent = ev.label;
    item.el.replaceChildren(valEl, labelEl);
  } else {
    item.el.replaceChildren(valEl);
  }
}

export function tickFeed(dt: number): void {
  if (G.uiModal || G.paused) return;
  for (let i = feedItems.length - 1; i >= 0; i--) {
    const it = feedItems[i];
    it.life -= dt;
    if (it.life <= FEED_OUT) it.el.classList.remove('in');
    if (it.life > 0) continue;
    it.el.remove();
    feedItems.splice(i, 1);
  }
}

export function clearFeed(): void {
  feedItems.length = 0;
  G.$('event-feed').replaceChildren();
}
