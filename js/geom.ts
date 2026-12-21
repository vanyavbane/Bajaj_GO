import * as THREE from 'three';

const cache = new Map<string, THREE.BufferGeometry>();

function shared<T extends THREE.BufferGeometry>(kind: string, args: number[], create: () => T): T {
  const key = kind + '\0' + args.join('\0');
  let geo = cache.get(key) as T | undefined;
  if (!geo) {
    geo = create();
    cache.set(key, geo);
  }
  return geo;
}

// Геометрии только для чтения. Поворот и сдвиг — на меше, не на geometry.
export function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return shared('box', [w, h, d], () => new THREE.BoxGeometry(w, h, d));
}

export function cylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number
): THREE.CylinderGeometry {
  return shared(
    'cyl',
    [radiusTop, radiusBottom, height, segments],
    () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments)
  );
}

export function plane(w: number, h: number): THREE.PlaneGeometry {
  return shared('plane', [w, h], () => new THREE.PlaneGeometry(w, h));
}
