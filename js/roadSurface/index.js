/* =========================================================================
 * 5. ДОРОЖНОЕ ПОЛОТНО, РАЗМЕТКА, ТРОТУАРЫ, ОТБОЙНИКИ, ОТКОСЫ И РАЗВЯЗКИ
 * -------------------------------------------------------------------------
 * Два слоя.
 * Маршрут: ленты по рядам одометра вокруг байка. Каждый ряд — сечение
 *   дороги маршрута в этой точке (G.roads.section): полосы, кромки,
 *   вспомогательная полоса у развязки. На стыке дорог маршрута ряд
 *   меняет дорогу; линии и откосы на стыке схлопываются, а не тянутся.
 * Сеть: дороги вне маршрута (шоссе B с моста, продолжение A после съезда),
 *   земля развязки и мост. Статичные меши, пересобираются, когда маршрут
 *   сменился или байк проехал очередной кусок.
 *
 *   rows.js    — ряды маршрута и общая геометрия лент
 *   route.js   — асфальт, тротуары, линии, откосы
 *   marks.js   — штрихи между полосами, отбойник МКАД
 *   guards.js  — отбойники по кромке в городе и на МКАД
 *   gore.js    — клин развязки, указатель, зебра через съезд
 *   network.js — дороги вне маршрута, земля развязки, мост
 * ========================================================================= */
import { G } from '../state.js';
import { initGore } from './gore.js';
import { initGuards } from './guards.js';
import { initMarks } from './marks.js';
import { initNetwork } from './network.js';
import { initRouteStrips } from './route.js';
import { sampleCenterline } from './rows.js';

export function initRoadSurface() {
  const updateRouteStrips = initRouteStrips();
  // Асфальт дорог вне маршрута лежит под асфальтом маршрута: на стыке маршрут главнее.
  const sideRoadMat = G.M.road.clone();
  sideRoadMat.polygonOffset = true;
  sideRoadMat.polygonOffsetFactor = 1;
  sideRoadMat.polygonOffsetUnits = 1;
  // Все асфальты мокнут вместе: погода красит весь список через js/weather.js.
  G.roadWetMats = [G.M.road, sideRoadMat];

  const { updateDashes, updateBarrier } = initMarks();
  const updateGuards = initGuards();
  const updateGore = initGore();
  const updateNetwork = initNetwork(sideRoadMat);

  G.updateRoadSurface = (playerS) => {
    sampleCenterline(playerS);
    updateRouteStrips(playerS);
    updateGore(playerS);
    updateDashes(playerS);
    updateBarrier(playerS);
    updateGuards(playerS);
    updateNetwork(playerS);
  };
}
