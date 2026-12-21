/* =========================================================================
 * ПОЛОТНО: МОСТ РАЗВЯЗКИ И ЗЕМЛЯ ВОКРУГ
 * -------------------------------------------------------------------------
 * Настил, парапеты и опоры моста A над B, ровная трава вокруг пересечения.
 * Пересобираются, только когда сменилась сеть дорог.
 * ========================================================================= */
import * as THREE from 'three';
import type { Crossing } from '../engine/road/junction.js';
import { mergeStatic } from '../mergeStatic.js';
import { G } from '../state.js';
import { type RibbonRow, ribbon } from './chunk.js';
import { tierClone } from '../render/materialTier.js';

/** Дальше этого от байка мост не рисуется. */
const CROSSING_VIEW_M = 1500;

export function initCrossings(): (playerS: number) => void {
  // Клон яруса: настил переключается между PBR и Lambert вместе с бетоном.
  const deckMat = tierClone('concrete', (m) => {
    m.side = THREE.DoubleSide;
  });
  const group = new THREE.Group();
  group.name = 'roadCrossings';
  G.scene.add(group);
  let key = '';

  /** Мост: настил, парапеты и опоры по обочинам нижней дороги. */
  function drawCrossing(c: Crossing): void {
    const over = c.over;
    const under = c.under;
    const half = under.section(c.underS).right + 6;
    const deck: RibbonRow[] = [];
    const railGeo = new THREE.BoxGeometry(0.4, 1.1, 1.05);
    for (let s = c.overS - half - 4; s <= c.overS + half + 4; s += 1) {
      const sec = over.section(s);
      const l = over.embed(s, sec.left - 0.6);
      const r = over.embed(s, sec.right + 0.6);
      deck.push([{ x: l.x, y: l.y - 0.9, z: l.z }, { x: r.x, y: r.y - 0.9, z: r.z }, s]);
      for (const lat of [sec.left - 0.4, sec.right + 0.4]) {
        const p = over.embed(s, lat);
        const rail = new THREE.Mesh(railGeo, G.M.concrete);
        rail.position.set(p.x, p.y + 0.55, p.z);
        rail.rotation.y = -over.pose(s).heading;
        group.add(rail);
      }
    }
    // Настил видно и сверху (с моста), и снизу (с шоссе B под ним).
    ribbon(deck, deckMat, group);
    const sec = over.section(c.overS);
    for (const side of [-1, 1] as const) {
      const foot = under.embed(c.underS, side * (under.section(c.underS).right + 2.5));
      const onOver = over.path.project(foot.x, foot.z, c.overS, 40);
      for (const lat of [sec.left + 2, sec.left / 2, 0, sec.right / 2, sec.right - 2]) {
        const top = over.embed(onOver.s, lat);
        const h = Math.max(0.5, top.y - 0.9);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), G.M.concrete);
        pier.position.set(top.x, h / 2, top.z);
        pier.castShadow = true;
        group.add(pier);
      }
    }
  }

  /** Земля развязки: ровная трава вокруг пересечения. Все дороги здесь на нуле. */
  function drawGround(c: Crossing): void {
    // Размер считает сеть: квадрат не заходит туда, где дороги снова ниже нуля.
    const g = G.roads.net.groundAround(c);
    if (g.half < 20) return;
    const geo = new THREE.PlaneGeometry(g.half * 2, g.half * 2);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, G.M.grass);
    ground.position.set(g.x, g.y, g.z);
    ground.rotation.y = -g.heading;
    ground.receiveShadow = true;
    group.add(ground);
  }

  return function updateCrossings(playerS: number): void {
    const here = G.roads.embed(playerS, G.laneOffset);
    const near = G.roads.net.crossings().filter((c) => {
      const p = c.over.pose(c.overS);
      return Math.hypot(p.x - here.x, p.z - here.z) <= CROSSING_VIEW_M;
    });
    // Земля зависит от всех дорог вокруг: ключ — пересечения и состав сети.
    const next =
      near.map((c) => `${c.over.id}@${Math.round(c.overS)}/${c.under.id}`).join(',') +
      '|' +
      G.roads.net
        .all()
        .map((r) => r.id)
        .join(',');
    if (next === key) return;
    key = next;
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry) o.geometry.dispose();
      });
    }
    for (const c of near) {
      drawCrossing(c);
      drawGround(c);
    }
    mergeStatic(group, { disposeSources: true });
  };
}
