import * as THREE from 'three';
import { runStream } from './engine/random.js';
import { cityWeightOf } from './engine/road/dressing.js';
import { mergeStatic } from './mergeStatic.js';
import { placeOnNetwork } from './road.js';
import { G } from './state.js';

/** Случайность подсистемы «pedestrians»: свой поток от зерна заезда. */
const pedestriansRandom = runStream('pedestrians');

export interface Pedestrian {
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  roadId: string | null;
  roadS: number;
  side: -1 | 1;
  /** Насколько дальше от кромки, чем остальные, метры. */
  jitter: number;
  walkSpeed: number;
  phase: number;
}

/** Пешеходы на тротуарах. */
export const pedestrians: Pedestrian[] = [];

export function initPedestrians(): void {
  /* =========================================================================
   * 8. ПЕШЕХОДЫ НА ТРОТУАРАХ
   * ========================================================================= */
  const pedColors = [0xd32f2f, 0x1976d2, 0x388e3c, 0xfbc02d, 0x8e24aa, 0x00838f, 0x5d4037];
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe0ac69, roughness: 0.7 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.8 });
  const jacketMats = pedColors.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
  const legGeo = new THREE.BoxGeometry(0.18, 0.75, 0.18);
  const torsoGeo = new THREE.BoxGeometry(0.46, 0.68, 0.26);
  const headGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);

  for (let i = 0; i < 26; i++) {
    const pg = new THREE.Group();
    const scaleH = 0.88 + (i % 4) * 0.08;
    const jacketMat = jacketMats[i % jacketMats.length]!;

    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(-0.12, 0.38, 0);
    const legR = new THREE.Mesh(legGeo, pantsMat);
    legR.position.set(0.12, 0.38, 0);
    const torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.position.set(0, 1.08, 0);
    torso.castShadow = true;
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.set(0, 1.62, 0);

    pg.add(legL, legR, torso, head);
    // Туловище и голова — один меш (ноги машут, остаются отдельными): 4 → 3 вызова.
    mergeStatic(pg, { keep: [legL, legR], palette: 'one' });
    pg.scale.set(1, scaleH, 1);
    G.scene.add(pg);

    pedestrians.push({
      group: pg,
      legL,
      legR,
      roadId: null,
      roadS: 0,
      side: i % 2 === 0 ? -1 : 1,
      jitter: (i % 3) * 0.55,
      walkSpeed: i % 4 === 0 ? 0 : (1.1 + (i % 3) * 0.45) * (i % 2 === 0 ? 1 : -1),
      phase: i * 1.3,
    });
  }
}

/**
 * Пешеход идёт по своей дороге (roadId, roadS), а не по маршруту байка: смена
 * полосы его не двигает. Новое место — только когда он ушёл из вида: дальше
 * PED_VIEW_M или позади байка. Тогда он встаёт впереди на маршруте, у края
 * видимости: ближе он возникал бы на глазах.
 */
const PED_VIEW_M = 420;
/** Пока тротуар уже половины, пешеходов на нём нет. */
const PED_MIN_CITY = 0.5;
const PED_SPAWN_M = 320;
const PED_SPAWN_SPREAD_M = 80;
function respawn(ped: Pedestrian): void {
  const at = G.roads.locate(G.playerS + PED_SPAWN_M + pedestriansRandom() * PED_SPAWN_SPREAD_M);
  ped.roadId = at.road.id;
  ped.roadS = at.s;
}

/** Новый заезд: все встанут вдоль маршрута заново. */
export function resetPedestrians(): void {
  for (const ped of pedestrians) ped.roadId = null;
}

export function updatePedestrians(dt: number, now: number): void {
  const net = G.roads.net;
  const bike = G.bikeRoot.position;
  const ahead = G.roads.embed(G.playerS, 0);
  for (let i = 0; i < pedestrians.length; i++) {
    const ped = pedestrians[i]!;
    // Первый кадр или новая сеть: раскладываем вдоль маршрута через 16 м.
    if (ped.roadId == null) {
      const at = G.roads.locate(G.playerS + i * 16 - 30);
      ped.roadId = at.road.id;
      ped.roadS = at.s;
    }
    if (!net.has(ped.roadId)) respawn(ped);
    let road = net.get(ped.roadId);
    ped.roadS += ped.walkSpeed * dt;
    let p = road.pose(ped.roadS);
    const behind = (p.x - bike.x) * ahead.fx + (p.z - bike.z) * ahead.fz < -30;
    if (behind || Math.hypot(p.x - bike.x, p.z - bike.z) > PED_VIEW_M || ped.roadS < road.from || ped.roadS > road.to) {
      respawn(ped);
      road = net.get(ped.roadId);
      p = road.pose(ped.roadS);
    }
    const mix = road.biome(ped.roadS);
    const cw = cityWeightOf(mix);
    // У съезда тротуара нет: справа в развязке пешеходы не ходят.
    const offWalk = road.kind === 'ramp' || (ped.side > 0 && net.inJunction(road, ped.roadS));
    // На въезде в город людей меньше, а не они меньше: у каждого свой порог веса города.
    const visible = cw > PED_MIN_CITY + (1 - PED_MIN_CITY) * ((i * 0.618) % 1) * 0.9 && !offWalk;
    ped.group.visible = visible;
    if (!visible) continue;

    // Вместе с тротуаром пешеходы подтягиваются к кромке дороги.
    const { side } = ped;
    const gap = 1.15 + ped.jitter * cw;
    const sec = road.section(ped.roadS);
    const lat = (side < 0 ? sec.left : sec.right) + side * gap;
    // Не на чужом асфальте: у клина и въезда тротуара нет.
    const spotInner = road.embed(ped.roadS, lat);
    const spotOuter = road.embed(ped.roadS, lat + side * 2.5);
    if (!G.roads.clear(spotInner.x, spotInner.z, 0.8, road) || !G.roads.clear(spotOuter.x, spotOuter.z, 0.5, road)) {
      ped.group.visible = false;
      continue;
    }
    placeOnNetwork(ped.group, road, ped.roadS, lat, 0.11, ped.walkSpeed >= 0 ? 0 : Math.PI);
    swingLegs(ped, now);
  }
}

/** Шаг идущего пешехода в момент `now`, мс. */
export function swingLegs(ped: Pedestrian, now: number): void {
  if (ped.walkSpeed === 0) return;
  const swing = Math.sin(now * 0.008 + ped.phase) * 0.45;
  ped.legL.rotation.x = swing;
  ped.legR.rotation.x = -swing;
}
