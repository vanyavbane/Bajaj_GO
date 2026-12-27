/* =========================================================================
 * ENGINE: ИНТЕРПОЛЯЦИЯ КАДРОВ РЕПЛЕЯ
 * -------------------------------------------------------------------------
 * Чистые функции без аллокаций: линейная интерполяция, интерполяция углов
 * по кратчайшей дуге через ±π и сферическая интерполяция позы регдола.
 * ========================================================================= */

/** Поза тела: позиция и кватернион плоскими числами, без THREE-объектов. */
export interface ReplayPose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Интерполяция угла в радианах по кратчайшей дуге (без рывка на переходе ±π). */
export function angleLerp(a: number, b: number, t: number): number {
  let diff = (b - a) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  else if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** Позиция интерполируется линейно, кватернион — сферически (кратчайшей дугой), 0 аллокаций. */
export function slerpPoseInto(a: ReplayPose, b: ReplayPose, t: number, out: ReplayPose): ReplayPose {
  let bx = b.qx;
  let by = b.qy;
  let bz = b.qz;
  let bw = b.qw;
  let dot = a.qx * bx + a.qy * by + a.qz * bz + a.qw * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    dot = -dot;
  }
  out.x = lerpNum(a.x, b.x, t);
  out.y = lerpNum(a.y, b.y, t);
  out.z = lerpNum(a.z, b.z, t);
  if (dot > 0.9995) {
    const qx = lerpNum(a.qx, bx, t);
    const qy = lerpNum(a.qy, by, t);
    const qz = lerpNum(a.qz, bz, t);
    const qw = lerpNum(a.qw, bw, t);
    const len = Math.hypot(qx, qy, qz, qw) || 1;
    out.qx = qx / len;
    out.qy = qy / len;
    out.qz = qz / len;
    out.qw = qw / len;
    return out;
  }
  const omega = Math.acos(Math.min(1, dot));
  const sinOmega = Math.sin(omega);
  const wa = Math.sin((1 - t) * omega) / sinOmega;
  const wb = Math.sin(t * omega) / sinOmega;
  out.qx = a.qx * wa + bx * wb;
  out.qy = a.qy * wa + by * wb;
  out.qz = a.qz * wa + bz * wb;
  out.qw = a.qw * wa + bw * wb;
  return out;
}

/** Интерполирует опциональные позы в буфер `out` (0 аллокаций); null если обе отсутствуют. */
export function interpolatePoseInto(
  a: ReplayPose | null,
  b: ReplayPose | null,
  alpha: number,
  out: ReplayPose
): ReplayPose | null {
  if (a && b) return slerpPoseInto(a, b, alpha, out);
  const pick = a ?? b;
  if (!pick) return null;
  out.x = pick.x;
  out.y = pick.y;
  out.z = pick.z;
  out.qx = pick.qx;
  out.qy = pick.qy;
  out.qz = pick.qz;
  out.qw = pick.qw;
  return out;
}
