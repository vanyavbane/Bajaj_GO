/* =========================================================================
 * СЧЁТЧИКИ ЗАЕЗДА
 * -------------------------------------------------------------------------
 * Прыжки, комбо, чирки и метры в тоннеле. Одно событие считается здесь один
 * раз и сразу идёт и в окно смерти, и в достижения (js/playerStats.ts).
 *   прыжок — посадка с трамплина, кроме жёсткой;
 *   комбо  — каждая плашка «×N комбо» за проезд вплотную;
 *   чирк   — касание борта машины или кромки дороги; пока байк трётся о
 *            кромку не отрываясь, это один чирк.
 * ========================================================================= */
import {
  createHistory,
  finishHistory,
  recordHistory,
  type RunCounters,
  type RunHistory,
} from './engine/ride/runHistory.js';
import { COMBO_WINDOW } from './engine/ride/rules.js';
import { trackChirk, trackMaxCombo, trackTunnelDistance } from './playerStats.js';
import { G } from './state.js';

/** Столько секунд без касания кромки — и следующее касание уже новый чирк. */
const EDGE_RELEASE_S = 0.6;

let jumps = 0;
let combos = 0;
let chirks = 0;
/** Текущая серия проездов вплотную: множит очки за дистанцию. */
export let comboCount = 0;
let comboTimer = 0;
let sinceEdge = EDGE_RELEASE_S;
let history: RunHistory = createHistory();

export function resetRunStats(): void {
  jumps = 0;
  combos = 0;
  chirks = 0;
  comboCount = 0;
  comboTimer = 0;
  sinceEdge = EDGE_RELEASE_S;
  history = createHistory();
}

export function runCounters(): RunCounters {
  return { distanceKm: G.distance, jumps, combos, chirks };
}

export function noteJump(): void {
  jumps += 1;
}

/** Проезд вплотную: серия растёт. Возвращает её длину. */
export function extendCombo(): number {
  combos += 1;
  comboCount += 1;
  comboTimer = COMBO_WINDOW;
  trackMaxCombo(comboCount);
  return comboCount;
}

/** Серия гаснет, если давно не было проезда вплотную. */
export function tickCombo(dt: number): void {
  if (comboTimer <= 0) return;
  comboTimer -= dt;
  if (comboTimer <= 0) comboCount = 0;
}

export function noteChirk(): void {
  chirks += 1;
  trackChirk();
}

/** Каждый шаг руля: трётся ли байк о кромку. */
export function noteEdge(scraping: boolean, dt: number): void {
  if (scraping && sinceEdge >= EDGE_RELEASE_S) noteChirk();
  sinceEdge = scraping ? 0 : sinceEdge + dt;
}

/** Шаг заезда. На паузе не вызывается, поэтому время графика — время езды. */
export function tickRunStats(dt: number, inTunnel: boolean): void {
  if (inTunnel) trackTunnelDistance((G.speed * dt) / 3.6);
  recordHistory(history, dt, runCounters());
}

export function runTimeline(): { seconds: number; points: RunCounters[] } {
  return { seconds: history.time, points: finishHistory(history, runCounters()) };
}
