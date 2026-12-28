import * as THREE from 'three';
import { makeRandom } from '../engine/random.js';
import { bluePosterTex } from './posters.js';
import {
  box,
  cachedMaterial,
  cardboard,
  cardboardDark,
  chrome,
  framedPoster,
  GARAGE_ROOM,
  makeInstanced,
  plasticBlack,
  plasticBlue,
  plasticGreen,
  plasticRed,
  plasticWhite,
  steelGray,
  steelLeg,
  topSteel,
} from './shared.js';

/** Правая и дальняя стены гаража: высокий верстак, стеллажи, автохимия, постеры и спортивный инвентарь. */

/** Металлический верстак вдоль правой стены (x = +6): столешница на высоте 2.05 м. */
function buildRightWorkbench(group: THREE.Group): void {
  const len = 2.8;
  const depth = 0.55;
  const topY = 2.05;
  const cx = GARAGE_ROOM.width / 2 - depth / 2;
  const cz = -0.6;

  group.add(box(depth, 0.05, len, topSteel(), cx, topY, cz, { cast: true, recv: true }));

  const legGeo = new THREE.BoxGeometry(0.06, topY - 0.05, 0.06);
  const legMat = steelLeg();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(cx + sx * (depth / 2 - 0.04), (topY - 0.05) / 2, cz + sz * (len / 2 - 0.05));
      leg.castShadow = true;
      group.add(leg);
    }
  }

  group.add(box(depth - 0.06, 0.04, len - 0.16, steelGray(), cx, 0.35, cz, { recv: true }));
  for (const sz of [-1, 1]) {
    group.add(box(0.04, 0.04, len - 0.16, steelGray(), cx + sz * (depth / 2 - 0.06), topY - 0.12, cz));
  }

  const rand = makeRandom(101);
  const jarGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10);
  const canGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.13, 10);
  const bottleGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.19, 8);
  for (const mat of [plasticRed(), plasticGreen(), plasticWhite()]) {
    group.add(
      makeInstanced(jarGeo, mat, 2, (dummy, i) => {
        dummy.position.set(cx - 0.12 + rand() * 0.1, topY + 0.075, cz - len / 2 + 0.2 + i * 0.12 + rand() * 0.05);
        dummy.rotation.y = rand() * Math.PI;
      })
    );
  }
  const cans = makeInstanced(canGeo, plasticBlack(), 3, (dummy, i) => {
    dummy.position.set(cx + 0.08, topY + 0.09, cz - len / 2 + 0.15 + i * 0.1 + rand() * 0.04);
    dummy.rotation.y = rand() * Math.PI;
  });
  const bottles = makeInstanced(bottleGeo, plasticBlue(), 3, (dummy, i) => {
    dummy.position.set(cx - 0.05 + rand() * 0.14, topY + 0.12, cz - len / 2 + 0.45 + i * 0.11);
    dummy.rotation.y = rand() * Math.PI;
  });
  group.add(cans, bottles);

  group.add(box(0.28, 0.14, 0.18, plasticRed(), cx, topY + 0.12, cz + 0.9, { cast: true }));
  group.add(box(0.28, 0.03, 0.18, plasticBlack(), cx, topY + 0.2, cz + 0.9));

  group.add(
    framedPoster(0.75, 1.05, bluePosterTex('poster.blue.right', 21), GARAGE_ROOM.width / 2, 2.4, 1.35, -Math.PI / 2)
  );
}

/** Металлический стеллаж вдоль дальней стены (z = -6). */
function buildShelfUnit(group: THREE.Group, cx: number, width: number): void {
  const shelf = new THREE.Group();
  shelf.position.set(cx, 0, -GARAGE_ROOM.depth / 2 + 0.225);
  const depth = 0.45;
  const height = 1.9;

  const uprightGeo = new THREE.BoxGeometry(0.05, height, 0.05);
  const uprightMat = steelLeg();
  for (const sx of [-1, 1]) {
    const upright = new THREE.Mesh(uprightGeo, uprightMat);
    upright.position.set(sx * (width / 2 - 0.025), height / 2, 0);
    upright.castShadow = true;
    shelf.add(upright);
  }

  const boardGeo = new THREE.BoxGeometry(width, 0.035, depth);
  const boardMat = steelGray();
  for (const y of [0.18, 0.68, 1.18, 1.68]) {
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, y, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    shelf.add(board);
  }

  shelf.add(box(width, 0.03, 0.03, steelGray(), 0, height * 0.98, -depth / 2 + 0.02));
  shelf.add(box(width, 0.03, 0.03, steelGray(), 0, height * 0.5, -depth / 2 + 0.02));
  group.add(shelf);
}

