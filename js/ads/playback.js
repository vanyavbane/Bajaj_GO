import * as THREE from 'three';
import { G } from '../state.js';
import { AD_MAX_ACTIVE_VIDEOS, AD_VIDEO_ACTIVE_DISTANCE_M, state } from './store.js';
import { placementVisible, placementWorldS } from './track.js';

/** @typedef {import('./store.js').AdAsset} AdAsset */
/** @typedef {import('./store.js').VideoPlacement} VideoPlacement */

/** Воспроизведение ближайших видео. Дальние щиты держат постер. */

export function swapMaterialMap(material, texture) {
  if (!material || !texture) return;
  if (material.map === texture) return;
  material.map = texture;
  material.needsUpdate = true;
}

/** @param {AdAsset} asset */
export function ensureVideoTexture(asset) {
  if (!asset.videoEl) return null;
  if (!asset.videoTexture) {
    const texture = new THREE.VideoTexture(asset.videoEl);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    asset.videoTexture = texture;
  }
  return asset.videoTexture;
}

/** @param {AdAsset} asset */
export function playVideo(asset) {
  const video = asset.videoEl;
  if (!video) return;
  video.muted = true;
  video.volume = 0;
  asset.playing = true;
  asset.lastActive = performance.now();
  try {
    const started = video.play();
    if (started && typeof started.catch === 'function') {
      started.catch(() => {
        asset.playing = false;
      });
    }
  } catch {
    asset.playing = false;
  }
}

/** @param {AdAsset} asset */
export function pauseVideo(asset) {
  const video = asset.videoEl;
  asset.playing = false;
  if (!video) return;
  try {
    if (!video.paused) video.pause();
  } catch {
    // Видео могло быть выгружено браузером — это не ошибка игры.
  }
}

export function countPlayingVideos() {
  let count = 0;
  for (const asset of state.videoAssets) {
    if (asset.playing) count += 1;
  }
  return count;
}

/** @param {VideoPlacement} placement */
function showPoster(placement) {
  swapMaterialMap(placement.material, placement.asset.posterTexture || placement.asset.texture);
}

export function updateVideoPlayback() {
  /** @type {{ placement: VideoPlacement, ahead: number }[]} */
  const candidates = [];
  for (const placement of state.placements.values()) {
    const asset = placement.asset;
    if (!asset || !asset.isVideo || !asset.videoPlayable) continue;
    if (!placement.material) continue;
    if (!placementVisible(placement)) continue;
    const worldS = placementWorldS(placement);
    if (worldS == null) continue;
    const ahead = worldS - G.playerS;
    if (ahead < -6 || ahead > AD_VIDEO_ACTIVE_DISTANCE_M) continue;
    candidates.push({ placement, ahead });
  }
  candidates.sort((a, b) => a.ahead - b.ahead);

  /** @type {Set<AdAsset>} */
  const active = new Set();
  for (const { placement } of candidates) {
    const asset = placement.asset;
    if (!active.has(asset) && active.size >= AD_MAX_ACTIVE_VIDEOS) {
      showPoster(placement);
      continue;
    }
    const videoTexture = ensureVideoTexture(asset);
    if (!videoTexture) {
      showPoster(placement);
      continue;
    }
    active.add(asset);
    playVideo(asset);
    swapMaterialMap(placement.material, videoTexture);
  }

  for (const placement of state.placements.values()) {
    const asset = placement.asset;
    if (!asset || !asset.isVideo) continue;
    if (!active.has(asset)) showPoster(placement);
  }

  for (const asset of state.videoAssets) {
    if (!active.has(asset)) pauseVideo(asset);
  }
  const now = performance.now();
  for (const asset of active) {
    if (asset.videoTexture) asset.videoTexture.needsUpdate = true;
    asset.lastActive = now;
  }
}
