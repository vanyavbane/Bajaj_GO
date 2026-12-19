/** Общие константы и состояние рекламы. Остальные файлы папки только читают и пишут его. */
import type * as THREE from 'three';
import type { AdManagerSlot, ExternalAdProvider } from '../game-state.d.ts';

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

export type AdFolderKind = 'billboards' | 'overheads';
export type AdDiscoverySource = 'manifest' | 'listing' | 'fallback';

export interface AdAsset {
  file: string;
  url: string;
  kind: AdFolderKind;
  isVideo: boolean;
  videoPlayable: boolean;
  texture: THREE.Texture;
  posterTexture: THREE.Texture | null;
  videoEl: HTMLVideoElement | null;
  videoTexture: THREE.VideoTexture | null;
  duration: number;
  width: number;
  height: number;
  lastActive: number;
  playing: boolean;
  external: boolean;
  provider: ExternalAdProvider | null;
  providerBannerId: string;
  bannerId: string;
  disabled: boolean;
}

export interface VideoPlacement {
  key: string;
  asset: AdAsset;
  material: THREE.MeshStandardMaterial | null;
  slot: AdManagerSlot['slot'] | null;
  sOffset: number;
}

export interface AssetMeta {
  external?: boolean;
  provider?: ExternalAdProvider | null;
  providerBannerId?: string;
  url?: string;
}

export interface DiscoveryResult {
  source: AdDiscoverySource;
  billboards: string[];
  overheads: string[];
}

export interface AdState {
  initStarted: boolean;
  discoveryStarted: boolean;
  ready: boolean;
  enabled: boolean;
  uploadedShare: number;
  source: AdDiscoverySource;
  version: number;
  warnedDiscovery: boolean;
  billboardsTotal: number;
  overheadsTotal: number;
  billboards: AdAsset[];
  overheads: AdAsset[];
  videoAssets: AdAsset[];
  externalAssets: AdAsset[];
  externalByBannerId: Map<string, AdAsset>;
  providers: Map<string, ExternalAdProvider>;
  providerTokens: Map<string, number>;
  placements: Map<string, VideoPlacement>;
  settingsBound: boolean;
  updateClock: number;
  lastBillboard: string;
  lastOverhead: string;
}

export const state: AdState = {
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

export const materialIds = new WeakMap<object, number>();
export let materialIdSeq = 0;

export function bumpVersion(): void {
  state.version += 1;
}

export function materialId(material: THREE.Material | null | undefined): string {
  if (!material) return 'none';
  let id = materialIds.get(material);
  if (!id) {
    materialIdSeq += 1;
    id = materialIdSeq;
    materialIds.set(material, id);
  }
  return String(id);
}
