import * as THREE from 'three';
import { makeRandom } from '../engine/random.js';
import { bluePosterTex, greenPosterTex, orangePosterTex, perforatedMaterial, retroCarPosterTex } from './posters.js';
import {
  box,
  cardboard,
  cardboardDark,
  chrome,
  fabricBeige,
  fabricBlack,
  fabricBlue,
  fabricLight,
  framedPoster,
  GARAGE_ROOM,
  gateMetal,
  ledMat,
  makeInstanced,
  plasticBlack,
  plasticBlue,
  plasticGreen,
  plasticRed,
  plasticWhite,
  purple,
  steelDark,
  steelGray,
  steelLeg,
  topDark,
} from './shared.js';

/** Левая стена гаража: ворота, верстак с перфопанелью, постеры, полки, кофе-уголок, вешалка и швабра. */

/** Массивные чёрные секционные ворота на левой стене (x = -6), z ∈ [-2.35, -0.95]. */
function buildGate(group: THREE.Group): void {
  const gateX = -GARAGE_ROOM.width / 2 + 0.0175;
  const gateHeight = 2.3;

  const slatGeo = new THREE.BoxGeometry(0.035, 0.25, 0.66);
  group.add(
    makeInstanced(
      slatGeo,
      gateMetal(),
      16,
      (dummy, index) => {
        const leaf = Math.floor(index / 8);
        const row = index % 8;
        dummy.position.set(gateX, 0.16 + row * 0.28, leaf === 0 ? -2.01 : -1.33);
      },
      true
    )
  );

  group.add(box(0.035, gateHeight, 0.06, gateMetal(), gateX, gateHeight / 2, -2.35, { cast: true }));
  group.add(box(0.035, gateHeight, 0.06, gateMetal(), gateX, gateHeight / 2, -0.95, { cast: true }));
  group.add(box(0.035, gateHeight, 0.05, gateMetal(), gateX, gateHeight / 2, -1.67, { cast: true }));
  group.add(box(0.05, 0.03, 0.5, chrome(), gateX + 0.05, 1.1, -1.67));

  const pipeMat = steelDark();
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 10), pipeMat);
  pipe.position.set(-GARAGE_ROOM.width / 2 + 0.05, 1.45, -0.78);
  pipe.castShadow = true;
  group.add(pipe);
  const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 10), pipeMat);
  elbow.position.set(-GARAGE_ROOM.width / 2 + 0.05, 2.98, -0.66);
  elbow.rotation.x = Math.PI / 2;
  group.add(elbow);
  group.add(box(0.14, 0.06, 0.14, steelDark(), -GARAGE_ROOM.width / 2 + 0.07, 0.03, -0.78, { recv: true }));

  group.add(box(0.1, 0.06, 1.5, steelLeg(), -GARAGE_ROOM.width / 2 + 0.05, 2.52, -1.65, { cast: true }));
  group.add(box(0.06, 0.02, 1.4, ledMat(), -GARAGE_ROOM.width / 2 + 0.11, 2.49, -1.65));
}

