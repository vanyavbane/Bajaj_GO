/* =========================================================================
 * ОБОЧИНА: СЛОТЫ ВДОЛЬ ТРАССЫ
 * -------------------------------------------------------------------------
 * 24 слота через 20 м: щиты через один, порталы. Создаются один раз; кадр
 * (index.js) переставляет их вперёд по маршруту. Дома и фонари — js/decor/city.ts.
 * ========================================================================= */
import * as THREE from 'three';
import type { RoadsideSlot } from '../game-state.js';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';
import type { RoadsideModels } from './models.js';

const NUM_ROADSIDE_SLOTS = 24;
const SLOT_STEP = 20;

export const roadsideSlots: RoadsideSlot[] = [];

/** Новый заезд: слоты снова у старта. */
export function resetRoadsideSlots(): void {
  roadsideSlots.forEach((slot, i) => {
    slot.s = i * SLOT_STEP - 20;
  });
}

/** Создаёт слоты: щиты и порталы. */
export function buildRoadsideSlots(
  { createBillboardMesh }: RoadsideModels,
  biomeSignTextures: THREE.Texture[][]
): void {
  for (let i = 0; i < NUM_ROADSIDE_SLOTS; i++) {
    const slot: RoadsideSlot = {
      idx: i,
      s: i * SLOT_STEP,
      billboard: null,
      portal: null,
    };

    if (i % 2 === 1) {
      const bb = createBillboardMesh(i, i % 3 === 1);
      // adVersion/banner: первый кадр рисует процедурную текстуру, затем
      // updateRoadside выбирает баннер через AdManager (там уже известен s слота).
      slot.billboard = {
        group: bb.group,
        faceMat: bb.faceMat,
        texIndex: i,
        biome: -1,
        side: i % 4 === 1 ? 1 : -1,
        adVersion: -1,
        banner: null,
      };
      G.scene.add(bb.group);
    }

    // Порталы: в городе — каждые 6 слотов, вне города — один на весь круг.
    // Меняем только видимость, геометрия создаётся один раз.
    if (i % 6 === 0 || i === 7) {
      const pg = new THREE.Group();
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 7.6, 8), G.M.chrome);
      pL.position.set(-10.3, 3.8, 0);
      const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 7.6, 8), G.M.chrome);
      pR.position.set(10.3, 3.8, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(21.2, 0.35, 0.35), G.M.chrome);
      beam.position.set(0, 7.4, 0);
      // Первый кадр — указатель города. updateRoadside сразу подставит
      // табличку текущего биома из biomeSignTextures.
      const citySigns = biomeSignTextures[0];
      const boardMat = new THREE.MeshStandardMaterial({
        map: citySigns[Math.floor(i / 6) % citySigns.length],
        roughness: 0.45,
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(10.2, 2.6, 0.22), boardMat);
      // Полотно вынесено перед поперечной балкой: балка и опоры остаются за рекламой.
      board.position.set(0, 7.1, 0.32);
      pg.add(pL, pR, beam, board);
      mergeStatic(pg, { keep: [board] });
      slot.portal = { group: pg, boardMat, biome: -1, texIndex: 0, adVersion: -1, banner: null, broken: false };
      G.scene.add(pg);
    }

    roadsideSlots.push(slot);
  }
}
