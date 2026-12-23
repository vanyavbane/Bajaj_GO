/* =========================================================================
 * ДЕКОР: ТОЧКИ ЩИТОВ И ПОРТАЛОВ
 * -------------------------------------------------------------------------
 * Щиты и порталы — живой декор: у них меняется картинка (реклама AdManager,
 * указатель биома). Сами модели — 12 щитов и 5 порталов обочины
 * (js/roadside/), а где им стоять, решает дорога: кусок кладёт точки по той
 * же сетке 20 м и тому же номеру из 24, что у прежних слотов. Щит или
 * портал с номером i встаёт на ближайшую впереди точку с номером i.
 *
 *   щит    — нечётный номер; в городе и на МКАД номер 5 и 15 (раз в 200 м),
 *            в остальных биомах — номер 7 (раз в 480 м); сторона — по номеру.
 *   портал — в городе и на МКАД номера 0, 6, 12, 18 (раз в 120 м),
 *            в остальных — номер 7; не в развязке.
 * ========================================================================= */
import * as THREE from 'three';
import { decorBuilders } from './builders.js';
import { G } from '../state.js';

const SLOT_M = 20;
const SLOTS = 24;

export function initSignSites(): void {
  const dummy = new THREE.Object3D();

  decorBuilders.push(({ rp, from, to, sites }) => {
    for (let k = Math.ceil(from / SLOT_M); k * SLOT_M < to; k++) {
      const s = k * SLOT_M;
      const idx = ((k % SLOTS) + SLOTS) % SLOTS;
      const metro = Math.max(rp.city(s), rp.mkad(s)) > 0.5;
      const biome = rp.dominant(s);
      const rot = Math.floor(rp.rand(s, idx) * 1000);
      if (idx % 2 === 1 && (metro ? idx % 10 === 5 : idx === 7)) {
        const side = idx % 4 === 1 ? 1 : -1;
        // Посередине промежутка между домами: ближе щит входит в угол дома.
        const at = s + SLOT_M / 2;
        const lat = rp.decorLat(at, side, 4.8, 4.7);
        if (lat != null) {
          rp.place(dummy, at, lat, rp.ground(at, lat), side * -0.18);
          sites.push({
            kind: 'billboard',
            idx,
            x: dummy.position.x,
            y: dummy.position.y,
            z: dummy.position.z,
            quaternion: dummy.quaternion.clone(),
            biome,
            metro,
            rot,
            side,
          });
        }
      }
      const portalSlot = idx % 6 === 0 || idx === 7;
      if (portalSlot && (metro ? idx % 6 === 0 : idx === 7) && !G.roads.net.inJunction(rp.road, s, 30)) {
        const sec = rp.road.section(s);
        rp.place(dummy, s, (sec.left + sec.right) * 0.5, 0);
        sites.push({
          kind: 'portal',
          idx,
          x: dummy.position.x,
          y: dummy.position.y,
          z: dummy.position.z,
          quaternion: dummy.quaternion.clone(),
          biome,
          metro,
          rot,
          scaleX: Math.max(1, (sec.right - sec.left) / G.roads.nominalWidth),
        });
      }
    }
  });
}
