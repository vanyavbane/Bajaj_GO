import * as THREE from 'three';

/** Объект декора гаража, который скрывается, если попадает между камерой и байком. */
interface DecorOccluder {
  obj: THREE.Object3D;
  center: THREE.Vector3;
  radius: number;
  hidden: boolean;
}

const occludersByRoom = new WeakMap<THREE.Group, DecorOccluder[]>();

const segA = new THREE.Vector3();
const segB = new THREE.Vector3();
const segAB = new THREE.Vector3();

/** Собирает сферы охвата для всех декоративных объектов, добавленных после `shellCount`. */
export function registerGarageOccluders(room: THREE.Group, shellCount: number): void {
  room.updateMatrixWorld(true);
  const decor: DecorOccluder[] = [];
  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();
  for (let i = shellCount; i < room.children.length; i += 1) {
    room.children[i].traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        box.setFromObject(obj);
        box.getBoundingSphere(sphere);
        decor.push({ obj, center: sphere.center.clone(), radius: sphere.radius, hidden: false });
      }
    });
  }
  occludersByRoom.set(room, decor);
}

/**
 * Скрывает декорации, попавшие на отрезок камера→байк, и показывает остальные.
 * Комната вращается вокруг Y синхронно с байком, поэтому проверяем сферы в мировых координатах.
 */
export function updateGarageVisibility(room: THREE.Group, rotationY: number, cameraPos: THREE.Vector3): void {
  const decor = occludersByRoom.get(room);
  if (!decor || decor.length === 0) return;
  segA.set(0, 0.55, 0);
  segB.copy(cameraPos);
  segAB.subVectors(segA, segB);
  const segLenSq = segAB.lengthSq() || 1;
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  for (const d of decor) {
    const wx = d.center.x * cos + d.center.z * sin;
    const wz = -d.center.x * sin + d.center.z * cos;
    const t = Math.max(
      0,
      Math.min(1, ((wx - segB.x) * segAB.x + (d.center.y - segB.y) * segAB.y + (wz - segB.z) * segAB.z) / segLenSq)
    );
    const dx = wx - (segB.x + segAB.x * t);
    const dy = d.center.y - (segB.y + segAB.y * t);
    const dz = wz - (segB.z + segAB.z * t);
    const margin = d.radius + 0.15;
    const occluding = dx * dx + dy * dy + dz * dz <= margin * margin;
    if (occluding !== d.hidden) {
      d.hidden = occluding;
      d.obj.visible = !occluding;
    }
  }
}
