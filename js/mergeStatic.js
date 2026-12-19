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
import { STANDARD_LOOKS, paintVertices, paletteLook, paletteMaterial } from './render/palette.js';

const ATTRS = ['position', 'normal', 'uv', 'color'];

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
  if (geo.getAttribute('color') && !mesh.material.vertexColors) geo.deleteAttribute('color');
  const count = geo.getAttribute('position').count;
  const index = src.index ? Array.from(src.index.array) : Array.from({ length: count }, (_, i) => i);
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
 * `palette` — детали одного вида поверхности склеиваются в один меш с цветом
 * в вершинах, даже если материалы разные (render/palette.js). `palette: 'one'`
 * — для мелких моделей (колесо): все несветящиеся детали в один меш.
 * `glow` — светящиеся детали тоже в палитру (яркость по каналам, см. palette.js).
 * `shadowUnion` — флаги теней не делят склейку (итог — «хоть у одного меша»).
 * @param {{ keep?: Iterable<THREE.Object3D>, disposeSources?: boolean, directOnly?: boolean, palette?: boolean | 'one', glow?: boolean, shadowUnion?: boolean }} [opts]
 */
export function mergeStatic(root, opts = {}) {
  const keep = new Set(opts.keep || []);
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  /** @type {Map<string, { mesh: THREE.Mesh, geos: THREE.BufferGeometry[], sources: THREE.Mesh[], palette?: THREE.Material }>} */
  const buckets = new Map();
  const walk = (obj) => {
    for (const child of obj.children) {
      if (keep.has(child) || !child.visible) continue;
      if (mergeable(child)) {
        const mesh = /** @type {THREE.Mesh} */ (child);
        const mat = /** @type {THREE.Material} */ (mesh.material);
        // palette: 'one' — мелкая модель (колесо): все виды MeshStandard в «gloss».
        const look0 = opts.palette ? paletteLook(mat, !!opts.glow) : null;
        const look = look0 && STANDARD_LOOKS.has(look0) && opts.palette === 'one' ? 'gloss' : look0;
        const matKey = look ? `palette:${look}:${mat.side}` : mat.uuid;
        // В палитре (и с shadowUnion) флаги теней не делят корзину: деталь с
        // другими флагами не должна оставаться отдельным вызовом. Итоговые
        // флаги — «хоть у одной».
        const shadowKey = look || opts.shadowUnion ? 'p' : `${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}`;
        const key = `${matKey}|${shadowKey}|${mesh.renderOrder}|${mesh.layers.mask}`;
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, (bucket = { mesh, geos: [], sources: [], palette: look ? paletteMaterial(look, mat.side) : undefined }));
        const geo = bake(mesh, _inv);
        if (look) paintVertices(geo, /** @type {THREE.MeshStandardMaterial} */ (mat), look);
        bucket.geos.push(geo);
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
    const out = new THREE.Mesh(merged, bucket.palette || first.material);
    out.name = 'merged';
    out.castShadow = bucket.sources.some((m) => m.castShadow);
    out.receiveShadow = bucket.sources.some((m) => m.receiveShadow);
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
