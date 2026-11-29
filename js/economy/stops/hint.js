/* =========================================================================
 * ОСТАНОВКИ: ПОДСКАЗКА И ВЪЕЗД
 * -------------------------------------------------------------------------
 * Подсказка о ближайшей остановке впереди (быстро/медленно) и въезд в зону:
 * медленнее 50 км/ч через неё — меню остановки (onStopEntered).
 * ========================================================================= */
import { meters } from '../../engine/economy/money.js';
import { EXIT_ENTER_SPEED, EXIT_ZONE_LENGTH, exitBoxCenter } from '../../engine/ride/rules.js';
import { G } from '../../state.js';
import { EXIT_HINT_ICONS, EXIT_HINT_LABELS, isRestaurantExit } from '../catalog.js';
import { exitPool } from './models.js';

const $ = G.$;

const lerp = G.lerp;

/** Подсказка о ближайшей остановке видна за столько метров. */
const EXIT_HINT_RANGE = 160;

let exitHintKey = '';

/**
 * Что делать, когда байк медленно проехал зону остановки. Подключает index.js.
 * @type {(exit: object) => void}
 */
let enterStop = () => {};

/** @param {(exit: object) => void} fn */
export function onStopEntered(fn) {
  enterStop = fn;
}

/** Уровень свечения зон: 0.45 днём, 1.0 ночью (закат — плавный переход). */
export function getExitGlowLevel() {
  const t = G.todCycleTime;
  if (t < 0.25) return 0.45;
  if (t < 0.4) return lerp(0.45, 0.8, G.smoothstep(0.25, 0.4, t));
  if (t < 0.55) return lerp(0.8, 1, G.smoothstep(0.4, 0.55, t));
  if (t < 0.82) return 1;
  return lerp(1, 0.45, G.smoothstep(0.82, 0.98, t));
}

function nearestExitAhead() {
  let best = null;
  let bestDist = Infinity;
  for (const e of exitPool) {
    if (e.used) continue;
    const dist = exitBoxCenter(e.s) - G.playerS;
    if (dist < -EXIT_ZONE_LENGTH * 0.5 || dist > EXIT_HINT_RANGE) continue;
    if (dist < bestDist) {
      best = e;
      bestDist = dist;
    }
  }
  return best ? { exit: best, dist: bestDist } : null;
}

function hideExitHint() {
  if (!exitHintKey) return;
  $('exit-hint').className = '';
  exitHintKey = '';
}

export function refreshExitHint() {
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
  const sideWord = exit.side > 0 ? 'справа' : 'слева';
  const title = `${EXIT_HINT_LABELS[exit.type]} · ${sideWord.toUpperCase()} · ${meters(Math.max(0, ahead.dist))}`;
  const slow = G.speed < EXIT_ENTER_SPEED;
  const how = slow
    ? `${Math.round(G.speed)} км/ч · можно съехать`
    : `${Math.round(G.speed)} км/ч · сбрось ниже ${EXIT_ENTER_SPEED}`;
  const key = `${exit.type}|${title}|${slow ? 1 : 0}|${Math.round(G.speed)}`;
  if (key === exitHintKey) return;
  exitHintKey = key;
  $('exit-hint-ico').setAttribute('name', EXIT_HINT_ICONS[exit.type]);
  $('exit-hint-text').textContent = title;
  $('exit-hint-how').textContent = how;
  $('exit-hint').className = 'show' + (isRestaurantExit(exit.type) ? '' : ' service') + (slow ? ' slow' : ' fast');
}

export function openExitFromBox(exit) {
  exit.used = true;
  exit.zoneFlash = 1;
  hideExitHint();
  G.playExitChime(isRestaurantExit(exit.type));
  enterStop(exit);
}
