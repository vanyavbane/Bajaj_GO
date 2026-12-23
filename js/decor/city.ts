/* =========================================================================
 * ДЕКОР: ГОРОД И МКАД — ДОМА, ФОНАРИ, ДЕРЕВЬЯ
 * -------------------------------------------------------------------------
 * Ставятся кусками дороги (roadSurface/chunk.js) по сетке SLOT_M метров s самой
 * дороги: на каждом шаге по фонарю и дому с каждой стороны, на чётных — дерево
 * у левого дома. Модели те же, что у прежних слотов обочины, и номер модели —
 * тот же номер шага по кругу из 24, поэтому прямая дорога выглядит как раньше.
 * Вес инфраструктуры — город или МКАД в точке; на МКАД мачты выше и с двумя
 * головами, дома вытянуты вверх. Свет фонарей берёт их головы из куска.
 * ========================================================================= */
import * as THREE from 'three';
import { decorBuilders } from '../roadSurface/chunk.js';

const SLOT_M = 20;
const VARIANTS = 24;
const HOUSE_WANT_M = 12;
const LAMP_GAP_M = 0.8;
/** Вес, ниже которого инфраструктуры нет. */
const INFRA_MIN = 0.02;

interface BuildingVariant {
  group: THREE.Group;
  reach: number;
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
    const trk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.4, 0.55), trunk);
    trk.position.y = 1.2;
    const cr1 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.6, 2.8), crown1);
    cr1.position.y = 3.2;
    cr1.castShadow = true;
    const cr2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 2.0), crown2);
    cr2.position.y = 4.8;
    tree.add(trk, cr1, cr2);
    tree.position.set(0, 0, 7);
  }

  const head = new THREE.Vector3();

  decorBuilders.push(function* ({ rp, from, to, group, lamps: lampPoints }) {
    for (let k = Math.ceil(from / SLOT_M); k * SLOT_M < to; k++) {
      yield;
      const s = k * SLOT_M;
      const city = rp.city(s);
      const mw = rp.mkad(s);
      const infra = Math.max(city, mw);
      if (infra <= INFRA_MIN) continue;
      const variant = ((k % VARIANTS) + VARIANTS) % VARIANTS;
      for (const side of [-1, 1] as const) {
        if (rp.decorLamp(s, side)) {
          const lamp = lamps[side][mw > 0.35 ? 1 : 0].clone(true);
          const scale = infra * (1 + 0.18 * mw);
          lamp.scale.setScalar(scale);
          rp.place(lamp, s, rp.edge(s, side) + side * LAMP_GAP_M, 0);
          group.add(lamp);
          if (infra > 0.35) {
            lamp.updateMatrixWorld(true);
            lampPoints.push(lamp.localToWorld(head.set(-side * 1.45, 6.05, 0)).clone());
          }
        }
        const house = houses[side][variant];
        if (!house) continue;
        const lat = rp.decorLat(s, side, HOUSE_WANT_M, house.reach || 6);
        if (lat == null) continue;
        const prop = new THREE.Group();
        prop.add(house.group.clone(true));
        if (side < 0 && variant % 2 === 0) prop.add(tree.clone(true));
        // Небоскрёбы МКАД: те же дома, вытянутые по высоте.
        prop.scale.set(infra, infra * (1 + 0.75 * mw), infra);
        rp.place(prop, s, lat, rp.ground(s, lat));
        group.add(prop);
      }
    }
  });
}
