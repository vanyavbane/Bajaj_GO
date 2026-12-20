/* =========================================================================
 * 6. БИЛБОРДЫ, ЗДАНИЯ И ПРИДОРОЖНЫЕ СЛОТЫ
 * -------------------------------------------------------------------------
 * Щиты и порталы (их картинку меняют реклама и указатель биома) и свет
 * фонарей. Где стоять щиту и порталу, решает дорога: точки — js/decor/signs.ts.
 * Дома, фонари и деревья — в кусках дорог (js/decor/city.ts).
 *
 *   textures.js — процедурные щиты и указатели биомов
 *   models.js   — здания, щиты, фонари
 *   slots.js    — 24 слота вдоль трассы
 * ========================================================================= */
import { initCityDecor } from '../decor/city.js';
import { initSignSites } from '../decor/signs.js';
import type { BillboardSite, PortalSite } from '../game-state.js';
import { G } from '../state.js';
import { buildRoadsideModels } from './models.js';
import { buildRoadsideSlots } from './slots.js';
import { buildRoadsideTextures } from './textures.js';
import { weather } from '../weather.js';
import { activeLampBudget } from '../graphics.js';
import { lampLights, MAX_ACTIVE_LAMPS } from '../sky.js';
import { AdManager } from '../ads/index.js';
import { nightGlowLevel } from '../lighting.js';

export let SLOT_STEP: number;

export let NUM_ROADSIDE_SLOTS: number;

/** Шаги, которые собирает init вместе с мешами и текстурами (живые привязки ESM). */
export let updateRoadside: () => void = () => {
  throw new Error('updateRoadside: модуль не инициализирован');
};

