/** Фигура редактора: куб, цилиндр, сфера, конус или знак. */
import * as THREE from 'three';
import { clamp, uid } from './patch.js';

export function defaultItem(type, pos, extra = {}) {
  return { id: uid(), type, x: pos.x, y: pos.y, z: pos.z, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, color: '#7aa8c7', label: '', ...extra };
}

export function makeMesh(item) {
  const color = new THREE.Color(item.color || '#7aa8c7');
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.15 });
  let geo;
  switch (item.type) {
    case 'cylinder': geo = new THREE.CylinderGeometry(0.6, 0.6, 1.6, 16); break;
    case 'sphere': geo = new THREE.SphereGeometry(0.8, 18, 14); break;
    case 'cone': geo = new THREE.ConeGeometry(0.8, 1.8, 16); break;
    case 'sign': {
      const group = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.4, 10), new THREE.MeshStandardMaterial({ color: 0x666666, roughness: 0.6 }));
      pole.position.y = 1.2;
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.08), mat);
      board.position.y = 2.5;
      group.add(pole, board);
      group.userData.boardMat = mat;
      return group;
    }
    case 'box':
    default: geo = new THREE.BoxGeometry(1.4, 1.4, 1.4); break;
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

export function applyTransform(obj, item) {
  obj.position.set(Number(item.x) || 0, Number(item.y) || 0, Number(item.z) || 0);
  obj.rotation.set(Number(item.rx) || 0, Number(item.ry) || 0, Number(item.rz) || 0);
  obj.scale.set(clamp(item.sx, 0.05, 50), clamp(item.sy, 0.05, 50), clamp(item.sz, 0.05, 50));
}
