/** Вид от первого лица: кокпит мотоцикла и салон Qute. */
import * as THREE from 'three';
import { G } from '../../state.js';
import { bikeCockpitGroup, buildBikeCockpit } from './bikes.js';
import { buildQuteCockpit, quteCockpitGroup } from './qute.js';

/** Голова гонщика. Кокпит крепится к ней, а не к камере: высота камеры двигает только камеру. */
export const riderPivot = new THREE.Group();

export function buildCockpits() {
  G.bikeRoot.add(riderPivot);
  riderPivot.position.set(0, 1.56, 0.35);
  riderPivot.add(G.camera, bikeCockpitGroup, quteCockpitGroup);
  return { ...buildBikeCockpit(), quteWindshield: buildQuteCockpit() };
}
