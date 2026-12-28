import type * as THREE from 'three';
import { playSfx } from '../audio/sfx.js';
import { selectedBike } from '../catalog.js';
import { addRepairParts } from '../economy/store.js';
import { pushEvent } from '../effects/feed.js';
import { runStream } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { BIOMES } from '../engine/world/biomes.js';
import { sparePartCollision, sparePartLaneIndex, sparePartMark, sparePartVariant } from '../engine/world/sparePart.js';
import { t } from '../i18n/index.js';
import { trackAnchor } from '../roads/anchor.js';
import { G } from '../state.js';
import { buildSparePartModel, setSparePartVariant, type SparePartModel } from './model.js';

interface SparePartSite {
  anchor: { roadId: string; s: number; lat: number };
  s: number | null;
}

const spareRandom = runStream('sparePart');
const SPAWN_AHEAD_M = 260;
const BEHIND_M = 90;

let model: SparePartModel;
let site: SparePartSite | null = null;
let leftM = 0;

function removeSite(): void {
  site = null;
  model.group.visible = false;
}

let baseY = 0;

function spawnSite(): boolean {
  if (site) return false;
  const s = G.playerS + SPAWN_AHEAD_M;
  if (G.roads.nearJunction(s, 0)) return false;
  const biomeIndex = G.roads.dominant(s);
  const biome = BIOMES[biomeIndex];
  if (!biome) return false;
  const lanes = G.roads.withLanes(s);
  if (!lanes.length) return false;
  const lane = lanes[sparePartLaneIndex(lanes.length, spareRandom())];
  if (!lane) return false;
  const anchor = G.roads.anchorAt(s, lane.offset);
  site = { anchor, s };
  G.roads.placeAtAnchor(model.group, anchor, 0.15, 0);
  setSparePartVariant(model, sparePartVariant(biome.id));
  baseY = model.group.position.y;
  model.group.visible = true;
  return true;
}

function animate(now: number): void {
  if (!model.group.visible) return;
  model.group.position.y = baseY + Math.sin(now * 0.004) * 0.06;
  model.group.rotation.y = (now * 0.0012) % (Math.PI * 2);
}

export function updateSparePart(dt: number, now: number): void {
  if (G.started && !site) {
    leftM -= worldMeters(G.speed, dt);
    if (leftM <= 0 && spawnSite()) leftM = sparePartMark();
    else if (leftM <= 0) leftM = 60;
  }

  if (!site) return;
  const { odo, stale } = trackAnchor(site.anchor, BEHIND_M);
  if (stale) {
    removeSite();
    return;
  }
  site.s = odo;
  animate(now);
  if (odo == null || !G.started || G.jumpState.airborne || G.accidentCooldown > 0) return;
  const halfW = resolveVehicleProfile(selectedBike()).hitHalfWidthM;
  const bikeLat = G.roads.carry(G.laneOffset, odo);
  if (!sparePartCollision(G.playerS, bikeLat, odo, site.anchor.lat, halfW)) return;
  addRepairParts(1);
  playSfx('purchase');
  pushEvent({ kind: 'upgrade', value: t('garagePartPickupValue'), label: t('garagePartPickupLabel'), long: true });
  removeSite();
}

export function resetSparePart(): void {
  removeSite();
  leftM = sparePartMark();
}

export function initSparePart(): void {
  model = buildSparePartModel();
  resetSparePart();
}

/** 3D-узел запчасти для записи и воспроизведения в реплее (js/replay/scenery.ts). */
export function sparePartNode(): THREE.Object3D {
  return model.group;
}
