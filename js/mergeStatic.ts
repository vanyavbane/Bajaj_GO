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
import { type Steps, finish } from './engine/steps.js';
import { livePaint, paintSlot, paintSlots } from './render/livePaint.js';
import { type PaintZones, STANDARD_LOOKS, paintVertices, paletteLook, paletteMaterial } from './render/palette.js';

const ATTRS = ['position', 'normal', 'uv', 'color', 'paintSlot'] as const;

/** Помечает общую (кэшированную) геометрию: mergeStatic и disposeGroup не будут её уничтожать. */
export function markSharedGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
  geometry.userData.shared = true;
  return geometry;
}

const _m = new THREE.Matrix4();

interface MergeOptions {
  keep?: Iterable<THREE.Object3D>;
  disposeSources?: boolean;
  directOnly?: boolean;
  palette?: boolean | 'one' | 'all';
  glow?: boolean;
  live?: boolean;
  zones?: ReadonlySet<THREE.Material>;
  shadowUnion?: boolean;
}

interface MergeCount {
  before: number;
  after: number;
}

interface MergeBucket {
  mesh: THREE.Mesh;
  geos: THREE.BufferGeometry[];
  sources: THREE.Mesh[];
  /** Общий материал склейки; нет — материал исходных мешей. */
  shared?: THREE.Material;
  vertices: number;
  zones: PaintZones;
}

