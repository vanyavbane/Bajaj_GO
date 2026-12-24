/* =========================================================================
 * ТРАФИК: РЕПЛИКИ НАД МАШИНАМИ
 * -------------------------------------------------------------------------
 * Водитель коротко кричит, когда открывает дверь, кидает мусор, когда его
 * подрезали или ослепили дальним. Одна машина — один пузырь; их не больше
 * BUBBLES. Сам пузырь — render/speechBubble.ts.
 * ========================================================================= */
import { fxRandom } from '../engine/random.js';
import type { TrafficCar } from '../game-state.d.ts';
import { createSpeechBubble, hush, type SpeechBubble, speak, stepBubble } from '../render/speechBubble.js';
import { G } from '../state.js';

const LINES = {
  door: ['Щас, выйду!', 'Чё встали?!', 'Э, земляк!', 'Воздухом подышу', 'Кто сигналил?'],
  doorHit: ['Моя дверь!', 'Глаза разуй!', 'Кто платить будет?'],
  trash: ['Лови!', 'Урны нет, извини', 'Подержи-ка'],
  kettlebell: ['Качайся, брат!', 'Держи пятнашку!'],
  hitKettlebell: ['Гиря?! Серьёзно?!', 'Моя машина!', 'Кто кинул?!', 'А если бы в голову?!'],
  hitTrash: ['Фу, что это?!', 'Свинья!', 'Я только помыл!'],
  close: ['Куда прёшь?!', 'Э, аккуратней!', 'Зеркала купи!', 'Бессмертный?', 'Самокатчик!'],
  beam: ['Да вижу я, вижу!', 'Сам себе моргни!', 'Уступаю, уступаю'],
} as const;
type Topic = keyof typeof LINES;

const BUBBLES = 4;
const LIFE_S = 2.4;
/** Как часто водители отзываются на проезд вплотную: на каждый — это уже шум. */
const CLOSE_CHANCE = 0.35;
const LOOK = { fill: '#e6e9ee', ink: '#14181f' };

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
  const lines = LINES[topic];
  const bubble = freeBubble();
  bubble.car = car;
  speak(bubble, lines[Math.floor(fxRandom() * lines.length)]!, LIFE_S, LOOK);
}

function silence(bubble: DriverBubble): void {
  bubble.car = null;
  hush(bubble);
}

export function updateSpeech(dt: number): void {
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
  bubbles.forEach(silence);
}
