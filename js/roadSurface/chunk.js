/* =========================================================================
 * ПОЛОТНО: КУСОК ДОРОГИ
 * -------------------------------------------------------------------------
 * Кусок [from, to] одной дороги сети целиком: асфальт, разметка, бордюр и
 * тротуар, отбойник со столбиками, бетонный разделитель МКАД, штриховка клина,
 * откосы. Всё считается от самой дороги (сечение, биом, узлы), а не от
 * маршрута байка: дорога выглядит одинаково, едешь ли по ней, видишь ли её со
 * съезда или с моста. Кусок строится один раз и дальше не трогается; после
 * сборки меши склеиваются по материалу (js/mergeStatic.js).
 *
 * Тротуар, отбойник и откос не ложатся на чужой асфальт: у клина, у въезда и
 * под мостом их обрывает G.roads.clear.
 * ========================================================================= */
import * as THREE from 'three';
import {
  CURB_Y_M, DRESS_MIN_WEIGHT, SIDEWALK_Y_M, cityWeightOf, curbSpan, guardHeights, guardLat, metroWeightOf,
  mixWeight, sidewalkSpan
} from '../engine/road/dressing.js';
import { SPAN_MARGIN_M } from '../engine/road/junction.js';
import { DASH_LEN_M, dashCenters, markingsOf } from '../engine/road/marking.js';
import { chunkSamples } from '../engine/road/samples.js';
import { shoulderLats } from '../engine/road/shoulder.js';
import { biomeIndexOf } from '../engine/world/biomes.js';
import { instanceSink } from '../decor/instanced.js';
import { roadPlace } from '../decor/place.js';
import { mergeStatic } from '../mergeStatic.js';
import { freeBeyond } from '../roads/space.js';
import { G } from '../state.js';
import { barrierGapAt, BARRIER_BLOCK, BARRIER_STEP_M } from './barrier.js';

/** Шаг рядов вдоль дороги, метры. */
const ROW_M = 2;
/** Свободное место у кромки проверяется раз в столько метров: проверка по всей сети дорогая. */
const FREE_STEP_M = 6;
const GUARD_POST_STEP_M = 8;
const CHEVRON_STEP_M = 6;

const MKAD = biomeIndexOf('mkad');
const EMBANKMENT = biomeIndexOf('embankment');

const postGeo = new THREE.BoxGeometry(0.22, 0.62, 0.22);
const blockGeo = new THREE.BoxGeometry(BARRIER_BLOCK.w, BARRIER_BLOCK.h, BARRIER_BLOCK.len);

/** Материалы полотна: создаются один раз в initChunks. */
export const chunkMats = {
  /** Асфальт съезда лежит под асфальтом шоссе: где они касаются, шоссе главнее. */
  ramp: /** @type {THREE.Material | null} */ (null),
  guard: /** @type {THREE.Material | null} */ (null),
};

/**
 * Текстуры асфальта и тротуара повторяются по длине: v = s дороги / TEX_LEN_M.
 * Повторы текстур (repeat в scene.js) подобраны под 350 м длины.
 */
const TEX_LEN_M = 350;

