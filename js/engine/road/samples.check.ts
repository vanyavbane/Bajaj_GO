import { assert } from '../check.ts';
import { RoadNetwork } from './network.ts';
import { chunkSamples } from './samples.ts';

const net = new RoadNetwork({
  start: { x: 0, z: 0, heading: 0 },
  biome: 0,
  visits: [0, 0, 0, 0, 0, 0, 0, 0],
  firstDiverge: 900,
});
const host = net.firstRoad();
net.layInterchange(host.id);
const diverge = net.zonesOf(host.id)[0]?.laid?.diverge;
assert(diverge != null, 'развязка положена');

const goreS = diverge!.goreS;
const from = Math.floor(goreS / 100) * 100;
const to = from + 100;
const pts = chunkSamples(host, from, to, 2);

assert(pts[0]!.s === from, 'начинается ровно с from');
assert(pts[pts.length - 1]!.s === to, 'заканчивается ровно в to');

const breakIdx = pts.findIndex((p) => p.breakEdge);
assert(breakIdx > 0, 'на goreS отмечен точный разрыв кромочных лент');
const before = pts[breakIdx - 1]!;
const after = pts[breakIdx]!;
assert(
  Math.abs(before.s - goreS) < 0.01 && Math.abs(after.s - goreS) < 0.01,
  `разрыв ровно на goreS=${goreS.toFixed(2)}`
);
assert(
  host.section(before.s).right > host.section(after.s).right + 3,
  'до разрыва есть полоса торможения, сразу после — нет'
);

// Точная геометрическая проекция стыка на съезде (rampSeamFrom <= rampFrom).
const ramp = diverge!.ramp;
const vSpan = ramp.visualSpan();
assert(
  vSpan.from <= diverge!.rampFrom,
  `visualSpan.from=${vSpan.from.toFixed(2)} <= rampFrom=${diverge!.rampFrom.toFixed(2)}`
);

// Короткий кусок (4.15 м) всегда даёт шаг <= maxStep, без пустых лент.
const shortPts = chunkSamples(ramp, 195.85, 200, 2);
assert(shortPts.length >= 4, `короткий кусок имеет >=4 точек: ${shortPts.length}`);
for (let i = 1; i < shortPts.length; i++) {
  assert(shortPts[i]!.s - shortPts[i - 1]!.s <= 2 + 1e-6, 'шаг не превышает maxStep');
}

// Разрыв на самой границе кусков: сечение по обе стороны — своё, лента не тянется наискосок через шоссе.
const left = chunkSamples(host, goreS - 50, goreS, 2);
const right = chunkSamples(host, goreS, goreS + 50, 2);
const [last, first] = [host.section(left.at(-1)!.s), host.section(right[0]!.s)];
assert(last.right > first.right + 3, 'граница кусков на goreS: слева полоса торможения ещё есть, справа её нет');
