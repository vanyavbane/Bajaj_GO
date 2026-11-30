/* =========================================================================
 * СКЛЕЙКА НЕПОДВИЖНЫХ ЧАСТЕЙ МОДЕЛИ
 * -------------------------------------------------------------------------
 * Воксельные модели собраны из сотен коробок: дом — около 70, машина — около
 * 200. Каждая коробка — отдельный вызов отрисовки, а вызовов на кадр было
 * около 5000 при 75 тыс. треугольников. Здесь неподвижные меши модели
 * склеиваются в один меш на материал: вид тот же, вызовов в десятки раз меньше.
 *
 * Не склеивается:
 *   - то, что лежит в `keep`, вместе со всем, что под ним (колёса, поворотники,
 *     головы фонарей — их крутят, прячут или ищут по ссылке);
 *   - скрытые ветки (их показывают и прячут во время игры);
 *   - инстансы, спрайты, свет, меши с массивом материалов или со своими детьми.
 * ========================================================================= */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const ATTRS = ['position', 'normal', 'uv'];
const _inv = new THREE.Matrix4();
const _m = new THREE.Matrix4();

/** Копия геометрии в системе `root`: только position/normal/uv, всегда с индексом. */
function bake(mesh, rootInv) {
  _m.multiplyMatrices(rootInv, mesh.matrixWorld);
  const src = mesh.geometry;
  const geo = new THREE.BufferGeometry();
  for (const name of ATTRS) {
    const attr = src.getAttribute(name);
    if (attr) geo.setAttribute(name, attr.clone());
  }
  const count = geo.getAttribute('position').count;
  let index = src.index ? Array.from(src.index.array) : Array.from({ length: count }, (_, i) => i);
  // Зеркальный масштаб выворачивает треугольники: возвращаем обход, иначе грань пропадёт.
  if (_m.determinant() < 0) {
    for (let i = 0; i + 2 < index.length; i += 3) {
      const t = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = t;
    }
  }
  geo.setIndex(index);
  geo.applyMatrix4(_m);
  return geo;
}

/** Склеивается ли меш: обычный, видимый, один материал, без детей. */
function mergeable(o) {
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material)
    && o.children.length === 0 && !o.morphTargetInfluences && o.geometry.getAttribute('position');
}

/**
 * Склеивает неподвижные видимые меши под `root` в один меш на материал (и флаги
 * теней). Склеенные меши кладутся прямо в `root`, исходные убираются.
 * Возвращает число мешей до и после.
 * @param {THREE.Object3D} root
 * `directOnly` — склеивать только прямых детей root, не заходя в группы
 * (для анимированных моделей: см. mergeJoints).
 * @param {{ keep?: Iterable<THREE.Object3D>, disposeSources?: boolean, directOnly?: boolean }} [opts]
 */
export function mergeStatic(root, opts = {}) {
  const keep = new Set(opts.keep || []);
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  /** @type {Map<string, { mesh: THREE.Mesh, geos: THREE.BufferGeometry[], sources: THREE.Mesh[] }>} */
  const buckets = new Map();
  const walk = (obj) => {
    for (const child of obj.children) {
      if (keep.has(child) || !child.visible) continue;
      if (mergeable(child)) {
        const mesh = /** @type {THREE.Mesh} */ (child);
        const mat = /** @type {THREE.Material} */ (mesh.material);
        const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${mesh.layers.mask}`;
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, (bucket = { mesh, geos: [], sources: [] }));
        bucket.geos.push(bake(mesh, _inv));
        bucket.sources.push(mesh);
      } else if (!opts.directOnly) {
        walk(child);
      }
    }
  };
  walk(root);
  let before = 0;
  let after = 0;
  for (const bucket of buckets.values()) {
    before += bucket.sources.length;
    // Один меш в корзине склеивать незачем.
    if (bucket.sources.length < 2) {
      after += 1;
      for (const g of bucket.geos) g.dispose();
      continue;
    }
    // Разный набор атрибутов (у кого-то нет uv) — склеиваем по общему.
    const names = ATTRS.filter((n) => bucket.geos.every((g) => g.getAttribute(n)));
    for (const g of bucket.geos) for (const n of ATTRS) if (!names.includes(n)) g.deleteAttribute(n);
    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!merged) {
      after += bucket.sources.length;
      continue;
    }
    merged.computeBoundingSphere();
    const first = bucket.mesh;
    const out = new THREE.Mesh(merged, first.material);
    out.name = 'merged';
    out.castShadow = first.castShadow;
    out.receiveShadow = first.receiveShadow;
    out.renderOrder = first.renderOrder;
    out.layers.mask = first.layers.mask;
    for (const src of bucket.sources) {
      src.parent.remove(src);
      if (opts.disposeSources) src.geometry.dispose();
    }
    root.add(out);
    after += 1;
  }
  return { before, after };
}

/**
 * Склейка анимированной модели: внутри каждой группы-сустава склеиваются её
 * собственные меши, а сами суставы остаются — их можно крутить (райдер:
 * посадка, бег). Модель рисуется за вызов на материал на сустав, а не на коробку.
 * @param {THREE.Object3D} root
 * @param {{ keep?: Iterable<THREE.Object3D> }} [opts]
 */
export function mergeJoints(root, opts = {}) {
  const keep = new Set(opts.keep || []);
  let before = 0;
  let after = 0;
  const visit = (node) => {
    // Сначала дети-группы: склейка меняет состав детей, перебираем копию.
    for (const child of [...node.children]) {
      if (!keep.has(child) && !child.isMesh && child.children.length) visit(child);
    }
    const r = mergeStatic(node, { keep, directOnly: true });
    before += r.before;
    after += r.after;
  };
  visit(root);
  return { before, after };
}
