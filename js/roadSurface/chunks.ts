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
 * Дальний кусок строится по шагам (buildQueue.ts), по BUILD_MS_PER_FRAME мс за кадр:
 * целиком он дороже кадра телефона. Кусок у самого байка — сразу, сколько бы их ни было (старт заезда, телепорт).
 * ========================================================================= */
import * as THREE from 'three';
import { type ChunkDecor, buildDecor } from '../decor/builders.js';
import { roadPlace } from '../decor/place.js';
import { HOUSES_PRESENT } from '../engine/world/decor.js';
import { ROADSIDE_STEP_M } from '../engine/world/overpass.js';
import { DECOR_GROUP_RISE_M, decorRevealEase, refreshInstances } from '../decor/instanced.js';
import { DECOR_NEAR_M } from '../decor/limits.js';
import type { Road, Span } from '../engine/road/road.js';
import type { Steps } from '../engine/steps.js';
import { getRenderFocus } from '../render/focus.js';
import { boundsOf, slabAt, slabsNear } from '../roads/space.js';
import { G } from '../state.js';
import { BuildQueue, type Buildable } from './buildQueue.js';
import { buildChunk } from './chunk.js';
import { roadPocketRevision, roadPocketSignature } from './pockets.js';
import { disposeGroup } from './dispose.js';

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

const group = new THREE.Group();
group.name = 'roads';
const queue = new BuildQueue();
const chunks = new Map<string, Chunk>();
let decorsBuilt = 0;

/**
 * Лёгкий список координат голов фонарей. Считается при создании дорожного куска,
 * отдельно от тяжёлой сборки домов/деревьев/склеенных мешей декора.
 */
type LampPoint = { x: number; y: number; z: number; groundX: number; groundY: number; groundZ: number };

function buildLampPoints(road: Road, from: number, to: number): LampPoint[] {
  const rp = roadPlace(road);
  const marker = new THREE.Object3D();
  const points: LampPoint[] = [];
  for (let k = Math.ceil(from / ROADSIDE_STEP_M); k * ROADSIDE_STEP_M < to; k++) {
    const s = k * ROADSIDE_STEP_M;
    const infra = Math.max(rp.city(s), rp.mkad(s));
    if (infra <= HOUSES_PRESENT) continue;
    for (const side of [-1, 1] as const) {
      if (rp.rand(s, side * 11) >= infra || !rp.decorLamp(s, side)) continue;
      marker.scale.setScalar(1 + 0.18 * rp.mkad(s));
      rp.place(marker, s, rp.edge(s, side) + side * 0.8, 0);
      marker.updateMatrixWorld(true);
      const head = marker.localToWorld(new THREE.Vector3(-side * 1.45, 6.05, 0));
      // Проекция пятна света на полотно: точка смещена от опоры внутрь дороги.
      const ground = marker.localToWorld(new THREE.Vector3(-side * 1.45, 0.035, 0));
      points.push({ x: head.x, y: head.y, z: head.z, groundX: ground.x, groundY: ground.y, groundZ: ground.z });
    }
  }
  return points;
}

class Chunk {
  /** Метров от байка до края куска. */
  dist = Infinity;
  /** От чего зависит кусок: узлы своей дороги рядом с ним и куски соседних дорог. */
  signature = '';
  readonly asphalt = new Asphalt(this);
  readonly decor = new Decor(this);
  private readonly box;
  private readonly center;
  /** Координаты голов фонарей доступны до завершения полной сборки декора. */
  readonly lampPoints: LampPoint[];

  constructor(
    readonly road: Road,
    readonly from: number,
    readonly to: number
  ) {
    this.box = boundsOf(road, from, to);
    this.center = road.pose((from + to) / 2);
    this.lampPoints = buildLampPoints(road, from, to);
  }

  /** Кусок той же дороги на том же месте. Дорога с тем же id после нового заезда — другая. */
  covers(road: Road, { from, to }: Span): boolean {
    return this.road === road && this.from === from && this.to === to;
  }

  place(here: { x: number; z: number }, now: number): void {
    this.dist = distanceTo(this.center, here);
    this.decor.showNear(now);
  }