/** Копия геометрии в системе `root`: только position/normal/uv, всегда с индексом. */
function bake(mesh: THREE.Mesh, rootInv: THREE.Matrix4): THREE.BufferGeometry {
  _m.multiplyMatrices(rootInv, mesh.matrixWorld);
  const src = mesh.geometry;
  const geo = new THREE.BufferGeometry();
  for (const name of ATTRS) {
    const attr = src.getAttribute(name);
    if (attr) geo.setAttribute(name, attr.clone());
  }
  const mat = mesh.material;
  if (geo.getAttribute('color') && !Array.isArray(mat) && !mat.vertexColors) geo.deleteAttribute('color');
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
function mergeable(o: THREE.Object3D): o is THREE.Mesh {
  return (
    o instanceof THREE.Mesh &&
    !(o instanceof THREE.InstancedMesh) &&
    !(o instanceof THREE.SkinnedMesh) &&
    !Array.isArray(o.material) &&
    o.children.length === 0 &&
    !o.morphTargetInfluences &&
    !!o.geometry.getAttribute('position')
  );
}

/**
 * Склеивает неподвижные видимые меши под `root` в один меш на материал (и флаги
 * теней). Склеенные меши кладутся прямо в `root`, исходные убираются.
 * Возвращает число мешей до и после.
 *
 * `directOnly` — склеивать только прямых детей root, не заходя в группы
 * (для анимированных моделей: см. mergeJoints).
 * `palette` — детали одного вида поверхности склеиваются в один меш с цветом
 * в вершинах, даже если материалы разные (render/palette.ts). `palette: 'one'`
 * — для мелких моделей (колесо): все несветящиеся детали в один меш.
 * `palette: 'all'` — все детали MeshStandard, и светящиеся, в один меш: блеск и
 * свечение тоже в вершинах.
 * `zones` — материалы деталей, которые потом перекрашивают (repaintZone).
 * `glow` — светящиеся детали тоже в палитру (яркость по каналам, см. palette.ts).
 * `live` — то же для перекрашиваемых моделей: цвет читается из исходных материалов
 * каждый кадр (render/livePaint.ts).
 * `shadowUnion` — флаги теней не делят склейку (итог — «хоть у одного меша»).
 */
export function mergeStatic(root: THREE.Object3D, opts: MergeOptions = {}): MergeCount {
  return finish(mergeSteps(root, opts));
}

/** Меши под `root`, которые склеиваются. */
function sourcesOf(root: THREE.Object3D, opts: MergeOptions): THREE.Mesh[] {
  const keep = new Set(opts.keep || []);
  const out: THREE.Mesh[] = [];
  const walk = (obj: THREE.Object3D): void => {
    for (const child of obj.children) {
      if (keep.has(child) || !child.visible) continue;
      if (mergeable(child)) out.push(child);
      else if (!opts.directOnly) walk(child);
    }
  };
  walk(root);
  return out;
}

/** Склеить геометрии с yield между источниками, не блокируя кадр одной большой копией. */
function* mergeGeometrySteps(geos: THREE.BufferGeometry[], names: readonly string[]): Steps<THREE.BufferGeometry> {
  const first = geos[0];
  if (!first) return new THREE.BufferGeometry();

  const vertexOffsets = new Uint32Array(geos.length + 1);
  let indexCount = 0;
  let bounds: THREE.Sphere | null = null;
  for (let i = 0; i < geos.length; i++) {
    const geo = geos[i]!;
    vertexOffsets[i + 1] = vertexOffsets[i]! + geo.getAttribute('position').count;
    indexCount += geo.index?.count ?? geo.getAttribute('position').count;
    geo.computeBoundingSphere();
    if (geo.boundingSphere) {
      if (bounds) bounds.union(geo.boundingSphere);
      else bounds = geo.boundingSphere.clone();
    }
    yield;
  }

  const merged = new THREE.BufferGeometry();
  for (const name of names) {
    const source = first.getAttribute(name) as THREE.BufferAttribute;
    let totalLength = 0;
    for (const geo of geos) totalLength += (geo.getAttribute(name) as THREE.BufferAttribute).array.length;
    const ArrayType = source.array.constructor as new (length: number) => typeof source.array;
    const array = new ArrayType(totalLength);
    let offset = 0;
    for (const geo of geos) {
      const attr = geo.getAttribute(name) as THREE.BufferAttribute;
      array.set(attr.array, offset);
      offset += attr.array.length;
      yield;
    }
    const attribute = new THREE.BufferAttribute(array, source.itemSize, source.normalized);
    attribute.name = source.name;
    attribute.gpuType = source.gpuType;
    attribute.setUsage(source.usage);
    merged.setAttribute(name, attribute);
  }

  const totalVertices = vertexOffsets[geos.length] ?? 0;
  const index = totalVertices <= 65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
  let cursor = 0;
  for (let i = 0; i < geos.length; i++) {
    const geo = geos[i]!;
    const vertexOffset = vertexOffsets[i]!;
    if (geo.index) {
      for (let j = 0; j < geo.index.count; j++) index[cursor++] = geo.index.getX(j) + vertexOffset;
    } else {
      const count = geo.getAttribute('position').count;
      for (let j = 0; j < count; j++) index[cursor++] = j + vertexOffset;
    }
    yield;
  }

  merged.setIndex(new THREE.BufferAttribute(index, 1));
  merged.boundingSphere = bounds;
  return merged;
}

/** Та же склейка по шагам: меш за мешем. Показывать `root` можно, только когда шаги кончились. */
export function* mergeSteps(root: THREE.Object3D, opts: MergeOptions = {}): Steps<MergeCount> {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, MergeBucket>();

  for (const child of sourcesOf(root, opts)) {
    const mat = child.material as THREE.Material;
    // palette: 'one' — мелкая модель (колесо): все виды MeshStandard в «gloss».
    const look0 = opts.palette ? paletteLook(mat, !!opts.glow || opts.palette === 'all') : null;
    const single = opts.palette === 'one' ? 'gloss' : opts.palette === 'all' ? 'glow' : null;
    const look = look0 && single && STANDARD_LOOKS.has(look0) ? single : look0;
    const slot = opts.live ? paintSlot(mat) : -1;
    const matKey = look ? `palette:${look}:${mat.side}` : slot >= 0 ? `live:${mat.side}` : mat.uuid;
    // В палитре (и с shadowUnion) флаги теней не делят корзину: деталь с
    // другими флагами не должна оставаться отдельным вызовом. Итоговые
    // флаги — «хоть у одной».
    const shadowKey = look || opts.shadowUnion ? 'p' : `${child.castShadow ? 1 : 0}${child.receiveShadow ? 1 : 0}`;
    const key = `${matKey}|${shadowKey}|${child.renderOrder}|${child.layers.mask}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        mesh: child,
        geos: [],
        sources: [],
        vertices: 0,
        zones: new Map(),
        shared: look ? paletteMaterial(look, mat.side) : slot >= 0 ? livePaint(mat.side) : undefined,
      };
      buckets.set(key, bucket);
    }
    const geo = bake(child, rootInv);
    const zone = opts.zones?.has(mat);
    if (look && look0) {
      paintVertices(geo, mat as THREE.MeshStandardMaterial, look, { look: look0, own: zone });
    }
    if (slot >= 0) paintSlots(geo, slot);
    const count = geo.getAttribute('position').count;
    if (zone) {
      const ranges = bucket.zones.get(mat) ?? [];
      ranges.push({ start: bucket.vertices, count });
      bucket.zones.set(mat, ranges);
    }
    bucket.vertices += count;
    bucket.geos.push(geo);
    bucket.sources.push(child);
    yield;
  }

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
    const merged = yield* mergeGeometrySteps(bucket.geos, names);
    for (const g of bucket.geos) g.dispose();
    const first = bucket.mesh;
    const out = new THREE.Mesh(merged, bucket.shared || first.material);
    const syncLivePaint = bucket.shared?.userData.syncLivePaint;
    if (typeof syncLivePaint === 'function') {
      out.onBeforeRender = (renderer) => syncLivePaint(renderer);
    }
    out.name = 'merged';
    if (bucket.zones.size) out.userData.zones = bucket.zones;
    out.castShadow = bucket.sources.some((m) => m.castShadow);
    out.receiveShadow = bucket.sources.some((m) => m.receiveShadow);
    out.renderOrder = first.renderOrder;
    out.layers.mask = first.layers.mask;
    for (const src of bucket.sources) {
      src.parent?.remove(src);
      if (opts.disposeSources && !src.geometry.userData?.shared) src.geometry.dispose();
    }
    root.add(out);
    after += 1;
    yield;
  }
  return { before, after };
}
