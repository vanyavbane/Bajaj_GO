/* =========================================================================
 * ОСТАНОВКИ: ЗДАНИЕ РЕСТОРАНА И РАБОТНИК
 * -------------------------------------------------------------------------
 * Большое здание у обочины, козырёк выдачи и работник, который машет пакетом
 * и окликает курьера. О заказах и деньгах не знает: ему говорят, когда звать
 * и когда пакет отдан.
 * ========================================================================= */
import * as THREE from 'three';
import { fxRandom } from '../../engine/random.js';
import { mergeStatic } from '../../mergeStatic.js';
import { type SpeechBubble, createSpeechBubble, hush, speak, stepBubble } from '../../render/speechBubble.js';

export interface Restaurant {
  root: THREE.Group;
  /** Фирменный цвет: полосы здания и форма работника. */
  accentMat: THREE.MeshStandardMaterial;
  uniformMat: THREE.MeshStandardMaterial;
  arm: THREE.Group;
  bag: THREE.Object3D;
  bubble: SpeechBubble;
}

const CALL_LINES = [
  'Эй, горячий заказ!',
  'Хватай на ходу, брат!',
  'Пицца стынет, газуй!',
  'Готово! Лови пакет!',
  'Курьер, забирай скорее!',
  'С пылу с жару, лови!',
  'Без остановки, хватай!',
  'Заказ горит, налетай!',
] as const;

const GRAB_LINES = [
  'Жми на газ!',
  'Только не урони!',
  'Клиент ждёт, лети!',
  'Удачи на трассе!',
  'Красава, жги!',
  'Давай, по газам!',
] as const;

