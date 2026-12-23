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
 * Дальний кусок строится по шагам, по BUILD_MS_PER_FRAME мс за кадр: целиком он дороже
 * кадра телефона. Кусок у самого байка — сразу, сколько бы их ни было (старт заезда, телепорт).
 * ========================================================================= */
import * as THREE from 'three';
import { refreshInstances } from '../decor/instanced.js';
import { DECOR_NEAR_M } from '../decor/limits.js';
import type { Road } from '../engine/road/road.js';
import { type Steps, finish } from '../engine/steps.js';
import type { DecorSite } from '../game-state.d.ts';
import { type RoadBounds, boundsOf, slabAt, slabsNear } from '../roads/space.js';
import { G } from '../state.js';
import { type ChunkDecor, buildChunk, buildDecor } from './chunk.js';

const CHUNK_M = 100;
/** Куски дальше этого от байка не строятся и выбрасываются. */
const VIEW_M = 700;
/** Куски ближе этого строятся сразу, без очереди. */
const URGENT_M = 260;
/** Сколько миллисекунд кадра можно тратить на сборку дальних кусков (хотя бы один шаг). */
const BUILD_MS_PER_FRAME = 2;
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
  decor: boolean;
}

/** Начатая сборка. `sig` — какой кусок строим: если он успел измениться, начинаем заново. */
interface Build extends BuildJob {
  sig: string;
  steps: Steps<() => void>;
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

  /** От чего зависит кусок: узлы своей дороги рядом с ним и куски соседних дорог. */
  function signature(road: Road, from: number, box: RoadBounds): string {
    const parts: (string | number)[] = [slabAt(road, from)?.links ?? 0];
    for (const other of G.roads.net.all()) {
      if (other === road) continue;
      const beside = slabsNear(other, box, NEIGHBOR_M);
      if (beside.length) parts.push(`${other.id}:${beside.reduce((sum, slab) => sum + slab.links, 0)}`);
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

  const stats = { built: 0, pending: 0, decorBuilt: 0 };

  /** Шаги сборки. Итог — как показать готовое: до этого на месте стоит прежний кусок. */
  function* stepsOf({ c, decor }: BuildJob, sig: string): Steps<() => void> {
    if (decor) {
      const next = yield* buildDecor(c.road, c.from, c.to);
      return () => {
        stats.decorBuilt += 1;
        dropDecor(c);
        c.decor = next;
        c.decorBuilt = sig;
        c.builtAt = stats.decorBuilt;
        if (!next.group) return;
        next.group.visible = c.dist <= DECOR_VIEW_M;
        group.add(next.group);
      };
    }
    const mesh = yield* buildChunk(c.road, c.from, c.to);
    return () => {
      stats.built += 1;
      if (c.mesh) disposeGroup(group, c.mesh);
      c.mesh = mesh;
      c.built = sig;
      group.add(mesh);
    };
  }

  let current: Build | null = null;

  const sameJob = (a: BuildJob, b: BuildJob): boolean => a.c === b.c && a.decor === b.decor;

  /** Декор — после асфальта своего куска: без асфальта он висел бы в воздухе над пустотой. */
  const ready = (job: BuildJob): boolean => !job.decor || job.c.built === job.c.sig;

  /** Срочно — только то, чего ещё нет: пересборка ждёт очереди, старый кусок стоит на месте. */
  const urgent = ({ c, decor }: BuildJob): boolean =>
    decor ? c.decor == null && c.dist <= DECOR_URGENT_M : c.mesh == null && c.dist <= URGENT_M;

  /** Начатая сборка этого куска или новая. */
  function begin(job: BuildJob): Build {
    if (current && sameJob(current, job)) return current;
    return { ...job, sig: job.c.sig, steps: stepsOf(job, job.c.sig) };
  }

  function buildNow(job: BuildJob): void {
    const build = begin(job);
    if (build === current) current = null;
    finish(build.steps)();
  }

  /** Очередь (ближние первыми) в пределах времени кадра. Возвращает, сколько осталось. */
  function work(jobs: BuildJob[]): number {
    const deadline = performance.now() + BUILD_MS_PER_FRAME;
    const left = new Set(jobs);
    do {
      if (!current) {
        const next = [...left].find(ready);
        if (!next) break;
        current = begin(next);
      }
      const step = current.steps.next();
      if (!step.done) continue;
      step.value();
      for (const job of left) if (sameJob(job, current)) left.delete(job);
      current = null;
    } while (performance.now() < deadline);
    return left.size;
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
            box: boundsOf(road, from, to),
          };
          chunks.set(key, c);
        }
        wanted.add(key);
        c.dist = dist;
        if (c.decor && c.decor.group) c.decor.group.visible = dist <= DECOR_VIEW_M;
        c.sig = signature(road, Math.max(from, road.from), c.box);
        if (c.built !== c.sig) queue.push({ c, decor: false });
        // Декор строится на всю дальность кусков: дальние виды (река, берег) видны дальше домов.
        if (c.decorBuilt !== c.sig) decorQueue.push({ c, decor: true });
      }
    }
    for (const key of [...chunks.keys()]) if (!wanted.has(key)) drop(key);
    refreshDecorInstances();
    // Начатый кусок выбросили или он изменился: доделывать нечего.
    if (current && (chunks.get(`${current.c.road.id}|${current.c.k}`) !== current.c || current.sig !== current.c.sig)) {
      current = null;
    }
    // Сначала асфальт, потом декор: ближние первыми.
    queue.sort((a, b) => a.c.dist - b.c.dist);
    decorQueue.sort((a, b) => a.c.dist - b.c.dist);
    const later: BuildJob[] = [];
    for (const job of [...queue, ...decorQueue]) {
      if (urgent(job) && ready(job)) buildNow(job);
      else later.push(job);
    }
    stats.pending = work(later);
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
