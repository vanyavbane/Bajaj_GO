/* =========================================================================
 * РЕНДЕР: ЯРУС МАТЕРИАЛОВ ДОРОЖНОГО ОКРУЖЕНИЯ
 * -------------------------------------------------------------------------
 * Тротуар, бордюр, разметка, бетон и сталь мостов есть в каждом куске
 * дороги, то есть почти в каждом пикселе. С 12.2026 они PBR
 * (MeshStandard: шероховатость, отражение неба) — на всех пресетах, и на
 * «Низком» телефоны платили за PBR, которого без теней и PMREM почти не видно.
 *
 * Здесь у каждого из них есть пара: PBR и Lambert (свет по вершинам, без
 * окружения). Какой нужен — решает materialTier(настройки) в quality.ts.
 * Смена яруса:
 *   - G.M.<ключ> указывает на нужный вариант — новые куски берут его;
 *   - один проход по сцене меняет материал у уже стоящих мешей;
 *   - клоны (разметка клина, настил моста) регистрируются через
 *     tierClone и переключаются вместе со всеми.
 * Ярус меняется только из настроек графики, никогда регулятором нагрузки:
 * это новые шейдеры (см. docs/GRAPHICS.md, правило 1).
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';

/** Материалы G.M, у которых есть дешёвый двойник. */
const TIER_KEYS = ['sidewalk', 'curbWhite', 'lineWhite', 'lineYellow', 'concrete', 'bridgeSteel'];

/** Lambert с теми же цветом, картой, свечением и общими свойствами материала. */
function liteOf(std) {
  const lite = new THREE.MeshLambertMaterial();
  // Общие свойства (side, polygonOffset, прозрачность, userData, имя).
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

export function initMaterialTier() {
  /** @type {Map<THREE.Material, THREE.Material>} pbr → lite */
  const toLite = new Map();
  /** @type {Map<THREE.Material, THREE.Material>} lite → pbr */
  const toPbr = new Map();
  /** @type {Record<string, { pbr: THREE.Material, lite: THREE.Material }>} */
  const pairs = {};
  let tier = 'pbr';

  function pair(pbr) {
    pbr.userData.tier = true;
    const lite = liteOf(pbr);
    lite.userData.tier = true;
    toLite.set(pbr, lite);
    toPbr.set(lite, pbr);
    return lite;
  }

  for (const key of TIER_KEYS) {
    const pbr = G.M[key];
    if (!pbr || !pbr.isMeshStandardMaterial) continue;
    pairs[key] = { pbr, lite: pair(pbr) };
  }

  /**
   * Клон материала яруса с правками (patch), который переключается вместе
   * с ярусом. Возвращает вариант текущего яруса.
   * @param {string} key @param {(m: THREE.Material) => void} [patch]
   */
  function tierClone(key, patch) {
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

  /** @param {'lite'|'pbr'} next */
  function applyMaterialTier(next) {
    const want = next === 'lite' ? 'lite' : 'pbr';
    if (want === tier) return false;
    tier = want;
    for (const [key, p] of Object.entries(pairs)) G.M[key] = want === 'lite' ? p.lite : p.pbr;
    const map = want === 'lite' ? toLite : toPbr;
    G.scene.traverse((obj) => {
      if (!obj.isMesh || !obj.material || Array.isArray(obj.material)) return;
      const swap = map.get(obj.material);
      if (swap) obj.material = swap;
    });
    return true;
  }

  G.tierClone = tierClone;
  G.applyMaterialTier = applyMaterialTier;
  G.materialTierName = () => tier;
}
