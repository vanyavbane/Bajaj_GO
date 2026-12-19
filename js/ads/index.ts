import type { AdManagerApi } from '../game-state.d.ts';
import { G } from '../state.js';
import { readStorage } from '../storage.js';
import { discover, warnDiscoveryOnce } from './discover.js';
import { loadFolder } from './media.js';
import {
  registerExternalProvider, reportClick, reportImpression, unregisterExternalProvider
} from './providers.js';
import { clearPlacements, getStats, pickBannerForSlot, update } from './slots.js';
import {
  AD_AUTODETECT_ENABLED, AD_UPLOADED_SHARE, type DiscoveryResult, ENABLED_KEY, SHARE_KEY,
  bumpVersion, state
} from './store.js';

/**
 * Реклама из папки AdManager/.
 * Поиск файлов, загрузка, выбор щита, видео и внешний поставщик — отдельные файлы.
 * Игре виден только G.AdManager.
 */

function refreshSettings(): void {
  const wasEnabled = state.enabled;
  const wasShare = state.uploadedShare;

  state.enabled = readStorage(ENABLED_KEY) !== '0';
  const rawShare = readStorage(SHARE_KEY);
  if (rawShare != null && rawShare !== '') {
    const share = Number(rawShare);
    state.uploadedShare = Number.isFinite(share)
      ? Math.max(0, Math.min(1, share))
      : AD_UPLOADED_SHARE;
  } else {
    state.uploadedShare = AD_UPLOADED_SHARE;
  }

  if (wasEnabled !== state.enabled || wasShare !== state.uploadedShare) {
    clearPlacements();
    bumpVersion();
  }

  if (state.enabled && state.initStarted && !state.discoveryStarted && AD_AUTODETECT_ENABLED) {
    startLoading();
  }
}

function registerSettingsListeners(): void {
  refreshSettings();
  if (state.settingsBound) return;
  state.settingsBound = true;
  try {
    addEventListener('storage', (event) => {
      if (event.key === null || event.key === ENABLED_KEY || event.key === SHARE_KEY) {
        refreshSettings();
      }
    });
  } catch {
    // addEventListener есть всегда, но модуль не должен падать на экзотике.
  }
}

async function runDiscoveryAndLoad(): Promise<void> {
  let discovery: DiscoveryResult;
  try {
    discovery = await discover();
  } catch (error) {
    console.warn('AdManager: ошибка обнаружения файлов', error);
    discovery = { source: 'fallback', billboards: [], overheads: [] };
  }

  state.source = discovery.source;
  state.billboardsTotal = discovery.billboards.length;
  state.overheadsTotal = discovery.overheads.length;
  if (state.billboardsTotal + state.overheadsTotal === 0) warnDiscoveryOnce();

  await Promise.all([
    loadFolder('billboards', discovery.billboards),
    loadFolder('overheads', discovery.overheads)
  ]);
  state.ready = true;
}

function startLoading(): void {
  if (state.discoveryStarted) return;
  state.discoveryStarted = true;
  void runDiscoveryAndLoad();
}

function init(): void {
  if (state.initStarted) return;
  state.initStarted = true;
  registerSettingsListeners();
  if (!AD_AUTODETECT_ENABLED || !state.enabled) {
    state.ready = true;
    return;
  }
  startLoading();
}

const api: AdManagerApi = {
  get version() {
    return state.version;
  },
  init,
  pickBannerForSlot,
  getStats,
  registerExternalProvider,
  unregisterExternalProvider,
  reportImpression,
  reportClick,
  registerSettingsListeners,
  update
};

export function initAdManager(): void {
  G.AdManager = api;
  G.updateAdManager = (dt: number) => api.update(dt);
  api.init();
}
