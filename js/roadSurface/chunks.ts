/* =========================================================================
 * ПОЛОТНО: КУСКИ ВСЕХ ДОРОГ СЕТИ
 * -------------------------------------------------------------------------
 * Каждая дорога сети рисует себя сама, кусками по CHUNK_M метров своей длины
 * (chunk.ts). Маршрут байка и выбор съезда на это не влияют: прямое шоссе,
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
import { refreshInstances } from '../decor/instanced.js';
import { DECOR_NEAR_M } from '../decor/limits.js';
import type { Road } from '../engine/road/road.js';
import type { DecorSite } from '../game-state.d.ts';
import { type RoadBounds, roadBounds } from '../roads/space.js';
import { G } from '../state.js';
import { type ChunkDecor, buildChunk, buildDecor } from './chunk.js';

const CHUNK_M = 100;
/** Куски дальше этого от байка не строятся и выбрасываются. */
const VIEW_M = 700;
/** Куски ближе этого строятся сразу, без очереди. */
const URGENT_M = 260;
/** Сколько миллисекунд кадра можно тратить на сборку дальних кусков (хотя бы один кусок). */
const BUILD_MS_PER_FRAME = 4;
/** Склеенный декор куска (дома, фонари, фасады) виден ближе этого; дальние виды экземпляров — до VIEW_M. */
const DECOR_VIEW_M = DECOR_NEAR_M;
/** Декор ближе этого строится сразу, дальше — в очередь. */
const DECOR_URGENT_M = 120;
/** Соседняя дорога влияет на кусок, если её габарит ближе этого. */
const NEIGHBOR_M = 110;
/**
 * Первое шоссе сети рисуется и позади своего начала: на старте заезда и в меню
 * байк стоит на s = 0, камера позади него, и без запаса под ней пустота.
 * Ось за началом продолжается по прямой (Path.pose).
 */
const LEAD_IN_M = 150;

interface ChunkEntry {
  road: Road;
  k: number;
  from: number;
  to: number;
  sig: string;
  built: string | null;
  decorBuilt: string | null;
  decor: ChunkDecor | null;
  builtAt: number;
  dist: number;
  mesh: THREE.Group | null;
  box: RoadBounds;
}

interface BuildJob {
  c: ChunkEntry;
  dist: number;
  decor: boolean;
}

function chunkBox(road: Road, from: number, to: number): RoadBounds {
  const box: RoadBounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (let s = from; s <= to + 1e-6; s += 10) {
    const p = road.pose(Math.min(s, to));
    box.minX = Math.min(box.minX, p.x);
    box.maxX = Math.max(box.maxX, p.x);
    box.minZ = Math.min(box.minZ, p.z);
    box.maxZ = Math.max(box.maxZ, p.z);
  }
  return box;
}

function near(a: RoadBounds, b: RoadBounds, pad: number): boolean {
  return !(a.maxX + pad < b.minX || b.maxX + pad < a.minX || a.maxZ + pad < b.minZ || b.maxZ + pad < a.minZ);
}

function disposeGroup(parent: THREE.Group, child: THREE.Group): void {
  parent.remove(child);
  child.traverse((o) => {
    if (o instanceof THREE.Mesh && o.geometry) o.geometry.dispose();
  });
}

