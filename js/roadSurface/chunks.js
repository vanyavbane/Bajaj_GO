/* =========================================================================
 * ПОЛОТНО: КУСКИ ВСЕХ ДОРОГ СЕТИ
 * -------------------------------------------------------------------------
 * Каждая дорога сети рисует себя сама, кусками по CHUNK_M метров своей длины
 * (chunk.js). Маршрут байка и выбор съезда на это не влияют: прямое шоссе,
 * съезд и шоссе B одинаковы, по какой ни едешь. Дорога, от которой байк
 * уехал, просто исчезает вместе с кусками, когда сеть её выбрасывает.
 *
 * Кусок строится один раз и пересобирается, только когда изменилось то, от чего
 * он зависит: узлы его дороги (развязку положили позже) или соседние дороги
 * рядом с ним (тротуар и откос обрываются у чужого асфальта). Пока новый кусок
 * не готов, старый остаётся на месте — дыр нет.
 *
 * Дальние куски строятся в пределах BUILD_MS_PER_FRAME мс за кадр (кусок — около 3 мс); кусок у самого байка —
 * сразу, сколько бы их ни было (старт заезда, телепорт).
 * ========================================================================= */
import * as THREE from 'three';
import { G } from '../state.js';
import { refreshInstances } from '../decor/instanced.js';
import { buildChunk } from './chunk.js';

const CHUNK_M = 100;
/** Куски дальше этого от байка не строятся и выбрасываются. */
const VIEW_M = 700;
/** Куски ближе этого строятся сразу, без очереди. */
const URGENT_M = 260;
/** Сколько миллисекунд кадра можно тратить на сборку дальних кусков (хотя бы один кусок). */
const BUILD_MS_PER_FRAME = 4;
/** Декор куска виден ближе этого (дома, деревья, фонари); асфальт — до VIEW_M. */
const DECOR_VIEW_M = 450;
/** Соседняя дорога влияет на кусок, если её габарит ближе этого. */
const NEIGHBOR_M = 110;
/**
 * Первое шоссе сети рисуется и позади своего начала: на старте заезда и в меню
 * байк стоит на s = 0, камера позади него, и без запаса под ней пустота.
 * Ось за началом продолжается по прямой (Path.pose).
 */
const LEAD_IN_M = 150;

/** Габарит дороги в плане: по нему ищутся соседи куска. */
const boxes = new WeakMap();
function boxOf(road) {
  let box = boxes.get(road);
  if (box) return box;
  box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let s = 0; s <= road.length; s += 10) {
    const p = road.pose(s);
    box.minX = Math.min(box.minX, p.x);
    box.maxX = Math.max(box.maxX, p.x);
    box.minZ = Math.min(box.minZ, p.z);
    box.maxZ = Math.max(box.maxZ, p.z);
  }
  boxes.set(road, box);
  return box;
}

function chunkBox(road, from, to) {
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let s = from; s <= to + 1e-6; s += 10) {
    const p = road.pose(Math.min(s, to));
    box.minX = Math.min(box.minX, p.x);
    box.maxX = Math.max(box.maxX, p.x);
    box.minZ = Math.min(box.minZ, p.z);
    box.maxZ = Math.max(box.maxZ, p.z);
  }
  return box;
}

function near(a, b, pad) {
  return !(a.maxX + pad < b.minX || b.maxX + pad < a.minX || a.maxZ + pad < b.minZ || b.maxZ + pad < a.minZ);
}

