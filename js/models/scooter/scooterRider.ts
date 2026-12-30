/** Райдер внедорожного самоката. Узлы конечностей — группы с пивотом в суставе, чтобы регдолл крутил их по ссылкам. */
import * as THREE from 'three';
import { G } from '../../state.js';
import { addBox, addBoxes } from '../shapes.js';

/** Узлы для анимации/регдолла: пивот каждой группы — в суставе. */
export interface RiderNodes {
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  upperArmL: THREE.Group;
  foreArmL: THREE.Group;
  upperArmR: THREE.Group;
  foreArmR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  thighR: THREE.Group;
  shinR: THREE.Group;
}

/**
 * Сегмент конечности: группа ставится в сустав (pivot), тело уходит в −Y на длину len,
 * поворот rotX задаёт направление сегмента (0 = вниз). Следующий сустав — на (0,−len,0).
 */
function seg(
  parent: THREE.Object3D,
  name: string,
  rotX: number,
  len: number,
  mat: THREE.Material,
  w: number,
  d: number
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.rotation.x = rotX;
  addBox(g, w, len, d, mat, 0, -len / 2, 0).castShadow = true;
  parent.add(g);
  return g;
}

/** Угол сегмента, уходящего вниз-вперёд от точки a к точке b (координаты райдера: y вверх, −z вперёд). */
const segAngle = (a: [number, number, number], b: [number, number, number]) =>
  Math.atan2(-(b[2] - a[2]), -(b[1] - a[1]));