/** Инвентарь на стеллажах: коробки, банки, бутылки автохимии, ключи. */
function populateShelves(group: THREE.Group): void {
  const rand = makeRandom(202);
  const shelfCenters = [-1.65, 1.65];
  const tierYs = [0.2, 0.7, 1.2, 1.7];

  const boxSpecs: Array<[number, number, number]> = [
    [0.42, 0.3, 0.34],
    [0.3, 0.24, 0.28],
    [0.26, 0.2, 0.3],
    [0.36, 0.26, 0.3],
  ];
  let bi = 0;
  for (const tier of [0, 2]) {
    for (const cx of shelfCenters) {
      const spec = boxSpecs[bi % boxSpecs.length];
      bi += 1;
      group.add(
        box(
          spec[0],
          spec[1],
          spec[2],
          bi % 2 === 0 ? cardboard() : cardboardDark(),
          cx - 0.55 + rand() * 0.3,
          tierYs[tier] + spec[1] / 2 + 0.02,
          -GARAGE_ROOM.depth / 2 + 0.225,
          { cast: true }
        )
      );
    }
  }

  const canGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.12, 10);
  for (const mat of [steelGray(), plasticRed(), plasticWhite()]) {
    group.add(
      makeInstanced(canGeo, mat, 7, (dummy, index) => {
        const cx = shelfCenters[index % 2] + (rand() - 0.5) * 1.2;
        const tier = Math.floor(rand() * 4);
        dummy.position.set(cx, tierYs[tier] + 0.08, -GARAGE_ROOM.depth / 2 + 0.1 + rand() * 0.25);
        dummy.rotation.y = rand() * Math.PI;
      })
    );
  }

  const bottleGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.2, 8);
  for (const mat of [plasticBlue(), plasticGreen(), plasticRed(), plasticWhite()]) {
    group.add(
      makeInstanced(bottleGeo, mat, 4, (dummy) => {
        const cx = shelfCenters[1] + (rand() - 0.5) * 1.3;
        const tier = Math.floor(rand() * 4);
        dummy.position.set(cx, tierYs[tier] + 0.12, -GARAGE_ROOM.depth / 2 + 0.08 + rand() * 0.26);
        dummy.rotation.y = rand() * Math.PI * 2;
      })
    );
  }

  const toolGeo = new THREE.BoxGeometry(0.025, 0.16, 0.012);
  group.add(
    makeInstanced(toolGeo, chrome(), 6, (dummy) => {
      const cx = shelfCenters[Math.floor(rand() * 2)] + (rand() - 0.5) * 1.4;
      const tier = Math.floor(rand() * 4);
      dummy.position.set(cx, tierYs[tier] + 0.09, -GARAGE_ROOM.depth / 2 + 0.42);
      dummy.rotation.set(rand() * 0.4 - 0.2, rand() * Math.PI, Math.PI / 2 + (rand() - 0.5) * 0.5);
    })
  );
}

/** Два синих постера в рамках над стеллажами на дальней стене. */
function buildBackWallPosters(group: THREE.Group): void {
  group.add(framedPoster(0.62, 0.88, bluePosterTex('poster.blue.back1', 31), -1.65, 2.5, -GARAGE_ROOM.depth / 2, 0));
  group.add(framedPoster(0.62, 0.88, bluePosterTex('poster.blue.back2', 37), 1.65, 2.5, -GARAGE_ROOM.depth / 2, 0));
}

/** Лыжи, сноуборд и палки на кронштейнах под потолком вдоль дальней стены. */
function buildCeilingGear(group: THREE.Group): void {
  const bracketMat = steelLeg();
  const bracketY = 2.62;
  const zWall = -GARAGE_ROOM.depth / 2 + 0.025;

  for (const bx of [-2.85, 0.0, 2.9]) {
    group.add(box(0.05, 0.3, 0.05, bracketMat, bx, bracketY, zWall));
    group.add(box(0.05, 0.04, 0.22, bracketMat, bx, bracketY - 0.13, zWall + 0.09));
  }

  const skiGeo = new THREE.BoxGeometry(0.09, 1.4, 0.02);
  const skiMat = cachedMaterial(
    'props.ski',
    () => new THREE.MeshStandardMaterial({ color: 0x2c6ea8, metalness: 0.2, roughness: 0.6 })
  );
  for (const dx of [-0.05, 0.05]) {
    const ski = new THREE.Mesh(skiGeo, skiMat);
    ski.position.set(-2.85 + dx, bracketY - 0.16 - 0.7, zWall + 0.14);
    ski.rotation.x = -0.1;
    ski.castShadow = true;
    group.add(ski);
  }

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 1.5, 0.035),
    cachedMaterial(
      'props.board',
      () => new THREE.MeshStandardMaterial({ color: 0x1f2a36, metalness: 0.1, roughness: 0.7 })
    )
  );
  board.position.set(0.0, bracketY - 0.18 - 0.75, zWall + 0.16);
  board.rotation.x = -0.08;
  board.castShadow = true;
  group.add(board);

  const poleGeo = new THREE.CylinderGeometry(0.014, 0.014, 1.1, 6);
  for (const dx of [-0.04, 0.04]) {
    const pole = new THREE.Mesh(poleGeo, chrome());
    pole.position.set(2.9 + dx, bracketY - 0.14 - 0.55, zWall + 0.12);
    pole.rotation.x = -0.08;
    group.add(pole);
  }
}

export function populateBackAndRightProps(room: THREE.Group): void {
  buildRightWorkbench(room);
  buildShelfUnit(room, -1.65, 2.0);
  buildShelfUnit(room, 1.65, 2.0);
  populateShelves(room);
  buildBackWallPosters(room);
  buildCeilingGear(room);
}
