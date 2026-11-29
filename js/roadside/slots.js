/* =========================================================================
 * ОБОЧИНА: СЛОТЫ ВДОЛЬ ТРАССЫ
 * -------------------------------------------------------------------------
 * 24 слота через 20 м: фонари, дома, деревья, щиты через один, порталы.
 * Создаются один раз; кадр (index.js) переставляет их вперёд по маршруту.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';

/** Создаёт слоты и кладёт их в G.roadsideSlots. */
export function buildRoadsideSlots({ createBuildingGroup, createBillboardMesh, addLampPart }, biomeSignTextures) {
  for (let i = 0; i < G.NUM_ROADSIDE_SLOTS; i++) {
    const slot = {
      idx: i,
      s: i * G.SLOT_STEP,
      leftLamp: new THREE.Group(),
      rightLamp: new THREE.Group(),
      leftProp: new THREE.Group(),
      rightProp: new THREE.Group(),
      billboard: null,
      portal: null
    };

    for (const [side, lgrp] of [[-1, slot.leftLamp], [1, slot.rightLamp]]) {
      addLampPart(lgrp, side);
      G.scene.add(lgrp);
    }

    const leftHouse = createBuildingGroup(i * 3 + 1);
    const rightHouse = createBuildingGroup(i * 3 + 2);
    slot.leftProp.add(leftHouse.group);
    slot.leftProp.userData.reach = leftHouse.reach;
    slot.rightProp.add(rightHouse.group);
    slot.rightProp.userData.reach = rightHouse.reach;

    if (i % 2 === 0) {
      const treeGrp = new THREE.Group();
      const trk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.4, 0.55), G.M.trunk);
      trk.position.y = 1.2;
      const cr1 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.6, 2.8), G.M.tree1);
      cr1.position.y = 3.2;
      const cr2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 2.0), G.M.tree2);
      cr2.position.y = 4.8;
      cr1.castShadow = true;
      treeGrp.add(trk, cr1, cr2);
      treeGrp.position.set(0, 0, 7);
      slot.leftProp.add(treeGrp);
    }
    G.scene.add(slot.leftProp, slot.rightProp);

    if (i % 2 === 1) {
      const bb = createBillboardMesh(i, i % 3 === 1);
      // adVersion/banner: первый кадр рисует процедурную текстуру, затем
      // updateRoadside выбирает баннер через AdManager (там уже известен s слота).
      slot.billboard = {
        group: bb.group,
        faceMat: bb.faceMat,
        texIndex: i,
        biome: -1,
        candidate: -1,
        biomeHold: 0,
        side: i % 4 === 1 ? 1 : -1,
        adVersion: -1,
        banner: null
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
        roughness: 0.45
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.4, 0.22), boardMat);
      board.position.set(0, 7.1, 0);
      pg.add(pL, pR, beam, board);
      slot.portal = { group: pg, boardMat, biome: -1, candidate: -1, biomeHold: 0, texIndex: 0, adVersion: -1, banner: null };
      G.scene.add(pg);
    }

    G.roadsideSlots.push(slot);
  }
}
