/* =========================================================================
 * ОСТАНОВКИ: ПОДСКАЗКА И ВЪЕЗД
 * -------------------------------------------------------------------------
 * Подсказка о ближайшей остановке впереди и въезд в её зону. Что будет дальше
 * (меню, заказ, скорая), решает подписчик onStopEntered.
 * ========================================================================= */

import { playTone } from '../../audio/sfx.js';
import { selectedBike } from '../../catalog.js';
import { meters } from '../../engine/economy/money.js';
import { lerp, smoothstep } from '../../engine/math.js';
import { EXIT_ENTER_SPEED, EXIT_ZONE_LENGTH, exitBoxCenter } from '../../engine/ride/rules.js';
import { isWalkerBike } from '../../engine/ride/walker.js';
import { todCycleTime } from '../../environment/atmosphere.js';
import { type Key, t } from '../../i18n/index.js';
import { isRiding } from '../../riding.js';
import { G } from '../../state.js';
import { EXIT_HINT_ICONS, isHospitalExit, isRestaurantExit, RESTAURANTS, restaurantIndex } from '../catalog.js';
import { eco } from '../store.js';
import { type ExitStop, exitPool } from './models.js';

const $ = G.$;

/** Пешему мотоциклисту доступны только рестораны и больница (без АЗС, СТО и тюнинга). */
function isStopAvailableForVehicle(type: ExitStop['type']): boolean {
  if (!isWalkerBike(selectedBike())) return true;
  return isRestaurantExit(type) || isHospitalExit(type);
}

/** Рестораны отдают заказ на ходу и только свободному курьеру, остальные ждут медленных. */
export function canEnterStop(type: ExitStop['type']): boolean {
  if (!isStopAvailableForVehicle(type)) return false;
  return isRestaurantExit(type) ? !eco.order : G.speed < EXIT_ENTER_SPEED;
}

/** Подсказка о ближайшей остановке видна за столько метров. */
const EXIT_HINT_RANGE = 160;

let exitHintKey = '';

/** Что делать, когда байк въехал в зону остановки. Подключает index.ts. */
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
    if (e.used || !isStopAvailableForVehicle(e.type)) continue;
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

const SERVICE_NAMES: Record<string, Key> = {
  fuel: 'stopExitLabelFuel',
  sto: 'stopExitLabelSto',
  tuning: 'stopExitLabelTuning',
  hospital: 'stopExitLabelHospital',
};

/** Название ресторана — бренд, не переводится. */
function stopName(type: ExitStop['type']): string {
  const key = SERVICE_NAMES[type];
  return key ? t(key) : (RESTAURANTS[restaurantIndex(type)]?.name ?? '');
}

function hideExitHint(): void {
  if (!exitHintKey) return;
  $('exit-hint').className = '';
  exitHintKey = '';
}

export function refreshExitHint(): void {
  if (!isRiding()) {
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
  const title = `${stopName(exit.type)} → ${meters(dist)}`;
  const slow = canEnterStop(exit.type);
  const how = isFood ? t('exitGrab') : slow ? t('exitSlow') : t('exitBrake', { speed: EXIT_ENTER_SPEED });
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

/** Байк проехал зону: вспышка, звук и дальше решает onStopEntered. */
export function openExitFromBox(exit: ExitStop): void {
  exit.used = true;
  exit.zoneFlash = 1;
  hideExitHint();
  playExitChime(isRestaurantExit(exit.type));
  enterStop(exit);
}
