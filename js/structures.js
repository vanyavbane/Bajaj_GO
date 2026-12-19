import * as THREE from 'three';
import { cityWeightOf, mixWeight } from './engine/road/dressing.js';
import { biomeIndexOf } from './engine/world/biomes.js';

const MKAD = biomeIndexOf('mkad');
import { mergeStatic } from './mergeStatic.js';
import { G } from './state.js';
import { runStream } from './engine/random.js';

/** Случайность подсистемы «structures»: свой поток от зерна заезда. */
const structuresRandom = runStream('structures');

export function initStructures() {
  /* =========================================================================
   * 7. МОСТЫ, ЭСТАКАДЫ, ТОННЕЛИ И ТРАМПЛИНЫ (VOXEL-РАМПЫ ДЛЯ ПРЫЖКОВ)
   * ========================================================================= */
  G.megaStructures = [];

  function createOverpassStructure() {
    const g = new THREE.Group();
    for (const px of [-14.2, -10.3, 10.3, 14.2]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.8, 2.6), G.M.concrete);
      pier.position.set(px, 4.4, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      g.add(pier);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(44, 1.35, 10.5), G.M.concrete);
    deck.position.set(0, 9.2, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    const steelBeam = new THREE.Mesh(new THREE.BoxGeometry(44, 0.65, 11.1), G.M.bridgeSteel);
    steelBeam.position.set(0, 8.35, 0);
    g.add(steelBeam);

    for (const side of [-1, 1]) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.45, 28), G.M.concrete);
      ramp.position.set(side * 16.5, 4.4, side * 8);
      ramp.rotation.x = side * 0.28;
      ramp.rotation.y = side * 0.35;
      g.add(ramp);
    }

    const decoCars = [];
    for (let c = 0; c < 2; c++) {
      const dc = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 1.2, 1.9),
        new THREE.MeshStandardMaterial({ color: c === 0 ? 0xffb300 : 0x29b6f6, roughness: 0.35, metalness: 0.4 })
      );
      body.position.y = 0.7;
      dc.add(body);
      dc.position.set((c === 0 ? -12 : 12), 9.9, (c === 0 ? -2.2 : 2.2));
      g.add(dc);
      decoCars.push({ mesh: dc, dir: c === 0 ? 1 : -1 });
    }
    g.userData = { type: 'bridge', decoCars };
    // Опоры, настил, балка и съезды неподвижны: по мешу на материал (было 8).
    // Машинки на настиле ездят — остаются отдельными.
    mergeStatic(g, { keep: decoCars.map((c) => c.mesh) });
    return g;
  }

  function createShortTunnelStructure() {
    const g = new THREE.Group();
    const len = 36;
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8.6, len), G.M.concrete);
    wallL.position.set(-13.4, 4.3, 0);
    wallL.castShadow = true;
    const wallR = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8.6, len), G.M.concrete);
    wallR.position.set(13.4, 4.3, 0);
    wallR.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(28.4, 1.5, len), G.M.concrete);
    roof.position.set(0, 8.9, 0);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(wallL, wallR, roof);

    const tunnelBulbMat = new THREE.MeshStandardMaterial({ color: 0xffe57f, emissive: 0xffab00, emissiveIntensity: 2.2 });
    for (let z = -len / 2 + 4; z <= len / 2 - 4; z += 7) {
      for (const lx of [-4.5, 4.5]) {
        const lightBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 1.8), tunnelBulbMat);
        lightBox.position.set(lx, 8.05, z);
        g.add(lightBox);
      }
    }
    g.userData = { type: 'tunnel', length: len };
    // Стены, крыша и 10 светильников: по мешу на материал (было 13).
    mergeStatic(g);
    return g;
  }

  for (let i = 0; i < 4; i++) {
    const mesh = (i === 2) ? createShortTunnelStructure() : createOverpassStructure();
    mesh.userData.s = NaN;
    mesh.userData.anchor = null;
    G.scene.add(mesh);
    G.megaStructures.push(mesh);
  }

  // ПУЛ VOXEL-ТРАМПЛИНОВ НА ПОПУТНЫХ ПОЛОСАХ (3 и 4)
  const rampStripeTex = G.createCanvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#263238';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#37474f';
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 8);
    ctx.strokeStyle = '#ffca28';
    ctx.lineWidth = 10;
    for (let y = 28; y < h; y += 52) {
      ctx.beginPath();
      ctx.moveTo(22, y + 22);
      ctx.lineTo(w / 2, y);
      ctx.lineTo(w - 22, y + 22);
      ctx.stroke();
    }
  });
  const rampDeckMat = new THREE.MeshStandardMaterial({ map: rampStripeTex, roughness: 0.45, metalness: 0.55 });
  const rampWoodMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.8 });

  G.rampsPool = [];
  function createVoxelRampMesh() {
    const g = new THREE.Group();
    const width = 3.55;
    const length = 6.8;
    const height = 1.08;

    const steps = 7;
    for (let i = 0; i < steps; i++) {
      const frac = (i + 1) / steps;
      const sh = height * frac;
      const sd = length / steps;
      const sz = (length * 0.5) - (i + 0.5) * sd;
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(width - 0.16, sh, sd + 0.04),
        i % 2 === 0 ? G.M.bridgeSteel : rampWoodMat
      );
      block.position.set(0, sh * 0.5, sz);
      block.castShadow = true;
      block.receiveShadow = true;
      g.add(block);
    }

    const slopeLen = Math.hypot(length, height);
    const slopeAngle = Math.atan2(height, length);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, slopeLen), rampDeckMat);
    deck.position.set(0, height * 0.5 + 0.04, 0);
    deck.rotation.x = slopeAngle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, slopeLen), G.M.neonCyan);
      rail.position.set(side * (width * 0.5 + 0.04), height * 0.5 + 0.12, 0);
      rail.rotation.x = slopeAngle;
      g.add(rail);

      const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.24), G.M.neonYellow);
      beacon.position.set(side * (width * 0.5), height + 0.18, -length * 0.46);
      g.add(beacon);
    }

    // 12 коробок трамплина → по мешу на материал. Материалы те же объекты:
    // ярус (сталь) и мигание неона продолжают работать.
    mergeStatic(g);
    return { group: g, width, length, height };
  }

  function findSafeRampS(candidateS) {
    let s = candidateS;
    for (let attempt = 0; attempt < 6; attempt++) {
      let conflict = false;
      if (G.roads.onBridge(s)) {
        conflict = true;
        s += 140;
      }
      if (G.roads.nearJunction(s, 40)) {
        conflict = true;
        s += 140;
      }
      for (const ms of G.megaStructures) {
        if (Math.abs(s - ms.userData.s) < 55) {
          conflict = true;
          s = ms.userData.s + 68;
          break;
        }
      }
      if (!conflict) break;
    }
    return s;
  }
  G.findSafeRampS = findSafeRampS;

  /**
   * Трамплин стоит на дороге (якорь), а не на маршруте: ушёл байк на съезд —
   * трамплин остаётся на прямом шоссе, видимый, но недосягаемый. ramp.s —
   * одометр, пока трамплин на маршруте, иначе далеко позади (игра его не видит).
   */
  const OFF_ROUTE_S = -1e9;
  /** Трамплин вне маршрута дальше этого от байка переезжает вперёд. */
  const STRANDED_M = 450;

  function seatRamp(ramp, odo) {
    let s = findSafeRampS(odo);
    // За концом известной дороги трамплин не ставим: ближе, на самой дороге.
    const at = G.roads.locate(s);
    if (at.s > at.road.length) s -= at.s - at.road.length + 30;
    ramp.anchor = G.roads.anchorAt(s, G.roads.randomWithLane(s));
    ramp.s = s;
    ramp.lateralOffset = ramp.anchor.lat;
    ramp.triggeredThisPass = false;
    G.roads.placeAtAnchor(ramp.mesh, ramp.anchor, 0);
  }

  for (let i = 0; i < 3; i++) {
    const r = createVoxelRampMesh();
    G.scene.add(r.group);
    G.rampsPool.push({
      mesh: r.group,
      width: r.width,
      length: r.length,
      height: r.height,
      anchor: null,
      s: OFF_ROUTE_S,
      lateralOffset: 0,
      triggeredThisPass: false
    });
  }

  /** Трамплины заново вдоль начала маршрута: старт заезда. */
  function resetRamps() {
    G.rampsPool.forEach((ramp, i) => seatRamp(ramp, 150 + i * 280));
  }
  G.resetRamps = resetRamps;

  function recycleRamps() {
    const bike = G.bikeRoot.position;
    for (const ramp of G.rampsPool) {
      if (!ramp.anchor) {
        resetRamps();
        break;
      }
    }
    for (const ramp of G.rampsPool) {
      const odo = G.roads.anchorOdo(ramp.anchor);
      const p = G.roads.anchorPoint(ramp.anchor);
      const stranded = odo == null && (!p || Math.hypot(p.x - bike.x, p.z - bike.z) > STRANDED_M);
      if (stranded || (odo != null && odo < G.playerS - 32)) {
        let maxRampS = G.playerS;
        for (const other of G.rampsPool) if (other !== ramp && other.s > maxRampS) maxRampS = other.s;
        seatRamp(ramp, maxRampS + 240 + structuresRandom() * 200);
        continue;
      }
      ramp.s = odo == null ? OFF_ROUTE_S : odo;
    }
  }
  G.recycleRamps = recycleRamps;

  /**
   * Мосты, эстакады и тоннели не встают в развязку, на съезд и на вантовый мост:
   * эстакада по ширине городского шоссе над однополосным съездом закрывала
   * камеру своим настилом. Точка уходит дальше по маршруту.
   */
  function clearOfJunction(ms, s0) {
    const crowded = (s) => G.megaStructures.some((other) => other !== ms && Math.abs(other.userData.s - s) < MEGA_GAP_M);
    let s = s0;
    for (let k = 0; k < 20 && (G.roads.nearJunction(s, 60) || G.roads.onBridge(s) || crowded(s)); k++) s += 60;
    return s;
  }
  /** Мосты и тоннели не ближе этого друг к другу, метры. */
  const MEGA_GAP_M = 120;
  /** Шаг между конструкциями и окно, в котором соседи задают следующее место. */
  const MEGA_STEP_M = 320;
  const MEGA_NEAR_M = 1280;
  let seated = false;

  /**
   * Конструкция встаёт над дорогой маршрута в точке odo и дальше живёт на этой
   * дороге (якорь). За концом известной дороги не встаёт: ждёт, пока сеть там
   * дорастёт (false), — иначе якорь лёг бы на продолжение оси в пустоту.
   */
  function seatMega(ms, odo) {
    const s = clearOfJunction(ms, odo);
    const at = G.roads.locate(s);
    if (at.s > at.road.length) {
      ms.userData.anchor = null;
      ms.userData.s = NaN;
      ms.visible = false;
      return false;
    }
    const sec = G.roads.section(s);
    ms.userData.anchor = G.roads.anchorAt(s, (sec.left + sec.right) * 0.5);
    ms.userData.s = s;
    ms.userData.baseWidth = sec.right - sec.left;
    G.roads.placeAtAnchor(ms, ms.userData.anchor, 0);
    return true;
  }

  /** Следующее место: через MEGA_STEP_M за ближними конструкциями (дальние, сдвинутые из развязки, цепочку не тянут). */
  function nextMegaOdo(ms) {
    let at = G.playerS + 65;
    for (const other of G.megaStructures) {
      const s = other.userData.s;
      if (other === ms || !(s < G.playerS + MEGA_NEAR_M)) continue;
      at = Math.max(at, s + MEGA_STEP_M);
    }
    return at;
  }

  /** Конструкции заново вдоль начала маршрута: старт заезда. */
  function seatMegaStructures() {
    G.megaStructures.forEach((ms) => {
      ms.userData.anchor = null;
      ms.userData.s = NaN;
    });
    G.megaStructures.forEach((ms, i) => seatMega(ms, 220 + i * MEGA_STEP_M));
  }

  function updateMegaStructures(dt) {
    const bike = G.bikeRoot.position;
    if (!seated) {
      seatMegaStructures();
      seated = true;
    }
    for (const ms of G.megaStructures) {
      // Ждёт места: дорога впереди ещё не известна.
      if (!ms.userData.anchor && !seatMega(ms, nextMegaOdo(ms))) continue;
      const odo = G.roads.anchorOdo(ms.userData.anchor);
      const p = G.roads.anchorPoint(ms.userData.anchor);
      // Позади или осталась на дороге, куда байк не поехал, и ушла из вида — вперёд.
      const stranded = odo == null && (!p || Math.hypot(p.x - bike.x, p.z - bike.z) > STRANDED_M);
      if (stranded || (odo != null && odo < G.playerS - 65)) {
        if (!seatMega(ms, nextMegaOdo(ms))) continue;
      } else {
        ms.userData.s = odo == null ? NaN : odo;
      }
      // Мосты, эстакады и тоннели — только город и МКАД. В поле, лесу и
      // горах их нет; масштаб плавно гаснет на стыке зон. Вес — у дороги конструкции.
      const road = G.roads.anchorRoad(ms.userData.anchor);
      const mix = road.biome(ms.userData.anchor.s);
      const infra = Math.max(cityWeightOf(mix), mixWeight(mix, MKAD));
      let fade = Math.max(0, Math.min(1, (infra - 0.05) / 0.45));
      fade = fade * fade * (3 - 2 * fade);
      ms.visible = fade > 0.02;
      if (!ms.visible) continue;
      const full = ms.userData.baseWidth;
      const widthFactor = Math.max(1, full / G.roads.nominalWidth);
      // По ширине конструкция не сжимается: при затухании на стыке биомов
      // опоры уехали бы на середину проезжей части. Высота гаснет,
      // поперечный габарит остаётся вне асфальта.
      ms.scale.set(widthFactor, 0.05 + 0.95 * fade, 0.05 + 0.95 * fade);
      if (ms.userData.decoCars) {
        for (const dc of ms.userData.decoCars) {
          dc.mesh.position.x += dc.dir * 14 * dt;
          if (dc.mesh.position.x > 20) dc.mesh.position.x = -20;
          if (dc.mesh.position.x < -20) dc.mesh.position.x = 20;
        }
      }
    }
  }
  G.updateMegaStructures = updateMegaStructures;
  G.resetMegaStructures = () => {
    seatMegaStructures();
    seated = true;
  };
}
