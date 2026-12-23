/** Гонщик с подвижными суставами: ставит фигуру в позу. */
import type * as THREE from 'three';
import { BONES, buildFigure } from './figure.js';
import type { RiderMaterials } from './materials.js';
import { basePose, blendPose, limpPose, type Pose, type RideSeat, ridePose, SIDE_KEYS, walkPose } from './pose.js';

export class RiderRig {
  readonly group: THREE.Group;
  /** Всё, что поворачивается само по себе: склеивать можно только внутри одного сустава. */
  readonly joints: THREE.Group[];
  private readonly figure: ReturnType<typeof buildFigure>;
  private seated = basePose();

  constructor(materials: RiderMaterials) {
    this.figure = buildFigure(materials);
    const { root, hips, torso, head, sides } = this.figure;
    this.group = root;
    this.joints = [hips, torso, head, ...SIDE_KEYS.flatMap((k) => Object.values(sides[k]))];
    this.apply(this.seated);
  }

  apply(pose: Pose): void {
    const { hips, torso, head, sides } = this.figure;
    hips.position.y = BONES.hipsY + pose.hipsY;
    hips.rotation.set(pose.hipsRotX, 0, pose.hipsRotZ);
    torso.rotation.set(pose.torsoRotX, pose.torsoRotY, pose.torsoRotZ);
    head.rotation.set(pose.headRotX, pose.headRotY, pose.headRotZ);
    for (const k of SIDE_KEYS) {
      const s = sides[k];
      const a = pose[k];
      s.shoulder.rotation.set(a.sX, a.sY, a.sZ);
      s.elbow.rotation.set(a.eX, 0, 0);
      s.hip.rotation.set(a.hX, a.hY, a.hZ);
      s.knee.rotation.x = a.kX;
      s.boot.rotation.set(a.fX, a.fY, a.fZ);
    }
  }

  /** Посадка на байке. Без аргумента — вернуться в последнюю. */
  ride(seat?: RideSeat): void {
    if (seat) this.seated = ridePose(seat);
    this.apply(this.seated);
  }

  walk(t: number): void {
    this.apply(walkPose(t));
  }

  /** Обмякнуть после аварии: `k` — 0…1, переход из посадки. */
  limp(k: number, t: number, flail: number): void {
    this.apply(blendPose(this.seated, limpPose(t, flail), k));
  }
}
