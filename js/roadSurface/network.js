/* =========================================================================
 * ПОЛОТНО: ДОРОГИ ВНЕ МАРШРУТА, ЗЕМЛЯ РАЗВЯЗКИ И МОСТ
 * -------------------------------------------------------------------------
 * Шоссе B с моста, продолжение A после съезда. Статичные меши: пересобираются,
 * когда сменилась сеть или байк проехал очередные 60 м.
 * ========================================================================= */
import * as THREE from 'three';
import { SPAN_MARGIN_M } from '../engine/road/junction.js';
import { G } from '../state.js';
import { RIBBON_BEHIND, RIBBON_LEN } from './rows.js';

/** Дальше этого от байка куски дорог вне маршрута не рисуются. */
const NETWORK_VIEW_M = 650;
const NETWORK_ROW = 2;
/** Сеть пересобирается, когда байк проехал столько метров. */
const REDRAW_M = 60;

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
  const networkGroup = new THREE.Group();
  networkGroup.name = 'roadNetwork';
  G.scene.add(networkGroup);
  let networkKey = '';

  /** Кусок дороги вне маршрута: асфальт, кромки, двойная сплошная, штрихи, насыпь под горбом. */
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
      const marks = [
        { key: 'edgeL', lat: sec.left + 0.3, mat: G.M.lineWhite, dash: false },
        { key: 'edgeR', lat: sec.right - 0.3, mat: G.M.lineWhite, dash: false },
      ];
      const core = sec.lanes.filter((lane) => lane.aux == null);
      for (let i = 1; i < core.length; i++) {
        const a = core[i - 1];
        const b = core[i];
        const mid = (a.offset + b.offset) * 0.5;
        if (a.direction !== b.direction) {
          marks.push({ key: 'axisL', lat: mid - 0.2, mat: G.M.lineYellow, dash: false });
          marks.push({ key: 'axisR', lat: mid + 0.2, mat: G.M.lineYellow, dash: false });
        } else {
          marks.push({ key: `sep${i}`, lat: mid, mat: G.M.lineWhite, dash: true });
        }
      }
      if (sec.lanes.some((lane) => lane.aux != null)) marks.push({ key: 'aux', lat: sec.coreRight, mat: G.M.lineWhite, dash: true });
      for (const m of marks) {
        let run = lines.get(m.key);
        if (!run) lines.set(m.key, (run = { mat: m.mat, rows: [], lastS: s }));
        if (s - run.lastS > NETWORK_ROW + 1e-6) run.rows.push(null);
        run.lastS = s;
        const on = !m.dash || (s % 12) < 4;
        run.rows.push(on ? [lift(road.embed(s, m.lat - 0.08), 0.03), lift(road.embed(s, m.lat + 0.08), 0.03)] : null);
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
          ribbonMesh(piece, run.mat, networkGroup, false);
          piece = [];
        }
      }
      ribbonMesh(piece, run.mat, networkGroup, false);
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
  };
}