export function initChunks(): (playerS: number) => void {
  const group = new THREE.Group();
  group.name = 'roads';
  G.scene.add(group);
  const chunks = new Map<string, ChunkEntry>();

  /** От чего зависит кусок: узлы своей дороги и соседние дороги. */
  function signature(road: Road, box: RoadBounds): string {
    const parts: (string | number)[] = [road.junctions.length];
    for (const other of G.roads.net.all()) {
      if (other === road) continue;
      if (near(box, roadBounds(other), NEIGHBOR_M)) parts.push(other.id + ':' + other.junctions.length);
    }
    return parts.join(',');
  }

  function dropDecor(c: ChunkEntry): void {
    if (c.decor && c.decor.group) disposeGroup(group, c.decor.group);
    c.decor = null;
    c.decorBuilt = null;
  }

  function drop(key: string): void {
    const c = chunks.get(key);
    if (!c) return;
    if (c.mesh) disposeGroup(group, c.mesh);
    dropDecor(c);
    chunks.delete(key);
  }

  const stats = { built: 0, ms: 0, maxMs: 0, pending: 0, decorBuilt: 0, decorMs: 0 };

  function buildDecorOf(c: ChunkEntry): void {
    const t0 = performance.now();
    const decor = buildDecor(c.road, c.from, c.to);
    stats.decorBuilt += 1;
    stats.decorMs += performance.now() - t0;
    dropDecor(c);
    c.decor = decor;
    c.decorBuilt = c.sig;
    c.builtAt = stats.built + stats.decorBuilt * 1e6;
    if (decor.group) group.add(decor.group);
  }

  function build(c: ChunkEntry): void {
    const t0 = performance.now();
    const mesh = buildChunk(c.road, c.from, c.to);
    const ms = performance.now() - t0;
    stats.built += 1;
    stats.ms += ms;
    stats.maxMs = Math.max(stats.maxMs, ms);
    if (c.mesh) disposeGroup(group, c.mesh);
    c.mesh = mesh;
    c.built = c.sig;
    group.add(mesh);
  }

  function update(playerS: number): void {
    const here = G.roads.embed(playerS, G.laneOffset);
    const wanted = new Set<string>();
    const queue: BuildJob[] = [];
    const decorQueue: BuildJob[] = [];
    const firstRoad = G.roads.net.firstRoad();
    for (const road of G.roads.net.all()) {
      const span = { ...road.visualSpan() };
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
          c = {
            road,
            k,
            from,
            to,
            sig: '',
            built: null,
            decorBuilt: null,
            decor: null,
            builtAt: 0,
            dist,
            mesh: null,
            box: chunkBox(road, from, to),
          };
          chunks.set(key, c);
        }
        wanted.add(key);
        c.dist = dist;
        if (c.decor && c.decor.group) c.decor.group.visible = dist <= DECOR_VIEW_M;
        c.sig = signature(road, c.box);
        if (c.built !== c.sig) queue.push({ c, dist, decor: false });
        // Декор строится на всю дальность кусков: дальние виды (река, берег) видны дальше домов.
        if (c.decorBuilt !== c.sig) decorQueue.push({ c, dist, decor: true });
      }
    }
    for (const key of [...chunks.keys()]) if (!wanted.has(key)) drop(key);
    refreshDecorInstances();
    // Сначала асфальт, потом декор. Ближние — сразу, дальние — в пределах бюджета кадра.
    queue.sort((a, b) => a.dist - b.dist);
    decorQueue.sort((a, b) => a.dist - b.dist);
    const t0 = performance.now();
    let pending = 0;
    let first = true;
    for (const job of [...queue, ...decorQueue]) {
      // Срочно — только то, чего ещё нет: пересборка существующего куска ждёт бюджета,
      // старый кусок стоит на месте. Иначе новая развязка впереди пересобирала все
      // ближние куски в одном кадре (шаг 35–47 мс).
      const exists = job.decor ? job.c.decor != null : job.c.mesh != null;
      const urgent = !exists && job.dist <= (job.decor ? DECOR_URGENT_M : URGENT_M);
      if (!urgent && !first && performance.now() - t0 > BUILD_MS_PER_FRAME) {
        pending += 1;
        continue;
      }
      // Декор — после асфальта своего куска: без асфальта он висел бы в воздухе над пустотой.
      if (job.decor && job.c.built !== job.c.sig) {
        pending += 1;
        continue;
      }
      if (job.decor) buildDecorOf(job.c);
      else build(job.c);
      if (!urgent) first = false;
    }
    stats.pending = pending;
  }

  /** Экземпляры декора (лес, кусты, камни) — из кусков, где декор сейчас виден. */
  function refreshDecorInstances(): void {
    const list: Array<{ id: string; instances: Map<string, number[]>; dist: number }> = [];
    for (const [key, c] of chunks) {
      const decor = c.decor;
      if (!decor || !decor.instances.size) continue;
      list.push({ id: key + '#' + c.builtAt, instances: decor.instances, dist: c.dist });
    }
    refreshInstances(list);
  }

  /** Точки фонарей кусков ближе r к (x, z): туда ставится свет (roadside). */
  function lampsNear(x: number, z: number, r: number): Array<{ x: number; y: number; z: number; d: number }> {
    const out: Array<{ x: number; y: number; z: number; d: number }> = [];
    for (const c of chunks.values()) {
      const lamps = c.decor && c.decor.lamps;
      if (!lamps || !lamps.length || c.dist > DECOR_VIEW_M) continue;
      for (const p of lamps) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d <= r) out.push({ x: p.x, y: p.y, z: p.z, d });
      }
    }
    return out;
  }

  /** Точки живого декора (щиты, порталы) кусков. */
  function sitesNear(x: number, z: number, r: number): Array<DecorSite & { d: number }> {
    const out: Array<DecorSite & { d: number }> = [];
    for (const c of chunks.values()) {
      const sites = c.decor && c.decor.sites;
      if (!sites || !sites.length) continue;
      for (const site of sites) {
        const d = Math.hypot(site.x - x, site.z - z);
        if (d <= r) out.push({ ...site, d });
      }
    }
    return out;
  }

  /** Что нарисовано: куски дорог. Для smoke и отладки. */
  function drawn(): Array<{ roadId: string; from: number; to: number }> {
    const out: Array<{ roadId: string; from: number; to: number }> = [];
    for (const c of chunks.values()) if (c.mesh) out.push({ roadId: c.road.id, from: c.from, to: c.to });
    return out;
  }

  G.roadChunks = { drawn, group, stats, lampsNear, sitesNear };
  return update;
}