  sign(): void {
    // POI-карманы меняют асфальт и полосу декора даже без изменения дорожных узлов.
    // Версия профилей обязана входить в подпись, иначе уже собранные деревья/дома
    // останутся на старых местах и визуально перекроют новый съезд.
    const parts: (string | number)[] = [
      roadPocketSignature(this.road, this.from, this.to),
      slabAt(this.road, Math.max(this.from, this.road.from))?.links ?? 0,
    ];
    for (const other of G.roads.net.all()) {
      if (other === this.road) continue;
      const beside = slabsNear(other, this.box, NEIGHBOR_M);
      if (beside.length) parts.push(`${other.id}:${beside.reduce((sum, slab) => sum + slab.links, 0)}`);
    }
    this.signature = parts.join(',');
  }

  drop(): void {
    this.asphalt.drop();
    this.decor.drop();
  }
}

class Asphalt implements Buildable {
  built: string | null = null;
  mesh: THREE.Group | null = null;

  constructor(private readonly chunk: Chunk) {}

  wanted = () => this.chunk.signature;
  ready = () => true;
  /** Срочно только то, чего ещё нет: пересборка ждёт очереди, старый кусок стоит на месте. */
  urgent = () => !this.mesh && this.chunk.dist <= URGENT_M;

  *build(): Steps<() => void> {
    const { road, from, to, signature } = this.chunk;
    const mesh = yield* buildChunk(road, from, to);
    return () => {
      this.drop();
      this.mesh = mesh;
      this.built = signature;
      group.add(mesh);
    };
  }

  drop(): void {
    if (this.mesh) disposeGroup(this.mesh);
    this.mesh = null;
  }
}

class Decor implements Buildable {
  built: string | null = null;
  content: ChunkDecor | null = null;
  /** Номер сборки: по нему пулы экземпляров видят, что набор сменился. */
  serial = 0;
  private readonly revealStarts = new Map<number, number>();

  constructor(private readonly chunk: Chunk) {}

  wanted = () => this.chunk.signature;
  /** После асфальта своего куска: без него декор висел бы над пустотой. */
  ready = () => this.chunk.asphalt.built === this.chunk.signature;
  urgent = () => !this.content && this.chunk.dist <= DECOR_URGENT_M;

  *build(): Steps<() => void> {
    const { road, from, to, signature } = this.chunk;
    const content = yield* buildDecor(road, from, to);
    return () => {
      this.drop();
      this.content = content;
      this.built = signature;
      this.serial = ++decorsBuilt;
      if (content.group) group.add(content.group);
    };
  }

  readonly revealAt = (view: number, now: number): number => {
    let start = this.revealStarts.get(view);
    if (start == null) {
      start = now;
      this.revealStarts.set(view, start);
    }
    return start;
  };

  showNear(now: number): void {
    const mesh = this.content?.group;
    if (!mesh) return;
    const visible = this.chunk.dist <= DECOR_VIEW_M;
    mesh.visible = visible;
    if (!visible) return;
    const progress = decorRevealEase(now / 1000, this.revealAt(DECOR_VIEW_M, now / 1000));
    mesh.position.y = -DECOR_GROUP_RISE_M * (1 - progress);
  }

  drop(): void {
    if (this.content?.group) disposeGroup(this.content.group);
    this.content = null;
    this.revealStarts.clear();
  }
}

function distanceTo(center: { x: number; z: number }, here: { x: number; z: number }): number {
  return Math.max(0, Math.hypot(center.x - here.x, center.z - here.z) - CHUNK_M / 2);
}

/** Отрезки длиной до CHUNK_M, из которых сложена дорога. Сетка — по s самой дороги. */
function* piecesOf(road: Road): Generator<Span & { key: string }> {
  const span = road.visualSpan();
  const start = road === G.roads.net.firstRoad() && span.from <= 0 ? -LEAD_IN_M : span.from;
  for (let k = Math.floor(start / CHUNK_M); k * CHUNK_M < span.to; k++) {
    const from = Math.max(start, k * CHUNK_M);
    const to = Math.min(span.to, (k + 1) * CHUNK_M);
    if (to - from >= 1) yield { key: `${road.id}|${k}`, from, to };
  }
}

