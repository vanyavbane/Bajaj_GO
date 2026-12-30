/* =========================================================================
 * ДЕКОР: ЭКЗЕМПЛЯРЫ ОДНОЙ МОДЕЛИ НА ВСЕ КУСКИ
 * -------------------------------------------------------------------------
 * Мелкие частые объекты (деревья, кусты, камни) куски дорог не склеивают:
 * кусок записывает только матрицы экземпляров по видам (ctx.put), а здесь
 * один InstancedMesh на вид собирает их со всех кусков, где декор виден.
 * Весь лес на экране — несколько вызовов отрисовки, кусок строится быстро.
 * Пулы пересобираются, только когда сменился набор видимых кусков.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';
import { DECOR_NEAR_M } from './limits.js';
import { decorDensityFactor, drawDistanceMeters } from '../render/graphicsState.js';

interface KindEntry {
  mesh: THREE.InstancedMesh;
  max: number;
  view: number;
  /** Ключ последнего загруженного набора чанков для этого вида: не грузим GPU впустую. */
  lastKey: string;
}

interface DefineKindOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  max?: number;
  view?: number;
}

interface ChunkInstances {
  id: string;
  instances?: Map<string, number[]> | null;
  dist: number;
}

const kinds = new Map<string, KindEntry>();
let key = '';

/** Вид экземпляров: геометрия, материал, тени, предел на весь экран. */
export function defineKind(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  { castShadow = false, receiveShadow = false, max = 2000, view = DECOR_NEAR_M }: DefineKindOptions = {}
): void {
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.name = 'decor:' + name;
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.count = 0;
  mesh.visible = false;
  G.scene.add(mesh);
  kinds.set(name, { mesh, max, view, lastKey: '' });
}

/** Буфер экземпляров куска: kind → массив чисел (по 16 на матрицу). */
export function instanceSink(): { out: Map<string, number[]>; put: (kind: string, matrix: THREE.Matrix4) => void } {
  const out = new Map<string, number[]>();
  return {
    out,
    put(kind: string, matrix: THREE.Matrix4): void {
      let list = out.get(kind);
      if (!list) {
        list = [];
        out.set(kind, list);
      }
      for (let i = 0; i < 16; i++) list.push(matrix.elements[i] ?? 0);
    },
  };
}

/**
 * Собирает пулы из кусков: вид берёт куски ближе своей дальности.
 * `chunks` — [{ id, instances, dist }]. Пересборка — только когда набор изменился.
 */
export function refreshInstances(chunks: ChunkInstances[]): void {
  const density = decorDensityFactor || 1;
  const far = drawDistanceMeters || Infinity;
  const next = chunks.map((c) => c.id + (c.dist <= DECOR_NEAR_M ? 'n' : 'f')).join(',') + ':' + density + ':' + far;
  if (next === key) return;
  key = next;
  // Мест в пуле на слабых настройках меньше: не хватить должно дальним кускам, а не тем, что у дороги.
  const nearest = [...chunks].sort((a, b) => a.dist - b.dist);
  for (const [name, kind] of kinds) {
    const max = Math.max(1, Math.floor(kind.max * density));
    const view = Math.min(kind.view, far);
    let kindKey = `${max}:`;
    let hasAny = false;
    for (const c of nearest) {
      if (c.dist > view) continue;
      if (c.instances?.has(name)) {
        kindKey += `${c.id},`;
        hasAny = true;
      }
    }
    if (kindKey === kind.lastKey) continue;
    kind.lastKey = kindKey;
    if (!hasAny) {
      kind.mesh.count = 0;
      kind.mesh.visible = false;
      continue;
    }
    const arr = kind.mesh.instanceMatrix.array;
    let n = 0;
    for (const c of nearest) {
      if (c.dist > view) continue;
      const list = c.instances?.get(name);
      if (!list) continue;
      const count = Math.min(list.length / 16, max - n);
      if (count <= 0) break;
      arr.set(count * 16 === list.length ? list : list.slice(0, count * 16), n * 16);
      n += count;
    }
    kind.mesh.count = n;
    kind.mesh.visible = n > 0;
    if (n > 0) kind.mesh.instanceMatrix.needsUpdate = true;
  }
}
