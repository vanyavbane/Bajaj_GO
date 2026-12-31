/* =========================================================================
 * ЦИКЛ: ВИЛЛИ, СТОППИ И ЗАНОС В ЗАЕЗДЕ
 * -------------------------------------------------------------------------
 * Правила и баланс — engine/ride/stunts.ts. Здесь их видно и слышно: шкала
 * баланса, раскачка у предела, очки за чистый трюк, удар колеса и переворот.
 * ========================================================================= */

import { playStuntSfx } from '../audio/foley.js';
import { playSfx } from '../audio/sfx.js';
import { pushEvent } from '../effects/feed.js';
import { meters, rubles } from '../engine/economy/money.js';
import type { VehicleHandlingProfile } from '../engine/ride/chassis.js';
import { noSlide, type SlideState, stepSlide } from '../engine/ride/slide.js';
import { balanceGauge, type StuntAsk, type StuntEnd, stepStunt } from '../engine/ride/stunts.js';
import { impulseLanding } from '../engine/ride/suspension.js';
import { buzz } from '../haptics.js';
import { type Key, t } from '../i18n/index.js';
import { G } from '../state.js';
import { crashGame } from '../ui/runEnd.js';

const $ = G.$;
const NAMES = { wheelie: 'feedWheelie', stoppie: 'feedStoppie' } as const satisfies Record<string, Key>;
/** Удар колеса о дорогу: столько скорости остаётся и столько секунд байк раскачивает. */
const SLAM_KEEP = 0.8;
const SLAM_WOBBLE_S = 0.5;
/** Перебор, который байк вытянул сам, стоит дороже: и скорости, и раскачки. */
const SAVE_KEEP = 0.6;
const SAVE_WOBBLE_S = 1.1;
/** Трюк дешевле этого — просто подскок: без плашки и очков. */
const MIN_POINTS = 5;
/** На этих метрах трюка игрока хвалят, не дожидаясь конца. */
const MILESTONES_M = [100, 250, 500, 1000];

let inDanger = false;

interface StuntControls {
  gas: boolean;
  brake: boolean;
  maxSpeed: number;
  profile: Readonly<VehicleHandlingProfile>;
  autoGas: boolean;
  trick: StuntAsk;
  grade: number;
  wind: number;
}

export function advanceStunt(dt: number, controls: StuntControls): void {
  const prevMode = G.stunt.mode;
  const before = prevMode === 'none' ? 0 : G.stunt.meters;
  G.stunt = stepStunt(G.stunt, { dt, speed: G.speed, airborne: G.jumpState.airborne, ...controls });
  if (G.stunt.mode !== prevMode && (G.stunt.mode === 'wheelie' || G.stunt.mode === 'stoppie')) {
    playStuntSfx(G.stunt.mode);
  }
  showBalance();
  if (G.stunt.end) land(G.stunt.end);
  else cheer(before);
}

function cheer(before: number): void {
  const { mode, meters: now } = G.stunt;
  if (mode !== 'wheelie' && mode !== 'stoppie') return;
  if (!MILESTONES_M.some((m) => before < m && now >= m)) return;
  buzz(15);
  playStuntSfx('milestone');
  pushEvent({ kind: 'land', value: meters(now), label: t(NAMES[mode]).toLowerCase(), key: 'stunt-meters' });
}

/** Шкала баланса. За опасной чертой байк ещё и водит из стороны в сторону. */
function showBalance(): void {
  const gauge = balanceGauge(G.stunt);
  const box = $('stunt-live');
  if (box.hidden !== !gauge) box.hidden = !gauge;
  const danger = !!gauge && gauge.at > gauge.danger;
  if (danger && !inDanger) buzz(25);
  if (danger !== inDanger) box.classList.toggle('danger', danger);
  inDanger = danger;
  if (!gauge) return;
  if (danger) G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer, 0.12);
  box.style.setProperty('--at', `${(gauge.at * 100).toFixed(1)}%`);
  box.style.setProperty('--zone-from', `${(gauge.zoneFrom * 100).toFixed(1)}%`);
  box.style.setProperty('--zone-to', `${(gauge.zoneTo * 100).toFixed(1)}%`);
  box.classList.toggle('in-zone', gauge.at >= gauge.zoneFrom && gauge.at <= gauge.zoneTo);
  box.style.setProperty('--danger', `${(gauge.danger * 100).toFixed(1)}%`);
  const name = t(G.stunt.mode === 'stoppie' ? NAMES.stoppie : NAMES.wheelie);
  const text = `${name} · ${meters(G.stunt.meters)} · ×${G.stunt.flow.toFixed(1)} · +${rubles(Math.round(G.stunt.points))}`;
  const label = $('stunt-live-text');
  if (label.textContent !== text) label.textContent = text;
}

let slide: SlideState = noSlide();
/** Непойманный занос бросает байк обратно: столько секунд раскачки. */
const SNAP_WOBBLE_S = 0.45;

export function resetSlide(): void {
  slide = noSlide();
}

export function trackSlide(now: Parameters<typeof stepSlide>[1]): void {
  const { state, end } = stepSlide(slide, now);
  slide = state;
  if (!end) return;
  if (end.how === 'snap') G.jumpState.wobbleTimer = Math.max(G.jumpState.wobbleTimer, SNAP_WOBBLE_S);
  else if (end.how === 'caught') playStuntSfx('caught');
  if (end.points < MIN_POINTS) return;
  G.score += end.points;
  pushEvent({
    kind: end.how === 'snap' ? 'hard' : 'land',
    value: `+${rubles(end.points)}`,
    label: `${t(end.how === 'caught' ? 'feedSlideCaught' : 'feedSlide')} · ${meters(end.meters)}`,
    key: 'slide',
  });
}

function land(end: StuntEnd): void {
  if (end.how === 'flip') {
    crashGame(G.speed);
    return;
  }
  const saved = end.how === 'saved';
  const slam = end.how === 'slam' || saved;
  if (slam) {
    G.speed *= saved ? SAVE_KEEP : SLAM_KEEP;
    G.jumpState.wobbleTimer = saved ? SAVE_WOBBLE_S : SLAM_WOBBLE_S;
    playSfx('jump_land');
  } else if (end.how === 'soft' && end.points >= MIN_POINTS) {
    playStuntSfx('soft');
  }
  if (!G.jumpState.airborne) G.suspension = impulseLanding(G.suspension, slam ? -8 : -3, slam);
  if (saved) pushEvent({ kind: 'hard', value: t('feedBarely'), label: t('feedBarelyStunt') });
  if (end.points < MIN_POINTS) return;
  G.score += end.points;
  pushEvent({
    kind: slam ? 'hard' : 'land',
    value: `+${rubles(end.points)}`,
    label: `${slam ? t('feedWheelHit') : t(NAMES[end.mode]).toLowerCase()}${end.how === 'soft' ? `, ${t('feedSoft')}` : ''} · ${meters(end.meters)}`,
    long: end.points >= 100,
  });
}
