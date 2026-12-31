/* =========================================================================
 * REPLAY: ВСЁ ПОДВИЖНОЕ, КРОМЕ БАЙКА И ТРАФИКА
 * -------------------------------------------------------------------------
 * Трамплины, эстакады, остановки, ремонт, пешеходы, скорая и брошенные вещи — это пулы:
 * уехавший назад объект переезжает вперёд. Поэтому пишется, где каждый стоял в кадре.
 * Кадр — плоский массив строк по ROW чисел: номер объекта, позиция, кватернион, масштаб.
 * Скрытых объектов в кадре нет. Новый подвижный объект мира добавляется в nodes().
 * ========================================================================= */
import type * as THREE from 'three';
import { ambulanceModel } from '../ambulance/model.js';
import type { ExitType } from '../economy/catalog.js';
import { exitPool, updateExitSign } from '../economy/stops/models.js';
import { type ReplayPose, slerpPoseInto } from '../engine/replay/interp.js';
import { newYearNodes } from '../newYear/index.js';
import { pedestrians, swingLegs } from '../pedestrians.js';
import { repairModel } from '../repair/site.js';
import { sparePartNodes } from '../spareParts/index.js';
import { megaNodes, rampsPool } from '../structures/index.js';
import { thrownMeshes } from '../traffic/thrownPool.js';

export interface SceneryFrame {
  rows: Float32Array;
  /** Что за остановка на каждом месте пула: щит и здание у них общие. */
  stops: ExitType[];
}

const ROW = 11;
/** Дальше за один кадр объект не едет: его переставили на новое место, м. */
export const RESEAT_M = 6;

let known: THREE.Object3D[] | null = null;

/** Все объекты по порядку. Пулы не растут, поэтому номер в списке постоянный. */
function nodes(): THREE.Object3D[] {
  if (!known) {
    const [firstPart, ...extraParts] = sparePartNodes();
    known = [
      ...rampsPool.map((ramp) => ramp.mesh),
      ...megaNodes(),
      ...exitPool.flatMap((stop) => [stop.group, stop.marker]),
      repairModel().group,
      repairModel().near,
      firstPart,
      ...pedestrians.map((ped) => ped.group),
      ...thrownMeshes(),
      ambulanceModel().root,
      ...extraParts,
      ...newYearNodes(),
    ];
  }
  return known;
}

let lastStops: ExitType[] = [];

export function captureScenery(): SceneryFrame {
  const list = nodes();
  let count = 0;
  for (const node of list) if (node.visible) count++;
  const rows = new Float32Array(count * ROW);
  let at = 0;
  list.forEach((node, i) => {
    if (!node.visible) return;
    const { position: p, quaternion: q, scale } = node;
    rows[at] = i;
    p.toArray(rows, at + 1);
    q.toArray(rows, at + 4);
    scale.toArray(rows, at + 8);
    at += ROW;
  });
  // Остановки меняются редко: одинаковые кадры делят один список.
  if (lastStops.length !== exitPool.length || exitPool.some((stop, i) => stop.type !== lastStops[i])) {
    lastStops = exitPool.map((stop) => stop.type);
  }
  return { rows, stops: lastStops };
}

const poseA: ReplayPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
const poseB: ReplayPose = { ...poseA };

function readPose(rows: Float32Array, at: number, out: ReplayPose): ReplayPose {
  out.x = rows[at + 1];
  out.y = rows[at + 2];
  out.z = rows[at + 3];
  out.qx = rows[at + 4];
  out.qy = rows[at + 5];
  out.qz = rows[at + 6];
  out.qw = rows[at + 7];
  return out;
}

/** Ставит объекты как в кадре `a`, со сдвигом к `b` на долю `alpha`. `time` — секунды записи. */
export function applyScenery(a: SceneryFrame, b: SceneryFrame, alpha: number, time: number): void {
  const list = nodes();
  for (const node of list) node.visible = false;
  let j = 0;
  for (let at = 0; at < a.rows.length; at += ROW) {
    const id = a.rows[at];
    const node = list[id];
    if (!node) continue;
    node.visible = true;
    const pose = readPose(a.rows, at, poseA);
    // Строки обоих кадров идут по возрастанию номера.
    while (j < b.rows.length && b.rows[j] < id) j += ROW;
    if (b.rows[j] === id) {
      const next = readPose(b.rows, j, poseB);
      if (Math.hypot(next.x - pose.x, next.z - pose.z) < RESEAT_M) slerpPoseInto(pose, next, alpha, pose);
    }
    node.position.set(pose.x, pose.y, pose.z);
    node.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
    node.scale.fromArray(a.rows, at + 8);
  }
  exitPool.forEach((stop, i) => {
    const type = a.stops[i];
    if (!type || type === stop.type) return;
    stop.type = type;
    updateExitSign(stop);
  });
  for (const ped of pedestrians) if (ped.group.visible) swingLegs(ped, time * 1000);
}
