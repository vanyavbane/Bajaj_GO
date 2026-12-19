import type * as THREE from 'three';
import type { AdManagerBanner, AdManagerSlot, AdManagerStats } from '../game-state.d.ts';
import { G } from '../state.js';
import { countPlayingVideos, ensureVideoTexture, pauseVideo, playVideo, updateVideoPlayback } from './playback.js';
import {
  AD_MAX_ACTIVE_VIDEOS, AD_VIDEO_ACTIVE_DISTANCE_M,
  type AdAsset, type AdFolderKind, type VideoPlacement, state
} from './store.js';
import { placementKey, slotVisible, slotWorldS } from './track.js';
import { fxRandom } from '../engine/random.js';

/** Какой баннер встал на щит. Процедурный fallback — это null. */

function releasePlacement(key: string): void {
  const placement = state.placements.get(key);
  if (!placement) return;
  state.placements.delete(key);
  if (placement.asset?.isVideo) {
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

export function clearPlacements(): void {
  for (const key of Array.from(state.placements.keys())) releasePlacement(key);
  for (const asset of state.videoAssets) pauseVideo(asset);
}

function makeBanner(asset: AdAsset, texture: THREE.Texture, isVideo: boolean): AdManagerBanner {
  return {
    texture,
    isVideo,
    videoEl: asset.videoEl || undefined,
    videoTexture: asset.videoTexture || undefined,
    posterTexture: asset.posterTexture || undefined,
    bannerId: asset.bannerId,
    file: asset.file,
    banner: asset as unknown as Record<string, unknown>
  };
}

function pickRandomAsset(pool: AdAsset[], kind: AdFolderKind): AdAsset | null {
  if (!pool.length) return null;
  const lastName = kind === 'overheads' ? state.lastOverhead : state.lastBillboard;
  let asset = pool[Math.floor(fxRandom() * pool.length)];
  for (let attempt = 0; attempt < 4 && pool.length > 1 && asset.file === lastName; attempt += 1) {
    asset = pool[Math.floor(fxRandom() * pool.length)];
  }
  if (kind === 'overheads') state.lastOverhead = asset.file;
  else state.lastBillboard = asset.file;
  return asset;
}

function deliverAsset(asset: AdAsset, kind: AdFolderKind, slot: AdManagerSlot, key: string): AdManagerBanner {
  releasePlacement(key);

  if (kind === 'overheads') {
    return makeBanner(asset, asset.posterTexture || asset.texture, false);
  }

  if (!asset.isVideo || !asset.videoPlayable) {
    return makeBanner(asset, asset.texture, false);
  }

  const placement: VideoPlacement = {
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

export function pickBannerForSlot(slot: AdManagerSlot): AdManagerBanner | null {
  if (!state.enabled) return null;

  const kind: AdFolderKind = slot && slot.kind === 'overhead' ? 'overheads' : 'billboards';
  const key = placementKey(slot, kind);

  // Внешний провайдер (будущий Google Play) имеет приоритет и не зависит
  // от доли загруженных файлов.
  const externalPool = state.externalAssets.filter((asset) => asset.kind === kind);
  if (externalPool.length) {
    const picked = pickRandomAsset(externalPool, kind);
    return picked ? deliverAsset(picked, kind, slot, key) : null;
  }

  if (fxRandom() >= state.uploadedShare) {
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

export function getStats(): AdManagerStats {
  return {
    billboardsLoaded: state.billboards.length,
    overheadsLoaded: state.overheads.length,
    billboardsTotal: state.billboardsTotal,
    overheadsTotal: state.overheadsTotal
  };
}

export function update(dt: number): void {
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
