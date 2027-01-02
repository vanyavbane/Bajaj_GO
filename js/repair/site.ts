/* =========================================================================
 * РЕМОНТ ДОРОГИ: ПЛОЩАДКА
 * -------------------------------------------------------------------------
 * Что видно на месте ремонта: дальние щиты и конусы, ближние полосатые
 * щиты, яма с обломками, двое рабочих и экскаватор. Логика события
 * (где, когда, очередь машин) — в index.ts.
 * ========================================================================= */
import * as THREE from 'three';
import { box, cylinder } from '../geom.js';
import { mergeStatic } from '../mergeStatic.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { G } from '../state.js';

interface RepairWorker {
  head: THREE.Object3D;
  arm: THREE.Object3D;
}

export interface RepairModel {
  group: THREE.Group;
  /** Видна только вблизи: яма, рабочие, экскаватор. */
  near: THREE.Group;
  workers: RepairWorker[];
  boom: THREE.Object3D;
}

let cached: RepairModel | null = null;

/** Одна площадка на игру: двух ремонтов сразу не бывает. */
export function repairModel(): RepairModel {
  cached ??= buildRepairModel();
  return cached;
}

/** Площадка, скрытая до первого ремонта. */
function buildRepairModel(): RepairModel {
  const stripeTex = createCanvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d32f2f';
    ctx.lineWidth = 14;
    for (let x = -h; x < w + h; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h, 0);
      ctx.stroke();
    }
  });
  const workTex = createCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f5c400';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 10);
    ctx.lineTo(w - 10, h - 10);
    ctx.lineTo(10, h - 10);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#c62828';
    ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(w * 0.5, 48, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(w * 0.5 - 7, 56, 14, 34);
    ctx.fillRect(w * 0.5 + 4, 70, 26, 5);
  });

  const mat = {
    red: new THREE.MeshLambertMaterial({ color: 0xd32f2f, emissive: 0xb71c1c, emissiveIntensity: 0.35 }),
    white: new THREE.MeshLambertMaterial({ color: 0xf5f5f5, emissive: 0x888888, emissiveIntensity: 0.3 }),
    stripe: new THREE.MeshLambertMaterial({ map: stripeTex, emissive: 0x442222, emissiveIntensity: 0.35 }),
    work: new THREE.MeshBasicMaterial({ map: workTex, transparent: true }),
    cone: new THREE.MeshLambertMaterial({ color: 0xff6d00, emissive: 0xe65100, emissiveIntensity: 0.4 }),
    asphalt: new THREE.MeshLambertMaterial({ color: 0x2a2e33 }),
    gravel: new THREE.MeshLambertMaterial({ color: 0xc4a36a }),
    soil: new THREE.MeshLambertMaterial({ color: 0x4e342e }),
    vest: new THREE.MeshLambertMaterial({ color: 0xff6d00, emissive: 0xff6d00, emissiveIntensity: 0.45 }),
    cloth: new THREE.MeshLambertMaterial({ color: 0x37474f }),
    skin: new THREE.MeshLambertMaterial({ color: 0xd7a57a }),
    helm: new THREE.MeshLambertMaterial({ color: 0xff8f00, emissive: 0xff8f00, emissiveIntensity: 0.35 }),
    excav: new THREE.MeshLambertMaterial({ color: 0xf9a825 }),
    glass: new THREE.MeshLambertMaterial({ color: 0x263238 }),
    light: new THREE.MeshLambertMaterial({ color: 0xffee58, emissive: 0xffee58, emissiveIntensity: 0.8 }),
  };
  const coneGeo = new THREE.ConeGeometry(0.18, 0.48, 6);
  const tri = new THREE.Shape();
  tri.moveTo(0, 0.42);
  tri.lineTo(-0.38, -0.28);
  tri.lineTo(0.38, -0.28);
  tri.closePath();
  const triGeo = new THREE.ShapeGeometry(tri);

  function add(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function makeCone(parent: THREE.Object3D, x: number, z: number): THREE.Mesh {
    const c = add(parent, coneGeo, mat.cone, x, 0.3, z);
    c.receiveShadow = true;
    add(parent, cylinder(0.2, 0.2, 0.06, 6), mat.white, x, 0.04, z);
    add(parent, box(0.28, 0.06, 0.04), mat.white, x, 0.34, z);
    return c;
  }

  function makeSign(parent: THREE.Object3D, x: number, z: number): void {
    add(parent, cylinder(0.04, 0.04, 1.7, 6), mat.cloth, x, 0.85, z);
    const disc = add(parent, cylinder(0.34, 0.34, 0.06, 8), mat.red, x, 1.55, z);
    disc.rotation.x = Math.PI / 2;
    const band = add(parent, box(0.46, 0.08, 0.08), mat.white, x, 1.55, z);
    band.castShadow = true;
    const board = add(parent, triGeo, mat.work, x + 0.55, 1.55, z);
    board.castShadow = false;
  }

  function makeWorker(parent: THREE.Object3D, x: number, z: number, yaw: number): RepairWorker {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    add(g, box(0.16, 0.7, 0.16), mat.cloth, -0.1, 0.35, 0);
    add(g, box(0.16, 0.7, 0.16), mat.cloth, 0.1, 0.35, 0);
    add(g, box(0.42, 0.5, 0.26), mat.cloth, 0, 1.05, 0);
    add(g, box(0.46, 0.16, 0.28), mat.vest, 0, 1.18, 0);
    const head = add(g, box(0.22, 0.22, 0.22), mat.skin, 0, 1.48, 0);
    add(g, cylinder(0.16, 0.18, 0.12, 6), mat.helm, 0, 1.64, 0);
    const arm = new THREE.Group();
    arm.position.set(0.28, 1.25, 0);
    add(arm, box(0.1, 0.42, 0.1), mat.cloth, 0, -0.15, 0);
    add(arm, box(0.06, 0.06, 0.55), mat.cloth, 0.1, -0.4, 0.15);
    g.add(arm);
    parent.add(g);
    return { head, arm };
  }

  function makeExcavator(parent: THREE.Object3D): THREE.Object3D {
    const g = new THREE.Group();
    add(g, box(0.28, 0.22, 1.3), mat.cloth, -0.38, 0.18, 0);
    add(g, box(0.28, 0.22, 1.3), mat.cloth, 0.38, 0.18, 0);
    add(g, box(0.7, 0.35, 1.1), mat.excav, 0, 0.48, 0.1);
    add(g, box(0.62, 0.42, 0.55), mat.excav, 0, 0.85, -0.15);
    add(g, box(0.5, 0.28, 0.08), mat.glass, 0, 0.88, -0.42);
    add(g, box(0.08, 0.08, 0.08), mat.light, 0.32, 0.7, 0.55);
    add(g, box(0.08, 0.08, 0.08), mat.light, -0.32, 0.7, 0.55);
    const boom = new THREE.Group();
    boom.position.set(0, 0.7, 0.45);
    add(boom, box(0.12, 0.12, 0.9), mat.excav, 0, 0.15, 0.4);
    add(boom, box(0.36, 0.22, 0.28), mat.cloth, 0, -0.05, 0.9);
    g.add(boom);
    parent.add(g);
    g.position.set(0.15, 0, -1.6);
    return boom;
  }

  const group = new THREE.Group();
  const far = new THREE.Group();
  const near = new THREE.Group();
  group.add(far, near);

  makeSign(far, -0.9, 3.2);
  makeSign(far, 0.9, 3.2);
  for (let i = 0; i < 5; i++) makeCone(far, -1.1 + i * 0.55, 4.1 - i * 0.15);

  for (let i = 0; i < 3; i++) {
    const shield = add(near, box(1.15, 0.7, 0.06), mat.stripe, -1.05 + i * 1.05, 0.7, 2.2);
    add(near, cylinder(0.04, 0.04, 0.7, 6), mat.cloth, shield.position.x - 0.4, 0.35, 2.2);
    add(near, cylinder(0.04, 0.04, 0.7, 6), mat.cloth, shield.position.x + 0.4, 0.35, 2.2);
  }
  for (const side of [-1, 1]) {
    makeCone(near, side * 1.15, 1.2);
    makeCone(near, side * 1.15, -0.6);
  }

  add(near, box(2.4, 0.08, 3.2), mat.soil, 0, 0.05, -0.2);
  add(near, box(1.7, 0.1, 2.2), mat.gravel, 0, 0.1, -0.15);
  add(near, box(1.1, 0.12, 1.4), mat.asphalt, 0, 0.16, -0.1);
  add(near, cylinder(0.08, 0.08, 0.9, 6), mat.cloth, 0.2, 0.22, -0.3).rotation.z = 0.6;
  for (let i = 0; i < 4; i++) {
    const chunk = add(near, box(0.35, 0.12, 0.28), mat.asphalt, -1.1 + i * 0.7, 0.2, 1.15);
    chunk.rotation.y = i * 0.4;
    chunk.rotation.z = 0.15 * (i % 2 ? 1 : -1);
  }

  const workers = [makeWorker(near, -0.7, 0.4, 0.4), makeWorker(near, 0.75, 0.15, -0.8)];
  const boom = makeExcavator(near);
  // Склеиваем статичные конусы, щиты, яму и корпуса; анимированные головы/руки рабочих и стрелу оставляем в keep.
  mergeStatic(far);
  mergeStatic(near, { keep: [boom, ...workers.flatMap((w) => [w.head, w.arm])] });
  group.visible = false;
  G.scene.add(group);
  return { group, near, workers, boom };
}
