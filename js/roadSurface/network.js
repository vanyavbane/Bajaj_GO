/* =========================================================================
 * ПОЛОТНО: ДОРОГИ ВНЕ МАРШРУТА, ЗЕМЛЯ РАЗВЯЗКИ И МОСТ
 * -------------------------------------------------------------------------
 * Шоссе B с моста, продолжение A после съезда. Статичные меши: пересобираются,
 * когда сменилась сеть или байк проехал очередные 60 м.
 * ========================================================================= */
import * as THREE from 'three';
import { SPAN_MARGIN_M } from '../engine/road/junction.js';
import {
  CURB_Y_M, DRESS_MIN_WEIGHT, SIDEWALK_Y_M, cityWeightOf, curbSpan, guardHeights, guardLat, metroWeightOf, sidewalkSpan
} from '../engine/road/dressing.js';
import { dashOn, markingsOf } from '../engine/road/marking.js';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';
import { RIBBON_BEHIND, RIBBON_LEN } from './rows.js';

/** Дальше этого от байка куски дорог вне маршрута не рисуются. */
const NETWORK_VIEW_M = 650;
const NETWORK_ROW = 2;
/** Сеть пересобирается, когда байк проехал столько метров. */
const REDRAW_M = 60;
/** Шаг проверки свободного места под тротуар и отбойник, метры. */
const FREE_STEP_M = 6;

