/* =========================================================================
 * НОВЫЙ ГОД: ПОДАРКИ, МАНДАРИНЫ И ЗИМНИЕ ВКУСНОСТИ НА ДОРОГЕ
 * -------------------------------------------------------------------------
 * 3 переиспользуемых слота вдоль полос (runStream('newYear')), тёплые
 * награды при подборе (+рубли, +очки, согревающий бонус к топливу) и
 * полная совместимость с реплеем через newYearNodes().
 * ========================================================================= */
import type * as THREE from 'three';
import { playSfx } from '../audio/sfx.js';
import { selectedBike } from '../catalog.js';
import { FUEL_RANGE_M } from '../economy/catalog.js';
import { saveEco } from '../economy/store.js';
import { pushEvent } from '../effects/feed.js';
import { rubles } from '../engine/economy/money.js';
import { runStream } from '../engine/random.js';
import { worldMeters } from '../engine/ride/bike.js';
import { resolveVehicleProfile } from '../engine/ride/chassis.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import {
  NEW_YEAR_TREATS,
  type NewYearTreatDef,
  newYearCollision,
  newYearSpawnGapM,
  rollNewYearTreat,
} from '../engine/world/newYear.js';
import { t } from '../i18n/index.js';
import { trackAnchor } from '../roads/anchor.js';
import { G } from '../state.js';
import { showToast } from '../ui/toast.js';
import { earn } from '../wallet.js';
import { applyNewYearPickupVisual, buildNewYearPickupModel, type NewYearPickupModel } from './model.js';
import { collectNewYearTreat, isNewYearEnabled } from './store.js';

interface GiftSite {
  anchor: { roadId: string; s: number; lat: number };
  s: number | null;
  item: NewYearTreatDef;
  phase: number;
}

interface GiftSlot {
  model: NewYearPickupModel;
  site: GiftSite | null;
  leftM: number;
}

const nyRandom = runStream('newYear');
const SLOT_COUNT = 3;
const SPAWN_AHEAD_M = 240;
const BEHIND_M = 85;
const MIN_SEPARATION_M = 60;

let slots: GiftSlot[] = [];

function clearSlot(slot: GiftSlot): void {
  slot.site = null;
  slot.model.group.visible = false;
}

function isCrowded(s: number, ignore: GiftSlot): boolean {
  for (const other of slots) {
    if (other === ignore || !other.site || other.site.s == null) continue;
    if (Math.abs(other.site.s - s) < MIN_SEPARATION_M) return true;
  }
  return false;
}

function spawnSlot(slot: GiftSlot): boolean {
  if (slot.site || !isNewYearEnabled()) return false;
  const s = G.playerS + SPAWN_AHEAD_M;
  if (G.roads.nearJunction(s, 0) || isCrowded(s, slot)) return false;
  const lanes = G.roads.withLanes(s);
  if (!lanes.length) return false;
  const laneIdx = Math.min(lanes.length - 1, Math.floor(nyRandom() * lanes.length));
  const lane = lanes[laneIdx];
  if (!lane) return false;

  const item = rollNewYearTreat(nyRandom(), nyRandom());
  const anchor = G.roads.anchorAt(s, lane.offset);
  slot.site = { anchor, s, item, phase: nyRandom() * Math.PI * 2 };
  G.roads.placeAtAnchor(slot.model.group, anchor, 0.04, 0);
  applyNewYearPickupVisual(slot.model, item);
  slot.model.group.visible = true;
  return true;
}

function animateSlot(slot: GiftSlot, now: number): void {
  const { site, model } = slot;
  if (!site || !model.group.visible) return;
  const tSec = now * 0.001;
  model.group.rotation.y = (tSec * (site.item.tier === 'festive' ? 2.0 : 1.35) + site.phase) % (Math.PI * 2);
  model.spinGroup.position.y = Math.sin(tSec * 4.2 + site.phase) * 0.1;
  if (site.item.tier === 'festive') {
    const pulse = 1 + Math.sin(tSec * 6.5 + site.phase) * 0.12;
    model.halo.scale.set(pulse, 1, pulse);
  }
}

function handlePickup(item: NewYearTreatDef): void {
  earn(item.rewardRubles);
  G.score += item.scoreBonus;
  if (item.fuelBonusFrac > 0 && !isWalkerBike(selectedBike()) && G.fuelM > 0 && !G.limpMode && G.fuelM < FUEL_RANGE_M) {
    G.fuelM = Math.min(FUEL_RANGE_M, G.fuelM + FUEL_RANGE_M * item.fuelBonusFrac);
    saveEco();
  }

  const { isNew, completedNow } = collectNewYearTreat(item.id);
  const name = t(item.nameKey);
  playSfx('purchase', { rate: item.tier === 'festive' ? 1.4 : 1.22, volume: 0.78 });

  pushEvent({
    kind: item.tier === 'festive' ? 'upgrade' : 'bonus',
    value: `${item.emoji} +${rubles(item.rewardRubles)} · +${item.scoreBonus} ${t('unitPts')}`,
    label: isNew ? t('nyPickupNewLabel', { name }) : name,
    long: item.tier === 'festive' || isNew,
  });

  if (completedNow) {
    showToast({
      kicker: t('nyEventTitle'),
      title: t('nyCollectionCompleteToast', { total: NEW_YEAR_TREATS.length }),
    });
  }
}

export function updateNewYear(dt: number, now: number): void {
  if (!isNewYearEnabled()) {
    for (const slot of slots) if (slot.site) clearSlot(slot);
    return;
  }

  const stepM = G.started ? worldMeters(G.speed, dt) : 0;
  const halfW = resolveVehicleProfile(selectedBike()).hitHalfWidthM;
  const canPickup = G.started && !G.jumpState.airborne && G.accidentCooldown <= 0;

  for (const slot of slots) {
    if (G.started && !slot.site) {
      slot.leftM -= stepM;
      if (slot.leftM <= 0 && spawnSlot(slot)) slot.leftM = newYearSpawnGapM(nyRandom());
      else if (slot.leftM <= 0) slot.leftM = 45;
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
    if (!newYearCollision(G.playerS, bikeLat, odo, slot.site.anchor.lat, halfW)) continue;
    handlePickup(slot.site.item);
    clearSlot(slot);
  }
}

export function resetNewYear(): void {
  slots.forEach((slot, idx) => {
    clearSlot(slot);
    slot.leftM = 35 + idx * 65 + nyRandom() * 45;
  });
}

export function initNewYear(): void {
  slots = Array.from({ length: SLOT_COUNT }, () => ({
    model: buildNewYearPickupModel(),
    site: null,
    leftM: 0,
  }));
  resetNewYear();
}

/** 3D-узлы новогодних подарков для записи и воспроизведения в реплее (js/replay/scenery.ts). */
export function newYearNodes(): THREE.Object3D[] {
  return slots.map((slot) => slot.model.group);
}
