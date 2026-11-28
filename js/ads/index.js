import { G } from '../state.js';
import { discover, warnDiscoveryOnce } from './discover.js';
import { loadFolder } from './media.js';
import {
  registerExternalProvider, reportClick, reportImpression, unregisterExternalProvider
} from './providers.js';
import { clearPlacements, getStats, pickBannerForSlot, update } from './slots.js';
import {
  AD_AUTODETECT_ENABLED, AD_UPLOADED_SHARE, ENABLED_KEY, SHARE_KEY,
  bumpVersion, state
} from './store.js';

/** @typedef {import('./store.js').DiscoveryResult} DiscoveryResult */

/**
 * Реклама из папки AdManager/.
 * Поиск файлов, загрузка, выбор щита, видео и внешний поставщик — отдельные файлы.
 * Игре виден только G.AdManager.
 */

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function refreshSettings() {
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

function registerSettingsListeners() {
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

async function runDiscoveryAndLoad() {
  /** @type {DiscoveryResult} */
  let discovery;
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

function startLoading() {
  if (state.discoveryStarted) return;
  state.discoveryStarted = true;
  void runDiscoveryAndLoad();
}

function init() {
  if (state.initStarted) return;
  state.initStarted = true;
  registerSettingsListeners();
  if (!AD_AUTODETECT_ENABLED || !state.enabled) {
    state.ready = true;
    return;
  }
  startLoading();
}

/** @type {import('../game-state.d.ts').AdManagerApi} */
const api = {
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

export function initAdManager() {
  G.AdManager = api;
  G.updateAdManager = (dt) => api.update(dt);
  api.init();
}
