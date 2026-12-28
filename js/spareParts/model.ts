import * as THREE from 'three';
import { box, cylinder } from '../geom.js';
import { G } from '../state.js';

export interface SparePartModel {
  group: THREE.Group;
  metalMat: THREE.MeshLambertMaterial;
  accentMat: THREE.MeshLambertMaterial;
}

const COLORS = {
  rusty: { metal: 0x8a5a3a, accent: 0x6f432d, emissive: 0x2a1208 },
  dusty: { metal: 0x9a8a72, accent: 0x7a6b57, emissive: 0x1c160f },
  clean: { metal: 0xb8c4cf, accent: 0x7f8d99, emissive: 0x10161d },
} as const;

export type SparePartVariant = keyof typeof COLORS;

export function buildSparePartModel(): SparePartModel {
  const group = new THREE.Group();
  group.visible = false;

  const metalMat = new THREE.MeshLambertMaterial({ color: COLORS.clean.metal });
  const accentMat = new THREE.MeshLambertMaterial({ color: COLORS.clean.accent });

  const gear = new THREE.Mesh(cylinder(0.42, 0.42, 0.12, 10), metalMat);
  gear.rotation.x = Math.PI / 2;
  gear.position.y = 0.45;
  gear.castShadow = true;
  group.add(gear);

  const hole = new THREE.Mesh(cylinder(0.14, 0.14, 0.14, 10), accentMat);
  hole.rotation.x = Math.PI / 2;
  hole.position.y = 0.45;
  group.add(hole);

  for (let i = 0; i < 6; i++) {
    const tooth = new THREE.Mesh(box(0.14, 0.12, 0.16), metalMat);
    const a = (i / 6) * Math.PI * 2;
    tooth.position.set(Math.cos(a) * 0.42, 0.45, Math.sin(a) * 0.42);
    tooth.rotation.y = a;
    tooth.castShadow = true;
    group.add(tooth);
  }

  const wrench = new THREE.Mesh(box(0.18, 0.08, 0.95), accentMat);
  wrench.position.set(0.18, 0.56, 0);
  wrench.rotation.y = 0.45;
  wrench.rotation.z = 0.2;
  wrench.castShadow = true;
  group.add(wrench);

  const head = new THREE.Mesh(box(0.34, 0.1, 0.26), accentMat);
  head.position.set(0.18, 0.56, 0.42);
  head.rotation.y = 0.45;
  head.castShadow = true;
  group.add(head);

  G.scene.add(group);
  return { group, metalMat, accentMat };
}

export function setSparePartVariant(model: SparePartModel, variant: SparePartVariant): void {
  const c = COLORS[variant];
  model.metalMat.color.setHex(c.metal);
  model.metalMat.emissive.setHex(c.emissive);
  model.metalMat.emissiveIntensity = 0.12;
  model.accentMat.color.setHex(c.accent);
  model.accentMat.emissive.setHex(c.emissive);
  model.accentMat.emissiveIntensity = 0.08;
}
