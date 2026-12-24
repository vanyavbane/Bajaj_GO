/* =========================================================================
 * ТРАФИК: РЕПЛИКИ НАД МАШИНАМИ
 * -------------------------------------------------------------------------
 * Водитель коротко кричит, когда открывает дверь, кидает мусор, когда его
 * подрезали или ослепили дальним. Одна машина — один пузырь; их не больше
 * BUBBLES. Картинка фразы рисуется один раз и дальше общая.
 * ========================================================================= */
import * as THREE from 'three';
import { fxRandom } from '../engine/random.js';
import type { TrafficCar } from '../game-state.d.ts';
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
const FADE_S = 0.3;
/** Дальше этого не прочитать, метры. */
const VIEW_M = 110;
/** Как часто водители отзываются на проезд вплотную: на каждый — это уже шум. */
const CLOSE_CHANCE = 0.35;
/** Высота пузыря: не меньше метров и не меньше доли расстояния, иначе вдали не прочитать. */
const MIN_HEIGHT_M = 0.55;
const HEIGHT_PER_M = 0.07;

interface Bubble {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  car: TrafficCar | null;
  life: number;
  aspect: number;
}

const bubbles: Bubble[] = [];
const pictures = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();

const FONT = '700 44px "Fira Sans Condensed", "Arial Narrow", Arial, sans-serif';
const HEIGHT_PX = 96;
const BODY_PX = 76;

function pictureOf(text: string): { texture: THREE.CanvasTexture; aspect: number } {
  const ready = pictures.get(text);
  if (ready) return ready;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = FONT;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 52;
  canvas.height = HEIGHT_PX;
  // Смена размера сбрасывает настройки холста.
  ctx.font = FONT;
  ctx.fillStyle = '#e6e9ee';
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, BODY_PX - 4, 20);
  ctx.fill();
  const mid = canvas.width / 2;
  ctx.beginPath();
  ctx.moveTo(mid - 14, BODY_PX - 4);
  ctx.lineTo(mid + 14, BODY_PX - 4);
  ctx.lineTo(mid, HEIGHT_PX - 2);
  ctx.fill();
  ctx.fillStyle = '#14181f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, mid, BODY_PX / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const picture = { texture, aspect: canvas.width / HEIGHT_PX };
  pictures.set(text, picture);
  return picture;
}

function freeBubble(): Bubble {
  const free = bubbles.find((bubble) => !bubble.car);
  if (free) return free;
  if (bubbles.length >= BUBBLES) return bubbles.reduce((a, b) => (a.life < b.life ? a : b));
  const material = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const sprite = new THREE.Sprite(material);
  sprite.center.set(0.5, 0);
  sprite.visible = false;
  G.scene.add(sprite);
  const bubble = { sprite, material, car: null, life: 0, aspect: 1 };
  bubbles.push(bubble);
  return bubble;
}

/** Водитель машины говорит фразу на тему. Уже говорящий не перебивает себя. */
export function say(car: TrafficCar, topic: Topic): void {
  if (bubbles.some((bubble) => bubble.car === car)) return;
  if (topic === 'close' && fxRandom() > CLOSE_CHANCE) return;
  const lines = LINES[topic];
  const { texture, aspect } = pictureOf(lines[Math.floor(fxRandom() * lines.length)]!);
  const bubble = freeBubble();
  Object.assign(bubble, { car, life: LIFE_S, aspect });
  bubble.material.map = texture;
  bubble.material.needsUpdate = true;
}

function silence(bubble: Bubble): void {
  bubble.car = null;
  bubble.sprite.visible = false;
}

export function updateSpeech(dt: number): void {
  for (const bubble of bubbles) {
    const { car, sprite } = bubble;
    if (!car) continue;
    bubble.life -= dt;
    if (bubble.life <= 0 || !car.active || car.motoCrash) {
      silence(bubble);
      continue;
    }
    const at = car.model.root.position;
    const dist = at.distanceTo(G.camera.position);
    sprite.visible = car.model.root.visible && dist < VIEW_M;
    const height = Math.max(MIN_HEIGHT_M, dist * HEIGHT_PER_M);
    sprite.position.set(at.x, at.y + car.model.roofHeight + 0.35, at.z);
    sprite.scale.set(height * bubble.aspect, height, 1);
    bubble.material.opacity = Math.min(1, bubble.life / FADE_S);
  }
}

export function resetSpeech(): void {
  bubbles.forEach(silence);
}
