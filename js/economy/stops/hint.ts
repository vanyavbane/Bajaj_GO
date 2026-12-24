/* =========================================================================
 * ОСТАНОВКИ: ПОДСКАЗКА И ВЪЕЗД
 * -------------------------------------------------------------------------
 * Подсказка о ближайшей остановке впереди (быстро/медленно) и въезд в зону:
 * медленнее 50 км/ч через неё — меню остановки (onStopEntered).
 * ========================================================================= */
import { EXIT_ENTER_SPEED, EXIT_ZONE_LENGTH, exitBoxCenter } from '../../engine/ride/rules.js';
import { meters } from '../../engine/economy/money.js';
import { G } from '../../state.js';
import {
  EXIT_HINT_ICONS,
  EXIT_HINT_LABELS,
  RESTAURANTS,
  formatClock,
  isRestaurantExit,
  restaurantIndex,
} from '../catalog.js';
import { createOrder } from '../orders.js';
import { showEcoToast } from '../overlay.js';
import { eco } from '../store.js';
import { type ExitStop, exitPool, showWorkerSpeech } from './models.js';
import { playTone } from '../../audio/sfx.js';
import { spawnOverflyParticles } from '../../effects/particles.js';
import { lerp, smoothstep } from '../../engine/math.js';
import { todCycleTime } from '../../atmosphere.js';

const $ = G.$;

/** Подсказка о ближайшей остановке видна за столько метров. */
const EXIT_HINT_RANGE = 160;

let exitHintKey = '';

/** Что делать, когда байк медленно проехал зону остановки. Подключает index.ts. */
let enterStop: (exit: ExitStop) => void = () => {};

export function onStopEntered(fn: (exit: ExitStop) => void): void {
  enterStop = fn;
}

/** Уровень свечения зон: 0.45 днём, 1.0 ночью (закат — плавный переход). */
export function getExitGlowLevel(): number {
  const t = todCycleTime;
  if (t < 0.25) return 0.45;
  if (t < 0.4) return lerp(0.45, 0.8, smoothstep(0.25, 0.4, t));
  if (t < 0.55) return lerp(0.8, 1, smoothstep(0.4, 0.55, t));
  if (t < 0.82) return 1;
  return lerp(1, 0.45, smoothstep(0.82, 0.98, t));
}

function nearestExitAhead(): { exit: ExitStop; dist: number } | null {
  let best: ExitStop | null = null;
  let bestDist = Infinity;
  for (const e of exitPool) {
    if (e.used) continue;
    // Если заказ уже везём, ресторан не отвлекает подсказкой.
    if (isRestaurantExit(e.type) && eco.order) continue;
    const dist = exitBoxCenter(e.s) - G.playerS;
    if (dist < -EXIT_ZONE_LENGTH * 0.5 || dist > EXIT_HINT_RANGE) continue;
    if (dist < bestDist) {
      best = e;
      bestDist = dist;
    }
  }
  return best ? { exit: best, dist: bestDist } : null;
}

function hideExitHint(): void {
  if (!exitHintKey) return;
  $('exit-hint').className = '';
  exitHintKey = '';
}

export function refreshExitHint(): void {
  if (!G.started || G.ended || G.uiModal || G.paused) {
    hideExitHint();
    return;
  }
  const ahead = nearestExitAhead();
  if (!ahead) {
    hideExitHint();
    return;
  }
  const exit = ahead.exit;
  const isFood = isRestaurantExit(exit.type);
  // Глазом: что, где и сколько; ниже — одно действие. Скорость — на спидометре.
  const dist = Math.max(0, Math.round(ahead.dist / 10) * 10);
  const title = `${EXIT_HINT_LABELS[exit.type]} → ${dist} м`;
  const slow = isFood || G.speed < EXIT_ENTER_SPEED;
  const how = isFood ? 'хватай на ходу!' : slow ? 'съезжай' : `тормози до ${EXIT_ENTER_SPEED}`;
  const key = `${exit.type}|${title}|${slow ? 1 : 0}`;
  if (key === exitHintKey) return;
  exitHintKey = key;
  $('exit-hint-ico').setAttribute('name', EXIT_HINT_ICONS[exit.type]);
  $('exit-hint-text').textContent = title;
  $('exit-hint-how').textContent = how;
  $('exit-hint').className = `show${isFood ? '' : ' service'}${slow ? ' slow' : ' fast'}`;
}

/** Короткий двухнотный отклик при въезде в зону остановки. */
function playExitChime(isFood: boolean): void {
  const base = isFood ? 660 : 520;
  playTone({ freq: base, dur: 0.18, type: 'sine', level: 0.07 });
  playTone({ freq: base * 1.5, dur: 0.18, type: 'sine', level: 0.07, delay: 0.075 });
}

/** Захват заказа из ресторана прямо на ходу — без торможения и всплывающего меню. */
export function grabRestaurantOrder(exit: ExitStop): void {
  if (eco.order) return;
  const idx = restaurantIndex(exit.type);
  if (idx < 0) return;
  const r = RESTAURANTS[idx]!;
  exit.used = true;
  exit.zoneFlash = 1;
  exit.workerBag.visible = false;
  showWorkerSpeech(exit, 'grab');
  hideExitHint();
  playExitChime(true);
  spawnOverflyParticles(G.bikeRoot.position);
  try {
    navigator.vibrate?.(18);
  } catch {
    /* браузер без виброотклика */
  }
  const next = createOrder(r.name);
  showEcoToast(formatClock(next.timeLimit), false, `${r.name} · ${meters(next.remainingM)}`);
}

export function openExitFromBox(exit: ExitStop): void {
  exit.used = true;
  exit.zoneFlash = 1;
  hideExitHint();
  playExitChime(isRestaurantExit(exit.type));
  enterStop(exit);
}
