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

/** Обычная дальность декора: дальше видны только виды с view (река, дальний берег). */
export const DECOR_NEAR_M = 450;

/** @type {Map<string, { mesh: THREE.InstancedMesh, max: number, view: number }>} */
const kinds = new Map();
let key = '';

/** Вид экземпляров: геометрия, материал, тени, предел на весь экран. */
export function defineKind(name, geometry, material, { castShadow = false, receiveShadow = false, max = 2000, view = DECOR_NEAR_M } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.name = 'decor:' + name;
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.count = 0;
  mesh.visible = false;
  G.scene.add(mesh);
  kinds.set(name, { mesh, max, view });
}

/** Буфер экземпляров куска: kind → массив чисел (по 16 на матрицу). */
export function instanceSink() {
  /** @type {Map<string, number[]>} */
  const out = new Map();
  return {
    out,
    put(kind, matrix) {
      let list = out.get(kind);
      if (!list) out.set(kind, (list = []));
      for (let i = 0; i < 16; i++) list.push(matrix.elements[i]);
    },
  };
}

/**
 * Собирает пулы из кусков: вид берёт куски ближе своей дальности.
 * `chunks` — [{ id, instances, dist }]. Пересборка — только когда набор изменился.
 */
export function refreshInstances(chunks) {
  const density = G.decorDensityFactor || 1;
  const far = G.drawDistanceMeters || Infinity;
  const next = chunks.map((c) => c.id + (c.dist <= DECOR_NEAR_M ? 'n' : 'f')).join(',')
    + ':' + density + ':' + far;
  if (next === key) return;
  key = next;
  for (const [name, kind] of kinds) {
    const arr = kind.mesh.instanceMatrix.array;
    const max = Math.max(1, Math.floor(kind.max * density));
    const view = Math.min(kind.view, far);
    let n = 0;
    for (const c of chunks) {
      if (c.dist > view) continue;
      const list = c.instances && c.instances.get(name);
      if (!list) continue;
      const count = Math.min(list.length / 16, max - n);
      if (count <= 0) break;
      arr.set(count * 16 === list.length ? list : list.slice(0, count * 16), n * 16);
      n += count;
    }
    kind.mesh.count = n;
    kind.mesh.visible = n > 0;
    kind.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Сколько экземпляров каждого вида сейчас на экране (отладка, perf). */
export function instanceCounts() {
  const out = {};
  for (const [name, kind] of kinds) out[name] = kind.mesh.count;
  return out;
}
