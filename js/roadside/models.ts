/* =========================================================================
 * ОБОЧИНА: ЗДАНИЯ, ЩИТЫ, ФОНАРИ
 * -------------------------------------------------------------------------
 * Материалы и сборка моделей одного слота. Окна и головы фонарей светятся
 * ночью: их материалы — экспорты windowLitMat и lampHeadMat.
 * ========================================================================= */
import * as THREE from 'three';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';
import { box } from '../geom.js';
import { createCanvasTexture } from '../render/canvasTexture.js';

export let windowLitMat: THREE.MeshStandardMaterial;

export let lampHeadMat: THREE.MeshStandardMaterial;

/**
 * Одна мягкая эмиссивная маска окна. По тому же принципу, что фасады
 * набережной: чёрный фон не светится, тёплая область окна даёт emissive.
 * Текстура общая для всех окон — без отдельных материалов и источников света.
 */
function createWindowEmissiveTexture(): THREE.CanvasTexture {
  return createCanvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 64, 64);
    ctx.shadowColor = '#ffd978';
    ctx.shadowBlur = 9;
    ctx.fillStyle = '#ffd978';
    ctx.fillRect(11, 8, 42, 48);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffd978';
    ctx.fillRect(14, 11, 36, 42);
    ctx.fillStyle = 'rgba(255,235,185,0.28)';
    ctx.fillRect(14, 11, 36, 10);
  });
}