const CALL_S = 3.6;
const GRAB_S = 2.4;
const LOOK = { fill: '#fff4d8', ink: '#181410', border: '#d49a2a' };
/** Как машет: пока ждёт и когда пакет уже забрали. */
const WAVE = { waiting: { amp: 0.22, rate: 6.5 }, served: { amp: 0.35, rate: 10 } };

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** Большое здание ресторана у обочины + навес выдачи + машущий работник с пакетом и репликой. */
export function buildRestaurant(signMat: THREE.Material): Restaurant {
  const scene = new THREE.Group();
  const staticPart = new THREE.Group();
  scene.add(staticPart);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.85, metalness: 0.08 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x22262d, roughness: 0.9, metalness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.8, metalness: 0.2 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffe6b3,
    emissive: 0xffb74d,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.65, metalness: 0.4 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xffca28,
    emissive: 0x553800,
    emissiveIntensity: 0.28,
    roughness: 0.42,
    metalness: 0.15,
  });
  accentMat.userData.noPalette = true;

  // Большой двухэтажный корпус ресторана справа от кармана (x = +4.2..+14.2, высота 7.4 м, длина 18 м).
  addBox(staticPart, 10.2, 1.1, 18.4, baseMat, 9.2, 0.55, 0);
  addBox(staticPart, 10.0, 6.4, 18.0, wallMat, 9.2, 4.2, 0);
  addBox(staticPart, 10.6, 0.55, 18.6, roofMat, 9.2, 7.65, 0);
  // Второй ярус/надстройка на крыше для крупного силуэта.
  addBox(staticPart, 7.2, 2.0, 12.0, wallMat, 9.6, 8.9, -0.5);
  addBox(staticPart, 7.6, 0.35, 12.4, roofMat, 9.6, 10.0, -0.5);

  // Светящиеся панорамные окна первого и второго этажа вдоль фасада к дороге (x = +4.16).
  for (const z of [-5.6, -1.6, 2.4, 6.0]) {
    addBox(staticPart, 0.16, 2.1, 2.8, windowMat, 4.16, 2.3, z);
    addBox(staticPart, 0.16, 1.7, 2.6, windowMat, 4.16, 5.5, z);
  }
  // Торцевое окно со стороны подъезда (+Z).
  addBox(staticPart, 6.0, 2.2, 0.16, windowMat, 9.2, 5.4, 9.04);

  // Козырёк / навес выдачи drive-thru выдвинут к краю кармана (x = +1.4..+4.4, z = -1..+6).
  addBox(staticPart, 3.2, 0.28, 7.6, roofMat, 2.8, 3.45, 2.5);
  addBox(staticPart, 0.24, 3.3, 0.24, pillarMat, 1.4, 1.7, -0.9);
  addBox(staticPart, 0.24, 3.3, 0.24, pillarMat, 1.4, 1.7, 5.9);
  // Стойка/прилавок выдачи под навесом.
  addBox(staticPart, 1.1, 1.05, 4.4, baseMat, 3.6, 0.52, 2.5);

  // Фирменная цветная полоса по фасаду, козырьку и крыше (перекрашивается под бренд ресторана).
  addBox(scene, 3.35, 0.36, 7.75, accentMat, 2.8, 3.74, 2.5);
  addBox(scene, 0.26, 0.55, 18.2, accentMat, 4.12, 7.2, 0);
  addBox(scene, 10.2, 0.55, 0.26, accentMat, 9.2, 7.2, 9.05);

  // Крупная фасадная вывеска на крыше лицом к подъезжающему игроку (+Z) и боковая к дороге (-X).
  const roofSignBack = addBox(staticPart, 8.6, 2.5, 0.2, roofMat, 9.2, 9.0, 9.0);
  roofSignBack.position.set(9.2, 9.0, 9.0);
  const roofSign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 2.25), signMat);
  roofSign.position.set(9.2, 9.0, 9.14);
  scene.add(roofSign);

  const sideSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.0), signMat);
  sideSign.rotation.y = -Math.PI / 2;
  sideSign.position.set(4.06, 9.0, 0);
  scene.add(sideSign);

  mergeStatic(staticPart, { palette: true });

  // Работник ресторана у окна выдачи (x = +1.9, z = +2.5), выглядывает к дороге (-X).
  const uniformMat = new THREE.MeshStandardMaterial({ color: 0xffca28, roughness: 0.72, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1b212a, roughness: 0.85 });
  const bagMat = new THREE.MeshStandardMaterial({
    color: 0xd9a05b,
    emissive: 0x3a2408,
    emissiveIntensity: 0.35,
    roughness: 0.75,
  });

  const worker = new THREE.Group();
  worker.position.set(1.9, 0, 2.5);
  // Разворачиваем слегка к приближающемуся игроку (между -X и +Z).
  worker.rotation.y = -Math.PI * 0.32;
  scene.add(worker);

  // Ноги, корпус в фирменном фартуке, голова, фирменная кепка.
  addBox(worker, 0.18, 0.82, 0.18, pantsMat, -0.12, 0.41, 0);
  addBox(worker, 0.18, 0.82, 0.18, pantsMat, 0.12, 0.41, 0);
  addBox(worker, 0.5, 0.68, 0.3, uniformMat, 0, 1.15, 0);
  addBox(worker, 0.28, 0.28, 0.28, skinMat, 0, 1.66, 0);
  addBox(worker, 0.32, 0.12, 0.32, uniformMat, 0, 1.83, 0);
  addBox(worker, 0.26, 0.04, 0.16, uniformMat, 0, 1.79, 0.2);
  // Вторая рука на боку.
  addBox(worker, 0.14, 0.52, 0.14, uniformMat, -0.32, 1.14, 0);

  // Вытянутая вперёд рука с крафтовым пакетом заказа (машет игроку).
  const arm = new THREE.Group();
  arm.position.set(0.32, 1.38, 0.08);
  worker.add(arm);
  addBox(arm, 0.14, 0.14, 0.55, uniformMat, 0, 0, 0.26);
  addBox(arm, 0.12, 0.12, 0.12, skinMat, 0, 0, 0.56);

  const bag = new THREE.Group();
  bag.position.set(0, -0.26, 0.6);
  addBox(bag, 0.34, 0.42, 0.22, bagMat, 0, 0, 0);
  addBox(bag, 0.24, 0.06, 0.24, accentMat, 0, 0.12, 0);
  arm.add(bag);

  // Пузырь речи прямо над работником.
  const bubble = createSpeechBubble(scene);
  bubble.sprite.position.set(1.9, 2.35, 2.5);

  scene.visible = false;
  return { root: scene, accentMat, uniformMat, arm, bag, bubble };
}

/** Остановка сменила тип: цвет нового ресторана или null — здания здесь нет. */
export function dressRestaurant(place: Restaurant, color: number | null): void {
  place.root.visible = color !== null;
  place.bag.visible = true;
  hush(place.bubble);
  if (color === null) return;
  place.accentMat.color.setHex(color);
  place.uniformMat.color.setHex(color);
}

const oneOf = (lines: readonly string[]): string => lines[Math.floor(fxRandom() * lines.length)]!;

/** Курьер забрал пакет. */
export function giveBag(place: Restaurant): void {
  place.bag.visible = false;
  speak(place.bubble, oneOf(GRAB_LINES), GRAB_S, LOOK);
}

/** Кадр работника. `calling` — курьер подъезжает и свободен. */
export function stepRestaurant(
  place: Restaurant,
  { dt, timeS, phase, calling, eye }: { dt: number; timeS: number; phase: number; calling: boolean; eye: THREE.Vector3 }
): void {
  if (!place.root.visible) return;
  const { amp, rate } = place.bag.visible ? WAVE.waiting : WAVE.served;
  place.arm.rotation.x = -0.35 + Math.sin(timeS * rate + phase) * amp;
  place.arm.rotation.z = Math.cos(timeS * rate * 0.6 + phase) * 0.14;
  if (calling && place.bubble.life <= 0) speak(place.bubble, oneOf(CALL_LINES), CALL_S, LOOK);
  stepBubble(place.bubble, dt, eye);
}