function ribbonMesh(rows, material, group, receive = true) {
  if (rows.length < 2) return;
  const pos = new Float32Array(rows.length * 6);
  const idx = [];
  rows.forEach(([l, r], i) => {
    pos.set([l.x, l.y, l.z, r.x, r.y, r.z], i * 6);
    if (i > 0) {
      const a = (i - 1) * 2;
      // Против часовой стрелки, если смотреть сверху: нормаль вверх. Наоборот
      // односторонний асфальт виден только снизу — сверху дорога пропадает.
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = receive;
  group.add(mesh);
}

/**
 * @param {THREE.Material} sideRoadMat асфальт дорог вне маршрута: лежит под асфальтом маршрута
 */
export function initNetwork(sideRoadMat) {
  const deckMat = G.M.concrete.clone();
  deckMat.side = THREE.DoubleSide;
  const guardMat = G.M.chrome.clone();
  guardMat.side = THREE.DoubleSide;
  const networkGroup = new THREE.Group();
  networkGroup.name = 'roadNetwork';
  G.scene.add(networkGroup);
  let networkKey = '';

  /**
   * Кусок дороги вне маршрута: асфальт, разметка, бордюр, тротуар и отбойник,
   * насыпь под горбом. Разметка и обстановка — те же, что у ленты маршрута
   * (marking.ts, dressing.ts): дорога выглядит одинаково, едешь ли по ней или
   * видишь её со съезда. Тротуар и отбойник обрываются там, где легли бы
   * на чужой асфальт (у въезда съезда, у клина).
   */
  function drawRoadPiece(road, from, to, here) {
    const asphalt = [];
    const lines = new Map();
    let slopes = [[], []];
    const flushSlopes = () => {
      ribbonMesh(slopes[0], G.M.grass, networkGroup);
      ribbonMesh(slopes[1], G.M.grass, networkGroup);
      slopes = [[], []];
    };
    const bridged = (s) => road.overpassAt(s, SPAN_MARGIN_M) != null;
    const lift = (p, dy) => ({ x: p.x, y: p.y + dy, z: p.z });
    /** Ряд ленты с ключом: пропущенный ряд рвёт ленту. */
    const put = (key, mat, row, s, receive = true) => {
      let run = lines.get(key);
      if (!run) lines.set(key, (run = { mat, rows: [], lastS: s, receive }));
      if (s - run.lastS > NETWORK_ROW + 1e-6) run.rows.push(null);
      run.lastS = s;
      run.rows.push(row);
    };
    // Свободно ли место у кромки — раз в FREE_STEP_M: проверка по всем дорогам сети дорогая.
    const freeCache = new Map();
    const free = (s, lat, key) => {
      const cell = `${key}|${Math.floor(s / FREE_STEP_M)}`;
      let ok = freeCache.get(cell);
      if (ok == null) {
        const q = road.embed(s, lat);
        ok = G.roads.clear(q.x, q.z, 0.2, road);
        freeCache.set(cell, ok);
      }
      return ok;
    };
    for (let s = from; s <= to + 1e-6; s += NETWORK_ROW) {
      const p = road.pose(s);
      if (Math.hypot(p.x - here.x, p.z - here.z) > NETWORK_VIEW_M) {
        flushSlopes();
        if (asphalt.length) { ribbonMesh(asphalt.splice(0), sideRoadMat, networkGroup); }
        for (const run of lines.values()) run.rows.push(null);
        continue;
      }
      const sec = road.section(s);
      asphalt.push([road.embed(s, sec.left), road.embed(s, sec.right)]);
      // Та же разметка, что у маршрута (marking.ts): линии склеиваются по ключу, штрих — по s дороги.
      for (const m of markingsOf(sec).lines) {
        const half = m.width * 0.5;
        const on = !m.dash || dashOn(s);
        const mat = m.color === 'yellow' ? G.M.lineYellow : G.M.lineWhite;
        put(m.key, mat, on ? [lift(road.embed(s, m.lat - half), 0.03), lift(road.embed(s, m.lat + half), 0.03)] : null, s, false);
      }
      // Бордюр, тротуар и отбойник — по биому самой дороги в этой точке.
      const mix = road.biome(s);
      const cw = cityWeightOf(mix);
      const mw = metroWeightOf(mix);
      for (const side of /** @type {(-1 | 1)[]} */ ([-1, 1])) {
        const edge = side < 0 ? sec.left : sec.right;
        const tag = side < 0 ? 'L' : 'R';
        if (cw > DRESS_MIN_WEIGHT) {
          const walk = sidewalkSpan(edge, side, cw);
          if (free(s, side < 0 ? walk.from : walk.to, 'walk' + tag)) {
            const curb = curbSpan(edge, side, cw);
            put('curb' + tag, G.M.curbWhite, [lift(road.embed(s, curb.from), CURB_Y_M), lift(road.embed(s, curb.to), CURB_Y_M)], s, false);
            put('walk' + tag, G.M.sidewalk, [lift(road.embed(s, walk.from), SIDEWALK_Y_M), lift(road.embed(s, walk.to), SIDEWALK_Y_M)], s, false);
          }
        }
        if (mw > DRESS_MIN_WEIGHT) {
          const lat = guardLat(edge, side);
          if (free(s, lat, 'guard' + tag)) {
            const g = guardHeights(mw);
            const q = road.embed(s, lat);
            put('guard' + tag, guardMat, [lift(q, g.low), lift(q, g.high)], s, false);
          }
        }
      }
      // Насыпь под горбом моста; под пролётом её нет.
      const y = p.y;
      if (y > 0.3 && !bridged(s)) {
        const lFoot = road.embed(s, sec.left - y * 1.6 - 0.5);
        const rFoot = road.embed(s, sec.right + y * 1.6 + 0.5);
        slopes[0].push([{ x: lFoot.x, y: -0.05, z: lFoot.z }, road.embed(s, sec.left)]);
        slopes[1].push([road.embed(s, sec.right), { x: rFoot.x, y: -0.05, z: rFoot.z }]);
      } else {
        flushSlopes();
      }
    }
    ribbonMesh(asphalt, sideRoadMat, networkGroup);
    flushSlopes();
    for (const run of lines.values()) {
      let piece = [];
      for (const row of run.rows) {
        if (row) piece.push(row);
        else {
          ribbonMesh(piece, run.mat, networkGroup, run.receive);
          piece = [];
        }
      }
      ribbonMesh(piece, run.mat, networkGroup, run.receive);
    }
  }

  /** Мост: настил, парапеты и опоры по обочинам нижней дороги. */
  function drawCrossing(c) {
    const over = c.over;
    const under = c.under;
    const half = under.section(c.underS).right + 6;
    const deck = [];
    const railGeo = new THREE.BoxGeometry(0.4, 1.1, 1.05);
    for (let s = c.overS - half - 4; s <= c.overS + half + 4; s += 1) {
      const sec = over.section(s);
      const l = over.embed(s, sec.left - 0.6);
      const r = over.embed(s, sec.right + 0.6);
      deck.push([{ x: l.x, y: l.y - 0.9, z: l.z }, { x: r.x, y: r.y - 0.9, z: r.z }]);
      for (const lat of [sec.left - 0.4, sec.right + 0.4]) {
        const p = over.embed(s, lat);
        const rail = new THREE.Mesh(railGeo, G.M.concrete);
        rail.position.set(p.x, p.y + 0.55, p.z);
        rail.rotation.y = -over.pose(s).heading;
        networkGroup.add(rail);
      }
    }
    // Настил видно и сверху (с моста), и снизу (с шоссе B под ним).
    ribbonMesh(deck, deckMat, networkGroup);
    const sec = over.section(c.overS);
    for (const side of [-1, 1]) {
      const foot = under.embed(c.underS, side * (under.section(c.underS).right + 2.5));
      const onOver = over.path.project(foot.x, foot.z, c.overS, 40);
      for (const lat of [sec.left + 2, sec.left / 2, 0, sec.right / 2, sec.right - 2]) {
        const top = over.embed(onOver.s, lat);
        const h = Math.max(0.5, top.y - 0.9);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), G.M.concrete);
        pier.position.set(top.x, h / 2, top.z);
        pier.castShadow = true;
        networkGroup.add(pier);
      }
    }
  }

  /** Земля развязки: ровная трава вокруг пересечения. Все дороги здесь на нуле. */
  function drawJunctionGround(c) {
    // Размер считает сеть: квадрат не заходит туда, где дороги снова ниже нуля.
    const g = G.roads.net.groundAround(c);
    if (g.half < 20) return;
    const geo = new THREE.PlaneGeometry(g.half * 2, g.half * 2);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, G.M.grass);
    ground.position.set(g.x, g.y, g.z);
    ground.rotation.y = -g.heading;
    ground.receiveShadow = true;
    networkGroup.add(ground);
  }

  return function updateNetwork(playerS) {
    const grid = Math.floor(playerS / REDRAW_M) * REDRAW_M;
    const key = `${G.roads.version}|${G.roads.net.all().map((r) => r.id).join(',')}|${grid}`;
    if (key === networkKey) return;
    // Сеть пересобирается раз в REDRAW_M, а лента маршрута едет с байком каждый кадр.
    // Вырезаем только то, что лента гарантированно рисует на всём этом отрезке:
    // у краёв ленты сеть заходит под неё внахлёст (асфальт сети ниже), но не оставляет дыры.
    const pieces = G.roads.offRoute({ from: grid + REDRAW_M - RIBBON_BEHIND, to: grid + RIBBON_LEN - RIBBON_BEHIND });
    networkKey = key;
    for (const child of [...networkGroup.children]) {
      networkGroup.remove(child);
      child.geometry?.dispose();
    }
    const here = G.roads.embed(playerS, G.laneOffset);
    for (const piece of pieces) drawRoadPiece(piece.road, piece.from, piece.to, here);
    // Для отладки и smoke: что нарисовала сеть (куски дорог в пределах NETWORK_VIEW_M).
    G.networkDrawn = { pieces: pieces.map((p) => ({ roadId: p.road.id, from: p.from, to: p.to })), viewM: NETWORK_VIEW_M };
    for (const j of G.roads.net.crossings()) {
      const p = j.over.pose(j.overS);
      if (Math.hypot(p.x - here.x, p.z - here.z) > 1500) continue;
      drawCrossing(j);
      drawJunctionGround(j);
    }
    // Ленты, перила и опоры — сотни мешей: склеиваем по материалу, их геометрии больше не нужны.
    mergeStatic(networkGroup, { disposeSources: true });
  };
}