/** Материалы и строители моделей. `billboardTextures` — процедурные щиты. */
export function buildRoadsideModels(billboardTextures: THREE.Texture[]) {
  const buildingMats = [G.M.brick, G.M.brickAlt, G.M.brick3, G.M.plaster];
  const windowEmissiveMap = createWindowEmissiveTexture();
  windowLitMat = new THREE.MeshStandardMaterial({
    color: 0x514638,
    emissive: 0xffc96b,
    emissiveMap: windowEmissiveMap,
    emissiveIntensity: 0,
    roughness: 0.3,
  });
  const windowOffMat = new THREE.MeshStandardMaterial({ color: 0x2c3847, roughness: 0.25, metalness: 0.6 });
  const windowFrameMat = new THREE.MeshStandardMaterial({ color: 0x777d82, roughness: 0.82 });
  lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffb74d, emissiveIntensity: 1.5 });

  const roofMat = G.M.metalRoof;
  const trimMat = G.M.concrete;

  function createBuildingGroup(seed: number): { group: THREE.Group; reach: number; along: number } {
    const g = new THREE.Group();
    const style = seed % 4;
    const w = 9 + (seed % 5) * 1.25;
    const h = (style === 0 ? 8 : style === 2 ? 9 : 12) + (seed % 4) * (style === 1 ? 2.4 : 1.25);
    const d = 8 + (seed % 3) * 1.5;
    const facade = buildingMats[seed % buildingMats.length];
    const floors = Math.max(2, Math.floor(h / 2.8));
    const bayW = style === 1 ? 1.15 : 0.8;

    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      shadow = true
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };

    // Фундамент, цоколь и основной объём.
    add(box(w + 1.4, 0.5, d + 1.4), G.M.concrete, 0, 0.25, 0);
    add(box(w + 0.25, 0.65, d + 0.25), trimMat, 0, 0.7, 0);
    add(box(w, h, d), facade, 0, h / 2 + 0.95, 0);

    // Угловые вертикальные пилястры и горизонтальные пояса этажей.
    for (const x of [-1, 1]) {
      add(box(0.28, h + 0.15, 0.32), trimMat, x * (w / 2 - 0.18), h / 2 + 0.95, d / 2 + 0.04);
      add(box(0.28, h + 0.15, 0.32), trimMat, x * (w / 2 - 0.18), h / 2 + 0.95, -d / 2 - 0.04);
    }
    for (let floor = 1; floor < floors; floor++) {
      const y = 0.95 + floor * (h / floors);
      add(box(w + 0.18, 0.16, 0.18), trimMat, 0, y, d / 2 + 0.08, false);
    }

    // Окна с глубокими рамами, подоконниками и центральным импостом.
    for (const side of [-1, 1]) {
      for (let floor = 0; floor < floors; floor++) {
        const y = 2.0 + floor * (h / floors);
        for (let col = 0; col < 3; col++) {
          const z = (col - 1) * Math.min(2.35, d * 0.27);
          const x = side * (w / 2 + 0.075);
          const lit = (seed + floor * 7 + col * 3 + side) % 5 !== 0;
          add(box(0.18, 1.42, 1.16), windowFrameMat, x, y, z, false);
          add(box(0.2, 1.08, 0.82), lit ? windowLitMat : windowOffMat, x + side * 0.075, y + 0.02, z, false);
          add(box(0.08, 1.08, 0.08), windowFrameMat, x + side * 0.19, y + 0.02, z, false);
          add(box(0.22, 0.09, 0.9), trimMat, x + side * 0.08, y - 0.61, z, false);
          add(box(0.22, 0.08, 0.82), windowFrameMat, x + side * 0.09, y + 0.02, z, false);
        }
      }
    }

    // Балконы с плитами и ограждениями на главном фасаде.
    for (let floor = 1; floor < floors; floor += 2) {
      for (const z of [-d * 0.25, d * 0.25]) {
        const y = 1.45 + floor * (h / floors);
        const x = w / 2 + 0.62;
        add(box(1.25, 0.14, 2.0), trimMat, x, y, z);
        add(box(0.12, 0.72, 2.0), G.M.metalDark, x + 0.58, y + 0.4, z, false);
        add(box(0.12, 0.72, 0.12), G.M.metalDark, x + 0.12, y + 0.4, z - 0.92, false);
        add(box(0.12, 0.72, 0.12), G.M.metalDark, x + 0.12, y + 0.4, z + 0.92, false);
        add(box(0.14, 0.12, 2.0), G.M.chrome, x + 0.58, y + 0.78, z, false);
      }
    }

    // Выступающий эркер на одном из торцов.
    const bay = add(box(bayW, h * 0.62, Math.min(4.0, d * 0.46)), facade, -w / 2 - bayW / 2 + 0.05, h * 0.42 + 0.95, 0);
    bay.castShadow = true;
    for (let y = 3.2; y < h * 0.62; y += 2.6) {
      add(box(0.14, 1.0, 0.88), windowLitMat, -w / 2 - bayW - 0.02, y, 0, false);
    }

    // Входная группа, козырёк и широкая витрина на первом этаже.
    add(box(0.18, 2.45, 1.55), windowOffMat, w / 2 + 0.05, 1.9, -d * 0.2, false);
    add(box(1.25, 0.16, 2.25), roofMat, w / 2 + 0.48, 3.15, -d * 0.2);
    add(box(0.18, 1.7, 2.6), windowOffMat, -w / 2 - 0.06, 1.85, 0, false);
    if (style === 2) {
      add(box(0.55, 0.55, d + 0.45), roofMat, 0, 3.8, d / 2 + 0.16);
      add(box(0.18, 0.18, d + 0.55), G.M.metalDark, 0, 3.48, d / 2 + 0.18);
    }

    // Крыша: часть домов со скатами, часть — с плоской кровлей и парапетом.
    if (style === 0 || style === 3) {
      const rise = style === 0 ? 2.5 : 3.1;
      const slope = Math.atan2(rise, w / 2);
      const panelLength = Math.sqrt((w / 2) ** 2 + rise ** 2) + 0.25;
      for (const side of [-1, 1]) {
        const panel = add(box(panelLength, 0.3, d + 0.8), roofMat, side * w * 0.25, h + 0.95 + rise * 0.5, 0);
        panel.rotation.z = side < 0 ? slope : -slope;
      }
      add(box(0.38, 0.32, d + 1.0), trimMat, 0, h + 0.95 + rise, 0);
      // Дымоход и небольшой слуховой фонарь на скате.
      add(box(0.72, 1.15, 0.72), trimMat, -w * 0.28, h + 1.25, -d * 0.22);
      add(box(1.65, 1.05, 1.25), facade, w * 0.18, h + 1.15, d * 0.2);
      add(box(1.82, 0.18, 1.42), roofMat, w * 0.18, h + 1.72, d * 0.2);
    } else {
      add(box(w + 0.65, 0.45, d + 0.65), roofMat, 0, h + 1.2, 0);
      add(box(w + 0.85, 0.7, 0.28), trimMat, 0, h + 1.45, d / 2 + 0.18);
      add(box(w + 0.85, 0.7, 0.28), trimMat, 0, h + 1.45, -d / 2 - 0.18);
      add(box(1.2, 1.8, 1.1), trimMat, -w * 0.22, h + 2.1, -d * 0.18);
      if (style === 1) {
        for (const z of [-d * 0.28, d * 0.28]) {
          add(box(1.8, 0.16, 0.18), G.M.metalDark, 0, h + 2.15, z, false);
        }
      }
    }

    // Водостоки по углам фасада.
    for (const side of [-1, 1]) {
      add(box(0.16, h + 0.6, 0.16), G.M.metalDark, side * (w / 2 + 0.12), h / 2 + 0.95, d / 2 + 0.16, false);
    }

    // Все неподвижные детали сводятся в несколько общих мешей по материалам.
    mergeStatic(g);
    return { group: g, reach: w / 2 + bayW + 0.9, along: d / 2 + 1.2 };
  }

  /**
   * Билборд: две опоры вынесены за боковые края увеличенного щита, чтобы не перекрывать рекламное полотно.
   */
  function createBillboardMesh(
    texIndex: number,
    withSpotlights: boolean
  ): { group: THREE.Group; faceMat: THREE.MeshStandardMaterial } {
    const g = new THREE.Group();
    for (const px of [-5.35, 5.35]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 9.0, 8), G.M.metalDark);
      // Метр уходит в землю: щит стоит поперёк откоса, и одна опора иначе висела бы.
      post.position.set(px, 3.5, -0.55);
      post.castShadow = true;
      g.add(post);
    }

    const frame = new THREE.Mesh(new THREE.BoxGeometry(10.2, 4.0, 0.5), G.M.metalDark);
    frame.position.set(0, 8.4, -0.15);
    frame.castShadow = true;
    g.add(frame);

    const faceMat = new THREE.MeshStandardMaterial({
      map: billboardTextures[texIndex % billboardTextures.length],
      roughness: 0.4,
      emissive: withSpotlights ? 0x222222 : 0x000000,
    });
    const face = new THREE.Mesh(new THREE.BoxGeometry(9.7, 3.6, 0.9), faceMat);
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
    mergeStatic(g, { keep: [face], palette: 'all', shadowUnion: true });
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
