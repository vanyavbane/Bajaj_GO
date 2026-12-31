/**
 * Разрушение крупных придорожных конструкций (рекламные порталы и эстакады).
 * Один превармнутый InstancedMesh-пул обломков на всю сцену: 0 аллокаций
 * геометрий/материалов в момент удара и 1 вызов отрисовки.
 */
import * as THREE from 'three';
import { roadsideSlots } from '../roadside/slots.js';
import { G } from '../state.js';

interface DebrisSlot {
  active: boolean;
  owner: THREE.Object3D | null;
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  life: number;
  color: THREE.Color;
}

const MAX_DEBRIS = 96;
const DEBRIS_LIFE_S = 5.2;
const AIRBORNE_BREAK_MIN_KMH = 80;
const PORTAL_COLOR = new THREE.Color(0x87939c);
const OVERPASS_COLOR = new THREE.Color(0x777d82);

const slots: DebrisSlot[] = Array.from({ length: MAX_DEBRIS }, () => ({
  active: false,
  owner: null,
  position: new THREE.Vector3(),
  rotation: new THREE.Euler(),
  scale: new THREE.Vector3(1, 1, 1),
  velocity: new THREE.Vector3(),
  spin: new THREE.Vector3(),
  age: 0,
  life: DEBRIS_LIFE_S,
  color: PORTAL_COLOR.clone(),
}));

let debrisMesh: THREE.InstancedMesh | null = null;
let breakableStructures: readonly THREE.Object3D[] = [];
let cursor = 0;

const _world = new THREE.Vector3();
const _local = new THREE.Vector3();
const _rotQuat = new THREE.Quaternion();
const _instQuat = new THREE.Quaternion();
const _mat = new THREE.Matrix4();

/** Инициализация пула обломков до warmAll() + регистрация списка эстакад (без обхода всей сцены). */
export function initStructureDebris(structures: readonly THREE.Object3D[]): void {
  breakableStructures = structures;
  if (debrisMesh || !G.scene) return;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.28 });
  debrisMesh = new THREE.InstancedMesh(geo, mat, MAX_DEBRIS);
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debrisMesh.frustumCulled = false;
  debrisMesh.count = 0;
  debrisMesh.visible = false;
  for (let i = 0; i < MAX_DEBRIS; i++) debrisMesh.setColorAt(i, PORTAL_COLOR);
  if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  G.scene.add(debrisMesh);
}

function claimSlot(): DebrisSlot {
  for (let n = 0; n < MAX_DEBRIS; n++) {
    const i = (cursor + n) % MAX_DEBRIS;
    if (!slots[i].active) {
      cursor = (i + 1) % MAX_DEBRIS;
      return slots[i];
    }
  }
  let oldest = slots[0];
  for (const s of slots) if (s.age > oldest.age) oldest = s;
  return oldest;
}

function syncInstances(): void {
  if (!debrisMesh) return;
  let drawn = 0;
  for (const item of slots) {
    if (!item.active) continue;
    _instQuat.setFromEuler(item.rotation);
    _mat.compose(item.position, _instQuat, item.scale);
    debrisMesh.setMatrixAt(drawn, _mat);
    debrisMesh.setColorAt(drawn, item.color);
    drawn++;
  }
  debrisMesh.count = drawn;
  debrisMesh.visible = drawn > 0;
  if (drawn > 0) {
    debrisMesh.instanceMatrix.needsUpdate = true;
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  }
}

