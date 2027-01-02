import * as THREE from 'three';

/** Убрать собранную группу со сцены и освободить её геометрию. Общие геометрии и материалы не трогаем. */
export function disposeGroup(group: THREE.Group): void {
  group.removeFromParent();
  group.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.geometry.userData?.shared) o.geometry.dispose();
  });
}
