import type { ExternalAdBanner, ExternalAdProvider } from '../game-state.d.ts';
import { disposeAsset, loadImageAsset, loadVideoAsset } from './media.js';
import { AD_VIDEO_MAX_DURATION_SEC, type AdAsset, type AdFolderKind, bumpVersion, state } from './store.js';

/** Внешний поставщик баннеров. Папочная реклама его не знает. */

function addExternalAsset(asset: AdAsset): void {
  state.externalAssets.push(asset);
  state.externalByBannerId.set(asset.bannerId, asset);
  if (asset.isVideo) state.videoAssets.push(asset);
}

function removeProviderAssets(providerId: string): void {
  const removed = state.externalAssets.filter((asset) => asset.provider && asset.provider.id === providerId);
  for (const asset of removed) {
    const index = state.externalAssets.indexOf(asset);
    if (index >= 0) state.externalAssets.splice(index, 1);
    state.externalByBannerId.delete(asset.bannerId);
    const videoIndex = state.videoAssets.indexOf(asset);
    if (videoIndex >= 0) state.videoAssets.splice(videoIndex, 1);
    for (const [key, placement] of Array.from(state.placements)) {
      if (placement.asset === asset) state.placements.delete(key);
    }
    disposeAsset(asset);
  }
}

async function loadExternalBanner(
  provider: ExternalAdProvider,
  banner: ExternalAdBanner
): Promise<AdAsset | null> {
  if (!banner || banner.enabled === false) return null;
  const id = String(banner.id || '');
  if (!id || !banner.srcUrl) return null;
  const kind: AdFolderKind = banner.kind === 'overhead' ? 'overheads' : 'billboards';
  const meta = {
    external: true,
    provider,
    providerBannerId: id,
    url: banner.srcUrl
  };
  if (banner.type === 'video') {
    if (banner.duration && banner.duration > AD_VIDEO_MAX_DURATION_SEC + 0.1) {
      console.warn(`AdManager: внешнее видео ${id} длиннее ${AD_VIDEO_MAX_DURATION_SEC} с — пропуск`);
      return null;
    }
    return loadVideoAsset(banner.srcUrl, id, kind, meta);
  }
  return loadImageAsset(banner.srcUrl, id, kind, meta);
}

async function refreshProvider(provider: ExternalAdProvider): Promise<void> {
  const token = (state.providerTokens.get(provider.id) || 0) + 1;
  state.providerTokens.set(provider.id, token);

  let banners: ExternalAdBanner[];
  try {
    banners = await provider.getBanners();
  } catch (error) {
    console.warn(`AdManager: внешний провайдер ${provider.id} не отдал баннеры`, error);
    banners = [];
  }

  const next: AdAsset[] = [];
  const list = Array.isArray(banners) ? banners : [];
  for (const banner of list) {
    try {
      const asset = await loadExternalBanner(provider, banner);
      if (asset) next.push(asset);
    } catch (error) {
      console.warn(`AdManager: не удалось загрузить внешний баннер ${banner?.id}`, error);
    }
  }

  if (state.providerTokens.get(provider.id) !== token || !state.providers.has(provider.id)) {
    for (const asset of next) disposeAsset(asset);
    return;
  }

  removeProviderAssets(provider.id);
  for (const asset of next) addExternalAsset(asset);
  bumpVersion();
}

export function registerExternalProvider(provider: ExternalAdProvider): void {
  if (!provider || !provider.id) return;
  state.providers.set(provider.id, provider);
  void refreshProvider(provider);
}

export function unregisterExternalProvider(providerId: string): void {
  if (!providerId) return;
  state.providers.delete(providerId);
  state.providerTokens.delete(providerId);
  removeProviderAssets(providerId);
  bumpVersion();
}

export function reportImpression(bannerId: string): void {
  if (!bannerId) return;
  const asset = state.externalByBannerId.get(bannerId);
  if (!asset || !asset.provider) return;
  try {
    if (asset.provider.onShown) asset.provider.onShown(asset.providerBannerId);
  } catch (error) {
    console.warn('AdManager: onShown внешнего провайдера упал', error);
  }
}

export function reportClick(bannerId: string): void {
  if (!bannerId) return;
  const asset = state.externalByBannerId.get(bannerId);
  if (!asset || !asset.provider) return;
  try {
    if (asset.provider.onClicked) asset.provider.onClicked(asset.providerBannerId);
  } catch (error) {
    console.warn('AdManager: onClicked внешнего провайдера упал', error);
  }
}