/** Металлический верстак с тёмной столешницей у ворот + перфопанель, канистра и коробка. */
function buildGateWorkbench(group: THREE.Group): void {
  const len = 0.95;
  const depth = 0.5;
  const topY = 0.95;
  const cz = -0.35;
  const cx = -GARAGE_ROOM.width / 2 + depth / 2;

  group.add(box(depth, 0.05, len, topDark(), cx, topY, cz, { cast: true, recv: true }));

  const legGeo = new THREE.BoxGeometry(0.05, topY - 0.05, 0.05);
  const legMat = steelLeg();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(cx + sx * (depth / 2 - 0.04), (topY - 0.05) / 2, cz + sz * (len / 2 - 0.05));
      leg.castShadow = true;
      group.add(leg);
    }
  }
  group.add(box(depth - 0.08, 0.03, len - 0.14, steelGray(), cx, 0.4, cz, { recv: true }));

  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.9, 0.75), perforatedMaterial());
  panel.position.set(-GARAGE_ROOM.width / 2 + 0.01, 1.75, cz);
  panel.castShadow = true;
  group.add(panel);

  const rand = makeRandom(303);
  const toolGeo = new THREE.BoxGeometry(0.02, 0.22, 0.02);
  group.add(
    makeInstanced(toolGeo, chrome(), 9, (dummy) => {
      dummy.position.set(-GARAGE_ROOM.width / 2 + 0.06, 1.45 + rand() * 0.55, cz + (rand() - 0.5) * 0.6);
      dummy.rotation.set(rand() * 0.3, rand() * Math.PI, Math.PI / 2 + (rand() - 0.5) * 0.6);
    })
  );

  group.add(box(0.34, 0.44, 0.26, plasticBlue(), cx - 0.05, 0.22, 0.42, { cast: true }));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), plasticBlack());
  cap.position.set(cx - 0.05, 0.47, 0.42);
  group.add(cap);
  group.add(box(0.03, 0.16, 0.03, plasticBlack(), cx - 0.05 + 0.14, 0.36, 0.42));

  group.add(box(0.3, 0.22, 0.26, cardboard(), cx - 0.02, 0.11, 0.78, { cast: true }));
  group.add(box(0.3, 0.03, 0.26, cardboardDark(), cx - 0.02, 0.235, 0.78));
}

/** Большой синий постер с ретро-автомобилем и узкая чёрная полка с открытками и мини-машинками. */
function buildLeftMidDecor(group: THREE.Group): void {
  const wallX = -GARAGE_ROOM.width / 2;

  group.add(framedPoster(0.8, 0.8, retroCarPosterTex(), wallX, 2.3, 0.55, Math.PI / 2));

  const shelfY = 1.7;
  const shelfZ = 0.45;
  group.add(box(0.18, 0.03, 0.55, plasticBlack(), wallX + 0.09, shelfY, shelfZ, { cast: true }));
  group.add(box(0.03, 0.12, 0.55, plasticBlack(), wallX + 0.015, shelfY - 0.06, shelfZ));

  const cardGeo = new THREE.PlaneGeometry(0.1, 0.07);
  const cardRand = makeRandom(51);
  group.add(
    makeInstanced(cardGeo, plasticWhite(), 9, (dummy, index) => {
      dummy.position.set(wallX + 0.05, shelfY + 0.055, shelfZ - 0.2 + (index % 3) * 0.16 + cardRand() * 0.06);
      dummy.rotation.set(-0.15, Math.PI / 2 + (cardRand() - 0.5) * 0.4, (cardRand() - 0.5) * 0.3);
    })
  );
  group.add(
    makeInstanced(cardGeo, plasticBlue(), 4, (dummy, index) => {
      dummy.position.set(wallX + 0.055, shelfY + 0.05, shelfZ + 0.12 + (index % 2) * 0.1 + cardRand() * 0.05);
      dummy.rotation.set(-0.2, Math.PI / 2 + (cardRand() - 0.5) * 0.5, 0);
    })
  );

  const carGeo = new THREE.BoxGeometry(0.07, 0.03, 0.04);
  group.add(
    makeInstanced(carGeo, plasticRed(), 5, (dummy, index) => {
      const s = 0.8 + cardRand() * 0.5;
      dummy.scale.set(s, s, s);
      dummy.position.set(wallX + 0.06, shelfY + 0.035, shelfZ - 0.22 + (index % 3) * 0.09 + cardRand() * 0.12);
      dummy.rotation.set(0, cardRand() * Math.PI * 2, 0);
    })
  );
}

