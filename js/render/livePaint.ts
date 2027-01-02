/* =========================================================================
 * РЕНДЕР: СКЛЕЙКА С ЖИВОЙ КРАСКОЙ
 * -------------------------------------------------------------------------
 * mergeStatic({ live }) склеивает детали разных материалов в один меш, но цвет
 * не запекает: вершина помнит номер исходного материала, а его цвет,
 * шероховатость, металл и свечение читаются перед каждой отрисовкой. Гараж,
 * экипировка и стоп-сигнал меняют исходные материалы как обычно.
 * ========================================================================= */
import * as THREE from 'three';

/** Номеров краски. Каждый — два vec4 в вершинном шейдере, где телефон даёт не меньше 256. */
const MAX_PAINTS = 64;
const sources: THREE.MeshStandardMaterial[] = [];
const activeSyncs = new Set<() => void>();

type Swap = ReadonlyMap<THREE.Material, THREE.MeshStandardMaterial>;

/** Номер краски материала или −1, если его деталь должна остаться отдельным мешем. */
export function paintSlot(mat: THREE.Material): number {
  if (!(mat instanceof THREE.MeshStandardMaterial) || mat instanceof THREE.MeshPhysicalMaterial) return -1;
  if (mat.transparent || mat.flatShading || mat.vertexColors || mat.userData.tier || mat.userData.ownMesh) return -1;
  if (mat.map || mat.normalMap || mat.roughnessMap || mat.metalnessMap || mat.alphaMap || mat.emissiveMap) return -1;
  if (mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return -1;
  const known = sources.indexOf(mat);
  if (known >= 0) return known;
  return sources.length < MAX_PAINTS ? sources.push(mat) - 1 : -1;
}

/** Пишет номер краски в вершины геометрии. */
export function paintSlots(geo: THREE.BufferGeometry, slot: number): void {
  const slots = new Float32Array(geo.getAttribute('position').count).fill(slot);
  geo.setAttribute('paintSlot', new THREE.BufferAttribute(slots, 1));
}

/**
 * Материал, который красит вершины по номеру. `swap` подменяет краски: витрина
 * показывает другой цвет, не трогая байк в заезде.
 */
function createPaint(side: THREE.Side, swap?: Swap): THREE.MeshStandardMaterial {
  const base = { value: new Float32Array(MAX_PAINTS * 4) };
  const glow = { value: new Float32Array(MAX_PAINTS * 4) };
  const mat = new THREE.MeshStandardMaterial({ side });
  mat.name = 'livePaint';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.paintBase = base;
    shader.uniforms.paintGlow = glow;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float paintSlot;
uniform vec4 paintBase[${MAX_PAINTS}];
uniform vec4 paintGlow[${MAX_PAINTS}];
varying vec4 vPaintBase;
varying vec4 vPaintGlow;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vPaintBase = paintBase[int(paintSlot + 0.5)];
vPaintGlow = paintGlow[int(paintSlot + 0.5)];`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vPaintBase;\nvarying vec4 vPaintGlow;')
      .replace('vec4( diffuse, opacity )', 'vec4( vPaintBase.rgb, opacity )')
      .replace('totalEmissiveRadiance = emissive;', 'totalEmissiveRadiance = vPaintGlow.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPaintBase.a;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPaintGlow.a;');
  };
  mat.customProgramCacheKey = () => 'live-paint';
  const syncNow = (): void => {
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      const paint = swap?.get(source) ?? source;
      const { color, emissive, emissiveIntensity: k } = paint;
      const o = i * 4;
      base.value[o] = color.r;
      base.value[o + 1] = color.g;
      base.value[o + 2] = color.b;
      base.value[o + 3] = paint.roughness;
      glow.value[o] = emissive.r * k;
      glow.value[o + 1] = emissive.g * k;
      glow.value[o + 2] = emissive.b * k;
      glow.value[o + 3] = paint.metalness;
    }
  };
  syncNow();
  activeSyncs.add(syncNow);

  let synced = -1;
  // Material не получает onBeforeRender в Three.js — этот callback принадлежит Mesh.
  // Сохраняем синхронизацию в userData и дублируем через общий syncLivePaints() перед рендером,
  // чтобы клонирование (shopPreview) или цепочка onBeforeRender (postFx) не оставляли модель чёрной.
  mat.userData.syncLivePaint = (renderer: THREE.WebGLRenderer): void => {
    const frame = renderer.info.render.frame;
    if (frame === synced) return;
    synced = frame;
    syncNow();
  };
  return mat;
}

/** Обновляет цвета, шероховатость и свечение всех активных материалов живой краски перед рендером. */
export function syncLivePaints(): void {
  for (const sync of activeSyncs) sync();
}

const shared = new Map<THREE.Side, THREE.MeshStandardMaterial>();

/** Общий материал живой краски: один на всю игру для каждой стороны. */
export function livePaint(side: THREE.Side): THREE.MeshStandardMaterial {
  let mat = shared.get(side);
  if (!mat) shared.set(side, (mat = createPaint(side)));
  return mat;
}

/** Копия живой краски с подменой. Вернёт null, если `mat` — не живая краска. */
export function repaint(mat: THREE.Material, swap: Swap): THREE.MeshStandardMaterial | null {
  return shared.get(mat.side) === mat ? createPaint(mat.side, swap) : null;
}
