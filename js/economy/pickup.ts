/* =========================================================================
 * ЭКОНОМИКА: ЗАКАЗ НА ХОДУ
 * -------------------------------------------------------------------------
 * Курьер проехал мимо окна выдачи и схватил пакет: без торможения и меню.
 * ========================================================================= */
import { spawnOverflyParticles } from '../effects/particles.js';
import { meters } from '../engine/economy/money.js';
import { buzz } from '../haptics.js';
import { G } from '../state.js';
import { RESTAURANTS, formatClock, restaurantIndex } from './catalog.js';
import { createOrder } from './orders.js';
import { showEcoToast } from './overlay.js';
import type { ExitStop } from './stops/models.js';
import { giveBag } from './stops/restaurant.js';

export function pickUpOrder(exit: ExitStop): void {
  const place = RESTAURANTS[restaurantIndex(exit.type)];
  if (!place) return;
  giveBag(exit.restaurant);
  spawnOverflyParticles(G.bikeRoot.position);
  buzz(18);
  const order = createOrder(place.name);
  showEcoToast(formatClock(order.timeLimit), false, `${place.name} · ${meters(order.remainingM)}`);
}
