/* =========================================================================
 * ДЕКОР: ЖИВОЕ — ТО, ЧТО ДВИЖЕТСЯ ИЛИ МЕНЯЕТСЯ
 * -------------------------------------------------------------------------
 * Неподвижный декор лежит в кусках дорог. То, что крутится или меняет вид,
 * живёт здесь небольшими пулами и встаёт на точки (sites), которые кусок
 * записал при сборке: мельницы. Точки — от дороги, поэтому живое стоит на
 * своих местах, куда бы ни ехал байк. Пул ставится на ближайшие точки.
 * ========================================================================= */
import type * as THREE from 'three';
import { getRenderFocus } from '../render/focus.js';
import { G } from '../state.js';
import { windmillHubTemplate } from './scenery.js';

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

const hubs: WindmillHub[] = [];
let key = '';

/** Пул ступиц мельниц в сцене, скрытых до первой точки. */
export function initLiveDecor(): void {
  const template = windmillHubTemplate();
  for (let i = 0; i < WINDMILLS; i++) {
    const hub = template.clone(true);
    hub.visible = false;
    G.scene.add(hub);
    hubs.push({ mesh: hub, site: null });
  }
}

function placeWindmills(): void {
  const focus = getRenderFocus();
  const sites = G.roadChunks
    .sitesNear(focus.x, focus.z, WINDMILL_VIEW_M)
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

/** Мельницы встают на ближайшие точки и крутятся. */
export function updateLiveDecor(dt = 0): void {
  placeWindmills();
  for (const hub of hubs) if (hub.site) hub.mesh.rotateZ(hub.site.speed * dt);
}
