import * as THREE from 'three';
import { box, cylinder } from '../geom.js';
import { G } from '../state.js';

export interface SparePartModel {
  group: THREE.Group;
  gear: THREE.Mesh;
  parts: THREE.Mesh[];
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

  const mat = new THREE.MeshLambertMaterial({ color: COLORS.clean.metal });
  const accent = new THREE.MeshLambertMaterial({ color: COLORS.clean.accent });

  const gear = new THREE.Mesh(cylinder(0.42, 0.42, 0.12, 10), mat);
  gear.rotation.x = Math.PI / 2;
  gear.position.y = 0.45;
  gear.castShadow = true;
  group.add(gear);

  const hole = new THREE.Mesh(cylinder(0.14, 0.14, 0.14, 10), accent);
  hole.rotation.x = Math.PI / 2;
  hole.position.y = 0.45;
  group.add(hole);

  const parts: THREE.Mesh[] = [gear, hole];
  for (let i = 0; i < 6; i++) {
    const tooth = new THREE.Mesh(box(0.14, 0.12, 0.16), mat.clone());
    const a = (i / 6) * Math.PI * 2;
    tooth.position.set(Math.cos(a) * 0.42, 0.45, Math.sin(a) * 0.42);
    tooth.rotation.y = a;
    tooth.castShadow = true;
    group.add(tooth);
    parts.push(tooth);
  }

  const wrench = new THREE.Mesh(box(0.18, 0.08, 0.95), accent.clone());
  wrench.position.set(0.18, 0.56, 0);
  wrench.rotation.y = 0.45;
  wrench.rotation.z = 0.2;
  wrench.castShadow = true;
  group.add(wrench);
  parts.push(wrench);

  const head = new THREE.Mesh(box(0.34, 0.1, 0.26), accent.clone());
  head.position.set(0.18, 0.56, 0.42);
  head.rotation.y = 0.45;
  head.castShadow = true;
  group.add(head);
  parts.push(head);

  G.scene.add(group);
  return { group, gear, parts };
}

export function setSparePartVariant(model: SparePartModel, variant: SparePartVariant): void {
  const c = COLORS[variant];
  const [gear, hole, t1, t2, t3, t4, t5, t6, wrench, head] = model.parts;
  const metal = [gear, t1, t2, t3, t4, t5, t6];
  const acc = [hole, wrench, head];
  for (const m of metal) {
    const mat = m.material as THREE.MeshLambertMaterial;
    mat.color.setHex(c.metal);
    mat.emissive.setHex(c.emissive);
    mat.emissiveIntensity = 0.12;
  }
  for (const m of acc) {
    const mat = m.material as THREE.MeshLambertMaterial;
    mat.color.setHex(c.accent);
    mat.emissive.setHex(c.emissive);
    mat.emissiveIntensity = 0.08;
  }
}
