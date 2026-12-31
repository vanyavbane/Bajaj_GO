/**
 * Разрушение крупных придорожных конструкций.
 * Обломки — ограниченный пул лёгких коробчатых фрагментов без отдельного physics engine.
 */
import * as THREE from 'three';
import { roadsideSlots } from './roadside/slots.js';
import { G } from './state.js';

interface Debris {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  life: number;
  owner: THREE.Object3D;
}

const debris: Debris[] = [];
const MAX_DEBRIS = 96;
const DEBRIS_LIFE_S = 5.2;
const AIRBORNE_BREAK_MIN_KMH = 80;
const _world = new THREE.Vector3();
const _local = new THREE.Vector3();

function addFragments(owner: THREE.Object3D, kind: 'portal' | 'overpass', impact: THREE.Vector3): void {
  owner.updateMatrixWorld(true);
  const count = kind === 'portal' ? 12 : 22;
  const material = new THREE.MeshStandardMaterial({
    color: kind === 'portal' ? 0x87939c : 0x777d82,
    roughness: 0.78,
    metalness: kind === 'portal' ? 0.48 : 0.16,
  });
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    let x: number, y: number, z: number;
    if (kind === 'portal') {
      if (i < 4) {
        x = i < 2 ? -10.3 : 10.3;
        y = 1.0 + (i % 2) * 2.8;
        z = ((i % 3) - 1) * 0.14;
      } else if (i < 8) {
        x = (i - 5.5) * 4.7;
        y = 7.3 + (i % 2) * 0.18;
        z = 0;
      } else {
        x = (i - 9.5) * 1.7;
        y = 7.1 + ((i % 3) - 1) * 0.55;
        z = 0.35;
      }
    } else {
      x = ((i % 8) - 3.5) * 4.6;
      y = i < 12 ? 9.1 : 7.9;
      z = i < 12 ? ((i % 3) - 1) * 3.2 : i % 2 ? -5.2 : 5.2;
    }
    points.push(new THREE.Vector3(x, y, z));
  }

  const rotation = owner.getWorldQuaternion(new THREE.Quaternion());
  for (let i = 0; i < points.length; i++) {
    if (debris.length >= MAX_DEBRIS) break;
    const local = points[i];
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(
        kind === 'portal' ? (i < 4 ? 0.35 : 1.2 + (i % 3) * 0.45) : 1.2 + (i % 4) * 0.55,
        kind === 'portal' ? 0.35 + (i % 3) * 0.18 : 0.45 + (i % 3) * 0.22,
        kind === 'portal' ? 0.28 + (i % 2) * 0.18 : 0.65 + (i % 2) * 0.4
      ),
      material
    );
    _world.copy(local);
    owner.localToWorld(_world);
    mesh.position.copy(_world);
    mesh.quaternion.copy(rotation);
    const dx = mesh.position.x - impact.x;
    const dz = mesh.position.z - impact.z;
    const length = Math.hypot(dx, dz) || 1;
    const strength = 2.5 + (i % 5) * 0.9;
    G.scene.add(mesh);
    debris.push({
      mesh,
      velocity: new THREE.Vector3(
        (dx / length) * strength + Math.sin(i * 7.1) * 1.8,
        2.2 + (i % 4) * 1.15,
        (dz / length) * strength + Math.cos(i * 4.3) * 1.8
      ),
      spin: new THREE.Vector3(1.5 + (i % 3), 0.8 + (i % 5) * 0.35, 1.1 + (i % 4) * 0.4),
      age: 0,
      life: DEBRIS_LIFE_S,
      owner,
    });
  }
}

function breakStructure(owner: THREE.Object3D, kind: 'portal' | 'overpass', impact: THREE.Vector3): boolean {
  if (owner.userData.destructionBroken) return false;
  owner.userData.destructionBroken = true;
  owner.visible = false;
  addFragments(owner, kind, impact);
  return true;
}

function insidePortal(portal: THREE.Object3D, point: THREE.Vector3): boolean {
  portal.updateMatrixWorld(true);
  _local.copy(point);
  portal.worldToLocal(_local);
  return Math.abs(_local.x) < 11.1 && _local.y > 0.1 && _local.y < 8.15 && Math.abs(_local.z) < 0.9;
}

/** ДТП: ломается только рекламный портал, когда в него влетает отлетевший гонщик. */
export function checkCrashPortalContact(point: { x: number; y: number; z: number }): void {
  _world.set(point.x, point.y, point.z);
  for (const slot of roadsideSlots) {
    const portal = slot.portal;
    if (!portal || !portal.group.visible || portal.broken) continue;
    if (!insidePortal(portal.group, _world)) continue;
    portal.broken = true;
    breakStructure(portal.group, 'portal', _world);
    return;
  }
}

/** Полёт на высокой скорости: контакт с эстакадой или порталом ломает конструкцию, но не игрока. */
export function checkAirborneStructureContact(): boolean {
  if (!G.jumpState.airborne || G.speed < AIRBORNE_BREAK_MIN_KMH) return false;
  G.bikeRoot.getWorldPosition(_world);
  for (const slot of roadsideSlots) {
    const portal = slot.portal;
    if (!portal || !portal.group.visible || portal.broken || !insidePortal(portal.group, _world)) continue;
    portal.broken = true;
    return breakStructure(portal.group, 'portal', _world);
  }
  for (const owner of G.scene.children) {
    if (!owner.visible || owner.userData.type !== 'bridge' || owner.userData.destructionBroken) continue;
    owner.updateMatrixWorld(true);
    _local.copy(_world);
    owner.worldToLocal(_local);
    const support =
      [-14.2, -10.3, 10.3, 14.2].some((x) => Math.abs(_local.x - x) < 1.45) &&
      _local.y > 0.1 &&
      _local.y < 9.0 &&
      Math.abs(_local.z) < 1.9;
    const deck = Math.abs(_local.x) < 22.2 && _local.y > 7.45 && _local.y < 12.3 && Math.abs(_local.z) < 6.4;
    if (!support && !deck) continue;
    return breakStructure(owner, 'overpass', _world);
  }
  return false;
}

/** Немедленно удаляет обломки владельца при выгрузке/пересадке объекта из пула. */
export function clearStructureDebris(owner: THREE.Object3D): void {
  for (let i = debris.length - 1; i >= 0; i--) {
    const item = debris[i];
    if (item.owner !== owner) continue;
    const material = item.mesh.material as THREE.Material;
    G.scene.remove(item.mesh);
    item.mesh.geometry.dispose();
    debris.splice(i, 1);
    if (!debris.some((other) => other.owner === owner)) material.dispose();
  }
}

/** Шаг и очистка. При переработке владельца в пуле его обломки удаляются немедленно. */
export function updateStructureDebris(dt: number): void {
  for (let i = debris.length - 1; i >= 0; i--) {
    const item = debris[i];
    if ((!item.owner.visible && !item.owner.userData.destructionBroken) || item.age >= item.life) {
      clearStructureDebris(item.owner);
      continue;
    }
    item.age += dt;
    item.velocity.y -= 13.5 * dt;
    item.mesh.position.addScaledVector(item.velocity, dt);
    item.mesh.rotation.x += item.spin.x * dt;
    item.mesh.rotation.y += item.spin.y * dt;
    item.mesh.rotation.z += item.spin.z * dt;
    if (item.mesh.position.y < 0.18) {
      item.mesh.position.y = 0.18;
      item.velocity.y = Math.abs(item.velocity.y) * 0.24;
      item.velocity.x *= 0.72;
      item.velocity.z *= 0.72;
      item.spin.multiplyScalar(0.82);
    }
  }
}