function addFragments(owner: THREE.Object3D, kind: 'portal' | 'overpass', impact: THREE.Vector3): void {
  if (!debrisMesh) return;
  owner.updateMatrixWorld(true);
  owner.getWorldQuaternion(_rotQuat);
  const count = kind === 'portal' ? 12 : 22;
  const baseColor = kind === 'portal' ? PORTAL_COLOR : OVERPASS_COLOR;

  for (let i = 0; i < count; i++) {
    let lx: number;
    let ly: number;
    let lz: number;
    if (kind === 'portal') {
      if (i < 4) {
        lx = i < 2 ? -10.3 : 10.3;
        ly = 1.0 + (i % 2) * 2.8;
        lz = ((i % 3) - 1) * 0.14;
      } else if (i < 8) {
        lx = (i - 5.5) * 4.7;
        ly = 7.3 + (i % 2) * 0.18;
        lz = 0;
      } else {
        lx = (i - 9.5) * 1.7;
        ly = 7.1 + ((i % 3) - 1) * 0.55;
        lz = 0.35;
      }
    } else {
      lx = ((i % 8) - 3.5) * 4.6;
      ly = i < 12 ? 9.1 : 7.9;
      lz = i < 12 ? ((i % 3) - 1) * 3.2 : i % 2 ? -5.2 : 5.2;
    }

    const slot = claimSlot();
    slot.active = true;
    slot.owner = owner;
    slot.age = 0;
    slot.life = DEBRIS_LIFE_S;
    slot.color.copy(baseColor);
    slot.scale.set(
      kind === 'portal' ? (i < 4 ? 0.35 : 1.2 + (i % 3) * 0.45) : 1.2 + (i % 4) * 0.55,
      kind === 'portal' ? 0.35 + (i % 3) * 0.18 : 0.45 + (i % 3) * 0.22,
      kind === 'portal' ? 0.28 + (i % 2) * 0.18 : 0.65 + (i % 2) * 0.4
    );

    _local.set(lx, ly, lz);
    owner.localToWorld(_local);
    slot.position.copy(_local);
    slot.rotation.setFromQuaternion(_rotQuat);

    const dx = slot.position.x - impact.x;
    const dz = slot.position.z - impact.z;
    const length = Math.hypot(dx, dz) || 1;
    const strength = 2.5 + (i % 5) * 0.9;
    slot.velocity.set(
      (dx / length) * strength + Math.sin(i * 7.1) * 1.8,
      2.2 + (i % 4) * 1.15,
      (dz / length) * strength + Math.cos(i * 4.3) * 1.8
    );
    slot.spin.set(1.5 + (i % 3), 0.8 + (i % 5) * 0.35, 1.1 + (i % 4) * 0.4);
  }
  syncInstances();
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
  for (const owner of breakableStructures) {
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
  let changed = false;
  for (const item of slots) {
    if (item.active && item.owner === owner) {
      item.active = false;
      item.owner = null;
      changed = true;
    }
  }
  if (changed) syncInstances();
}

/** Сброс всех обломков при рестарте заезда или входе/выходе из реплея. */
export function resetStructureDebris(): void {
  for (const item of slots) {
    item.active = false;
    item.owner = null;
  }
  cursor = 0;
  if (debrisMesh) {
    debrisMesh.count = 0;
    debrisMesh.visible = false;
  }
}

/** Шаг и очистка. При переработке владельца в пуле его обломки удаляются немедленно. */
export function updateStructureDebris(dt: number): void {
  if (!debrisMesh || !debrisMesh.visible) return;
  let anyActive = false;
  for (const item of slots) {
    if (!item.active) continue;
    const owner = item.owner;
    if (!owner || (!owner.visible && !owner.userData.destructionBroken) || item.age >= item.life) {
      item.active = false;
      item.owner = null;
      continue;
    }
    anyActive = true;
    item.age += dt;
    item.velocity.y -= 13.5 * dt;
    item.position.addScaledVector(item.velocity, dt);
    item.rotation.x += item.spin.x * dt;
    item.rotation.y += item.spin.y * dt;
    item.rotation.z += item.spin.z * dt;
    if (item.position.y < 0.18) {
      item.position.y = 0.18;
      item.velocity.y = Math.abs(item.velocity.y) * 0.24;
      item.velocity.x *= 0.72;
      item.velocity.z *= 0.72;
      item.spin.multiplyScalar(0.82);
    }
  }
  if (anyActive || debrisMesh.count > 0) syncInstances();
}
