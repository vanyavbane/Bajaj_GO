/** Полотно: краска на асфальте — сплошные, штрихи и штриховка клина. Где что лежит, решает engine/road/marking.ts. */
import type * as THREE from 'three';
import { DASH_LEN_M, dashCenters, markingsOf } from '../engine/road/marking.js';
import type { Road, Section } from '../engine/road/road.js';
import { G } from '../state.js';
import { above, type QuadPoints, quads, type Strips } from './ribbon.js';

/** Краска над асфальтом, м. Штриховка — поверх линий. */
const LINE_UP_M = 0.03;
const CHEVRON_UP_M = 0.032;

const CHEVRON_STEP_M = 6;
/** Штриховка заходит за края клина почти до линий; половина её ширины вдоль дороги, м. */
const CHEVRON_PAD_M = -0.1;
const CHEVRON_HALF_M = 0.16;
/** Уже этого клин не штрихуют, м. */
const CHEVRON_MIN_M = 0.95;

/** Сплошные линии одного ряда. */
export function solidLines(strips: Strips, road: Road, s: number, sec: Section): void {
  for (const { key, lat, width, color, dash } of markingsOf(sec, road.seamAt(s)).lines) {
    if (dash) continue;
    const paint = color === 'yellow' ? G.M.lineYellow : G.M.lineWhite;
    const half = width / 2;
    strips.add(key, paint, above(road, s, lat - half, LINE_UP_M), above(road, s, lat + half, LINE_UP_M));
  }
}

/** Штрихи — отдельными четырёхугольниками по рисунку s дороги. */
function dashQuads(road: Road, from: number, to: number): QuadPoints[] {
  return dashCenters(from, to - 1e-6).flatMap((center) => {
    const [a, b] = [center - DASH_LEN_M / 2, center + DASH_LEN_M / 2];
    return markingsOf(road.section(center))
      .lines.filter(({ dash }) => dash)
      .map(({ lat, width }): QuadPoints => {
        const [l, r] = [lat - width / 2, lat + width / 2];
        return [
          above(road, a, l, LINE_UP_M),
          above(road, a, r, LINE_UP_M),
          above(road, b, r, LINE_UP_M),
          above(road, b, l, LINE_UP_M),
        ];
      });
  });
}

/** Косые полосы строго внутри клина: за его контур не вылезают. */
function chevronQuads(road: Road, from: number, to: number): QuadPoints[] {
  const out: QuadPoints[] = [];
  for (let s = Math.ceil(from / CHEVRON_STEP_M) * CHEVRON_STEP_M; s < to; s += CHEVRON_STEP_M) {
    const { gore } = markingsOf(road.section(s));
    if (!gore || gore.to - gore.from < CHEVRON_MIN_M) continue;
    const [l, r] = [gore.from + CHEVRON_PAD_M, gore.to - CHEVRON_PAD_M];
    // Наклон наружу, к съезду: для правого — вправо вперёд, для левого — влево вперёд.
    const lean = (Math.min((r - l) * 0.9, 2.2) / 2) * (gore.to < 0 ? -1 : 1);
    // За носом клина уже трава: полоса, которая до неё дотянется, не нужна.
    if (!markingsOf(road.section(s + Math.abs(lean) + CHEVRON_HALF_M)).gore) continue;
    out.push([
      above(road, s - lean - CHEVRON_HALF_M, l, CHEVRON_UP_M),
      above(road, s + lean - CHEVRON_HALF_M, r, CHEVRON_UP_M),
      above(road, s + lean + CHEVRON_HALF_M, r, CHEVRON_UP_M),
      above(road, s - lean + CHEVRON_HALF_M, l, CHEVRON_UP_M),
    ]);
  }
  return out;
}

export function brokenLines(road: Road, from: number, to: number, group: THREE.Group): void {
  quads(dashQuads(road, from, to), G.M.lineWhite, group);
  quads(chevronQuads(road, from, to), G.M.lineWhite, group);
}