/** Лента по рядам: каждый ряд — [левая точка, правая точка, s]. Нормаль вверх. */
function ribbon(rows, material, group, receive = true) {
  if (rows.length < 2) return;
  const pos = new Float32Array(rows.length * 6);
  const uv = new Float32Array(rows.length * 4);
  const idx = [];
  rows.forEach(([l, r, s], i) => {
    pos.set([l.x, l.y, l.z, r.x, r.y, r.z], i * 6);
    const v = s / TEX_LEN_M;
    uv.set([0, v, 1, v], i * 4);
    if (i > 0) {
      const a = (i - 1) * 2;
      // Против часовой, если смотреть сверху: нормаль вверх, иначе асфальт виден только снизу.
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = receive;
  group.add(mesh);
}

/** Четырёхугольники: точки [начало-лево, начало-право, конец-право, конец-лево] — обход как у ленты, нормаль вверх. */
function quads(list, material, group) {
  if (!list.length) return;
  const pos = new Float32Array(list.length * 12);
  const idx = [];
  list.forEach((q, i) => {
    q.forEach((p, k) => pos.set([p.x, p.y, p.z], i * 12 + k * 3));
    const a = i * 4;
    idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // Без текстуры, но склейка требует одинаковый набор атрибутов.
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(list.length * 8), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  group.add(mesh);
}

const lift = (p, dy) => ({ x: p.x, y: p.y + dy, z: p.z });


/**
 * Строит кусок дороги. Возвращает группу склеенных мешей.
 * @param {import('../engine/road/road.ts').Road} road
 */
/**
 * Декор у дороги: строители по биомам (js/decor/). Каждый получает помощник места
 * этой дороги и кусок [from, to) и кладёт неподвижные объекты в группу декора.
 * Живое (свет фонарей, щиты с рекламой) кладёт в ctx свои точки.
 * Мелкие частые объекты кладутся экземплярами: ctx.put(вид, матрица) (decor/instanced.js).
 * @type {((ctx: { rp: ReturnType<typeof roadPlace>, from: number, to: number, group: THREE.Group, lamps: THREE.Vector3[], sites: any[], put: (kind: string, m: THREE.Matrix4) => void }) => void)[]}
 */
export const decorBuilders = [];

export function buildChunk(road, from, to) {
  const group = new THREE.Group();
  group.name = 'roadChunk';
  group.userData = { roadId: road.id, from, to };
  const runs = new Map();
  const samples = chunkSamples(road, from, to, ROW_M);
  /** Ряд ленты с ключом: пропущенный ряд или разрыв сечения на стыке рвёт кромочную ленту. */
  const put = (key, mat, row, s, receive = true, split = false) => {
    let run = runs.get(key);
    if (!run) runs.set(key, (run = { mat, rows: [], lastIdx: -1, receive }));
    if (run.rows.length > 0 && (curIdx - run.lastIdx > 1 || (split && key !== 'asphalt'))) {
      run.rows.push(null);
    }
    run.lastIdx = curIdx;
    run.rows.push(row && [row[0], row[1], s]);
  };
  const cache = new Map();
  const cached = (key, s, fn) => {
    const cell = `${key}|${Math.floor(s / FREE_STEP_M)}`;
    let v = cache.get(cell);
    if (v === undefined) cache.set(cell, (v = fn()));
    return v;
  };
  const clearAt = (s, lat) => {
    const q = road.embed(s, lat);
    return G.roads.clear(q.x, q.z, 0.2, road);
  };

  const asphaltMat = road.kind === 'ramp' ? chunkMats.ramp : G.M.road;
  const sh = G.shoulder;
  let curIdx = 0;
  for (let i = 0; i < samples.length; i++) {
    curIdx = i;
    const { s, breakEdge } = samples[i];
    const sec = road.section(s);
    const mix = road.biome(s);
    const cw = cityWeightOf(mix);
    const mw = metroWeightOf(mix);
    const center = road.embed(s, 0);
    const cy = center.y;

    put('asphalt', asphaltMat, [road.embed(s, sec.left), road.embed(s, sec.right)], s);
    const marks = markingsOf(sec);
    for (const m of marks.lines) {
      if (m.dash) continue;
      const half = m.width * 0.5;
      put(m.key, m.color === 'yellow' ? G.M.lineYellow : G.M.lineWhite,
        [lift(road.embed(s, m.lat - half), 0.03), lift(road.embed(s, m.lat + half), 0.03)], s, false, breakEdge);
    }

    // Внутри развязки (с запасом 200 м) земля ровная: откос спускается к нулю.
    const flat = G.roads.net.inJunction(road, s, 200);
    const dead = road.overpassAt(s, SPAN_MARGIN_M) != null || road.bridgeWeight(s) > 0;
    const isRamp = road.kind === 'ramp';
    const emb = mixWeight(mix, EMBANKMENT);
    for (const side of /** @type {(-1 | 1)[]} */ ([-1, 1])) {
      const edge = side < 0 ? sec.left : sec.right;
      const tag = side < 0 ? 'L' : 'R';
      // Бордюр и тротуар — только на основном шоссе в городе, но не на скоростном съезде (ramp):
      // у съезда не бывает городских тротуаров и белых бордюров по бокам.
      if (!isRamp && cw > DRESS_MIN_WEIGHT) {
        const walk = sidewalkSpan(edge, side, cw);
        const walkClear = () => clearAt(s, edge + side * 0.6) && clearAt(s, side < 0 ? walk.from : walk.to);
        if (flat ? walkClear() : cached('walk' + tag, s, walkClear)) {
          const curb = curbSpan(edge, side, cw);
          put('curb' + tag, G.M.curbWhite, [lift(road.embed(s, curb.from), CURB_Y_M), lift(road.embed(s, curb.to), CURB_Y_M)], s, false, breakEdge);
          put('walk' + tag, G.M.sidewalk, [lift(road.embed(s, walk.from), SIDEWALK_Y_M), lift(road.embed(s, walk.to), SIDEWALK_Y_M)], s, false, breakEdge);
        }
      }
      // Отбойник на шоссе и на съезде (на съезде — только там, где есть зазор до чужого асфальта).
      const guardW = isRamp ? Math.max(mw, 0.85) : mw;
      if (guardW > DRESS_MIN_WEIGHT) {
        const lat = guardLat(edge, side);
        const guardClear = () => clearAt(s, lat) && (!isRamp || clearAt(s, edge + side * 1.4));
        if (flat ? guardClear() : cached('guard' + tag, s, guardClear)) {
          const g = guardHeights(guardW);
          const a = road.embed(s, lat - g.half);
          const b = road.embed(s, lat + g.half);
          put('guardFace' + tag, chunkMats.guard, [lift(road.embed(s, lat), g.low), lift(road.embed(s, lat), g.high)], s, false, breakEdge);
          put('guardTop' + tag, chunkMats.guard, [lift(a, g.high), lift(b, g.high)], s, false, breakEdge);
        }
      }
      // Откос: тот же профиль, что читает декор (G.shoulder). В развязке — к земле.
      if (dead) continue;
      const half = Math.abs(edge);
      const lats = shoulderLats(half, sh.cityEdge * cw, sh);
      let { lip, berm, far } = lats;
      let lipY = sh.lipY;
      let bermY = sh.bermY;
      let farY = sh.farY;
      if (side > 0 && emb > 0) {
        const k = (a, b) => a + (b - a) * emb;
        lip = k(lip, half);
        berm = k(berm, 17);
        far = k(far, 30);
        lipY = k(lipY, 0.08);
        bermY = k(bermY, 0.08);
        farY = k(farY, -6);
      }
      if (flat) {
        // В развязке трава всегда ниже асфальта (иначе лезет зелёной полосой поверх съезда у клина).
        const free = freeBeyond(road, s, side, edge);
        if (free < 0.8) continue;
        lipY = Math.min(lipY, -cy - 0.04);
        bermY = Math.min(bermY, -cy - 0.04);
        farY = -cy - 0.06;
        const limit = half + free;
        lip = Math.min(lip, limit);
        berm = Math.min(berm, limit);
        far = Math.min(far, limit);
      }
      const at = (d, h) => lift(road.embed(s, side * d), h);
      const pLip = at(lip, lipY);
      const pBerm = at(berm, bermY);
      const pFar = at(far, farY);
      if (side < 0) {
        put('slopeNearL', G.M.grass, [pBerm, pLip], s, true, breakEdge);
        put('slopeFarL', G.M.grass, [pFar, pBerm], s, true, breakEdge);
      } else {
        put('slopeNearR', G.M.grass, [pLip, pBerm], s, true, breakEdge);
        put('slopeFarR', G.M.grass, [pBerm, pFar], s, true, breakEdge);
      }
    }
  }
  for (const run of runs.values()) {
    let piece = [];
    for (const row of run.rows) {
      if (row) piece.push(row);
      else {
        ribbon(piece, run.mat, group, run.receive);
        piece = [];
      }
    }
    ribbon(piece, run.mat, group, run.receive);
  }

  // Штрихи — отдельными четырёхугольниками по рисунку s дороги (marking.ts).
  const dashes = [];
  for (const c of dashCenters(from, to - 1e-6)) {
    const sec = road.section(c);
    for (const m of markingsOf(sec).lines) {
      if (!m.dash) continue;
      const h = m.width * 0.5;
      const a = c - DASH_LEN_M / 2;
      const b = c + DASH_LEN_M / 2;
      dashes.push([
        lift(road.embed(a, m.lat - h), 0.03), lift(road.embed(a, m.lat + h), 0.03),
        lift(road.embed(b, m.lat + h), 0.03), lift(road.embed(b, m.lat - h), 0.03),
      ]);
    }
  }
  quads(dashes, G.M.lineWhite, group);

  // Штриховка клина: косые полосы строго внутри [gore.from, gore.to], никогда не вылезают за контур.
  const chevrons = [];
  for (let s = Math.ceil(from / CHEVRON_STEP_M) * CHEVRON_STEP_M; s < to; s += CHEVRON_STEP_M) {
    const gore = markingsOf(road.section(s)).gore;
    if (!gore || gore.to - gore.from < 0.95) continue;
    const pad = 0.24;
    const innerL = gore.from + pad;
    const innerR = gore.to - pad;
    if (innerR <= innerL + 0.35) continue;
    const span = innerR - innerL;
    // Наклон штриховки наружу к съезду: для правого — вправо вперёд, для левого — влево вперёд.
    const ds = Math.min(span * 0.9, 2.2) * (gore.to < 0 ? -1 : 1);
    const halfW = 0.16;
    chevrons.push([
      lift(road.embed(s - ds * 0.5 - halfW, innerL), 0.032),
      lift(road.embed(s + ds * 0.5 - halfW, innerR), 0.032),
      lift(road.embed(s + ds * 0.5 + halfW, innerR), 0.032),
      lift(road.embed(s - ds * 0.5 + halfW, innerL), 0.032),
    ]);
  }
  quads(chevrons, G.M.lineWhite, group);

  // Столбики отбойника и бетонный разделитель МКАД.
  const boxes = new THREE.Group();
  for (let s = Math.ceil(from / GUARD_POST_STEP_M) * GUARD_POST_STEP_M; s < to; s += GUARD_POST_STEP_M) {
    const mw = metroWeightOf(road.biome(s));
    if (mw <= DRESS_MIN_WEIGHT) continue;
    const sec = road.section(s);
    for (const side of /** @type {(-1 | 1)[]} */ ([-1, 1])) {
      const lat = guardLat(side < 0 ? sec.left : sec.right, side);
      if (!cached('guard' + (side < 0 ? 'L' : 'R'), s, () => clearAt(s, lat))) continue;
      const post = new THREE.Mesh(postGeo, chunkMats.guard);
      post.castShadow = true;
      G.placeOnNetwork(post, road, s, lat, 0.31 * mw);
      post.scale.setScalar(mw);
      boxes.add(post);
    }
  }
  for (let s = Math.ceil(from / BARRIER_STEP_M) * BARRIER_STEP_M; s < to; s += BARRIER_STEP_M) {
    const w = mixWeight(road.biome(s), MKAD);
    if (w <= 0.08 || barrierGapAt(s)) continue;
    const axis = markingsOf(road.section(s)).axis;
    if (axis == null) continue;
    const block = new THREE.Mesh(blockGeo, G.M.concrete);
    block.castShadow = true;
    G.placeOnNetwork(block, road, s, axis, 0.46 * w);
    block.scale.set(1, w, 1);
    boxes.add(block);
  }
  if (boxes.children.length) group.add(boxes);

  // Сырые ленты склеиваются по материалу; общие геометрии столбиков и блоков не освобождаем.
  // shadowUnion: сплошная разметка и лента отбойника (без флагов теней) — в один
  // меш со штрихами и столбиками; иначе 2 вызова на материал в каждом куске.
  mergeStatic(group, { shadowUnion: true });

  return group;
}

/**
 * Декор куска [from, to) дороги — отдельно от асфальта: асфальт нужен сразу,
 * декор строится в очередь (chunks.js) и только там, где его видно.
 * Возвращает склеенную группу (или null), точки фонарей и живого декора,
 * экземпляры по видам.
 */
export function buildDecor(road, from, to) {
  const decor = new THREE.Group();
  decor.name = 'decor';
  const sink = instanceSink();
  const ctx = { rp: roadPlace(road), from, to, group: decor, lamps: [], sites: [], put: sink.put };
  for (const build of decorBuilders) build(ctx);
  let group = null;
  if (decor.children.length) {
    decor.updateMatrixWorld(true);
    // palette: дома, деревья и детали разных цветов — один меш на вид поверхности;
    // glow: фонари и окна (яркость общая, по времени суток — lighting.js).
    mergeStatic(decor, { palette: true, glow: true });
    group = decor;
  }
  return { group, lamps: ctx.lamps, sites: ctx.sites, instances: sink.out };
}