/** Чёрный электрочайник и капсульная кофеварка на низкой тумбе ниже розеток. */
function buildKettleAndCoffee(group: THREE.Group): void {
  const wallX = -GARAGE_ROOM.width / 2;
  const counterZ = 0.4;
  const topY = 0.82;

  group.add(box(0.32, topY, 0.6, plasticBlack(), wallX + 0.16, topY / 2, counterZ, { cast: true, recv: true }));
  group.add(box(0.02, 0.08, 0.08, plasticWhite(), wallX + 0.01, topY + 0.35, counterZ - 0.12));
  group.add(box(0.02, 0.08, 0.08, plasticWhite(), wallX + 0.01, topY + 0.35, counterZ + 0.12));

  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.24, 12), plasticBlack());
  kettle.position.set(wallX + 0.22, topY + 0.12, counterZ - 0.14);
  kettle.castShadow = true;
  group.add(kettle);
  group.add(box(0.05, 0.03, 0.09, plasticBlack(), wallX + 0.22 + 0.09, topY + 0.22, counterZ - 0.14));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 10, Math.PI), plasticBlack());
  handle.position.set(wallX + 0.22 - 0.09, topY + 0.13, counterZ - 0.14);
  handle.rotation.y = Math.PI / 2;
  handle.rotation.z = Math.PI / 2;
  group.add(handle);

  group.add(box(0.18, 0.26, 0.16, plasticBlack(), wallX + 0.2, topY + 0.13, counterZ + 0.14, { cast: true }));
  const capsule = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 8), chrome());
  capsule.position.set(wallX + 0.2, topY + 0.28, counterZ + 0.11);
  group.add(capsule);
  group.add(box(0.14, 0.02, 0.1, chrome(), wallX + 0.2, topY + 0.01, counterZ + 0.1));
}

/** Оранжево-красный постер и вертикальная LED-панель рядом с ним. */
function buildOrangePosterAndLed(group: THREE.Group): void {
  const wallX = -GARAGE_ROOM.width / 2;
  group.add(framedPoster(0.4, 0.55, orangePosterTex(), wallX, 2.3, 1.05, Math.PI / 2));
  group.add(box(0.05, 0.75, 0.09, steelLeg(), wallX + 0.025, 1.9, 1.42));
  group.add(box(0.02, 0.68, 0.06, ledMat(), wallX + 0.065, 1.9, 1.42));
}

/** Чёрная рейка с крючками: рюкзак, мешок/полотенце, кепки, перчатки. */
function buildRailAndHangings(group: THREE.Group): void {
  const wallX = -GARAGE_ROOM.width / 2 + 0.02;
  const railY = 1.95;
  const railZ0 = 1.5;
  const railZ1 = 2.3;

  group.add(box(0.04, 0.04, railZ1 - railZ0, plasticBlack(), wallX, railY, (railZ0 + railZ1) / 2));

  const hookGeo = new THREE.TorusGeometry(0.028, 0.008, 6, 10);
  group.add(
    makeInstanced(hookGeo, chrome(), 5, (dummy, index) => {
      dummy.position.set(wallX + 0.03, railY - 0.03, railZ0 + 0.08 + index * 0.17);
      dummy.rotation.set(0, Math.PI / 2, 0);
    })
  );

  group.add(box(0.22, 0.3, 0.12, fabricBeige(), wallX + 0.12, railY - 0.28, railZ0 + 0.08, { cast: true }));
  group.add(box(0.2, 0.12, 0.05, fabricBeige(), wallX + 0.14, railY - 0.16, railZ0 + 0.08));
  group.add(box(0.02, 0.24, 0.02, fabricBlack(), wallX + 0.03, railY - 0.26, railZ0 + 0.03));
  group.add(box(0.02, 0.24, 0.02, fabricBlack(), wallX + 0.03, railY - 0.26, railZ0 + 0.13));

  group.add(box(0.18, 0.38, 0.06, fabricLight(), wallX + 0.07, railY - 0.3, railZ0 + 0.3, { cast: true }));

  const capGeo = new THREE.SphereGeometry(0.055, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const brimGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.012, 10);
  const caps: Array<[number, THREE.Material]> = [
    [railZ0 + 0.45, fabricBlue()],
    [railZ0 + 0.6, fabricBlack()],
  ];
  for (const [z, mat] of caps) {
    const dome = new THREE.Mesh(capGeo, mat);
    dome.position.set(wallX + 0.07, railY - 0.16, z);
    group.add(dome);
    const brim = new THREE.Mesh(brimGeo, mat);
    brim.position.set(wallX + 0.11, railY - 0.165, z + 0.05);
    brim.rotation.z = Math.PI / 2;
    group.add(brim);
  }

  group.add(box(0.05, 0.1, 0.02, fabricBlue(), wallX + 0.03, railY - 0.24, railZ1 - 0.22));
  group.add(box(0.05, 0.1, 0.02, fabricBlue(), wallX + 0.03, railY - 0.24, railZ1 - 0.15));
  group.add(box(0.05, 0.1, 0.02, fabricBlack(), wallX + 0.03, railY - 0.24, railZ1 - 0.07));
  group.add(box(0.05, 0.1, 0.02, fabricBlack(), wallX + 0.03, railY - 0.24, railZ1));
}

