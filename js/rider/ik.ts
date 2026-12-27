import * as THREE from 'three';

/** Углы конечности из двух костей: поворот корня и сгиб среднего сустава. */
export interface LimbAngles {
  x: number;
  y: number;
  z: number;
  bend: number;
}

const _chain = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _side = new THREE.Vector3();
const _w = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);
const _from = new THREE.Matrix4();
const _to = new THREE.Matrix4();
const _euler = new THREE.Euler();

/** Базис: ось «корень → кисть», направление сустава и нормаль плоскости сгиба. */
function limbBasis(out: THREE.Matrix4, axis: THREE.Vector3, joint: THREE.Vector3): THREE.Matrix4 {
  _w.copy(joint).addScaledVector(axis, -joint.dot(axis)).normalize();
  return out.makeBasis(axis, _w, _side.crossVectors(axis, _w));
}

/**
 * Дотягивает конечность до точки. `target` — от корня, в системе родителя;
 * в покое конечность висит вниз (−y), средний сустав гнётся вокруг x.
 * `bendSign`: −1 — локоть (предплечье вперёд, к +z), +1 — колено (голень назад).
 * `pole` — куда смотрит локоть или колено. Недостижимая точка вытягивает конечность к ней.
 */
export function reach(
  target: THREE.Vector3,
  upper: number,
  lower: number,
  bendSign: 1 | -1,
  pole: THREE.Vector3
): LimbAngles {
  const dist = THREE.MathUtils.clamp(target.length(), Math.abs(upper - lower) + 0.01, (upper + lower) * 0.998);
  const cos = (dist * dist - upper * upper - lower * lower) / (2 * upper * lower);
  const bend = bendSign * Math.acos(THREE.MathUtils.clamp(cos, -1, 1));
  _chain.set(0, -upper - lower * Math.cos(bend), -lower * Math.sin(bend)).normalize();
  _aim.copy(target).normalize();
  limbBasis(_from, _chain, _down);
  limbBasis(_to, _aim, pole);
  _euler.setFromRotationMatrix(_to.multiply(_from.transpose()));
  return { x: _euler.x, y: _euler.y, z: _euler.z, bend };
}
