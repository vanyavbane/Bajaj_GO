/** Общие константы и состояние рекламы. Остальные файлы папки только читают и пишут его. */

import * as THREE from 'three';

export const AD_UPLOADED_SHARE = 1.0;          // 0..1 — доля загруженных материалов в показе
export const AD_MAX_ACTIVE_VIDEOS = 2;         // максимум одновременно воспроизводимых видео
export const AD_VIDEO_MAX_DURATION_SEC = 10;   // лимит длительности видео
export const AD_VIDEO_MAX_SIZE_MB = 10;        // лимит размера видео
export const AD_VIDEO_MAX_RESOLUTION = 1024;   // макс. ширина видео по горизонтали
export const AD_VIDEO_ACTIVE_DISTANCE_M = 120; // дистанция, на которой видео воспроизводится
export const AD_AUTODETECT_ENABLED = true;     // включить автообнаружение файлов

export const DISCOVERY_KEY = 'bajajGO_adManagerDiscovery';
export const ENABLED_KEY = 'bajajGO_adEnabled';
export const SHARE_KEY = 'bajajGO_adUploadedShare';

export const DISCOVERY_WARNING = 'AdManager: не удалось обнаружить файлы рекламы. '
  + 'Создайте AdManager/manifest.json со списком файлов (см. AdManager/README.txt). '
  + 'Игра продолжит работу с процедурной рекламой.';

export const FILE_ORIGIN_WARNING = 'AdManager: страница открыта через file://. '
  + 'Браузер не читает AdManager/manifest.json и папки. '
  + 'Запустите игру через HTTP (npm run dev или python -m http.server в dist/). '
  + 'Пока остаётся процедурная реклама.';

/** @typedef {import('../game-state.d.ts').ExternalAdProvider} ExternalAdProvider */
/** @typedef {import('../game-state.d.ts').ExternalAdBanner} ExternalAdBanner */
/** @typedef {import('../game-state.d.ts').AdManagerSlot} AdManagerSlot */
/** @typedef {import('../game-state.d.ts').AdManagerBanner} AdManagerBanner */

/**
 * @typedef {Object} AdAsset
 * @property {string} file
 * @property {string} url
 * @property {'billboards'|'overheads'} kind
 * @property {boolean} isVideo
 * @property {boolean} videoPlayable
 * @property {THREE.Texture} texture
 * @property {THREE.Texture | null} posterTexture
 * @property {HTMLVideoElement | null} videoEl
 * @property {THREE.VideoTexture | null} videoTexture
 * @property {number} duration
 * @property {number} width
 * @property {number} height
 * @property {number} lastActive
 * @property {boolean} playing
 * @property {boolean} external
 * @property {ExternalAdProvider | null} provider
 * @property {string} providerBannerId
 * @property {string} bannerId
 * @property {boolean} disabled
 */

/**
 * @typedef {Object} VideoPlacement
 * @property {string} key
 * @property {AdAsset} asset
 * @property {THREE.MeshStandardMaterial | null} material
 * @property {any} slot
 * @property {number} sOffset
 */

/**
 * @typedef {Object} AssetMeta
 * @property {boolean} [external]
 * @property {ExternalAdProvider | null} [provider]
 * @property {string} [providerBannerId]
 * @property {string} [url]
 */

/**
 * @typedef {Object} DiscoveryResult
 * @property {'manifest'|'listing'|'fallback'} source
 * @property {string[]} billboards
 * @property {string[]} overheads
 */

/**
 * @typedef {Object} AdState
 * @property {boolean} initStarted
 * @property {boolean} discoveryStarted
 * @property {boolean} ready
 * @property {boolean} enabled
 * @property {number} uploadedShare
 * @property {'manifest'|'listing'|'fallback'} source
 * @property {number} version
 * @property {boolean} warnedDiscovery
 * @property {number} billboardsTotal
 * @property {number} overheadsTotal
 * @property {AdAsset[]} billboards
 * @property {AdAsset[]} overheads
 * @property {AdAsset[]} videoAssets
 * @property {AdAsset[]} externalAssets
 * @property {Map<string, AdAsset>} externalByBannerId
 * @property {Map<string, ExternalAdProvider>} providers
 * @property {Map<string, number>} providerTokens
 * @property {Map<string, VideoPlacement>} placements
 * @property {boolean} settingsBound
 * @property {number} updateClock
 * @property {string} lastBillboard
 * @property {string} lastOverhead
 */

/** @type {AdState} */
export const state = {
  initStarted: false,
  discoveryStarted: false,
  ready: false,
  enabled: true,
  uploadedShare: AD_UPLOADED_SHARE,
  source: 'fallback',
  version: 0,
  warnedDiscovery: false,
  billboardsTotal: 0,
  overheadsTotal: 0,
  billboards: [],
  overheads: [],
  videoAssets: [],
  externalAssets: [],
  externalByBannerId: new Map(),
  providers: new Map(),
  providerTokens: new Map(),
  placements: new Map(),
  settingsBound: false,
  updateClock: 0,
  lastBillboard: '',
  lastOverhead: ''
};

export const materialIds = new WeakMap();
export let materialIdSeq = 0;

export function bumpVersion() {
  state.version += 1;
}

/** @param {any} material */
export function materialId(material) {
  if (!material) return 'none';
  let id = materialIds.get(material);
  if (!id) {
    materialIdSeq += 1;
    id = materialIdSeq;
    materialIds.set(material, id);
  }
  return String(id);
}