/** Зелёный и синий постеры в рамках, между ними LED-панель и полка с инструментами/фигурками. */
function buildNearWallDecor(group: THREE.Group): void {
  const wallX = -GARAGE_ROOM.width / 2;

  group.add(framedPoster(0.38, 0.52, greenPosterTex(), wallX, 2.5, 1.6, Math.PI / 2));
  group.add(framedPoster(0.38, 0.52, bluePosterTex('poster.blue.near', 77), wallX, 2.5, 2.05, Math.PI / 2));

  group.add(box(0.05, 0.55, 0.09, steelLeg(), wallX + 0.025, 2.45, 1.825));
  group.add(box(0.02, 0.5, 0.06, ledMat(), wallX + 0.04, 2.45, 1.825));

  const shelfY = 1.35;
  const shelfZ = 1.85;
  group.add(box(0.22, 0.03, 0.5, plasticBlack(), wallX + 0.11, shelfY, shelfZ, { cast: true }));
  group.add(box(0.02, 0.1, 0.5, plasticBlack(), wallX + 0.01, shelfY - 0.05, shelfZ));

  const toolGeo = new THREE.BoxGeometry(0.03, 0.14, 0.02);
  group.add(
    makeInstanced(toolGeo, chrome(), 4, (dummy, index) => {
      dummy.position.set(wallX + 0.08, shelfY + 0.09, shelfZ - 0.18 + index * 0.07);
      dummy.rotation.set(0, 0, Math.PI / 2 + (index - 1.5) * 0.15);
    })
  );

  const figGeo = new THREE.CylinderGeometry(0.025, 0.035, 0.12, 8);
  [plasticRed(), plasticGreen(), plasticBlue()].forEach((mat, i) => {
    const fig = new THREE.Mesh(figGeo, mat);
    fig.position.set(wallX + 0.12, shelfY + 0.075, shelfZ + 0.08 + i * 0.09);
    fig.rotation.y = i * 0.8;
    group.add(fig);
  });
}

/** Швабра с фиолетово-чёрной насадкой: прислонена к левой стене у пола. */
function buildMop(group: THREE.Group): void {
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 8), chrome());
  handle.position.set(-GARAGE_ROOM.width / 2 + 0.082, 0.55, 2.2);
  handle.rotation.z = 0.15;
  handle.rotation.x = -0.1;
  handle.castShadow = true;
  group.add(handle);

  group.add(box(0.3, 0.05, 0.14, purple(), -GARAGE_ROOM.width / 2 + 0.32, 0.04, 2.14, { cast: true, recv: true }));
  const stripGeo = new THREE.BoxGeometry(0.28, 0.012, 0.03);
  group.add(
    makeInstanced(stripGeo, fabricBlack(), 4, (dummy, index) => {
      dummy.position.set(-GARAGE_ROOM.width / 2 + 0.32, 0.072, 2.08 + index * 0.045);
      dummy.rotation.set(0, 0.15, 0);
    })
  );
}

export function populateLeftProps(room: THREE.Group): void {
  buildGate(room);
  buildGateWorkbench(room);
  buildLeftMidDecor(room);
  buildKettleAndCoffee(room);
  buildOrangePosterAndLed(room);
  buildRailAndHangings(room);
  buildNearWallDecor(room);
  buildMop(room);
}
