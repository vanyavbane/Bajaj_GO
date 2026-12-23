/* =========================================================================
 * ОБОЧИНА: ЗДАНИЯ, ЩИТЫ, ФОНАРИ
 * -------------------------------------------------------------------------
 * Материалы и сборка моделей одного слота. Окна и головы фонарей светятся
 * ночью: их материалы — экспорты windowLitMat и lampHeadMat.
 * ========================================================================= */
import * as THREE from 'three';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';

export let windowLitMat: THREE.MeshStandardMaterial;

export let lampHeadMat: THREE.MeshStandardMaterial;

/** Материалы и строители моделей. `billboardTextures` — процедурные щиты. */
export function buildRoadsideModels(billboardTextures: THREE.Texture[]) {
  const buildingMats = [
    new THREE.MeshStandardMaterial({ color: 0x4f5866, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: 0x5c6270, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: 0x695f5c, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: 0x3e4c5e, roughness: 0.8 }),
  ];
  windowLitMat = new THREE.MeshStandardMaterial({
    color: 0xffe082,
    emissive: 0xffb300,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  const windowOffMat = new THREE.MeshStandardMaterial({ color: 0x2c3847, roughness: 0.25, metalness: 0.6 });
  lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffb74d, emissiveIntensity: 1.5 });

  const brickMat = new THREE.MeshStandardMaterial({ color: 0x7a4033, roughness: 0.92 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2f343d, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xa9b3c0, roughness: 0.75 });

  function createBuildingGroup(seed: number): { group: THREE.Group; reach: number; along: number } {
    const g = new THREE.Group();
    const w = 8 + (seed % 5) * 1.4;
    const h = 12 + (seed % 7) * 3.2;
    const d = 8 + (seed % 3) * 1.6;
    const facade = seed % 4 === 1 ? brickMat : buildingMats[seed % buildingMats.length];

    // Фундамент и бетонная плита вокруг здания.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 0.55, d + 1.6), G.M.concrete);
    slab.position.y = 0.28;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facade);
    body.position.y = h / 2 + 0.4;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Парапет крыши и техническая надстройка.
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.55, d + 0.5), roofMat);
    parapet.position.y = h + 0.55;
    parapet.castShadow = true;
    g.add(parapet);
    const roofBox = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, 1.2, d * 0.3), trimMat);
    roofBox.position.set(w * 0.16, h + 1.4, -d * 0.12);
    g.add(roofBox);

    // Эркер на одном из фасадов: выступающий объём со своими окнами.
    const bayW = 1.5;
    const bay = new THREE.Mesh(new THREE.BoxGeometry(bayW, h * 0.58, Math.min(4.2, d * 0.48)), facade);
    bay.position.set(-w / 2 - bayW / 2 + 0.05, h * 0.42, 0);
    bay.castShadow = true;
    g.add(bay);
    for (let y = 3.2; y < h * 0.62; y += 2.6) {
      const bayWin = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 1.0, 0.85),
        (seed + Math.floor(y)) % 3 ? windowLitMat : windowOffMat
      );
      bayWin.position.set(-w / 2 - bayW + 0.02, y, 0);
      g.add(bayWin);
    }

    for (let y = 2.5; y < h - 1.5; y += 2.6) {
      for (let z = -d / 2 + 1.4; z <= d / 2 - 1.4; z += 2.1) {
        const lit = Math.floor(y * 3 + z * 7 + seed) % 5 !== 0;
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.9), lit ? windowLitMat : windowOffMat);
        win.position.set(-w / 2 - 0.03, y, z);
        g.add(win);
        const win2 = win.clone();
        win2.position.x = w / 2 + 0.03;
        g.add(win2);
      }
    }

    // Вход: тёмный проём с козырьком на противоположном фасаде.
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 1.9), windowOffMat);
    door.position.set(w / 2 + 0.05, 1.6, -d * 0.18);
    g.add(door);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 2.6), trimMat);
    canopy.position.set(w / 2 + 0.4, 2.95, -d * 0.18);
    g.add(canopy);
    // Дом неподвижен: ~70 коробок склеиваются в меш на материал.
    mergeStatic(g);
    // За фасад торчат козырёк и эркер, эркер дальше.
    return { group: g, reach: w / 2 + bayW, along: d / 2 + 0.8 };
  }

  /**
   * Билборд: два столба позади щита. Рекламный блок глубже столбов и выдвинут
   * вперёд, поэтому столбы не перекрывают картинку.
   */
  function createBillboardMesh(
    texIndex: number,
    withSpotlights: boolean
  ): { group: THREE.Group; faceMat: THREE.MeshStandardMaterial } {
    const g = new THREE.Group();
    for (const px of [-2.7, 2.7]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 9.0, 8), G.M.metalDark);
      // Метр уходит в землю: щит стоит поперёк откоса, и одна опора иначе висела бы.
      post.position.set(px, 3.5, -0.55);
      post.castShadow = true;
      g.add(post);
    }

    const frame = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3.7, 0.5), G.M.metalDark);
    frame.position.set(0, 8.4, -0.15);
    frame.castShadow = true;
    g.add(frame);

    const faceMat = new THREE.MeshStandardMaterial({
      map: billboardTextures[texIndex % billboardTextures.length],
      roughness: 0.4,
      emissive: withSpotlights ? 0x222222 : 0x000000,
    });
    const face = new THREE.Mesh(new THREE.BoxGeometry(8.9, 3.3, 0.9), faceMat);
    face.position.set(0, 8.4, 0.28);
    g.add(face);

    if (withSpotlights) {
      for (const sx of [-3.0, 3.0]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.85), G.M.chrome);
        bar.position.set(sx, 10.35, 0.55);
        g.add(bar);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.28), lampHeadMat);
        lamp.position.set(sx, 10.3, 0.9);
        g.add(lamp);
      }
    }
    return { group: g, faceMat };
  }

  function addLampPart(lgrp: THREE.Group, side: number): void {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 6.2, 8), G.M.metalDark);
    pole.position.y = 3.1;
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.12), G.M.metalDark);
    arm.position.set(-side * 0.75, 6.1, 0);
    // Тень как у столба: тогда столб и кронштейн склеиваются в один меш.
    arm.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 0.32), lampHeadMat);
    head.position.set(-side * 1.45, 6.05, 0);

    // МКАД: вторая голова на той же мачте — «двойные мачты» магистрали.
    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.1), G.M.metalDark);
    arm2.position.set(-side * 0.55, 6.55, 0);
    const head2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.3), lampHeadMat);
    head2.position.set(-side * 1.05, 6.5, 0);
    arm2.visible = false;
    head2.visible = false;

    lgrp.add(pole, arm, head, arm2, head2);
    lgrp.userData.extraHeads = [arm2, head2];
    lgrp.userData.lightHead = head;
    mergeStatic(lgrp, { keep: [head, arm2, head2] });
  }
  return { createBuildingGroup, createBillboardMesh, addLampPart };
}

/** Строители моделей обочины: дома, щиты, фонари. */
export type RoadsideModels = ReturnType<typeof buildRoadsideModels>;
