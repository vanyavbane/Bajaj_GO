import * as THREE from 'three';
import { cityWeightOf } from './engine/road/dressing.js';
import { runStream } from './engine/random.js';
import { mergeStatic } from './mergeStatic.js';
import { G } from './state.js';
import { placeOnNetwork } from './road.js';

/** Случайность подсистемы «pedestrians»: свой поток от зерна заезда. */
const pedestriansRandom = runStream('pedestrians');

export interface Pedestrian {
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  baseScaleY: number;
  roadId: string | null;
  roadS: number;
  side: -1 | 1;
  lateralOffset: number;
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
      baseScaleY: scaleH,
      roadId: null,
      roadS: 0,
      side: i % 2 === 0 ? -1 : 1,
      lateralOffset: (i % 2 === 0 ? -1 : 1) * (10.7 + (i % 3) * 0.55),
      walkSpeed: i % 4 === 0 ? 0 : (1.1 + (i % 3) * 0.45) * (i % 2 === 0 ? 1 : -1),
      phase: i * 1.3,
    });
  }
}

/**
 * Пешеход идёт по своей дороге (roadId, roadS), а не по маршруту байка: смена
 * полосы его не двигает. Новое место — только когда он ушёл из вида: дальше
 * PED_VIEW_M или позади байка. Тогда он встаёт впереди на маршруте.
 */
const PED_VIEW_M = 420;
function respawn(ped: Pedestrian, i: number): void {
  const odo = G.playerS + 30 + ((i * 97 + Math.floor(pedestriansRandom() * 1000)) % 360);
  const at = G.roads.locate(odo);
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
    if (!net.has(ped.roadId)) respawn(ped, i);
    let road = net.get(ped.roadId);
    ped.roadS += ped.walkSpeed * dt;
    let p = road.pose(ped.roadS);
    const behind = (p.x - bike.x) * ahead.fx + (p.z - bike.z) * ahead.fz < -30;
    if (behind || Math.hypot(p.x - bike.x, p.z - bike.z) > PED_VIEW_M || ped.roadS < road.from || ped.roadS > road.to) {
      respawn(ped, i);
      road = net.get(ped.roadId);
      p = road.pose(ped.roadS);
    }
    const mix = road.biome(ped.roadS);
    const cw = cityWeightOf(mix);
    // У съезда тротуара нет: справа в развязке пешеходы не ходят.
    const offWalk = road.kind === 'ramp' || (ped.side > 0 && net.inJunction(road, ped.roadS));
    const visible = cw > 0.05 && !offWalk;
    ped.group.visible = visible;
    if (!visible) continue;

    // Пешеходы существуют только в городе: вместе с тротуаром они
    // подтягиваются к кромке дороги и уменьшаются при переходе.
    const jitter = Math.max(0, Math.abs(ped.lateralOffset) - 10.7);
    const side = ped.side < 0 ? -1 : 1;
    const gap = 1.15 + jitter * cw;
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
    ped.group.scale.set(cw, ped.baseScaleY * cw, cw);
    if (ped.walkSpeed !== 0) {
      const swing = Math.sin(now * 0.008 + ped.phase) * 0.45;
      ped.legL.rotation.x = swing;
      ped.legR.rotation.x = -swing;
    }
  }
}
