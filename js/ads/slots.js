import { G } from '../state.js';
import * as THREE from 'three';
import { countPlayingVideos, ensureVideoTexture, pauseVideo, playVideo, updateVideoPlayback } from './playback.js';
import { AD_MAX_ACTIVE_VIDEOS, AD_VIDEO_ACTIVE_DISTANCE_M, state } from './store.js';
import { placementKey, slotVisible, slotWorldS } from './track.js';

/** @typedef {import('../game-state.d.ts').AdManagerBanner} AdManagerBanner */
/** @typedef {import('../game-state.d.ts').AdManagerSlot} AdManagerSlot */
/** @typedef {import('./store.js').AdAsset} AdAsset */
/** @typedef {import('./store.js').VideoPlacement} VideoPlacement */

/** Какой баннер встал на щит. Процедурный fallback — это null. */

/** @param {string} key */
function releasePlacement(key) {
  const placement = state.placements.get(key);
  if (!placement) return;
  state.placements.delete(key);
  if (placement.asset && placement.asset.isVideo) {
    let used = false;
    for (const other of state.placements.values()) {
      if (other.asset === placement.asset) {
        used = true;
        break;
      }
    }
    if (!used) pauseVideo(placement.asset);
  }
}

export function clearPlacements() {
  for (const key of Array.from(state.placements.keys())) releasePlacement(key);
  for (const asset of state.videoAssets) pauseVideo(asset);
}

/** @param {AdAsset} asset @param {THREE.Texture} texture @param {boolean} isVideo @returns {AdManagerBanner} */
function makeBanner(asset, texture, isVideo) {
  return {
    texture,
    isVideo,
    videoEl: asset.videoEl || undefined,
    videoTexture: asset.videoTexture || undefined,
    posterTexture: asset.posterTexture || undefined,
    bannerId: asset.bannerId,
    file: asset.file,
    banner: asset
  };
}

/** @param {AdAsset[]} pool @param {'billboards'|'overheads'} kind */
function pickRandomAsset(pool, kind) {
  if (!pool.length) return null;
  const lastName = kind === 'overheads' ? state.lastOverhead : state.lastBillboard;
  let asset = pool[Math.floor(Math.random() * pool.length)];
  for (let attempt = 0; attempt < 4 && pool.length > 1 && asset.file === lastName; attempt += 1) {
    asset = pool[Math.floor(Math.random() * pool.length)];
  }
  if (kind === 'overheads') state.lastOverhead = asset.file;
  else state.lastBillboard = asset.file;
  return asset;
}

/**
 * @param {AdAsset} asset
 * @param {'billboards'|'overheads'} kind
 * @param {AdManagerSlot} slot
 * @param {string} key
 * @returns {AdManagerBanner}
 */
function deliverAsset(asset, kind, slot, key) {
  releasePlacement(key);

  if (kind === 'overheads') {
    return makeBanner(asset, asset.posterTexture || asset.texture, false);
  }

  if (!asset.isVideo || !asset.videoPlayable) {
    return makeBanner(asset, asset.texture, false);
  }

  /** @type {VideoPlacement} */
  const placement = {
    key,
    asset,
    material: slot.material || null,
    slot: slot.slot || null,
    sOffset: Number.isFinite(slot.sOffset) ? Number(slot.sOffset) : 0
  };
  state.placements.set(key, placement);

  const worldS = slotWorldS(slot);
  const near = worldS == null || (worldS - G.playerS >= -6 && worldS - G.playerS <= AD_VIDEO_ACTIVE_DISTANCE_M);
  if (near && slotVisible(slot) && (asset.playing || countPlayingVideos() < AD_MAX_ACTIVE_VIDEOS)) {
    const videoTexture = ensureVideoTexture(asset);
    if (videoTexture) {
      playVideo(asset);
      return makeBanner(asset, videoTexture, true);
    }
  }
  return makeBanner(asset, asset.posterTexture || asset.texture, false);
}

/** @param {AdManagerSlot} slot @returns {AdManagerBanner | null} */
export function pickBannerForSlot(slot) {
  if (!state.enabled) return null;

  const kind = slot && slot.kind === 'overhead' ? 'overheads' : 'billboards';
  const key = placementKey(slot, kind);

  // Внешний провайдер (будущий Google Play) имеет приоритет и не зависит
  // от доли загруженных файлов.
  const externalPool = state.externalAssets.filter((asset) => asset.kind === kind);
  if (externalPool.length) {
    return deliverAsset(pickRandomAsset(externalPool, kind), kind, slot, key);
  }

  if (Math.random() >= state.uploadedShare) {
    releasePlacement(key);
    return null;
  }

  const pool = kind === 'overheads' ? state.overheads : state.billboards;
  const asset = pickRandomAsset(pool, kind);
  if (!asset) {
    releasePlacement(key);
    return null;
  }
  return deliverAsset(asset, kind, slot, key);
}

/** @returns {{ billboardsLoaded: number, overheadsLoaded: number, billboardsTotal: number, overheadsTotal: number }} */
export function getStats() {
  return {
    billboardsLoaded: state.billboards.length,
    overheadsLoaded: state.overheads.length,
    billboardsTotal: state.billboardsTotal,
    overheadsTotal: state.overheadsTotal
  };
}

/** @param {number} dt */
export function update(dt) {
  const step = Number.isFinite(dt) ? dt : 0;
  state.updateClock += step;
  if (state.updateClock < 0.5) return;
  state.updateClock = 0;

  if (!state.enabled) {
    clearPlacements();
    return;
  }
  updateVideoPlayback();
}
