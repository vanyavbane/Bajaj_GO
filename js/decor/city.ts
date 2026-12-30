/* =========================================================================
 * ДЕКОР: ГОРОД И МКАД — ДОМА, ФОНАРИ, ДЕРЕВЬЯ
 * -------------------------------------------------------------------------
 * Ставятся кусками дороги (builders.ts) по сетке ROADSIDE_STEP_M метров s самой
 * дороги: на каждом шаге по фонарю и дому с каждой стороны, на чётных — дерево
 * у левого дома. Модели те же, что у прежних слотов обочины, и номер модели —
 * тот же номер шага по кругу из 24, поэтому прямая дорога выглядит как раньше.
 * На стыке биомов дома и фонари редеют, а не сжимаются: карликов не бывает.
 * Вес инфраструктуры — город или МКАД в точке; на МКАД мачты выше и с двумя
 * головами, дома вытянуты вверх. Свет фонарей берёт их головы из куска.
 * ========================================================================= */
import * as THREE from 'three';
import { HOUSES_PRESENT } from '../engine/world/decor.js';
import { ROADSIDE_STEP_M } from '../engine/world/overpass.js';
import { decorBuilders } from './builders.js';

const VARIANTS = 24;
const HOUSE_WANT_M = 12;
const LAMP_GAP_M = 0.8;
/** Небольшое заглубление фундамента убирает щель на стыке с поверхностью откоса. */
const HOUSE_GROUND_EMBED_M = 0.18;
/** Дерево — посередине промежутка между домами. */
const TREE_GAP_M = ROADSIDE_STEP_M / 2;

interface BuildingVariant {
  group: THREE.Group;
  reach: number;
  along: number;
}

interface CityModels {
  createBuildingGroup: (seed: number) => BuildingVariant;
  addLampPart: (g: THREE.Group, side: number) => void;
}

export function initCityDecor(models: CityModels, treeMats: THREE.Material[]): void {
  const houses: Record<-1 | 1, BuildingVariant[]> = { '-1': [], '1': [] };
  for (let i = 0; i < VARIANTS; i++) {
    houses[-1].push(models.createBuildingGroup(i * 3 + 1));
    houses[1].push(models.createBuildingGroup(i * 3 + 2));
  }

  /** Фонарь стороны: обычный (без второй головы) и мачта МКАД (с двумя). */
  function lampTemplate(side: -1 | 1, mkad: boolean): THREE.Group {
    const g = new THREE.Group();
    models.addLampPart(g, side);
    const extraHeads: THREE.Object3D[] = Array.isArray(g.userData.extraHeads) ? g.userData.extraHeads : [];
    for (const extra of extraHeads) {
      if (mkad) extra.visible = true;
      else g.remove(extra);
    }
    return g;
  }
  const lamps: Record<-1 | 1, [THREE.Group, THREE.Group]> = {
    '-1': [lampTemplate(-1, false), lampTemplate(-1, true)],
    '1': [lampTemplate(1, false), lampTemplate(1, true)],
  };

  const tree = new THREE.Group();
  {
    const [trunk, crown1, crown2] = treeMats;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.0, 7), trunk);
    stem.position.y = 1.5;
    stem.castShadow = true;
    tree.add(stem);

    // Несколько перекрывающихся гранёных крон вместо двух кубов.
    const crowns = [
      { x: 0, y: 3.45, z: 0, r: 1.55, mat: crown1 },
      { x: -0.82, y: 3.85, z: 0.18, r: 1.08, mat: crown2 },
      { x: 0.78, y: 4.05, z: -0.12, r: 1.12, mat: crown1 },
      { x: 0.05, y: 4.95, z: 0.08, r: 0.98, mat: crown2 },
    ];
    for (const crown of crowns) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(crown.r, 0), crown.mat);
      mesh.position.set(crown.x, crown.y, crown.z);
      mesh.scale.set(1, 1.12, 1);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      tree.add(mesh);
    }

    // Короткие ветви читаются под нижним ярусом кроны.
    for (const side of [-1, 1]) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 1.35, 6), trunk);
      branch.position.set(side * 0.48, 2.65, 0);
      branch.rotation.z = side * -0.72;
      branch.castShadow = true;
      tree.add(branch);
    }
    tree.position.set(0, 0, -TREE_GAP_M);
  }

  const head = new THREE.Vector3();

  decorBuilders.push(function* ({ rp, from, to, group, lamps: lampPoints }) {
    for (let k = Math.ceil(from / ROADSIDE_STEP_M); k * ROADSIDE_STEP_M < to; k++) {
      yield;
      const s = k * ROADSIDE_STEP_M;
      const city = rp.city(s);
      const mw = rp.mkad(s);
      const infra = Math.max(city, mw);
      if (infra <= HOUSES_PRESENT) continue;
      const variant = ((k % VARIANTS) + VARIANTS) % VARIANTS;
      for (const side of [-1, 1] as const) {
        const present = (salt: number) => rp.rand(s, side * salt) < infra;
        if (present(11) && rp.decorLamp(s, side)) {
          const lamp = lamps[side][mw > 0.35 ? 1 : 0].clone(true);
          const scale = 1 + 0.18 * mw;
          lamp.scale.setScalar(scale);
          rp.place(lamp, s, rp.edge(s, side) + side * LAMP_GAP_M, 0);
          group.add(lamp);
          lamp.updateMatrixWorld(true);
          lampPoints.push(lamp.localToWorld(head.set(-side * 1.45, 6.05, 0)).clone());
        }
        const house = houses[side][variant];
        if (!house || !present(13)) continue;
        const lat = rp.decorLat(s, side, HOUSE_WANT_M, house.reach || 6);
        const spot = { s, lat: lat ?? 0, along: house.along, across: house.reach };
        if (lat == null || !rp.vacant(spot)) continue;
        rp.occupy(spot);
        const prop = new THREE.Group();
        prop.add(house.group.clone(true));
        if (side < 0 && variant % 2 === 0) prop.add(tree.clone(true));
        // Небоскрёбы МКАД: те же дома, вытянутые по высоте.
        prop.scale.y = 1 + 0.75 * mw;
        rp.place(prop, s, lat, rp.ground(s, lat) - HOUSE_GROUND_EMBED_M);
        group.add(prop);
      }
    }
  });
}
