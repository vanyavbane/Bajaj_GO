import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { markSharedGeometry } from '../mergeStatic.js';

let cachedBroadleaf: THREE.BufferGeometry | null = null;
let cachedShrub: THREE.BufferGeometry | null = null;
let cachedConifer: THREE.BufferGeometry | null = null;
let cachedClump: THREE.BufferGeometry | null = null;

type Part = {
  geometry: THREE.BufferGeometry;
  position?: [number, number, number];
  scale?: [number, number, number];
  rotationY?: number;
};

function mergeParts(parts: Part[]): THREE.BufferGeometry {
  const transformed = parts.map(({ geometry, position = [0, 0, 0], scale = [1, 1, 1], rotationY = 0 }) => {
    const copy = geometry.clone();
    copy.scale(scale[0], scale[1], scale[2]);
    copy.rotateY(rotationY);
    copy.translate(position[0], position[1], position[2]);
    return copy;
  });
  const merged = mergeGeometries(transformed, false);
  for (const geometry of transformed) geometry.dispose();
  if (!merged) throw new Error('Не удалось собрать геометрию растительности');
  merged.computeBoundingSphere();
  return merged;
}

/** Объёмная широколиственная крона из нескольких естественно перекрывающихся ярусов (общий буфер). */
export function broadleafCanopyGeometry(): THREE.BufferGeometry {
  if (cachedBroadleaf) return cachedBroadleaf;
  const sphere = new THREE.IcosahedronGeometry(1, 1);
  const parts: Part[] = [
    { geometry: sphere, position: [0, 0.05, 0], scale: [0.72, 0.82, 0.7] },
    { geometry: sphere, position: [-0.48, -0.02, 0.08], scale: [0.53, 0.58, 0.54] },
    { geometry: sphere, position: [0.42, 0.12, -0.18], scale: [0.57, 0.66, 0.55] },
    { geometry: sphere, position: [0.08, 0.48, 0.12], scale: [0.5, 0.58, 0.49] },
    { geometry: sphere, position: [-0.18, -0.38, -0.12], scale: [0.5, 0.48, 0.5] },
    { geometry: sphere, position: [0.03, 0.08, 0.48], scale: [0.48, 0.55, 0.46] },
    { geometry: sphere, position: [-0.06, 0.02, -0.48], scale: [0.49, 0.55, 0.46] },
  ];
  const result = markSharedGeometry(mergeParts(parts));
  sphere.dispose();
  cachedBroadleaf = result;
  return result;
}

/** Низкая кустовая форма: широкая основа и несколько разновысотных побегов (общий буфер). */
export function shrubGeometry(): THREE.BufferGeometry {
  if (cachedShrub) return cachedShrub;
  const sphere = new THREE.IcosahedronGeometry(1, 1);
  const result = markSharedGeometry(
    mergeParts([
      { geometry: sphere, position: [0, 0, 0], scale: [0.78, 0.48, 0.72] },
      { geometry: sphere, position: [-0.42, 0.12, 0.12], scale: [0.48, 0.52, 0.48] },
      { geometry: sphere, position: [0.4, 0.16, -0.12], scale: [0.5, 0.56, 0.5] },
      { geometry: sphere, position: [0.08, 0.32, 0.34], scale: [0.42, 0.44, 0.42] },
      { geometry: sphere, position: [-0.12, 0.3, -0.36], scale: [0.43, 0.46, 0.43] },
      { geometry: sphere, position: [0.02, 0.52, -0.02], scale: [0.34, 0.4, 0.34] },
    ])
  );
  sphere.dispose();
  cachedShrub = result;
  return result;
}

/** Хвойная крона с несколькими неровными ярусами ветвей вместо гладкого конуса (общий буфер). */
export function coniferCrownGeometry(): THREE.BufferGeometry {
  if (cachedConifer) return cachedConifer;
  const cone = new THREE.ConeGeometry(1, 1, 9, 1);
  const parts: Part[] = [];
  const tiers = [
    { y: -0.22, r: 0.78, h: 0.48 },
    { y: 0.02, r: 0.68, h: 0.46 },
    { y: 0.25, r: 0.52, h: 0.43 },
    { y: 0.45, r: 0.36, h: 0.38 },
    { y: 0.62, r: 0.2, h: 0.32 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i]!;
    for (let branch = 0; branch < 3; branch++) {
      const angle = (branch / 3) * Math.PI * 2 + i * 0.31;
      const offset = tier.r * 0.11;
      parts.push({
        geometry: cone,
        position: [Math.cos(angle) * offset, tier.y, Math.sin(angle) * offset],
        scale: [tier.r * (0.94 + branch * 0.035), tier.h, tier.r * (0.94 + branch * 0.035)],
        rotationY: angle * 0.15,
      });
    }
  }
  const result = markSharedGeometry(mergeParts(parts));
  cone.dispose();
  cachedConifer = result;
  return result;
}

/** Несколько вытянутых листовых пятен для густых придорожных кустов (общий буфер). */
export function foliageClumpGeometry(): THREE.BufferGeometry {
  if (cachedClump) return cachedClump;
  const sphere = new THREE.IcosahedronGeometry(1, 0);
  const result = markSharedGeometry(
    mergeParts([
      { geometry: sphere, position: [0, 0, 0], scale: [0.7, 0.55, 0.7] },
      { geometry: sphere, position: [-0.38, 0.16, 0.18], scale: [0.46, 0.62, 0.44] },
      { geometry: sphere, position: [0.4, 0.12, -0.14], scale: [0.5, 0.58, 0.46] },
      { geometry: sphere, position: [0.06, 0.35, 0.08], scale: [0.42, 0.5, 0.4] },
    ])
  );
  sphere.dispose();
  cachedClump = result;
  return result;
}
