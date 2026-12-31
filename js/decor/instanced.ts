/* =========================================================================
 * ДЕКОР: ЭКЗЕМПЛЯРЫ ОДНОЙ МОДЕЛИ НА ВСЕ КУСКИ
 * -------------------------------------------------------------------------
 * Мелкие частые объекты (деревья, кусты, камни) куски дорог не склеивают:
 * кусок записывает только матрицы экземпляров по видам (ctx.put), а здесь
 * один InstancedMesh на вид собирает их со всех кусков, где декор виден.
 * Появление новых экземпляров анимируется в vertex shader через один общий
 * uniform времени и один InstancedBufferAttribute (start, rise) без клона
 * материалов и без глубокого копирования вершинных буферов.
 * ========================================================================= */
import * as THREE from 'three';
import { decorDensityFactor, drawDistanceMeters } from '../render/graphicsState.js';
import { G } from '../state.js';
import { DECOR_NEAR_M } from './limits.js';

const DECOR_REVEAL_DURATION_S = 0.9;
export const DECOR_GROUP_RISE_M = 24;

export function decorRevealEase(now: number, start: number): number {
  const t = THREE.MathUtils.clamp((now - start) / DECOR_REVEAL_DURATION_S, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

interface KindEntry {
  mesh: THREE.InstancedMesh;
  max: number;
  view: number;
  rise: number;
  castShadow: boolean;
  revealData: THREE.InstancedBufferAttribute;
  lastKey: string;
}

interface DefineKindOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  max?: number;
  view?: number;
  rise?: number;
  /** Постоянный цвет всех экземпляров вида (позволяет делить один материал между видами). */
  color?: number;
}

interface ChunkInstances {
  id: string;
  instances?: Map<string, number[]> | null;
  dist: number;
  revealAt: (view: number, now: number) => number;
}

const kinds = new Map<string, KindEntry>();
const patchedMaterials = new WeakSet<THREE.Material>();
const sharedRevealNow = { value: 0 };
const nearest: ChunkInstances[] = [];
const _tint = new THREE.Color();
let key = '';

/** Подключает vertex-анимацию появления один раз на материал, без клонирования. */
function installRevealShader(material: THREE.Material): void {
  if (patchedMaterials.has(material)) return;
  patchedMaterials.add(material);
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    shader.uniforms.uDecorRevealNow = sharedRevealNow;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
#ifdef USE_INSTANCING
attribute vec2 aDecorReveal;
uniform float uDecorRevealNow;
#endif`
    );
    shader.vertexShader = shader.vertexShader.replace(
      'mvPosition = modelViewMatrix * mvPosition;',
      `#ifdef USE_INSTANCING
 if (aDecorReveal.y > 0.001) {
   float decorRevealT = clamp((uDecorRevealNow - aDecorReveal.x) / ${DECOR_REVEAL_DURATION_S.toFixed(1)}, 0.0, 1.0);
   if (decorRevealT < 1.0) {
     float decorRevealEase = 0.5 - 0.5 * cos(3.14159265 * decorRevealT);
     mvPosition.y -= aDecorReveal.y * (1.0 - decorRevealEase);
   }
 }
#endif
 mvPosition = modelViewMatrix * mvPosition;`
    );
  };
  material.customProgramCacheKey = () => `${previousKey()}|decor-chunk-reveal-v2`;
}

/** Тонкая обёртка над геометрией: делит GPU-буферы вершин и добавляет свой aDecorReveal. */
function shallowCloneGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  for (const [attrName, attr] of Object.entries(source.attributes)) {
    geo.setAttribute(attrName, attr);
  }
  if (source.index) geo.setIndex(source.index);
  if (source.boundingBox) geo.boundingBox = source.boundingBox;
  if (source.boundingSphere) geo.boundingSphere = source.boundingSphere;
  return geo;
}

/** Вид экземпляров: геометрия, материал, тени, предел на весь экран. */
export function defineKind(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  {
    castShadow = false,
    receiveShadow = false,
    max = 2000,
    view = DECOR_NEAR_M,
    rise = 14,
    color,
  }: DefineKindOptions = {}
): void {
  const meshGeometry = shallowCloneGeometry(geometry);
  const data = new Float32Array(max * 2);
  for (let i = 0; i < max; i++) {
    data[i * 2] = -100;
    data[i * 2 + 1] = rise;
  }
  const revealData = new THREE.InstancedBufferAttribute(data, 2).setUsage(THREE.DynamicDrawUsage);
  meshGeometry.setAttribute('aDecorReveal', revealData);

  installRevealShader(material);
  const mesh = new THREE.InstancedMesh(meshGeometry, material, max);
  mesh.name = `decor:${name}`;
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.count = 0;
  mesh.visible = false;
  if (color != null) {
    _tint.setHex(color);
    for (let i = 0; i < max; i++) mesh.setColorAt(i, _tint);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  G.scene.add(mesh);
  kinds.set(name, { mesh, max, view, rise, castShadow, revealData, lastKey: '' });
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
 * Собирает пулы из кусков. Общий uniform времени обновляется каждый кадр, но матрицы
 * и per-instance атрибуты загружаются только при изменении набора чанков.
 */
export function refreshInstances(chunks: ChunkInstances[], nowMs = performance.now()): void {
  const now = nowMs / 1000;
  sharedRevealNow.value = now;
  const density = decorDensityFactor || 1;
  const far = drawDistanceMeters || Infinity;
  nearest.length = 0;
  for (const chunk of chunks) nearest.push(chunk);
  nearest.sort((a, b) => a.dist - b.dist);
  const next = `${nearest.map((c) => c.id + (c.dist <= DECOR_NEAR_M ? 'n' : 'f')).join(',')}:${density}:${far}`;

  for (const [name, kind] of kinds) {
    if (!kind.castShadow) continue;
    const view = Math.min(kind.view, far);
    let animating = false;
    for (const c of nearest) {
      if (c.dist > view || !c.instances?.has(name)) continue;
      if (now - c.revealAt(view, now) < DECOR_REVEAL_DURATION_S) {
        animating = true;
        break;
      }
    }
    // Не оставляем тени на прежней высоте, пока сами экземпляры поднимаются.
    kind.mesh.castShadow = !animating;
  }
  if (next === key) return;
  key = next;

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
    const revealArr = kind.revealData.array as Float32Array;
    let n = 0;
    for (const c of nearest) {
      if (c.dist > view) continue;
      const list = c.instances?.get(name);
      if (!list) continue;
      const count = Math.min(list.length / 16, max - n);
      if (count <= 0) break;
      const offset = n * 16;
      const length = count * 16;
      if (length === list.length) arr.set(list, offset);
      else {
        for (let i = 0; i < length; i++) arr[offset + i] = list[i] ?? 0;
      }
      const revealStart = c.revealAt(view, now);
      for (let i = 0; i < count; i++) {
        const idx = (n + i) * 2;
        revealArr[idx] = revealStart;
        revealArr[idx + 1] = kind.rise;
      }
      n += count;
    }
    kind.mesh.count = n;
    kind.mesh.visible = n > 0;
    if (n > 0) {
      kind.mesh.instanceMatrix.needsUpdate = true;
      kind.revealData.needsUpdate = true;
    }
  }
}
