import { highbeamYieldLane } from './engine/traffic/traffic.js';
import { G } from './state.js';

export function initHighbeam(): void {
  const $ = G.$;

  /* =========================================================================
   * 13. ДАЛЬНИЙ СВЕТ (КЛАВИША F)
   * ========================================================================= */
  function triggerHighBeam(): void {
    if (!G.started || G.ended || G.paused || G.uiModal || G.highBeamCooldown > 0) return;
    G.highBeamTimer = 0.42;
    G.highBeamCooldown = 0.85;
    if (G.audio) G.audio.playSfx('high_beam');
    $('badge-beam').hidden = false;

    for (const car of G.trafficPool) {
      // Уступают только машины на маршруте байка: на соседнем шоссе дальний свет не виден.
      if (!car.active || car.s == null) continue;
      const lanes = G.roads.net.get(car.roadId).section(car.roadS).lanes;
      const here = lanes[car.laneIdx];
      const next = lanes.find((lane) => lane !== here && lane.direction === 'with');
      const laneWidth = here && next ? Math.abs(next.offset - here.offset) : 4.75;
      // Место байка в кадре дороги машины.
      const playerLane = G.roads.carry(G.laneOffset, car.s);
      const lane = highbeamYieldLane(
        { ...car, s: car.s },
        G.playerS,
        playerLane,
        lanes.filter((item) => item.aux == null),
        laneWidth
      );
      if (lane == null) continue;
      car.changingLane = true;
      car.targetLaneIdx = lane;
      car.speedKmh = lanes[lane].speed;
      car.flashReactTimer = 1.6;
      car.model.alertSprite.visible = true;
    }
  }
  G.triggerHighBeam = triggerHighBeam;
}
