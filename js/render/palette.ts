/* =========================================================================
 * РЕНДЕР: ПАЛИТРА СКЛЕЙКИ
 * -------------------------------------------------------------------------
 * mergeStatic({ palette }) склеивает детали разных материалов в один меш,
 * перенося цвет материала в вершины. У каждого вида поверхности — один
 * общий материал на всю игру (matte, gloss, metal, glow, lambert, lambertFlat).
 * У glow блеск и свечение тоже в вершинах, поэтому в него помещается любая деталь
 * MeshStandard: palette: 'all' складывает туда всю машину.
 * ========================================================================= */
import * as THREE from 'three';

export type PaletteLook = 'matte' | 'gloss' | 'metal' | 'glow' | 'lambert' | 'lambertFlat';

const LOOK: Record<'matte' | 'gloss' | 'metal' | 'glow', { roughness: number; metalness: number }> = {
  matte: { roughness: 0.85, metalness: 0.05 },
  gloss: { roughness: 0.4, metalness: 0.25 },
  metal: { roughness: 0.3, metalness: 0.8 },
  glow: { roughness: 0.3, metalness: 0 },
};

/** Виды на MeshStandard — их palette: 'one' сводит в один «gloss». */
export const STANDARD_LOOKS = new Set<PaletteLook>(['matte', 'gloss', 'metal']);

/** Каналов свечения: материал → номер; яркости — в glowLevel. */
const MAX_GLOW = 32;
const glowSources: THREE.MeshStandardMaterial[] = [];
const glowLevel = { value: new Float32Array(MAX_GLOW) };

const materials = new Map<string, THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>();

const isGlowing = (mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial): boolean =>
  Boolean(mat.emissive && mat.emissive.getHex() !== 0);

/** Вид поверхности материала или null, если в палитру он не идёт. */
export function paletteLook(mat: THREE.Material, glow: boolean): PaletteLook | null {
  if (!mat || mat instanceof THREE.MeshPhysicalMaterial) return null;
  if (!(mat instanceof THREE.MeshStandardMaterial) && !(mat instanceof THREE.MeshLambertMaterial)) return null;
  if (
    mat.transparent ||
    mat.map ||
    mat.normalMap ||
    ('roughnessMap' in mat && mat.roughnessMap) ||
    ('metalnessMap' in mat && mat.metalnessMap) ||
    mat.alphaMap ||
    mat.emissiveMap
  ) {
    return null;
  }
  if (mat.vertexColors || mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  if (mat.userData.tier) return null;
  if (mat instanceof THREE.MeshLambertMaterial) {
    if (isGlowing(mat)) return null;
    return mat.flatShading ? 'lambertFlat' : 'lambert';
  }
  if (isGlowing(mat)) return glow && glowChannel(mat) >= 0 ? 'glow' : null;
  if (mat.metalness >= 0.5) return 'metal';
  if (mat.roughness >= 0.6) return 'matte';
  return 'gloss';
}

function glowChannel(mat: THREE.MeshStandardMaterial): number {
  let ch = glowSources.indexOf(mat);
  if (ch < 0 && glowSources.length < MAX_GLOW) {
    ch = glowSources.push(mat) - 1;
    glowLevel.value[ch] = mat.emissiveIntensity;
  }
  return ch;
}

/** Общий материал вида (и стороны). */
export function paletteMaterial(
  look: PaletteLook,
  side: THREE.Side
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const key = `${look}|${side}`;
  let mat = materials.get(key);
  if (!mat) {
    if (look === 'lambert' || look === 'lambertFlat') {
      mat = new THREE.MeshLambertMaterial({ vertexColors: true, side, flatShading: look === 'lambertFlat' });
    } else {
      mat = new THREE.MeshStandardMaterial({ vertexColors: true, side, ...LOOK[look] });
      if (look === 'glow') patchGlow(mat);
    }
    mat.name = `palette:${look}`;
    materials.set(key, mat);
  }
  return mat;
}

function patchGlow(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.glowLevel = glowLevel;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 glowColor;
attribute float glowCh;
attribute vec2 surface;
uniform float glowLevel[${MAX_GLOW}];
varying vec3 vGlow;
varying vec2 vSurface;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vGlow = glowColor * glowLevel[int(glowCh + 0.5)];
vSurface = surface;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;\nvarying vec2 vSurface;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vGlow;');
  };
  mat.customProgramCacheKey = () => 'palette-glow';
  let lastRender = -1;
  mat.onBeforeRender = (renderer) => {
    const n = renderer.info.render.frame;
    if (n === lastRender) return;
    lastRender = n;
    syncGlow();
  };
}

function fill(geo: THREE.BufferGeometry, name: string, values: readonly number[]): void {
  const n = geo.getAttribute('position').count;
  const size = values.length;
  const arr = new Float32Array(n * size);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < size; k++) arr[i * size + k] = values[k];
  }
  geo.setAttribute(name, new THREE.BufferAttribute(arr, size));
}

/** Блеск детали в общем меше: вид поверхности или, если `own`, ровно как у материала. */
interface Surface {
  look: PaletteLook;
  own?: boolean;
}

/** Цвет материала (и для glow — блеск, свечение и канал) в вершины геометрии. */
export function paintVertices(
  geo: THREE.BufferGeometry,
  mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial,
  look: PaletteLook,
  surface: Surface = { look }
): void {
  const c = mat.color;
  fill(geo, 'color', [c.r, c.g, c.b]);
  if (look !== 'glow' || !(mat instanceof THREE.MeshStandardMaterial)) return;
  const glowing = surface.look === 'glow';
  const e = mat.emissive;
  fill(geo, 'glowColor', glowing ? [e.r, e.g, e.b] : [0, 0, 0]);
  fill(geo, 'glowCh', [glowing ? glowSources.indexOf(mat) : 0]);
  const { roughness, metalness } =
    surface.own || !(surface.look in LOOK) ? mat : LOOK[surface.look as keyof typeof LOOK];
  fill(geo, 'surface', [roughness, metalness]);
}

/** Куски склеенного меша, которые перекрашивают: исходный материал → диапазоны вершин. */
export type PaintZones = Map<THREE.Material, Array<{ start: number; count: number }>>;

/** Меняет цвет зоны `zone` в склеенном меше. У каждой модели своя геометрия, соседи не затронуты. */
export function repaintZone(mesh: THREE.Mesh, zone: THREE.Material, color: THREE.Color): void {
  const ranges = (mesh.userData.zones as PaintZones | undefined)?.get(zone);
  if (!ranges) return;
  const attr = mesh.geometry.getAttribute('color');
  for (const { start, count } of ranges) {
    for (let i = start; i < start + count; i++) attr.setXYZ(i, color.r, color.g, color.b);
  }
  attr.needsUpdate = true;
}

/** Яркость исходных светящихся материалов → склеенные огни. */
function syncGlow(): void {
  for (let i = 0; i < glowSources.length; i++) glowLevel.value[i] = glowSources[i].emissiveIntensity;
}
