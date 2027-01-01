/* =========================================================================
 * ТРАФИК: РЕПЛИКИ НАД МАШИНАМИ
 * -------------------------------------------------------------------------
 * Водитель коротко кричит, когда открывает дверь, кидает мусор, когда его
 * подрезали или ослепили дальним. Одна машина — один пузырь; их не больше
 * BUBBLES. Сам пузырь — render/speechBubble.ts.
 * ========================================================================= */
import { fxRandom } from '../engine/random.js';
import { isKnockedOver } from '../engine/traffic/oncoming.js';
import type { TrafficCar } from '../game-state.d.ts';
import type { Key } from '../i18n/index.js';
import { oneOf } from '../i18n/lines.js';
import { createSpeechBubble, hush, type SpeechBubble, speak, stepBubble } from '../render/speechBubble.js';
import { G } from '../state.js';

const LINES = {
  door: 'sayDoor',
  doorHit: 'sayDoorHit',
  trash: 'sayTrash',
  kettlebell: 'sayKettlebell',
  hitKettlebell: 'sayHitKettlebell',
  hitTrash: 'sayHitTrash',
  close: 'sayClose',
  beam: 'sayBeam',
  horn: 'sayHorn',
} as const satisfies Record<string, Key>;
type Topic = keyof typeof LINES;

const BUBBLES = 4;
const LIFE_S = 2.4;
/** Как часто водители отзываются на проезд вплотную: на каждый — это уже шум. */
const CLOSE_CHANCE = 0.35;
/** Минимальная пауза между реакциями потока на гудок, с. */
const HORN_COOLDOWN_S = 1.4;
/** Окно слышимости гудка по одометру относительно байка, м. */
const HORN_BEHIND_M = -12;
const HORN_AHEAD_M = 55;
const LOOK = { fill: '#e6e9ee', ink: '#14181f' };

let hornCooldown = 0;

interface DriverBubble extends SpeechBubble {
  car: TrafficCar | null;
}

const bubbles: DriverBubble[] = [];

function freeBubble(): DriverBubble {
  const free = bubbles.find((bubble) => !bubble.car);
  if (free) return free;
  if (bubbles.length >= BUBBLES) return bubbles.reduce((a, b) => (a.life < b.life ? a : b));
  const bubble = { ...createSpeechBubble(G.scene), car: null };
  bubbles.push(bubble);
  return bubble;
}

/** Водитель машины говорит фразу на тему. Уже говорящий не перебивает себя. */
export function say(car: TrafficCar, topic: Topic): void {
  if (bubbles.some((bubble) => bubble.car === car)) return;
  if (topic === 'close' && fxRandom() > CLOSE_CHANCE) return;
  const bubble = freeBubble();
  bubble.car = car;
  speak(bubble, oneOf(LINES[topic]), LIFE_S, LOOK);
}

function silence(bubble: DriverBubble): void {
  bubble.car = null;
  hush(bubble);
}

/** Ближайшие водители отзываются на гудок игрока (клавиша H). */
export function reactToHorn(): void {
  if (hornCooldown > 0 || !G.started || G.ended || G.paused || G.uiModal) return;
  let closest: TrafficCar | null = null;
  let bestDist = Infinity;
  for (const car of G.trafficPool) {
    if (!car.active || car.s == null || car.motoCrash || car.scooterCrash || isKnockedOver(car.oncoming)) continue;
    const ahead = car.s - G.playerS;
    if (ahead < HORN_BEHIND_M || ahead > HORN_AHEAD_M) continue;
    const dist = Math.abs(ahead);
    if (dist < bestDist) {
      bestDist = dist;
      closest = car;
    }
  }
  if (!closest) return;
  hornCooldown = HORN_COOLDOWN_S;
  say(closest, 'horn');
}

export function updateSpeech(dt: number): void {
  if (hornCooldown > 0) hornCooldown = Math.max(0, hornCooldown - dt);
  for (const bubble of bubbles) {
    const { car, sprite } = bubble;
    if (!car) continue;
    const { root, roofHeight } = car.model;
    sprite.position.set(root.position.x, root.position.y + roofHeight + 0.35, root.position.z);
    stepBubble(bubble, dt, G.camera.position);
    if (!root.visible) sprite.visible = false;
    if (bubble.life <= 0 || !car.active || car.motoCrash) silence(bubble);
  }
}

export function resetSpeech(): void {
  hornCooldown = 0;
  bubbles.forEach(silence);
}