export function initRoadside() {
  const { billboardTextures, biomeSignTextures, billboardIndexByBiome } = buildRoadsideTextures();
  NUM_ROADSIDE_SLOTS = 24;
  SLOT_STEP = 20;
  G.roadsideSlots = [];
  const models = buildRoadsideModels(billboardTextures);
  buildRoadsideSlots(models, biomeSignTextures);
  initCityDecor(models, [G.M.trunk, G.M.tree1, G.M.tree2]);
  initSignSites();


  /** Щиты и порталы ищут точки не дальше этого. */
  const SITE_VIEW_M = 600;

  function updateRoadsideImpl() {
    // Свет — у ближайших голов фонарей: фонари стоят в кусках дорог (js/decor/city.ts).
    const bike = G.bikeRoot.position;
    const nearestLampPositions = G.roadChunks.lampsNear(bike.x, bike.z, 95);

    // Щиты и порталы встают на точки у дорог (js/decor/signs.ts): свою точку
    // с тем же номером из 24, ближайшую впереди. Сзади — только если впереди нет.
    const sites = G.roadChunks.sitesNear(bike.x, bike.z, SITE_VIEW_M);
    const heading = G.roads.embed(G.playerS, 0);
    const fx = heading.fx;
    const fz = heading.fz;
    type Near<T> = T & { d: number };
    const boards = sites.filter((site): site is Near<BillboardSite> => site.kind === 'billboard');
    const portals = sites.filter((site): site is Near<PortalSite> => site.kind === 'portal');
    const pick = <T extends Near<BillboardSite> | Near<PortalSite>>(list: T[], idx: number): T | null => {
      let best: T | null = null;
      let bestScore = Infinity;
      for (const site of list) {
        if (site.idx !== idx) continue;
        const ahead = (site.x - bike.x) * fx + (site.z - bike.z) * fz;
        const score = site.d + (ahead < -40 ? SITE_VIEW_M : 0);
        if (score < bestScore) {
          bestScore = score;
          best = site;
        }
      }
      return best;
    };

    for (const slot of G.roadsideSlots) {
      const board = slot.billboard ? pick(boards, slot.idx) : null;
      const portal = slot.portal ? pick(portals, slot.idx) : null;
      const site = board || portal;
      // Для рекламы слот — это место на пути: видео играет, пока щит близко.
      slot.s = site ? G.playerS + site.d : G.playerS + SITE_VIEW_M * 2;
      if (board && slot.billboard) {
        slot.billboard.group.position.set(board.x, board.y, board.z);
        slot.billboard.group.quaternion.copy(board.quaternion);
      }
      if (portal && slot.portal) {
        slot.portal.group.position.set(portal.x, portal.y, portal.z);
        slot.portal.group.quaternion.copy(portal.quaternion);
        slot.portal.group.scale.set(portal.scaleX, 1, 1);
      }

      // Билборды разрешены везде. В городе и на МКАД — раз в 200 м (высокая
      // плотность), в остальных биомах — один на круг, текст по биому.
      const adVersion = AdManager ? AdManager.version : 0;
      if (slot.billboard) {
        const bb = slot.billboard;
        bb.group.visible = board != null;
        if (board) {
          const dom = board.biome;
          const list = billboardIndexByBiome[dom] || billboardIndexByBiome[0];
          const rot = board.rot + (board.metro && bb.side > 0 ? 1 : 0);
          const texIndex = list[((rot % list.length) + list.length) % list.length];
          if (bb.biome !== dom || bb.texIndex !== texIndex || bb.adVersion !== adVersion) {
            bb.biome = dom;
            bb.texIndex = texIndex;
            bb.adVersion = adVersion;
            // Единая точка выбора: внешний провайдер → файлы AdManager/ →
            // процедурная текстура. Без баннера материал остаётся прежним.
            const banner = AdManager
              ? AdManager.pickBannerForSlot({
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
            if (banner && AdManager) AdManager.reportImpression(banner.bannerId);
          }
        }
      }

      if (slot.portal) {
        const po = slot.portal;
        po.group.visible = portal != null;
        if (portal) {
          const dom = portal.biome;
          const list = biomeSignTextures[dom] || biomeSignTextures[0];
          const texIndex = portal.metro
            ? Math.floor(slot.idx / 6) % list.length
            : portal.rot % list.length;
          if (po.biome !== dom || po.texIndex !== texIndex || po.adVersion !== adVersion) {
            po.biome = dom;
            po.texIndex = texIndex;
            po.adVersion = adVersion;
            // На оверхеде AdManager вернёт только изображение или постер видео.
            const banner = AdManager
              ? AdManager.pickBannerForSlot({
                kind: 'overhead',
                id: 'overhead-' + slot.idx,
                material: po.boardMat,
                slot
              })
              : null;
            po.banner = banner;
            po.boardMat.map = banner ? banner.texture : list[texIndex];
            po.boardMat.needsUpdate = true;
            if (banner && AdManager) AdManager.reportImpression(banner.bannerId);
          }
        }
      }

    }

    nearestLampPositions.sort((a, b) => a.d - b.d);

    const setting = Number.isFinite(activeLampBudget) ? activeLampBudget : G.graphics.lamps;
    // Бюджет: 4 источника вне МКАД, до 6 на МКАД, но не больше настройки.
    const mwNow = G.roads.mkadWeight(G.playerS);
    const cap = mwNow > 0.5 ? 6 : 4;
    const lampBudget = Math.min(MAX_ACTIVE_LAMPS, setting, cap);
    const wetGlow = 1 + 0.55 * weather.wet;
    const lampGlow = nightGlowLevel;
    for (let i = 0; i < lampLights.length; i++) {
      const pl = lampLights[i];
      if (lampGlow > 0.04 && i < lampBudget && i < nearestLampPositions.length) {
        const lp = nearestLampPositions[i];
        pl.position.set(lp.x, lp.y, lp.z);
        pl.intensity = 42 * wetGlow * lampGlow;
      } else {
        pl.intensity = 0;
      }
    }
  }
  updateRoadside = updateRoadsideImpl;
}
