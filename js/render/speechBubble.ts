/* =========================================================================
 * РЕНДЕР: ПУЗЫРЬ РЕЧИ
 * -------------------------------------------------------------------------
 * Общий для водителей и работников ресторанов. Кто и что говорит, решают они;
 * здесь картинка фразы, срок жизни и размер, при котором её видно издалека.
 * ========================================================================= */
import * as THREE from 'three';

export interface BubbleLook {
  fill: string;
  ink: string;
  border?: string;
}

export interface SpeechBubble {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  /** Сколько секунд ещё висит; 0 — молчит. */
  life: number;
  aspect: number;
}

const FADE_S = 0.3;
/** Дальше этого не прочитать, метры. */
const VIEW_M = 110;
/** Высота — доля расстояния: на экране пузырь одного размера и вдали, и вплотную. */
const HEIGHT_PER_M = 0.07;

const FONT = '700 44px "Fira Sans Condensed", "Arial Narrow", Arial, sans-serif';
const HEIGHT_PX = 96;
const BODY_PX = 76;

interface Picture {
  texture: THREE.CanvasTexture;
  aspect: number;
}

/** Фраза рисуется один раз и дальше общая. */
const pictures = new Map<string, Picture>();

function pictureOf(text: string, { fill, ink, border }: BubbleLook): Picture {
  const key = `${fill}|${text}`;
  const ready = pictures.get(key);
  if (ready) return ready;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = FONT;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 52;
  canvas.height = HEIGHT_PX;
  // Смена размера сбрасывает настройки холста.
  ctx.font = FONT;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, BODY_PX - 4, 20);
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  const mid = canvas.width / 2;
  ctx.beginPath();
  ctx.moveTo(mid - 14, BODY_PX - 4);
  ctx.lineTo(mid + 14, BODY_PX - 4);
  ctx.lineTo(mid, HEIGHT_PX - 2);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  // Холст вне страницы не знает её направления: на иврите знаки в конце фразы стоят слева.
  ctx.direction = document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, mid, BODY_PX / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const picture = { texture, aspect: canvas.width / HEIGHT_PX };
  pictures.set(key, picture);
  return picture;
}

export function createSpeechBubble(parent: THREE.Object3D): SpeechBubble {
  const material = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const sprite = new THREE.Sprite(material);
  // Точка опоры — хвостик внизу.
  sprite.center.set(0.5, 0);
  sprite.visible = false;
  parent.add(sprite);
  return { sprite, material, life: 0, aspect: 1 };
}

export function speak(bubble: SpeechBubble, text: string, lifeS: number, look: BubbleLook): void {
  const { texture, aspect } = pictureOf(text, look);
  bubble.material.map = texture;
  bubble.material.needsUpdate = true;
  bubble.life = lifeS;
  bubble.aspect = aspect;
}

export function hush(bubble: SpeechBubble): void {
  bubble.life = 0;
  bubble.sprite.visible = false;
}

const at = new THREE.Vector3();

/** Кадр: срок, размер и видимость. Молчащий пузырь скрыт. */
export function stepBubble(bubble: SpeechBubble, dt: number, eye: THREE.Vector3): void {
  if (bubble.life <= 0) return;
  bubble.life -= dt;
  if (bubble.life <= 0) {
    hush(bubble);
    return;
  }
  const dist = bubble.sprite.getWorldPosition(at).distanceTo(eye);
  const height = dist * HEIGHT_PER_M;
  bubble.sprite.visible = dist < VIEW_M;
  bubble.sprite.scale.set(height * bubble.aspect, height, 1);
  bubble.material.opacity = Math.min(1, bubble.life / FADE_S);
}