export function buildRider(): { group: THREE.Group; nodes: RiderNodes } {
  const M = G.M;
  const jacket = M.mattePlastic;
  const pants = M.plateMat;
  const gloves = M.rubber;
  const boots = M.rubberDark;

  const group = new THREE.Group();
  group.name = 'riderGroup';

  // Таз: пивот ног и корпуса.
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 0.74, 0.08);
  group.add(pelvis);
  addBox(pelvis, 0.3, 0.18, 0.24, pants, 0, 0.02, 0).castShadow = true;
  addBox(pelvis, 0.32, 0.05, 0.26, M.metalDark, 0, 0.11, 0);
  // Карманы карго на бёдрах.
  addBox(pelvis, 0.05, 0.12, 0.14, pants, -0.19, 0.02, 0.05);
  addBox(pelvis, 0.05, 0.12, 0.14, pants, 0.19, 0.02, 0.07);

  // Корпус чуть подан вперёд (короткий наклон вперёд).
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.rotation.x = -0.2;
  pelvis.add(torso);
  addBox(torso, 0.36, 0.5, 0.24, jacket, 0, 0.3, 0).castShadow = true;
  addBox(torso, 0.38, 0.12, 0.26, M.metalDark, 0, 0.5, 0.01);
  addBoxes(torso, [
    [0.3, 0.02, 0.2, M.neonCyan, 0, 0.26, -0.125],
    [0.05, 0.4, 0.02, M.metalDark, 0, 0.3, -0.13],
  ]);

  // Шлем-интеграл с ярким оранжево-красным визором (эмиссия, без PointLight).
  const head = new THREE.Group();
  head.name = 'headGroup';
  head.position.set(0, 0.62, -0.05);
  head.rotation.x = 0.18;
  torso.add(head);
  addBox(head, 0.22, 0.24, 0.26, M.mattePlastic, 0, 0.06, 0).castShadow = true;
  addBox(head, 0.18, 0.09, 0.05, M.amberMat, 0, 0.05, -0.12);
  addBox(head, 0.24, 0.05, 0.2, M.metalDark, 0, 0.16, 0.01);

  // Руки вытянуты к грипсам (грипсы на уровне y≈0.86, z≈−0.62 в системе райдера).
  const armData: { s: 1 | -1; name: 'L' | 'R' }[] = [
    { s: -1, name: 'L' },
    { s: 1, name: 'R' },
  ];
  const shoulder: [number, number, number][] = [
    [-0.2, 0.53, -0.08],
    [0.2, 0.53, -0.08],
  ];
  const elbow: [number, number, number][] = [
    [-0.26, 0.31, -0.32],
    [0.26, 0.31, -0.32],
  ];
  const wrist: [number, number, number][] = [
    [-0.33, 0.15, -0.54],
    [0.33, 0.15, -0.54],
  ];
  const upperArms: THREE.Group[] = [];
  const foreArms: THREE.Group[] = [];
  for (let i = 0; i < 2; i++) {
    const s = armData[i].s;
    const upperLen = Math.hypot(elbow[i][1] - shoulder[i][1], elbow[i][2] - shoulder[i][2]);
    const foreLen = Math.hypot(wrist[i][1] - elbow[i][1], wrist[i][2] - elbow[i][2]);
    // Корпус наклонён на −0.2, поэтому локальный поворот руки = мировой угол − (−0.2).
    const upper = seg(
      torso,
      `upperArm${armData[i].name}`,
      segAngle(shoulder[i], elbow[i]) + 0.2,
      upperLen,
      jacket,
      0.09,
      0.09
    );
    upper.position.set(s * 0.2, 0.53, -0.08);
    const fore = seg(
      upper,
      `foreArm${armData[i].name}`,
      segAngle(elbow[i], wrist[i]) - segAngle(shoulder[i], elbow[i]),
      foreLen,
      gloves,
      0.08,
      0.08
    );
    fore.position.set(0, -upperLen, 0);
    addBox(fore, 0.09, 0.09, 0.07, gloves, 0, -foreLen, 0);
    upperArms.push(upper);
    foreArms.push(fore);
  }

  // Ноги слегка согнуты; левая нога впереди, правая сзади.
  const legData: { s: 1 | -1; name: 'L' | 'R' }[] = [
    { s: -1, name: 'L' },
    { s: 1, name: 'R' },
  ];
  const hip: [number, number, number][] = [
    [-0.11, -0.02, 0],
    [0.11, -0.02, 0.02],
  ];
  const knee: [number, number, number][] = [
    [-0.14, -0.34, -0.06],
    [0.14, -0.38, 0.32],
  ];
  const ankle: [number, number, number][] = [
    [-0.13, -0.71, -0.3],
    [0.12, -0.71, 0.4],
  ];
  const thighs: THREE.Group[] = [];
  const shins: THREE.Group[] = [];
  for (let i = 0; i < 2; i++) {
    const thigh = seg(
      pelvis,
      `thigh${legData[i].name}`,
      segAngle(hip[i], knee[i]),
      Math.hypot(knee[i][1] - hip[i][1], knee[i][2] - hip[i][2]),
      pants,
      0.12,
      0.12
    );
    thigh.position.set(legData[i].s * 0.11, hip[i][1], hip[i][2]);
    const shin = seg(
      thigh,
      `shin${legData[i].name}`,
      segAngle(knee[i], ankle[i]) - segAngle(hip[i], knee[i]),
      Math.hypot(ankle[i][1] - knee[i][1], ankle[i][2] - knee[i][2]),
      pants,
      0.1,
      0.1
    );
    shin.position.set(0, -Math.hypot(knee[i][1] - hip[i][1], knee[i][2] - hip[i][2]), 0);
    addBox(shin, 0.11, 0.06, 0.22, boots, 0, -0.03, -0.04).castShadow = true;
    addBox(shin, 0.12, 0.12, 0.1, M.metalDark, 0, -0.02, 0.05);
    thighs.push(thigh);
    shins.push(shin);
  }

  return {
    group,
    nodes: {
      pelvis,
      torso,
      head,
      upperArmL: upperArms[0],
      foreArmL: foreArms[0],
      upperArmR: upperArms[1],
      foreArmR: foreArms[1],
      thighL: thighs[0],
      shinL: shins[0],
      thighR: thighs[1],
      shinR: shins[1],
    },
  };
}
