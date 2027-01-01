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
import type * as THREE from 'three';
import { initCityDecor } from '../decor/city.js';
import { initSignSites } from '../decor/signs.js';
import type { BillboardSite, PortalSite, RoadsideSlot } from '../game-state.js';
import { G } from '../state.js';
import { buildRoadsideModels } from './models.js';
import { buildRoadsideSlots, roadsideSlots } from './slots.js';
import { buildRoadsideTextures } from './textures.js';
import { weather } from '../environment/weather.js';
import { activeLampBudget } from '../render/graphicsState.js';
import { lampLights, MAX_ACTIVE_LAMPS, nightGlowLevel } from '../environment/sky.js';
import { AdManager } from '../ads/index.js';
import { getRenderFocus } from '../render/focus.js';
import { clearStructureDebris } from '../structures/destruction.js';
import { createLampGlow, createLampHalo, setLampGlow, setLampHalo } from '../render/sceneAccents.js';

/** Щиты и порталы ищут точки не дальше этого. */
const SITE_VIEW_M = 600;
/** Фонарь освещает дорогу, если его голова не дальше этого от байка. */
const LAMP_VIEW_M = 95;
/** Пятна на асфальте видны на той же дистанции, что и дальние ореолы фонарей. */
const LAMP_GLOW_VIEW_M = 450;
const MAX_VISIBLE_LAMP_GLOWS = 64;

let art: ReturnType<typeof buildRoadsideTextures>;
const lampGlows: THREE.Mesh[] = [];
/** Декоративные ореолы у всех видимых фонарей; это спрайты, не источники света. */
const MAX_VISIBLE_LAMP_HALOS = 64;
const LAMP_HALO_VIEW_M = 450;
const lampHalos: THREE.Sprite[] = [];

export function initRoadside(): void {
  art = buildRoadsideTextures();
  const models = buildRoadsideModels(art.billboardTextures);
  buildRoadsideSlots(models, art.biomeSignTextures);
  initCityDecor(models, [G.M.trunk, G.M.tree1, G.M.tree2]);
  initSignSites();
  for (let i = 0; i < MAX_VISIBLE_LAMP_GLOWS; i++) {
    const glow = createLampGlow();
    glow.visible = false;
    G.scene.add(glow);
    lampGlows.push(glow);
  }
  for (let i = 0; i < MAX_VISIBLE_LAMP_HALOS; i++) {
    const halo = createLampHalo();
    G.scene.add(halo);
    lampHalos.push(halo);
  }
}

type Near<T> = T & { d: number };
type Billboard = NonNullable<RoadsideSlot['billboard']>;
type Portal = NonNullable<RoadsideSlot['portal']>;

/** Точка позади дальше этого уже не нужна: её модель можно переставить вперёд. */
const PASSED_M = 40;

const seatKey = (site: { x: number; z: number }): string => `${site.x.toFixed(1)},${site.z.toFixed(1)}`;
/** Точка, на которой модель слота стоит сейчас: свои у щитов и у порталов. */
const boardSeats = new Map<number, string>();
const portalSeats = new Map<number, string>();

/**
 * Раздаёт точки моделям пула. Пока точка есть и не осталась позади, модель с неё не уходит,
 * свободные модели берут ближайшие свободные точки: щит не возникает и не пропадает
 * перед байком, даже когда рядом достроилась другая дорога.
 */
function assignSites<T extends BillboardSite | PortalSite>(
  sites: Near<T>[],
  slots: RoadsideSlot[],
  seats: Map<number, string>,
  fx: number,
  fz: number,
  focusX: number,
  focusZ: number
): Map<number, Near<T>> {
  const free = new Map<string, Near<T>>();
  for (const site of [...sites].sort((a, b) => a.d - b.d)) {
    if ((site.x - focusX) * fx + (site.z - focusZ) * fz > -PASSED_M) free.set(seatKey(site), site);
  }
  const taken = new Map<number, Near<T>>();
  for (const slot of slots) {
    const key = seats.get(slot.idx);
    const site = key == null ? undefined : free.get(key);
    if (key == null || !site) continue;
    taken.set(slot.idx, site);
    free.delete(key);
  }
  const waiting = free.entries();
  for (const slot of slots) {
    if (taken.has(slot.idx)) continue;
    const next = waiting.next();
    if (next.done) seats.delete(slot.idx);
    else {
      const [key, site] = next.value;
      seats.set(slot.idx, key);
      taken.set(slot.idx, site);
    }
  }
  return taken;
}

/**
 * Картинка щита или портала. Единая точка выбора: внешний провайдер → файлы AdManager/ →
 * процедурная текстура. На оверхеде AdManager вернёт только изображение или постер видео.
 */
function paintBoard(
  board: Billboard | Portal,
  mat: THREE.MeshStandardMaterial,
  biome: number,
  texIndex: number,
  own: THREE.Texture,
  request: () => Parameters<typeof AdManager.pickBannerForSlot>[0]
): void {
  const { version } = AdManager;
  if (board.biome === biome && board.texIndex === texIndex && board.adVersion === version) return;
  board.biome = biome;
  board.texIndex = texIndex;
  board.adVersion = version;
  board.banner = AdManager.pickBannerForSlot(request());
  mat.map = board.banner ? board.banner.texture : own;
  mat.needsUpdate = true;
  if (board.banner) AdManager.reportImpression(board.banner.bannerId);
}

