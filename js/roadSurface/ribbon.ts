/** Полотно: ленты вдоль дороги и четырёхугольники разметки. */
import * as THREE from 'three';
import type { Road } from '../engine/road/road.js';
import type { Steps } from '../engine/steps.js';

interface Point {
  x: number;
  y: number;
  z: number;
}
export type RibbonRow = [left: Point, right: Point, s: number];
/** [начало-лево, начало-право, конец-право, конец-лево]: обход как у ленты, нормаль вверх. */
export type QuadPoints = [Point, Point, Point, Point];

/** Точка дороги, поднятая над полотном на `up` метров. */
export function above(road: Road, s: number, lat: number, up: number): Point {
  const p = road.embed(s, lat);
  return { x: p.x, y: p.y + up, z: p.z };
}

/**
 * Как текстура ложится на ленту. 'along' — вдоль дороги: v = s / TEX_LEN_M, поперёк —
 * от края до края. 'world' — по метрам мира: так лежит асфальт, поэтому у любых двух
 * дорог, где бы они ни сошлись и какой бы ширины ни были, рисунок общий и шва нет.
 */
type Mapping = 'along' | 'world';
/** Повторы текстуры тротуара (repeat в scene.ts) подобраны под 350 м длины. */
const TEX_LEN_M = 350;

function surface(pos: Float32Array, uv: Float32Array, index: number[], material: THREE.Material): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

/** Лента по рядам: каждый ряд — [левая точка, правая точка, s]. Нормаль вверх. */
export function ribbon(
  rows: RibbonRow[],
  material: THREE.Material,
  group: THREE.Group,
  receive = true,
  mapping: Mapping = 'along'
): void {
  if (rows.length < 2) return;
  const pos = new Float32Array(rows.length * 6);
  const uv = new Float32Array(rows.length * 4);
  const index: number[] = [];
  rows.forEach(([l, r, s], i) => {
    pos.set([l.x, l.y, l.z, r.x, r.y, r.z], i * 6);
    const v = s / TEX_LEN_M;
    uv.set(mapping === 'world' ? [l.x, l.z, r.x, r.z] : [0, v, 1, v], i * 4);
    if (i === 0) return;
    const a = (i - 1) * 2;
    // Против часовой, если смотреть сверху: нормаль вверх, иначе асфальт виден только снизу.
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  });
  const mesh = surface(pos, uv, index, material);
  mesh.receiveShadow = receive;
  group.add(mesh);
}

export function quads(list: QuadPoints[], material: THREE.Material, group: THREE.Group): void {
  if (!list.length) return;
  const pos = new Float32Array(list.flatMap((quad) => quad.flatMap((p) => [p.x, p.y, p.z])));
  // Без текстуры, но склейка требует одинаковый набор атрибутов.
  const uv = new Float32Array(list.length * 8);
  const index = list.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
  const mesh = surface(pos, uv, index, material);
  mesh.receiveShadow = true;
  group.add(mesh);
}

interface Strip {
  material: THREE.Material;
  receive: boolean;
  mapping: Mapping;
  pieces: RibbonRow[][];
  lastRow: number;
}

/**
 * Ленты куска, которые растут ряд за рядом. Лента рвётся там, где её пропустили
 * в ряду, и на разрыве сечения: перемычки поперёк съезда не бывает.
 */
export class Strips {
  private readonly strips = new Map<string, Strip>();
  private row = 0;
  private s = 0;
  private split = false;

  /** Следующий ряд. `split` — сечение дороги здесь разорвано. */
  next(s: number, split: boolean): void {
    this.row += 1;
    this.s = s;
    this.split = split;
  }

  /** Точки ленты `key` в текущем ряду. */
  add(key: string, material: THREE.Material, left: Point, right: Point, receive = false, mapping: Mapping = 'along') {
    let strip = this.strips.get(key);
    if (!strip) {
      strip = { material, receive, mapping, pieces: [], lastRow: -1 };
      this.strips.set(key, strip);
    }
    if (strip.lastRow !== this.row - 1 || this.split) strip.pieces.push([]);
    strip.lastRow = this.row;
    strip.pieces.at(-1)!.push([left, right, this.s]);
  }

  /** Меши всех лент, по шагам. */
  *build(group: THREE.Group): Steps<void> {
    for (const { pieces, material, receive, mapping } of this.strips.values()) {
      yield;
      for (const rows of pieces) ribbon(rows, material, group, receive, mapping);
    }
  }
}
