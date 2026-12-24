/* =========================================================================
 * ЭКОНОМИКА: ЗАКАЗЫ НА ДОСТАВКУ
 * -------------------------------------------------------------------------
 * Заказ берут в ресторане: 150–760 м, 30–120 с, база 200–650 ₽.
 * Награда зачисляется сразу при доставке. Просрочка — штраф 35% базы
 * (мин. 100 ₽), заказ остаётся. Маркер доставки стоит в правой попутной.
 * ========================================================================= */
import { canvasFont } from '@bajajgo/design';
import * as THREE from 'three';
import { latePenalty, rubles } from '../engine/economy/money.js';
import { BIOMES, biomeRewardMultiplier } from '../engine/world/biomes.js';
import { placeIfMoved } from '../engine/world/stream.js';
import { biomeDominant } from '../biomeState.js';
import { G } from '../state.js';
import { type DeliveryOrder, orderDistanceRange, orderPayout, orderTimeLimit } from './catalog.js';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { showEcoToast } from './overlay.js';
import { stopLane } from './stops/placement.js';
import { eco, saveEco } from './store.js';
import { runStream } from '../engine/random.js';
import { track } from '../playerStats.js';
import { earn, pay } from '../wallet.js';
import { placeOnRoad } from '../road.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { playSfx } from '../audio/sfx.js';

/** Случайность подсистемы «orders»: свой поток от зерна заезда. */
const ordersRandom = runStream('orders');

const deliveryMarker = new THREE.Group();
/** Ключ постановки маркера: s и смещение полосы, плюс версия маршрута. */
let deliveryParkS: number | string = Number.NaN;

/** Флажок «ЗАКАЗ» с кольцом на асфальте. */
export function buildDeliveryMarker(): void {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.7, metalness: 0.45 });
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 0.18), poleMat);
  pole.position.y = 2.3;
  deliveryMarker.add(pole);

  const flagTex = createCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#16304a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8a05a';
    ctx.lineWidth = 7;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#ffe0a8';
    ctx.font = canvasFont(900, 40);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ЗАКАЗ', w / 2, h / 2 + 2);
  });
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.2),
    new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide })
  );
  flag.position.set(1.3, 4.0, 0);
  deliveryMarker.add(flag);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.5, 2.1, 24),
    new THREE.MeshBasicMaterial({ color: 0xc8a05a, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.12;
  deliveryMarker.add(ring);

  deliveryMarker.visible = false;
  G.scene.add(deliveryMarker);
}

export function updateDeliveryMarker(): void {
  const order = eco.order;
  if (order && order.targetS != null) {
    deliveryMarker.visible = true;
    const lat = stopLane(order.targetS);
    deliveryParkS = placeIfMoved(
      deliveryParkS,
      order.targetS,
      (s) => {
        placeOnRoad(deliveryMarker, s, lat, 0);
      },
      Math.round(lat * 50) + G.roads.version * 1e5
    );
  } else {
    deliveryMarker.visible = false;
    deliveryParkS = Number.NaN;
  }
}

export function createOrder(restaurantName: string): DeliveryOrder {
  const stats = getBikeEffectiveStats(selectedBike().id);
  const { min, max } = orderDistanceRange(stats.maxSpeed);
  const dist = Math.round(min + ordersRandom() * (max - min));
  const ratio = (dist - min) / Math.max(1, max - min);
  const timeLimit = orderTimeLimit(dist, stats.maxSpeed, stats.accel, stats.isWalker, G.speed);
  const biome = BIOMES[biomeDominant] ?? BIOMES[0];
  const baseReward = Math.round((320 + ratio * 580) * biomeRewardMultiplier(biome.difficulty));
  const order: DeliveryOrder = {
    restaurant: restaurantName,
    targetS: G.playerS + dist,
    remainingM: dist,
    timeLimit,
    timeLeft: timeLimit,
    baseReward,
    penaltyApplied: false,
  };
  eco.order = order;
  playSfx('order_pickup');
  saveEco();
  return order;
}

/** Таймер и расстояние заказа. На месте — доставка, по истечении времени — штраф. */
export function tickOrder(dt: number): void {
  const order = eco.order;
  if (!order) return;
  if (order.targetS == null) order.targetS = G.playerS + order.remainingM;

  order.timeLeft -= dt;
  if (order.timeLeft <= 0 && !order.penaltyApplied) {
    const penalty = latePenalty(G.bankPoints, order.baseReward);
    pay(penalty);
    order.penaltyApplied = true;
    playSfx('order_fail');
    saveEco();
    showEcoToast(`−${rubles(penalty)}`, true, 'просрочка · всё равно доставь');
  }

  order.remainingM = Math.max(0, order.targetS - G.playerS);
  if (order.remainingM <= 0) deliverOrder();
}

function deliverOrder(): void {
  const order = eco.order;
  if (!order) return;
  const reward = orderPayout(order);
  // Награда сразу зачисляется на баланс: её можно потратить на этом же заезде.
  earn(reward);
  track('successfulDeliveries');
  eco.order = null;
  deliveryMarker.visible = false;
  playSfx('order_deliver');
  saveEco();
  showEcoToast(`+${rubles(reward)}`, false, 'заказ доставлен');
}

/** Новый заезд: точка заказа встаёт впереди на оставшееся расстояние. */
export function placeOrderForRun(): void {
  if (eco.order) eco.order.targetS = G.playerS + Math.max(60, eco.order.remainingM || 60);
  deliveryMarker.visible = !!eco.order;
}
