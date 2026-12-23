/** Куда встаёт новая наклейка: на бок бака, сразу на виду, дальше её двигает игрок. */
import type { StickerPlacement } from '../engine/save/schemas.js';
import { tankOf } from '../models/motorcycle/specs.js';

let uidSeq = 0;

/** `index` — какая по счёту: соседние расходятся по бокам и вдоль бака. */
export function stickerOnTank(bikeId: string, index: number, id: string): StickerPlacement {
  const { w, h, len, y, z } = tankOf(bikeId);
  const side = index % 2 === 0 ? 1 : -1;
  uidSeq += 1;
  return {
    uid: `st${Date.now().toString(36)}${uidSeq}`,
    id,
    x: side * (w / 2),
    y: y + (Math.floor(index / 6) % 2) * Math.min(0.05, h * 0.16),
    z: z + ((index % 3) - 1) * Math.min(0.12, len * 0.18),
    nx: side,
    ny: 0,
    nz: 0,
  };
}