/** Состояние сети, от которого зависят подписи кусков. */
function networkState(): string {
  return (
    `${roadPocketRevision()}|` +
    G.roads.net
      .all()
      .map((road) => `${road.id}:${road.from}:${road.to}:${road.junctions.length}`)
      .join('|')
  );
}
let signedFor = '';
const seenChunkKeys = new Set<string>();
const decorInstancesList: Array<{
  id: string;
  instances: Map<string, number[]>;
  dist: number;
  revealAt: (view: number, time: number) => number;
}> = [];
const nearChunks: Chunk[] = [];
const pendingLayers: Buildable[] = [];

/** Держит в `chunks` ровно те куски, что ближе VIEW_M, с дальностью и подписью. */
function gatherChunks(here: { x: number; z: number }, now: number): void {
  const state = networkState();
  seenChunkKeys.clear();
  for (const road of G.roads.net.all()) {
    for (const piece of piecesOf(road)) {
      const { key, from, to } = piece;
      let chunk = chunks.get(key);
      if (!chunk?.covers(road, piece)) {
        if (distanceTo(road.pose((from + to) / 2), here) > VIEW_M) continue;
        chunk?.drop();
        chunk = new Chunk(road, from, to);
        chunk.sign();
        chunks.set(key, chunk);
      } else if (state !== signedFor) chunk.sign();
      chunk.place(here, now);
      if (chunk.dist <= VIEW_M) seenChunkKeys.add(key);
    }
  }
  signedFor = state;
  for (const [key, chunk] of chunks) {
    if (seenChunkKeys.has(key)) continue;
    chunk.drop();
    chunks.delete(key);
  }
}

/** Экземпляры декора (лес, кусты, камни) — из кусков, где декор сейчас есть. */
function refreshDecorInstances(now: number): void {
  decorInstancesList.length = 0;
  for (const [key, { decor, dist }] of chunks) {
    const instances = decor.content?.instances;
    if (instances?.size) {
      decorInstancesList.push({
        id: `${key}#${decor.serial}`,
        instances,
        dist,
        revealAt: decor.revealAt,
      });
    }
  }
  refreshInstances(decorInstancesList, now);
}

function updateChunks(playerS: number, now: number): void {
  const focus = getRenderFocus();
  // Используем реальные мировые координаты фокуса (летящий райдер в ДТП или байк),
  // а не проекцию по старой полосе G.laneOffset.
  const here = Number.isFinite(focus.x) && Number.isFinite(focus.z) ? focus : G.roads.embed(playerS, G.laneOffset);
  gatherChunks(here, now);
  refreshDecorInstances(now);
  // Сначала асфальт, потом декор: ближние первыми. Декор — на всю дальность кусков:
  // дальние виды (река, берег) видны дальше домов.
  nearChunks.length = 0;
  for (const chunk of chunks.values()) nearChunks.push(chunk);
  nearChunks.sort((a, b) => a.dist - b.dist);
  pendingLayers.length = 0;
  for (const chunk of nearChunks) {
    if (chunk.asphalt.built !== chunk.asphalt.wanted()) pendingLayers.push(chunk.asphalt);
  }
  for (const chunk of nearChunks) {
    if (chunk.decor.built !== chunk.decor.wanted()) pendingLayers.push(chunk.decor);
  }
  queue.run(pendingLayers, BUILD_MS_PER_FRAME);
}

/** Точки кусков ближе r к (x, z), с расстоянием. */
function near<T extends { x: number; z: number }>(
  points: T[],
  x: number,
  z: number,
  r: number
): Array<T & { d: number }> {
  return points.flatMap((p) => {
    const d = Math.hypot(p.x - x, p.z - z);
    return d <= r ? [{ ...p, d }] : [];
  });
}

export function initChunks(): (playerS: number, now: number) => void {
  G.scene.add(group);
  G.roadChunks = {
    group,
    queue,
    drawn: () =>
      [...chunks.values()].filter((c) => c.asphalt.mesh).map(({ road, from, to }) => ({ roadId: road.id, from, to })),
    lampsNear: (x, z, r) => [...chunks.values()].flatMap((c) => near(c.lampPoints, x, z, r)),
    sitesNear: (x, z, r) => [...chunks.values()].flatMap((c) => near(c.decor.content?.sites ?? [], x, z, r)),
  };
  return updateChunks;
}
