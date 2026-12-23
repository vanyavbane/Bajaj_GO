/* =========================================================================
 * ДЕКОР: СБОРКА КУСКА
 * -------------------------------------------------------------------------
 * Строители по биомам записываются в decorBuilders. Каждый получает помощник
 * места своей дороги и кусок [from, to) и кладёт неподвижное в группу, мелкое и
 * частое — экземплярами (instanced.ts), живое (свет фонарей, щиты) — точками.
 * Очередь сборки — js/roadSurface/chunks.ts: асфальт нужен сразу, декор ждёт.
 * ========================================================================= */
import * as THREE from 'three';
import type { Road } from '../engine/road/road.js';
import type { Steps } from '../engine/steps.js';
import type { DecorSite } from '../game-state.d.ts';
import { mergeSteps } from '../mergeStatic.js';
import { instanceSink } from './instanced.js';
import { overpassFrom, overpassS } from '../engine/world/overpass.js';
import { overpassAt } from '../roads/overpass.js';
import { roadPlace } from './place.js';

interface DecorContext {
  rp: ReturnType<typeof roadPlace>;
  from: number;
  to: number;
  group: THREE.Group;
  lamps: THREE.Vector3[];
  sites: DecorSite[];
  put: (kind: string, m: THREE.Matrix4) => void;
}

/** Строитель декора. Долгий отдаёт работу по шагам (`function*`), короткий делает всё сразу. */
export type DecorBuilder = (ctx: DecorContext) => Steps<void> | void;

export interface ChunkDecor {
  group: THREE.Group | null;
  lamps: THREE.Vector3[];
  sites: DecorSite[];
  instances: Map<string, number[]>;
}

export const decorBuilders: DecorBuilder[] = [];

/** Дальше этого конструкция над дорогой до куска не достаёт, метры. */
const OVERPASS_REACH_M = 40;

/** Мосты и тоннели над дорогой занимают место первыми: дома оставляют им просвет. */
function reserveOverpasses({ rp, from, to }: DecorContext): void {
  for (let m = overpassFrom(from - OVERPASS_REACH_M); overpassS(m) < to + OVERPASS_REACH_M; m++) {
    const spot = overpassAt(rp.road, m);
    if (spot) rp.occupy(spot);
  }
}

/** Декор куска [from, to) дороги: склеенная группа (или null), точки фонарей и живого декора, экземпляры по видам. */
export function* buildDecor(road: Road, from: number, to: number): Steps<ChunkDecor> {
  const decor = new THREE.Group();
  decor.name = 'decor';
  decor.userData = { roadId: road.id, from, to };
  const sink = instanceSink();
  const ctx: DecorContext = { rp: roadPlace(road), from, to, group: decor, lamps: [], sites: [], put: sink.put };
  reserveOverpasses(ctx);
  for (const build of decorBuilders) {
    const steps = build(ctx);
    if (steps) yield* steps;
    yield;
  }
  let group: THREE.Group | null = null;
  if (decor.children.length) {
    decor.updateMatrixWorld(true);
    // palette: дома, деревья и детали разных цветов — один меш на вид поверхности;
    // glow: фонари и окна (яркость общая, по времени суток — lighting.js).
    yield* mergeSteps(decor, { palette: true, glow: true });
    group = decor;
  }
  return { group, lamps: ctx.lamps, sites: ctx.sites, instances: sink.out };
}
