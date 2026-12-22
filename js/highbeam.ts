import { isTrafficMoto, trafficMotoSpeed } from './engine/traffic/moto.js';
import { highbeamYieldLane } from './engine/traffic/traffic.js';
import { G } from './state.js';
import { laneFree } from './traffic/drive.js';

/* =========================================================================
 * 13. ДАЛЬНИЙ СВЕТ (КЛАВИША F)
 * ========================================================================= */
export function triggerHighBeam(): void {
  if (!G.started || G.ended || G.paused || G.uiModal || G.highBeamCooldown > 0) return;
  G.highBeamTimer = 0.42;
  G.highBeamCooldown = 0.85;
  G.audio.playSfx('high_beam');
  G.$('badge-beam').hidden = false;

  for (const car of G.trafficPool) {
    // Уступают только машины на маршруте байка: на соседнем шоссе дальний свет не виден.
    if (!car.active || car.s == null || car.repairQueued || car.motoCrash) continue;
    if (car.oncoming.phase === 'tumble' || car.oncoming.phase === 'down') continue;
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
    const targetLane = lane == null ? null : lanes[lane];
    if (!targetLane || !laneFree(car, targetLane, lanes)) continue;
    car.changingLane = true;
    car.targetLaneIdx = targetLane.index;
    car.speedKmh = isTrafficMoto(car.model.type) ? trafficMotoSpeed(targetLane.speed) : targetLane.speed;
    car.flashReactTimer = 1.6;
    car.model.alertSprite.visible = true;
  }
}