/** Билборды разрешены везде: в городе и на МКАД чаще, в остальных биомах один на круг. */
function seatBillboard(slot: RoadsideSlot, bb: Billboard, site: BillboardSite | null): void {
  bb.group.visible = site != null;
  if (!site) return;
  bb.group.position.set(site.x, site.y, site.z);
  bb.group.quaternion.copy(site.quaternion);
  const list = art.billboardIndexByBiome[site.biome] || art.billboardIndexByBiome[0];
  const rot = site.rot + (site.metro && site.side > 0 ? 1 : 0);
  const texIndex = list[((rot % list.length) + list.length) % list.length];
  paintBoard(bb, bb.faceMat, site.biome, texIndex, art.billboardTextures[texIndex], () => ({
    kind: 'billboard',
    id: 'billboard-' + slot.idx,
    material: bb.faceMat,
    slot,
    sOffset: 6,
  }));
}

function seatPortal(slot: RoadsideSlot, po: Portal, site: PortalSite | null): void {
  if (!site) {
    if (po.broken || po.siteKey) clearStructureDebris(po.group);
    po.broken = false;
    delete po.siteKey;
    po.group.userData.destructionBroken = false;
    po.group.visible = false;
    return;
  }
  const nextSiteKey = seatKey(site);
  if (po.siteKey !== nextSiteKey) {
    clearStructureDebris(po.group);
    po.siteKey = nextSiteKey;
    po.broken = false;
    po.group.userData.destructionBroken = false;
  }
  po.group.visible = !po.broken;
  po.group.position.set(site.x, site.y, site.z);
  po.group.quaternion.copy(site.quaternion);
  po.group.scale.set(site.scaleX, 1, 1);
  const list = art.biomeSignTextures[site.biome] || art.biomeSignTextures[0];
  const texIndex = site.metro ? Math.floor(site.idx / 6) % list.length : site.rot % list.length;
  paintBoard(po, po.boardMat, site.biome, texIndex, list[texIndex], () => ({
    kind: 'overhead',
    id: 'overhead-' + slot.idx,
    material: po.boardMat,
    slot,
  }));
}

/** Свет — у ближайших голов фонарей: сами фонари стоят в кусках дорог (js/decor/city.ts). */
function lightNearestLamps(focusX: number, focusZ: number, _focusS: number): void {
  const lamps = G.roadChunks.lampsNear(focusX, focusZ, LAMP_VIEW_M).sort((a, b) => a.d - b.d);
  // Реальные PointLight ограничены ближайшими фонарями; дальний свет — только спрайты.
  const budget = Math.min(MAX_ACTIVE_LAMPS, activeLampBudget);
  const intensity = nightGlowLevel > 0.04 ? 42 * (1 + 0.55 * weather.wet) * nightGlowLevel : 0;
  lampLights.forEach((light, i) => {
    const lamp = i < budget ? lamps[i] : undefined;
    light.intensity = lamp ? intensity : 0;
    if (lamp && intensity > 0) light.position.set(lamp.x, lamp.y, lamp.z);
  });

  // Пятна света на асфальте: отдельный дешёвый пул, работающий до 450 м.
  const visibleLamps = G.roadChunks.lampsNear(focusX, focusZ, LAMP_GLOW_VIEW_M).sort((a, b) => a.d - b.d);
  lampGlows.forEach((glow, i) => {
    const lamp = visibleLamps[i];
    if (!lamp) {
      glow.visible = false;
      return;
    }
    const distanceFade = 1 - lamp.d / LAMP_GLOW_VIEW_M;
    const strength = nightGlowLevel * (1 + 0.45 * weather.wet) * (0.08 + 0.34 * Math.max(0, distanceFade));
    setLampGlow(glow, lamp.groundX, lamp.groundY, lamp.groundZ, strength);
  });

  // Все фонари в радиусе видимости получают дешёвый спрайтовый ореол.
  // Реальные PointLight остаются только у ближайших фонарей выше.
  lampHalos.forEach((halo, i) => {
    const lamp = visibleLamps[i];
    if (!lamp) {
      halo.visible = false;
      return;
    }
    const distanceFade = 1 - lamp.d / LAMP_HALO_VIEW_M;
    const strength = nightGlowLevel * (1 + 0.45 * weather.wet) * (0.10 + 0.22 * Math.max(0, distanceFade));
    setLampHalo(halo, lamp.x, lamp.y, lamp.z, strength);
  });
}

export function updateRoadside(): void {
  const focus = getRenderFocus();
  const sites = G.roadChunks.sitesNear(focus.x, focus.z, SITE_VIEW_M);
  const boards = sites.filter((site): site is Near<BillboardSite> => site.kind === 'billboard');
  const portals = sites.filter((site): site is Near<PortalSite> => site.kind === 'portal');

  const withBoard = roadsideSlots.filter((slot) => slot.billboard);
  const withPortal = roadsideSlots.filter((slot) => slot.portal);
  const boardAt = assignSites(boards, withBoard, boardSeats, focus.fx, focus.fz, focus.x, focus.z);
  const portalAt = assignSites(portals, withPortal, portalSeats, focus.fx, focus.fz, focus.x, focus.z);
  for (const slot of roadsideSlots) {
    const board = boardAt.get(slot.idx) ?? null;
    const portal = portalAt.get(slot.idx) ?? null;
    // Для рекламы слот — это место на пути: видео играет, пока щит близко.
    slot.s = focus.s + ((board || portal)?.d ?? SITE_VIEW_M * 2);
    if (slot.billboard) seatBillboard(slot, slot.billboard, board);
    if (slot.portal) seatPortal(slot, slot.portal, portal);
  }
  lightNearestLamps(focus.x, focus.z, focus.s);
}
