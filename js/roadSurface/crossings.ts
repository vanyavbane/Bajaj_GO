/* =========================================================================
 * ПОЛОТНО: МОСТ РАЗВЯЗКИ И ЗЕМЛЯ ВОКРУГ
 * -------------------------------------------------------------------------
 * Настил, парапеты и опоры моста (под любым углом к нижней дороге), ровная трава вокруг.
 * Пересобираются, только когда сменилась сеть дорог, и по шагам: сеть растёт за сотни
 * метров до моста, а в том же кадре и так кладутся новые дороги. Прежний вид стоит на
 * месте, пока новый не готов.
 * ========================================================================= */
import * as THREE from 'three';
import type { Crossing } from '../engine/road/junction.js';
import { type Steps, finish } from '../engine/steps.js';
import { mergeSteps } from '../mergeStatic.js';
import { G } from '../state.js';
import { type RibbonRow, ribbon } from './chunk.js';
import { tierClone } from '../render/materialTier.js';

/** Дальше этого от байка мост не рисуется. */
const CROSSING_VIEW_M = 1500;
/** Мост ближе этого, которого ещё нет, строится сразу: новый заезд, телепорт. */
const CROSSING_URGENT_M = 500;
/** Время кадра на сборку, мс (хотя бы один шаг). */
const BUILD_MS_PER_FRAME = 1;

export function initCrossings(): (playerS: number) => void {
  // Клон яруса: настил переключается между PBR и Lambert вместе с бетоном.
  const deckMat = tierClone('concrete', (m) => {
    m.side = THREE.DoubleSide;
  });
  /** Что стоит в мире: пересечения и их меши. */
  let shown = { group: new THREE.Group(), crossings: [] as Crossing[] };
  let building: Steps<THREE.Group> | null = null;
  let key = '';

  /** Мост: настил, парапеты и опоры по обочинам нижней дороги. */
  function* drawCrossing(c: Crossing, group: THREE.Group): Steps<void> {
    const over = c.over;
    const under = c.under;
    const deck: RibbonRow[] = [];
    const railGeo = new THREE.BoxGeometry(0.4, 1.1, 1.05);
    const half = c.reach(over) + 10;
    for (let s = c.overS - half; s <= c.overS + half; s += 1) {
      yield;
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
    // Опоры стоят вдоль обочин нижней дороги, примерно через 5 м под настилом.
    const sec = over.section(c.overS);
    const low = under.section(c.underS);
    const from = sec.left + 1;
    const width = sec.right - 1 - from;
    const gaps = Math.max(1, Math.round(width / 5));
    for (const edge of [low.left - 2.5, low.right + 2.5]) {
      for (let i = 0; i <= gaps; i++) {
        const lat = from + (width * i) / gaps;
        const top = over.embed(c.overAt(edge, lat), lat);
        const h = Math.max(0.5, top.y - 0.9);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), G.M.concrete);
        pier.position.set(top.x, h / 2, top.z);
        pier.castShadow = true;
        group.add(pier);
      }
    }
  }

  /** Земля развязки: ровная трава вокруг пересечения. Все дороги здесь на нуле. */
  function drawGround(c: Crossing, group: THREE.Group): void {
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

  function* build(crossings: Crossing[]): Steps<THREE.Group> {
    const group = new THREE.Group();
    group.name = 'roadCrossings';
    for (const c of crossings) {
      yield* drawCrossing(c, group);
      drawGround(c, group);
      yield;
    }
    yield* mergeSteps(group, { disposeSources: true });
    return group;
  }

  function show(group: THREE.Group, crossings: Crossing[]): void {
    G.scene.remove(shown.group);
    shown.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    shown = { group, crossings };
    G.scene.add(group);
  }

  return function updateCrossings(playerS: number): void {
    const here = G.roads.embed(playerS, G.laneOffset);
    const away = (c: Crossing): number => {
      const p = c.over.pose(c.overS);
      return Math.hypot(p.x - here.x, p.z - here.z);
    };
    const near = G.roads.net.crossings().filter((c) => away(c) <= CROSSING_VIEW_M);
    // Земля зависит от всех дорог вокруг: ключ — пересечения, состав сети и концы дорог.
    const next =
      near.map((c) => `${c.over.id}@${Math.round(c.overS)}/${c.under.id}`).join(',') +
      '|' +
      G.roads.net
        .all()
        .map((r) => `${r.id}:${r.to}`)
        .join(',');
    if (next !== key) {
      key = next;
      building = build(near);
    }
    if (!building) return;
    if (near.some((c) => !shown.crossings.includes(c) && away(c) < CROSSING_URGENT_M)) {
      show(finish(building), near);
      building = null;
      return;
    }
    const deadline = performance.now() + BUILD_MS_PER_FRAME;
    do {
      const step = building.next();
      if (!step.done) continue;
      show(step.value, near);
      building = null;
    } while (building && performance.now() < deadline);
  };
}
