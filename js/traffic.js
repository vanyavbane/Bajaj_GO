import { besideWithLane, sameLaneOffset } from './engine/road/lanes.js';
import { classifyCarContact } from './engine/traffic/contact.js';
import { menuTrafficNudge, stepTrafficCar, trafficRecycle } from './engine/traffic/traffic.js';
import { playerHalfWidth } from './engine/ride/bike.js';
import { repairStopS } from './engine/world/repair.js';
import { COMBO_WINDOW, nearMissPoints } from './engine/ride/rules.js';
import { createVehicleModel } from './models/vehicles.js';
import { G } from './state.js';

export function initTraffic() {
  /* =========================================================================
   * 9. ТРАФИК
   * -------------------------------------------------------------------------
   * 11 типов: легковые, кроссоверы, SUV, Газели, КАМАЗ, фура, автобус и Qute.
   * Размер пула — максимум из BIOMES[].traffic.count, типы по кругу.
   * Тяжёлые машины гарантированно есть в каждом биоме, даже если
   * предпочтения биома заняли все слоты.
   *
   * Машина едет по своей дороге сети: {roadId, roadS, lateralOffset}.
   * Стыки дорог она проходит так же, как байк, через сеть: из полосы
   * торможения — на съезд, в конце съезда — в разгонную полосу B, в конце
   * шоссе — на продолжение. Если маршрут байка впереди сменился, машина
   * не исчезает: она едет дальше по своей дороге, пока её видно.
   * car.s — одометр маршрута, если дорога машины на маршруте, иначе null.
   * ========================================================================= */
  const QUTE_TRAFFIC_SPEED = 50;
  /** Доля машин крайней правой попутной, которые уходят на съезд. */
  const EXIT_SHARE = 0.18;
  /** Дальше этого от байка машина вне маршрута пропадает и рождается впереди. */
  const OFF_ROUTE_KEEP_M = 420;
  /** Доля новых машин на видимом шоссе вне маршрута: шоссе B под мостом не пустое. */
  const OFF_ROUTE_SHARE = 0.25;
  /** Машину вне маршрута ставят не дальше этого от байка. */
  const OFF_ROUTE_SPAWN_M = 420;
  /** Сколько машин держать на видимых шоссе вне маршрута. */
  const OFF_ROUTE_CARS = 6;
  let offRouteTimer = 0;
  const HEAVY_TYPES = new Set(['kamaz', 'truck', 'bus']);
  G.trafficPool = [];
  const vehicleColors = [0xd8dee9, 0xb71c1c, 0x1565c0, 0x2e7d32, 0x455a64, 0x6d4c41, 0x37474f, 0xf5f5f5];
  /** @type {import('./engine/world/biomes.js').TrafficModel[]} */
  const vehicleTypes = [
    'sedan', 'sedan', 'sedan',
    'hatchback', 'hatchback',
    'crossover', 'crossover',
    'taxi', 'taxi',
    'suv', 'suv',
    'gazelle_flatbed', 'gazelle_flatbed',
    'gazelle_van', 'gazelle_van',
    'kamaz', 'truck', 'bus',
    'qute_traffic', 'qute_traffic'
  ];
  const POOL_SIZE = Math.max(...G.BIOMES.map((biome) => biome.traffic.count));

  for (let i = 0; i < POOL_SIZE; i++) {
    const vType = vehicleTypes[i % vehicleTypes.length];
    const model = createVehicleModel(vType, vehicleColors[i % vehicleColors.length], i);
    G.scene.add(model.root);

    const s0 = 35 + i * 26;
    G.trafficPool.push(parkedTraffic(model, s0));
  }

  const heavyIndices = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    if (HEAVY_TYPES.has(G.trafficPool[i].model.type)) heavyIndices.push(i);
  }

  /* Какие машины пула работают в каждом биоме. Сначала идут предпочтительные
   * типы (грузовики в полях, легковые в лесу), затем остальные — до лимита. */
  const activeMask = [];
  for (let b = 0; b < G.BIOMES.length; b++) {
    const traffic = G.BIOMES[b].traffic;
    const order = [];
    for (let i = 0; i < POOL_SIZE; i++) order.push(i);
    const rank = (i) => {
      const r = traffic.pref.indexOf(G.trafficPool[i].model.type);
      return r < 0 ? 99 : r;
    };
    order.sort((a, c) => (rank(a) - rank(c)) || (a - c));
    const mask = new Uint8Array(POOL_SIZE);
    const limit = Math.min(traffic.count, POOL_SIZE);
    for (let k = 0; k < limit; k++) mask[order[k]] = 1;

    // Хотя бы одна тяжёлая машина на дороге в любом биоме.
    if (limit >= 3 && !heavyIndices.some((i) => mask[i] === 1)) {
      for (let k = limit - 1; k >= 0; k--) {
        const idx = order[k];
        if (!heavyIndices.includes(idx)) {
          mask[idx] = 0;
          break;
        }
      }
      mask[heavyIndices[0]] = 1;
    }
    activeMask.push(mask);
  }


  /** Полосы дороги машины в её точке. */
  function lanesOf(car) {
    return G.roads.net.get(car.roadId).section(car.roadS).lanes;
  }

  function quteLane(lanes) {
    const forward = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
    const pick = forward.length >= 2 ? forward[forward.length - 2] : forward[0];
    return pick ? pick.index : 0;
  }

  function pickLane(lanes, model) {
    if (model.type === 'qute_traffic') return quteLane(lanes);
    const core = lanes.filter((lane) => lane.aux == null);
    const lane = core[Math.floor(Math.random() * core.length)];
    return lane ? lane.index : 0;
  }

  /** Новая машина на маршруте в точке одометра `s`. */
  function parkedTraffic(model, s) {
    const at = G.roads.locate(s);
    const lanes = at.road.section(at.s).lanes;
    const idx = pickLane(lanes, model);
    const lane = lanes[idx];
    return {
      model,
      roadId: at.road.id,
      roadS: at.s,
      s,
      laneIdx: idx,
      targetLaneIdx: idx,
      lateralOffset: lane ? lane.offset : 0,
      speedKmh: model.type === 'qute_traffic' ? QUTE_TRAFFIC_SPEED : (lane ? lane.speed : 60),
      changingLane: false,
      wantsExit: Math.random() < EXIT_SHARE,
      heading: lane && lane.direction === 'against' ? Math.PI : 0,
      flashReactTimer: 0,
      steerAngle: 0,
      nearMissAwarded: false,
      jumpedInCurrentJump: false,
      active: true,
      retiring: false,
      repairQueued: false
    };
  }

  /**
   * Место на шоссе вне маршрута рядом с байком: кусок дороги, который видно, и s на нём.
   * Null, если такого шоссе сейчас нет.
   */
  function offRouteSpot() {
    if (!G.roads || !G.roads.net) return null;
    const here = G.roads.embed(G.playerS, G.laneOffset);
    const spots = [];
    for (const piece of G.roads.offRoute()) {
      if (piece.road.kind !== 'highway') continue;
      const hit = piece.road.path.project(here.x, here.z);
      if (hit.dist > OFF_ROUTE_SPAWN_M) continue;
      // У дальнего края круга: машина въезжает в вид издалека, туман прячет её рождение.
      const reach = Math.sqrt(OFF_ROUTE_SPAWN_M ** 2 - hit.dist ** 2) * (0.85 + Math.random() * 0.15);
      const s = hit.s + (Math.random() < 0.5 ? -reach : reach);
      if (s < piece.from || s > piece.to) continue;
      spots.push({ road: piece.road, s });
    }
    return spots.length ? spots[Math.floor(Math.random() * spots.length)] : null;
  }

  /** Новая машина на дороге сети, которой нет на маршруте. */
  function parkedOnRoad(model, road, roadS) {
    const lanes = road.section(roadS).lanes;
    const idx = pickLane(lanes, model);
    const lane = lanes[idx];
    return {
      ...parkedTraffic(model, G.playerS + 300),
      roadId: road.id,
      roadS,
      s: null,
      laneIdx: idx,
      targetLaneIdx: idx,
      lateralOffset: lane ? lane.offset : 0,
      speedKmh: model.type === 'qute_traffic' ? QUTE_TRAFFIC_SPEED : (lane ? lane.speed : 60),
      heading: lane && lane.direction === 'against' ? Math.PI : 0,
    };
  }

  /**
   * Раз в секунду: если на видимых шоссе вне маршрута машин меньше OFF_ROUTE_CARS,
   * самая дальняя машина маршрута переезжает туда. Так шоссе B заселено к подъезду к мосту.
   */
  function seedOffRoute(dt) {
    offRouteTimer += dt;
    if (offRouteTimer < 1 || !G.started || G.ended) return;
    offRouteTimer = 0;
    const off = G.trafficPool.filter((car) => car.active && car.s == null).length;
    if (off >= OFF_ROUTE_CARS) return;
    let far = null;
    for (const car of G.trafficPool) {
      if (!car.active || car.s == null) continue;
      const d = Math.abs(car.s - G.playerS);
      if (d > 200 && (!far || d > Math.abs(far.s - G.playerS))) far = car;
    }
    const spot = far ? offRouteSpot() : null;
    if (!far || !spot) return;
    Object.assign(far, parkedOnRoad(far.model, spot.road, spot.s));
    far.model.alertSprite.visible = false;
    far.model.root.visible = true;
  }

  /**
   * Машина заново рождается на маршруте в точке одометра `newS`.
   * `lat` — встать в полосу с этим смещением (пробка у ремонта); без него полоса случайная,
   * а часть машин уходит на видимое шоссе вне маршрута.
   */
  function resetTrafficVehicle(car, newS, lat = null) {
    const spot = lat == null && G.started && Math.random() < OFF_ROUTE_SHARE ? offRouteSpot() : null;
    Object.assign(car, spot ? parkedOnRoad(car.model, spot.road, spot.s) : parkedTraffic(car.model, newS));
    if (lat != null && Number.isFinite(lat)) {
      const lanes = G.roads.net.get(car.roadId).section(car.roadS).lanes;
      let best = null;
      for (const lane of lanes) {
        if (lane.direction !== 'with' || lane.aux != null) continue;
        if (!best || Math.abs(lane.offset - lat) < Math.abs(best.offset - lat)) best = lane;
      }
      if (best) {
        car.laneIdx = best.index;
        car.targetLaneIdx = best.index;
        car.lateralOffset = best.offset;
        car.heading = 0;
      }
    }
    car.model.alertSprite.visible = false;
    if (car.model.blinkers) {
      for (const blinker of car.model.blinkers) blinker.visible = false;
    }
    car.model.root.visible = true;
  }
  G.resetTrafficVehicle = resetTrafficVehicle;

  function hide(car) {
    car.active = false;
    car.retiring = false;
    car.model.root.visible = false;
  }

  /**
   * Полоса машины в этой точке дороги — ближайшая по смещению: набор полос
   * меняется на смене биома и у развязки. Пропавшая полоса (кончилась разгонная)
   * — перестроение в ближайшую своего направления.
   */
  function settleCarLane(car, lanes) {
    const here = lanes[car.laneIdx];
    const dir = here ? here.direction : (car.heading > Math.PI / 2 ? 'against' : 'with');
    let best = null;
    for (const lane of lanes) {
      if (lane.direction !== dir) continue;
      if (!best || Math.abs(lane.offset - car.lateralOffset) < Math.abs(best.offset - car.lateralOffset)) best = lane;
    }
    if (!best) return;
    if (!car.changingLane || !lanes[car.targetLaneIdx]) {
      car.laneIdx = best.index;
      car.targetLaneIdx = best.index;
    } else {
      car.laneIdx = best.index;
    }
    const target = lanes[car.targetLaneIdx];
    if (target && Math.abs(target.offset - car.lateralOffset) > 0.06) car.changingLane = true;
  }

  /** Попутная в крайней правой видит полосу торможения — часть машин уходит на съезд. */
  function considerExit(car, lanes) {
    if (!car.wantsExit || car.changingLane) return;
    const aux = lanes.find((lane) => lane.aux === 'decel');
    if (!aux) return;
    const core = lanes.filter((lane) => lane.direction === 'with' && lane.aux == null);
    const outer = core[core.length - 1];
    if (!outer || car.laneIdx !== outer.index) return;
    car.targetLaneIdx = aux.index;
    car.changingLane = true;
  }

  /** Ремонт: машины его полосы встают в очередь перед щитами и после проезда байка объезжают. */
  function holdForRepair(car, oncoming, lanes) {
    const ev = G.repairEvent;
    if (!ev || !ev.active || oncoming || car.changingLane || car.s == null) {
      car.repairQueued = false;
      return;
    }
    const lat = G.roads.carry(car.lateralOffset, ev.s, car.s);
    if (!sameLaneOffset(lat, ev.laneOffset) || car.s > ev.s + 2 || car.s < ev.s - 80) {
      car.repairQueued = false;
      return;
    }
    let rank = 0;
    for (const other of G.trafficPool) {
      if (other === car || !other.active || other.s == null) continue;
      const otherLat = G.roads.carry(other.lateralOffset, ev.s, other.s);
      if (sameLaneOffset(otherLat, ev.laneOffset) && other.s > car.s && other.s < ev.s) rank++;
    }
    const stop = repairStopS(ev.s, ev.length, rank);
    car.repairQueued = true;
    if (car.s >= stop - 0.5) {
      car.roadS -= car.s - stop;
      car.s = stop;
      car.speedKmh = 0;
    } else if (car.s > stop - 14) {
      car.speedKmh = Math.min(car.speedKmh, 14);
    }
    if (G.playerS > ev.s + ev.length && car.speedKmh < 2) {
      const alt = besideWithLane(lanes.filter((lane) => lane.aux == null), car.laneIdx);
      if (alt && alt.index !== car.laneIdx) {
        car.changingLane = true;
        car.targetLaneIdx = alt.index;
        car.speedKmh = 22;
        car.repairQueued = false;
      }
    }
  }

  function faceTraffic(car, flow, dt) {
    const want = flow < 0 ? Math.PI : 0;
    if (!Number.isFinite(car.heading)) car.heading = want;
    let turn = want - car.heading;
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    car.heading += turn * Math.min(1, dt * 2.4);
  }

  /** Сдвиг машины по её дороге. Попутные проходят стыки через сеть, встречные кончаются в начале дороги. */
  function moveAlongNetwork(car, ds) {
    const net = G.roads.net;
    if (ds >= 0) {
      const moved = net.advance({ roadId: car.roadId, s: car.roadS, lat: car.lateralOffset }, ds);
      if (moved.events.length) {
        // Номера полос на новой дороге свои: машина садится в ближайшую.
        car.laneIdx = -1;
        car.targetLaneIdx = -1;
        car.changingLane = false;
      }
      car.roadId = moved.ride.roadId;
      car.roadS = moved.ride.s;
      car.lateralOffset = moved.ride.lat;
      return true;
    }
    car.roadS += ds;
    return car.roadS > 0;
  }

  function updateTraffic(dt, now, isQute) {
    const playerHalfW = playerHalfWidth(isQute);
    const menuDemo = !G.started && !G.ended;
    const mask = activeMask[G.roads.dominant(G.playerS + 240)] || activeMask[0];
    const net = G.roads.net;
    const here = G.roads.embed(G.playerS, G.laneOffset);
    seedOffRoute(dt);
    for (let i = 0; i < G.trafficPool.length; i++) {
      const car = G.trafficPool[i];
      if (car.active && !net.has(car.roadId)) hide(car);
      const biomeHere = car.active
        ? net.get(car.roadId).biome(car.roadS)
        : null;
      // Машины пробки у ремонта держатся, даже если биом их больше не просит.
      const wantActive = car.repairQueued || (biomeHere
        ? activeMask[biomeHere.t < 0.5 ? biomeHere.from : biomeHere.to] || mask
        : mask)[i] === 1;

      if (!car.active) {
        if (!wantActive) continue;
        // Машина возвращается в биом далеко впереди, вне видимости игрока.
        car.active = true;
        car.retiring = false;
        resetTrafficVehicle(car, G.playerS + 230 + Math.random() * 130);
      } else if (!wantActive) {
        car.retiring = true;
      }

      let lanes = lanesOf(car);
      settleCarLane(car, lanes);
      considerExit(car, lanes);
      const lane = lanes[car.laneIdx];
      const targetSpeed = car.model.type === 'qute_traffic' ? QUTE_TRAFFIC_SPEED : (lane ? lane.speed : car.speedKmh);
      car.speedKmh += (targetSpeed - car.speedKmh) * Math.min(1, dt * 1.6);

      const wasFlashing = car.flashReactTimer > 0;
      const target = lanes[car.targetLaneIdx];
      const flow = (car.changingLane && target ? target.direction : lane?.direction) === 'against' ? -1 : 1;
      const step = stepTrafficCar({ ...car, s: car.roadS }, dt, lanes, flow);
      faceTraffic(car, flow, dt);
      car.lateralOffset = step.lateralOffset;
      car.steerAngle = step.steerAngle;
      car.laneIdx = step.laneIdx;
      car.changingLane = step.changingLane;
      car.flashReactTimer = step.flashReactTimer;
      if (!moveAlongNetwork(car, step.s - car.roadS)) {
        hide(car);
        continue;
      }
      lanes = lanesOf(car);
      if (car.laneIdx < 0) settleCarLane(car, lanes);
      car.s = G.roads.odoOf(car.roadId, car.roadS);

      if (wasFlashing) {
        const blinkOn = Math.floor(now / 120) % 2 === 0;
        car.model.alertSprite.visible = blinkOn;
        if (car.model.blinkers) {
          for (const blinker of car.model.blinkers) blinker.visible = blinkOn;
        }
        if (car.flashReactTimer <= 0) {
          car.model.alertSprite.visible = false;
          if (car.model.blinkers) {
            for (const blinker of car.model.blinkers) blinker.visible = false;
          }
        }
      }

      // На маршруте — привычное окно вокруг байка. Вне маршрута — пока машину видно.
      const road = net.get(car.roadId);
      if (car.s != null) {
        const recycle = trafficRecycle(car.s, G.playerS);
        if (recycle) {
          resetTrafficVehicle(car, recycle.base + Math.random() * recycle.spread);
          continue;
        }
      } else {
        const p = road.pose(car.roadS);
        if (Math.hypot(p.x - here.x, p.z - here.z) > OFF_ROUTE_KEEP_M) {
          resetTrafficVehicle(car, G.playerS + 230 + Math.random() * 130);
          continue;
        }
      }

      const oncoming = flow < 0;
      holdForRepair(car, oncoming, lanes);

      // Lat машины в кадре дороги байка: только так их можно сравнить.
      const odo = car.s;
      const carLat = odo == null ? NaN : G.roads.carry(car.lateralOffset, G.playerS, odo);
      if (odo != null) {
        const nudge = menuTrafficNudge(odo, carLat, G.playerS, G.laneOffset, menuDemo);
        if (nudge != null) {
          car.roadS += nudge - odo;
          car.s = nudge;
        }
      }

      const vehicleYaw = car.heading - car.steerAngle * 0.45;
      G.placeOnNetwork(car.model.root, road, car.roadS, car.lateralOffset, 0, vehicleYaw);
      car.model.root.visible = true;

      const p = car.model.root.position;
      const distToPlayer = Math.hypot(p.x - here.x, p.z - here.z);
      // Машины, выбывшие из биома, доезжают и скрываются вдали.
      if (car.retiring && distToPlayer > 150) {
        hide(car);
        continue;
      }

      const useLod = distToPlayer > 145;
      car.model.hiDetail.visible = !useLod;
      car.model.loDetail.visible = useLod;

      if (!useLod) {
        const wheelSpin = step.move * 1.6;
        for (const w of car.model.wheels) w.rotation.x -= wheelSpin;
        for (const fp of car.model.frontPivots) fp.rotation.y = -car.steerAngle;
      }

      // Столкновения — только с машинами на маршруте байка: под мостом и на соседнем шоссе их нет.
      if (odo == null) continue;
      if (menuDemo || G.ended) continue;
      const kind = classifyCarContact({
        airborne: G.jumpState.airborne,
        height: G.jumpState.height,
        roofHeight: car.model.roofHeight,
        oncoming,
        alreadyJumped: car.jumpedInCurrentJump,
        dS: Math.abs(odo - G.playerS),
        dLat: Math.abs(carLat - G.laneOffset),
        halfLength: car.model.halfLength,
        halfWidth: car.model.halfWidth,
        playerHalfW,
        speed: G.speed,
        cooldown: G.accidentCooldown,
        nearMissAwarded: car.nearMissAwarded
      });
      if (kind === 'overfly') {
        car.jumpedInCurrentJump = true;
        G.jumpState.carsJumped++;
        const cCount = G.jumpState.carsJumped;
        const side = carLat < G.laneOffset ? 'left' : 'right';
        G.spawnOverflyParticles(car.model.root.position);
        G.pushFeed(`ПЕРЕЛЁТ ×${cCount}`, 'overfly', cCount, side);
        if (cCount >= 3) G.triggerSlowMo();
      } else if (kind === 'crash') {
        G.handleAccident(car);
      } else if (kind === 'near') {
        car.nearMissAwarded = true;
        if (G.audio) G.audio.playSfx('near_miss');
        G.comboCount++;
        G.comboTimer = COMBO_WINDOW;
        if (G.trackMaxCombo) G.trackMaxCombo(G.comboCount);
        const pts = nearMissPoints(
          G.comboCount,
          G.roads.directionAt(G.playerS, G.laneOffset)
        );
        G.score += pts;
        const side = carLat < G.laneOffset ? 'left' : 'right';
        G.pushFeed(`КОМБО ×${G.comboCount} · +${pts} ₽`, 'combo', G.comboCount, side);
      }
    }
  }
  G.updateTraffic = updateTraffic;
}
