/* =========================================================================
 * ДЕКОР: ЖИВОЕ — ТО, ЧТО ДВИЖЕТСЯ ИЛИ МЕНЯЕТСЯ
 * -------------------------------------------------------------------------
 * Неподвижный декор лежит в кусках дорог. То, что крутится или меняет вид,
 * живёт здесь небольшими пулами и встаёт на точки (sites), которые кусок
 * записал при сборке: мельницы. Точки — от дороги, поэтому живое стоит на
 * своих местах, куда бы ни ехал байк. Пул ставится на ближайшие точки.
 * ========================================================================= */
import type * as THREE from 'three';
import { G } from '../state.js';

/** Сколько мельниц крутится одновременно: ближайшие к байку. */
const WINDMILLS = 12;
const WINDMILL_VIEW_M = 450;

interface WindmillSite {
  kind: string;
  x: number;
  y: number;
  z: number;
  d: number;
  quaternion: THREE.Quaternion;
  scale: number;
  speed: number;
}

interface WindmillHub {
  mesh: THREE.Object3D;
  site: WindmillSite | null;
}

export function initLiveDecor(): void {
  const hubs: WindmillHub[] = [];
  const template: THREE.Object3D | null = G.windmillHubTemplate ? G.windmillHubTemplate() : null;
  if (template) {
    for (let i = 0; i < WINDMILLS; i++) {
      const hub = template.clone(true);
      hub.visible = false;
      G.scene.add(hub);
      hubs.push({ mesh: hub, site: null });
    }
  }

  let key = '';
  function placeWindmills(): void {
    if (!hubs.length || !G.roadChunks) return;
    const bike = G.bikeRoot.position;
    const sites = G.roadChunks.sitesNear(bike.x, bike.z, WINDMILL_VIEW_M)
      .filter((site): site is Extract<typeof site, { kind: 'windmill' }> => site.kind === 'windmill')
      .sort((a, b) => a.d - b.d)
      .slice(0, WINDMILLS);
    const next = sites.map((site) => `${site.x.toFixed(1)},${site.z.toFixed(1)}`).join('|');
    if (next === key) return;
    key = next;
    hubs.forEach((hub, i) => {
      const site = sites[i];
      hub.site = site || null;
      hub.mesh.visible = !!site;
      if (!site) return;
      hub.mesh.position.set(site.x, site.y, site.z);
      hub.mesh.quaternion.copy(site.quaternion);
      hub.mesh.scale.setScalar(site.scale);
    });
  }

  G.updateLiveDecor = (dt = 0) => {
    placeWindmills();
    for (const hub of hubs) if (hub.site) hub.mesh.rotateZ(hub.site.speed * dt);
  };
}
