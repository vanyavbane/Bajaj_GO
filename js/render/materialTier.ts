/* =========================================================================
 * РЕНДЕР: ЯРУС МАТЕРИАЛОВ ДОРОЖНОГО ОКРУЖЕНИЯ
 * -------------------------------------------------------------------------
 * Тротуар, бордюр, разметка, бетон и сталь мостов имеют пару: PBR и Lambert.
 * Какой нужен — решает materialTier(настройки) в quality.ts.
 * Ярус меняется только из настроек графики, никогда регулятором нагрузки.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';

export type MaterialTier = 'lite' | 'pbr';

/** Материалы G.M, у которых есть дешёвый двойник. */
const TIER_KEYS = ['sidewalk', 'curbWhite', 'lineWhite', 'lineYellow', 'concrete', 'bridgeSteel'] as const;

/** Lambert с теми же цветом, картой, свечением и общими свойствами материала. */
function liteOf(std: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
  const lite = new THREE.MeshLambertMaterial();
  THREE.Material.prototype.copy.call(lite, std);
  lite.color.copy(std.color);
  lite.map = std.map;
  lite.emissive.copy(std.emissive);
  lite.emissiveIntensity = std.emissiveIntensity;
  lite.emissiveMap = std.emissiveMap;
  lite.alphaMap = std.alphaMap;
  lite.fog = std.fog;
  lite.flatShading = std.flatShading;
  lite.name = (std.name || '') + ':lite';
  return lite;
}

export function initMaterialTier(): void {
  const toLite = new Map<THREE.Material, THREE.Material>();
  const toPbr = new Map<THREE.Material, THREE.Material>();
  const pairs: Record<string, { pbr: THREE.MeshStandardMaterial; lite: THREE.MeshLambertMaterial }> = {};
  let tier: MaterialTier = 'pbr';

  function pair(pbr: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
    pbr.userData.tier = true;
    const lite = liteOf(pbr);
    lite.userData.tier = true;
    toLite.set(pbr, lite);
    toPbr.set(lite, pbr);
    return lite;
  }

  for (const key of TIER_KEYS) {
    const pbr = G.M[key];
    if (!(pbr instanceof THREE.MeshStandardMaterial)) continue;
    pairs[key] = { pbr, lite: pair(pbr) };
  }

  /** Клон материала яруса с правками (patch), который переключается вместе с ярусом. */
  function tierClone(key: string, patch?: (m: THREE.Material) => void): THREE.Material {
    const base = pairs[key];
    if (!base) {
      const m = G.M[key].clone();
      if (patch) patch(m);
      return m;
    }
    const pbr = base.pbr.clone();
    if (patch) patch(pbr);
    const lite = pair(pbr);
    if (patch) patch(lite);
    return tier === 'lite' ? lite : pbr;
  }

  function applyMaterialTier(next: MaterialTier): boolean {
    const want: MaterialTier = next === 'lite' ? 'lite' : 'pbr';
    if (want === tier) return false;
    tier = want;
    for (const [key, p] of Object.entries(pairs)) G.M[key] = want === 'lite' ? p.lite : p.pbr;
    const map = want === 'lite' ? toLite : toPbr;
    G.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material || Array.isArray(obj.material)) return;
      const swap = map.get(obj.material);
      if (swap) obj.material = swap;
    });
    return true;
  }

  G.tierClone = tierClone;
  G.applyMaterialTier = applyMaterialTier;
  G.materialTierName = () => tier;
}
