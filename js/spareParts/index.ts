import type * as THREE from 'three';
import { playSfx } from '../audio/sfx.js';
import { selectedBike } from '../catalog.js';
import { tuningCatalog } from '../catalogData.js';
import { addLootItem } from '../economy/store.js';
import { pushEvent } from '../effects/feed.js';
import { runStream } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { BIOMES } from '../engine/world/biomes.js';
import { BIKE_FAMILY_META, type LootItemDef, rollRoadLoot } from '../engine/world/loot.js';
import { sparePartCollision, sparePartLaneIndex, sparePartMark, sparePartVariant } from '../engine/world/sparePart.js';
import { t } from '../i18n/index.js';
import { trackAnchor } from '../roads/anchor.js';
import { G } from '../state.js';
import { applyLootPickupVisual, buildLootPickupModel, type LootPickupModel } from './model.js';

interface LootSite {
  anchor: { roadId: string; s: number; lat: number };
  s: number | null;
  item: LootItemDef;
  phase: number;
}

interface LootSlot {
  model: LootPickupModel;
  site: LootSite | null;
  leftM: number;
}

const spareRandom = runStream('sparePart');
const SLOT_COUNT = 2;
const SPAWN_AHEAD_M = 260;
const BEHIND_M = 90;
const MIN_SEPARATION_M = 75;

let slots: LootSlot[] = [];

function clearSlot(slot: LootSlot): void {
  slot.site = null;
  slot.model.group.visible = false;
}

function isCrowded(s: number, ignore: LootSlot): boolean {
  for (const other of slots) {
    if (other === ignore || !other.site || other.site.s == null) continue;
    if (Math.abs(other.site.s - s) < MIN_SEPARATION_M) return true;
  }
  return false;
}

function spawnSlot(slot: LootSlot): boolean {
  if (slot.site) return false;
  const s = G.playerS + SPAWN_AHEAD_M;
  if (G.roads.nearJunction(s, 0) || isCrowded(s, slot)) return false;
  const biome = BIOMES[G.roads.dominant(s)];
  if (!biome) return false;
  const lanes = G.roads.withLanes(s);
  if (!lanes.length) return false;
  const lane = lanes[sparePartLaneIndex(lanes.length, spareRandom())];
  if (!lane) return false;
  const item = rollRoadLoot(biome.id, spareRandom(), spareRandom());
  const anchor = G.roads.anchorAt(s, lane.offset);
  slot.site = { anchor, s, item, phase: spareRandom() * Math.PI * 2 };
  G.roads.placeAtAnchor(slot.model.group, anchor, 0.04, 0);
  applyLootPickupVisual(slot.model, item, sparePartVariant(biome.id));
  slot.model.group.visible = true;
  return true;
}

function animateSlot(slot: LootSlot, now: number): void {
  const { site, model } = slot;
  if (!site || !model.group.visible) return;
  const tSec = now * 0.001;
  // Вращаем корневой group (кольцо и луч радиально симметричны), чтобы вращение писалось и в реплей.
  model.group.rotation.y = (tSec * (site.item.tier === 'rare' ? 1.8 : 1.2) + site.phase) % (Math.PI * 2);
  model.spinGroup.position.y = Math.sin(tSec * 4 + site.phase) * 0.08;
  if (site.item.tier === 'rare') {
    const pulse = 1 + Math.sin(tSec * 6 + site.phase) * 0.1;
    model.halo.scale.set(pulse, 1, pulse);
  }
}

function announcePickup(item: LootItemDef): void {
  const itemName = t(item.nameKey);
  if (item.tier === 'scrap') {
    pushEvent({ kind: 'info', value: t('lootPickupScrapValue'), label: itemName });
    return;
  }
  const famLabel = item.family ? BIKE_FAMILY_META[item.family].label : '';
  if (item.tier === 'family') {
    playSfx('purchase', { rate: 1.15, volume: 0.75 });
    pushEvent({
      kind: 'upgrade',
      value: t('lootPickupFamilyValue', { family: famLabel }),
      label: itemName,
      long: true,
    });
    return;
  }
  playSfx('purchase');
  const upg = item.upgradeId ? tuningCatalog.find((u) => u.id === item.upgradeId) : undefined;
  const detail = upg ? `${famLabel} · ${t(upg.name)}` : famLabel;
  pushEvent({
    kind: 'upgrade',
    value: t('lootPickupRareValue', { name: itemName }),
    label: detail,
    long: true,
  });
}

export function updateSparePart(dt: number, now: number): void {
  const stepM = G.started ? worldMeters(G.speed, dt) : 0;
  const halfW = resolveVehicleProfile(selectedBike()).hitHalfWidthM;
  const canPickup = G.started && !G.jumpState.airborne && G.accidentCooldown <= 0;

  for (const slot of slots) {
    if (G.started && !slot.site) {
      slot.leftM -= stepM;
      if (slot.leftM <= 0 && spawnSlot(slot)) slot.leftM = sparePartMark() * 0.8;
      else if (slot.leftM <= 0) slot.leftM = 60;
    }

    if (!slot.site) continue;
    const { odo, stale } = trackAnchor(slot.site.anchor, BEHIND_M);
    if (stale) {
      clearSlot(slot);
      continue;
    }
    slot.site.s = odo;
    animateSlot(slot, now);
    if (odo == null || !canPickup) continue;
    const bikeLat = G.roads.carry(G.laneOffset, odo);
    if (!sparePartCollision(G.playerS, bikeLat, odo, slot.site.anchor.lat, halfW)) continue;
    addLootItem(slot.site.item.id, 1);
    announcePickup(slot.site.item);
    clearSlot(slot);
  }
}

export function resetSparePart(): void {
  slots.forEach((slot, idx) => {
    clearSlot(slot);
    slot.leftM = sparePartMark() * (0.55 + idx * 0.55);
  });
}

export function initSparePart(): void {
  slots = Array.from({ length: SLOT_COUNT }, () => ({
    model: buildLootPickupModel(),
    site: null,
    leftM: 0,
  }));
  resetSparePart();
}

/** 3D-узлы дорожного лута для записи и воспроизведения в реплее (js/replay/scenery.ts). */
export function sparePartNodes(): THREE.Object3D[] {
  return slots.map((slot) => slot.model.group);
}