export function initChunks() {
  const group = new THREE.Group();
  group.name = 'roads';
  G.scene.add(group);
  /** @type {Map<string, { road: any, k: number, from: number, to: number, sig: string, built: string | null, builtAt?: number, dist?: number, mesh: THREE.Group | null, box: any }>} */
  const chunks = new Map();

  /** От чего зависит кусок: узлы своей дороги и соседние дороги. */
  function signature(road, box) {
    const parts = [road.junctions.length];
    for (const other of G.roads.net.all()) {
      if (other === road) continue;
      if (near(box, boxOf(other), NEIGHBOR_M)) parts.push(other.id + ':' + other.junctions.length);
    }
    return parts.join(',');
  }

  function drop(key) {
    const c = chunks.get(key);
    if (!c) return;
    if (c.mesh) {
      group.remove(c.mesh);
      c.mesh.traverse((o) => o.geometry?.dispose());
    }
    chunks.delete(key);
  }

  const stats = { built: 0, ms: 0, maxMs: 0, pending: 0 };

  function build(c) {
    const t0 = performance.now();
    const mesh = buildChunk(c.road, c.from, c.to);
    const ms = performance.now() - t0;
    stats.built += 1;
    stats.ms += ms;
    stats.maxMs = Math.max(stats.maxMs, ms);
    if (c.mesh) {
      group.remove(c.mesh);
      c.mesh.traverse((o) => o.geometry?.dispose());
    }
    c.mesh = mesh;
    c.built = c.sig;
    c.builtAt = stats.built;
    group.add(mesh);
  }

  function update(playerS) {
    const here = G.roads.embed(playerS, G.laneOffset);
    const wanted = new Set();
    const queue = [];
    const firstRoad = G.roads.net.firstRoad();
    for (const road of G.roads.net.all()) {
      const span = { ...road.drivable() };
      if (road === firstRoad && span.from <= 0) span.from = -LEAD_IN_M;
      for (let k = Math.floor(span.from / CHUNK_M); k * CHUNK_M < span.to; k++) {
        const from = Math.max(span.from, k * CHUNK_M);
        const to = Math.min(span.to, (k + 1) * CHUNK_M);
        if (to - from < 1) continue;
        const p = road.pose((from + to) / 2);
        const dist = Math.max(0, Math.hypot(p.x - here.x, p.z - here.z) - CHUNK_M / 2);
        if (dist > VIEW_M) continue;
        const key = `${road.id}|${k}`;
        let c = chunks.get(key);
        // Сеть пересобрали (новый заезд): дорога с тем же id — другая.
        if (c && (c.road !== road || c.from !== from || c.to !== to)) {
          drop(key);
          c = undefined;
        }
        if (!c) {
          c = { road, k, from, to, sig: '', built: null, mesh: null, box: chunkBox(road, from, to) };
          chunks.set(key, c);
        }
        wanted.add(key);
        c.dist = dist;
        if (c.mesh && c.mesh.userData.decor) c.mesh.userData.decor.visible = dist <= DECOR_VIEW_M;
        c.sig = signature(road, c.box);
        if (c.built !== c.sig) queue.push({ c, dist });
      }
    }
    for (const key of [...chunks.keys()]) if (!wanted.has(key)) drop(key);
    refreshDecorInstances();
    queue.sort((a, b) => a.dist - b.dist);
    const t0 = performance.now();
    let pending = 0;
    let first = true;
    for (const { c, dist } of queue) {
      if (dist > URGENT_M && !first && performance.now() - t0 > BUILD_MS_PER_FRAME) {
        pending += 1;
        continue;
      }
      build(c);
      if (dist > URGENT_M) first = false;
    }
    stats.pending = pending;
  }

  /** Экземпляры декора (лес, кусты, камни) — из кусков, где декор сейчас виден. */
  function refreshDecorInstances() {
    const list = [];
    for (const [key, c] of chunks) {
      const decor = c.mesh && c.mesh.userData;
      if (!decor || !decor.instances || !decor.instances.size) continue;
      if (c.dist > DECOR_VIEW_M) continue;
      list.push({ id: key + '#' + c.builtAt, instances: decor.instances });
    }
    refreshInstances(list);
  }

  /** Точки фонарей кусков ближе r к (x, z): туда ставится свет (roadside). */
  function lampsNear(x, z, r) {
    const out = [];
    for (const c of chunks.values()) {
      const lamps = c.mesh && c.mesh.userData.lamps;
      if (!lamps || !lamps.length || (c.mesh.userData.decor && !c.mesh.userData.decor.visible)) continue;
      for (const p of lamps) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d <= r) out.push({ x: p.x, y: p.y, z: p.z, d });
      }
    }
    return out;
  }

  /** Точки живого декора (щиты, порталы) кусков. */
  function sitesNear(x, z, r) {
    const out = [];
    for (const c of chunks.values()) {
      const sites = c.mesh && c.mesh.userData.sites;
      if (!sites || !sites.length) continue;
      for (const site of sites) {
        const d = Math.hypot(site.x - x, site.z - z);
        if (d <= r) out.push({ ...site, d });
      }
    }
    return out;
  }

  /** Что нарисовано: куски дорог. Для smoke и отладки. */
  function drawn() {
    const out = [];
    for (const c of chunks.values()) if (c.mesh) out.push({ roadId: c.road.id, from: c.from, to: c.to });
    return out;
  }

  G.roadChunks = { drawn, group, stats, lampsNear, sitesNear };
  return update;
}
