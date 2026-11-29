/* =========================================================================
 * 6. БИЛБОРДЫ, ЗДАНИЯ И ПРИДОРОЖНЫЕ СЛОТЫ
 * -------------------------------------------------------------------------
 * Инфраструктура (фонари, здания, порталы) принадлежит городу и МКАД.
 * Позиция — от кромки дороги маршрута. Отбойники вдоль кромки строит
 * js/roadSurface/guards.js.
 *
 *   textures.js — процедурные щиты и указатели биомов
 *   models.js   — здания, щиты, фонари
 *   slots.js    — 24 слота вдоль трассы
 * ========================================================================= */
import * as THREE from 'three';
import { decorLamp, decorLat } from '../decorPlace.js';
import { keepInWindow, placeIfMoved } from '../engine/world/stream.js';
import { G } from '../state.js';
import { buildRoadsideModels } from './models.js';
import { buildRoadsideSlots } from './slots.js';
import { buildRoadsideTextures } from './textures.js';

export function initRoadside() {
  const { billboardTextures, biomeSignTextures, billboardIndexByBiome } = buildRoadsideTextures();
  G.NUM_ROADSIDE_SLOTS = 24;
  G.SLOT_STEP = 20;
  G.roadsideSlots = [];
  buildRoadsideSlots(buildRoadsideModels(billboardTextures), biomeSignTextures);


  /* Доминирующий биом в точке s. */
  function dominantBiomeAt(s) {
    return G.roads.dominant(s);
  }

  /* Щит не мигает на оси развилки: новый биом должен набрать вес и удержаться. */
  const BIOME_SWITCH_W = 0.65;
  const BIOME_SWITCH_FRAMES = 8;

  /** Устойчивый индекс для одного щита/портала. Вес читается из общего микса. */
  function stableBiomeAt(part, s) {
    const w = G.roads.weights(s);
    let best = 0;
    let bestW = -1;
    for (let b = 0; b < w.length; b++) {
      if (w[b] > bestW) { bestW = w[b]; best = b; }
    }
    if (part.biome < 0) {
      part.biome = best;
      part.candidate = best;
      part.biomeHold = 0;
      return best;
    }
    if (best === part.biome) {
      part.candidate = best;
      part.biomeHold = 0;
      return best;
    }
    if (best !== part.candidate) {
      part.candidate = best;
      part.biomeHold = 0;
    }
    if (bestW > BIOME_SWITCH_W) part.biomeHold += 1;
    else part.biomeHold = 0;
    if (part.biomeHold >= BIOME_SWITCH_FRAMES) {
      part.biome = best;
      part.biomeHold = 0;
    }
    return part.biome;
  }

  const lampWorld = new THREE.Vector3();

  function updateRoadside() {
    const recycleSpan = G.NUM_ROADSIDE_SLOTS * G.SLOT_STEP;
    const nearestLampPositions = [];

    for (const slot of G.roadsideSlots) {
      slot.s = keepInWindow(slot.s, G.playerS, 35, Infinity, recycleSpan);
      const decorAt = (at, side, gap) => ({ lat: G.roads.edge(at, side) + side * gap });
      const city = G.roads.cityWeight(slot.s);
      const dom = dominantBiomeAt(slot.s);
      slot.lastDom = dom;
      const leftLamp = decorAt(slot.s, -1, 0.8);
      const rightLamp = decorAt(slot.s, 1, 0.8);
      const lampL = decorLamp(slot.s, -1);
      const lampR = decorLamp(slot.s, 1);
      // Дом и щит занимают своё место по габариту: узкий зазор их прячет, широкий — нет.
      const leftHouse = decorLat(slot.s, -1, 12, slot.leftProp.userData.reach || 6);
      const rightHouse = decorLat(slot.s, 1, 12, slot.rightProp.userData.reach || 6);
      const boardSide = slot.billboard ? (slot.billboard.side < 0 ? -1 : 1) : 1;
      const boardS = slot.s + 6;
      const boardLat = slot.billboard ? decorLat(boardS, boardSide, 4.8, 4.7) : null;
      const nearJunction = G.roads.nearJunction(slot.s, 30);
      slot.placedS = placeIfMoved(slot.placedS, slot.s, () => {
        if (lampL) G.placeBeside(slot.leftLamp, slot.s, leftLamp.lat, 0);
        if (lampR) G.placeBeside(slot.rightLamp, slot.s, rightLamp.lat, 0);
        if (leftHouse != null) G.placeBeside(slot.leftProp, slot.s, leftHouse, G.groundOffset(leftHouse, slot.s));
        if (rightHouse != null) G.placeBeside(slot.rightProp, slot.s, rightHouse, G.groundOffset(rightHouse, slot.s));
        if (slot.billboard && boardLat != null) {
          const bb = slot.billboard;
          G.placeBeside(bb.group, boardS, boardLat, G.groundOffset(boardLat, boardS), (bb.side < 0 ? -1 : 1) * -0.18);
        }
        if (slot.portal) {
          const sec = G.roads.section(slot.s);
          G.placeOnRoad(slot.portal.group, slot.s, (sec.left + sec.right) * 0.5, 0);
          const wf = Math.max(1, (sec.right - sec.left) / G.roads.nominalWidth);
          slot.portal.group.scale.set(wf, 1, 1);
        }
      }, `${leftHouse == null ? '' : Math.round(leftHouse)}:${rightHouse == null ? '' : Math.round(rightHouse)}:${boardLat == null ? '' : Math.round(boardLat)}:${Math.round(city * 20)}:${G.roads.version}`);

      // Инфраструктура (отбойники, фонари, здания, порталы) есть только в
      // городе и на МКАД. В поле, лесу и горах она сжимается до нуля.
      const cw = city;
      const mw = G.roads.mkadWeight(slot.s);
      const infra = Math.max(cw, mw);
      const infraVisible = infra > 0.02;
      const infraScale = infraVisible ? infra : 0;
      const inCity = cw > 0.5;
      const inMkad = mw > 0.5;
      const inMetro = inCity || inMkad;

      slot.leftLamp.visible = infraVisible && lampL;
      slot.rightLamp.visible = infraVisible && lampR;
      slot.leftProp.visible = infraVisible && leftHouse != null;
      slot.rightProp.visible = infraVisible && rightHouse != null;
      if (infraVisible) {
        // На МКАД мачты выше и с двумя головами.
        const lampScale = infraScale * (1 + 0.18 * mw);
        slot.leftLamp.scale.setScalar(lampScale);
        slot.rightLamp.scale.setScalar(lampScale);
        for (const lg of [slot.leftLamp, slot.rightLamp]) {
          for (const head of lg.userData.extraHeads || []) head.visible = mw > 0.35;
        }
        // Небоскрёбы МКАД: те же дома, вытянутые по высоте.
        slot.leftProp.scale.set(infraScale, infraScale * (1 + 0.75 * mw), infraScale);
        slot.rightProp.scale.set(infraScale, infraScale * (1 + 0.75 * mw), infraScale);
      }

      // Билборды разрешены везде. В городе и на МКАД — раз в 200 м (высокая
      // плотность), в остальных биомах — один на круг, текст по биому.
      const roadM = G.roads.odometer + slot.s;
      const adVersion = G.AdManager ? G.AdManager.version : 0;
      if (slot.billboard) {
        const bb = slot.billboard;
        const show = (inMetro ? slot.idx % 10 === 5 : slot.idx === 7) && boardLat != null;
        bb.group.visible = show;
        if (show) {
          const dom = stableBiomeAt(bb, slot.s);
          const list = billboardIndexByBiome[dom] || billboardIndexByBiome[0];
          const rot = Math.floor(roadM / 200) + (inMetro && bb.side > 0 ? 1 : 0);
          const texIndex = list[((rot % list.length) + list.length) % list.length];
          if (bb.biome !== dom || bb.texIndex !== texIndex || bb.adVersion !== adVersion) {
            bb.biome = dom;
            bb.texIndex = texIndex;
            bb.adVersion = adVersion;
            // Единая точка выбора: внешний провайдер → файлы AdManager/ →
            // процедурная текстура. Без баннера материал остаётся прежним.
            const banner = G.AdManager
              ? G.AdManager.pickBannerForSlot({
                kind: 'billboard',
                id: 'billboard-' + slot.idx,
                material: bb.faceMat,
                slot,
                sOffset: 6
              })
              : null;
            bb.banner = banner;
            bb.faceMat.map = banner ? banner.texture : billboardTextures[texIndex];
            bb.faceMat.needsUpdate = true;
            if (banner && G.AdManager) G.AdManager.reportImpression(banner.bannerId);
          }
        }
      }

      if (slot.portal) {
        const po = slot.portal;
        const show = (inMetro ? slot.idx % 6 === 0 : slot.idx === 7) && !nearJunction;
        po.group.visible = show;
        if (show) {
          const dom = stableBiomeAt(po, slot.s);
          const list = biomeSignTextures[dom] || biomeSignTextures[0];
          const texIndex = inMetro
            ? Math.floor(slot.idx / 6) % list.length
            : Math.floor(roadM / 480) % list.length;
          if (po.biome !== dom || po.texIndex !== texIndex || po.adVersion !== adVersion) {
            po.biome = dom;
            po.texIndex = texIndex;
            po.adVersion = adVersion;
            // На оверхеде AdManager вернёт только изображение или постер видео.
            const banner = G.AdManager
              ? G.AdManager.pickBannerForSlot({
                kind: 'overhead',
                id: 'overhead-' + slot.idx,
                material: po.boardMat,
                slot
              })
              : null;
            po.banner = banner;
            po.boardMat.map = banner ? banner.texture : list[texIndex];
            po.boardMat.needsUpdate = true;
            if (banner && G.AdManager) G.AdManager.reportImpression(banner.bannerId);
          }
        }
      }

      if (infra > 0.35 && Math.abs(slot.s - G.playerS) < 95) {
        const lampScale = infraScale * (1 + 0.18 * mw);
        const headY = 6.05 * lampScale;
        const lamps = [];
        if (slot.leftLamp.visible) lamps.push(slot.leftLamp);
        if (slot.rightLamp.visible) lamps.push(slot.rightLamp);
        for (const lg of lamps) {
          const headMesh = lg.userData.lightHead;
          if (headMesh) headMesh.getWorldPosition(lampWorld);
          else lampWorld.set(lg.position.x, lg.position.y + headY, lg.position.z);
          nearestLampPositions.push({
            x: lampWorld.x, y: lampWorld.y, z: lampWorld.z,
            d: Math.abs(slot.s - G.playerS)
          });
        }
      }
    }

    nearestLampPositions.sort((a, b) => a.d - b.d);

    const setting = Number.isFinite(G.activeLampBudget)
      ? G.activeLampBudget
      : (G.graphics ? G.graphics.lamps : G.lampLights.length);
    // Бюджет: 4 источника вне МКАД, до 6 на МКАД, но не больше настройки.
    const mwNow = G.roads.mkadWeight(G.playerS);
    const cap = mwNow > 0.5 ? 6 : 4;
    const lampBudget = Math.min(G.MAX_ACTIVE_LAMPS || 6, setting, cap);
    const wetGlow = 1 + 0.55 * (G.weather ? G.weather.wet : 0);
    const lampGlow = G.nightGlow;
    for (let i = 0; i < G.lampLights.length; i++) {
      const pl = G.lampLights[i];
      if (lampGlow > 0.04 && i < lampBudget && i < nearestLampPositions.length) {
        const lp = nearestLampPositions[i];
        pl.position.set(lp.x, lp.y, lp.z);
        pl.intensity = 42 * wetGlow * lampGlow;
      } else {
        pl.intensity = 0;
      }
    }
  }
  G.updateRoadside = updateRoadside;
  G.resetRoadside = () => {
    for (const slot of G.roadsideSlots) slot.placedS = undefined;
  };
}
