import { FOLDERS, fileNameFromHref, manifestUrl, sanitizeFileList } from './files.js';
import {
  DISCOVERY_KEY, DISCOVERY_WARNING, FILE_ORIGIN_WARNING, state
} from './store.js';

/** @typedef {import('./store.js').DiscoveryResult} DiscoveryResult */

/** Поиск списка баннеров: manifest, листинг папки, запасной пустой список. */

function openedAsFile() {
  try {
    return location.protocol === 'file:';
  } catch {
    return false;
  }
}

function parseDirectoryListing(text) {
  /** @type {string[]} */
  const names = [];
  const seen = new Set();
  const hrefRe = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match;
  while ((match = hrefRe.exec(text))) {
    const file = fileNameFromHref(match[1] || match[2] || '');
    if (!file) continue;
    const key = file.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(file);
  }
  return names;
}

/** @param {string} text */
function parseJsonListing(text) {
  try {
    const data = JSON.parse(text);
    const raw = Array.isArray(data)
      ? data
      : (data && Array.isArray(data.files) ? data.files : null);
    if (!raw) return [];
    return sanitizeFileList(raw.map((item) => (
      typeof item === 'string' ? item : (item && typeof item.name === 'string' ? item.name : '')
    )));
  } catch {
    return [];
  }
}

function ignoreCacheOnReload() {
  try {
    const nav = /** @type {PerformanceNavigationTiming | undefined} */ (
      /** @type {PerformanceEntry | undefined} */ (performance.getEntriesByType('navigation')[0])
    );
    return !!nav && nav.type === 'reload';
  } catch {
    return false;
  }
}

function clearDiscoveryCache() {
  try {
    sessionStorage.removeItem(DISCOVERY_KEY);
  } catch {
    // sessionStorage может быть недоступен в приватном режиме.
  }
}

/** @returns {DiscoveryResult | null} */
function readDiscoveryCache() {
  if (ignoreCacheOnReload()) {
    clearDiscoveryCache();
    return null;
  }
  try {
    const raw = sessionStorage.getItem(DISCOVERY_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== 1) return null;
    const source = data.source === 'manifest' || data.source === 'listing' || data.source === 'fallback'
      ? data.source
      : 'fallback';
    return {
      source,
      billboards: sanitizeFileList(data.billboards),
      overheads: sanitizeFileList(data.overheads)
    };
  } catch {
    return null;
  }
}

/** @param {DiscoveryResult} result */
function writeDiscoveryCache(result) {
  try {
    sessionStorage.setItem(DISCOVERY_KEY, JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      source: result.source,
      billboards: result.billboards,
      overheads: result.overheads
    }));
  } catch {
    // Без кэша игра тоже работает.
  }
}

async function discoverFromManifest() {
  let response;
  try {
    response = await fetch(manifestUrl(), { cache: 'no-store' });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let data;
  try {
    data = await response.json();
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if (!Array.isArray(data.billboards) && !Array.isArray(data.overheads)) return null;
  /** @type {DiscoveryResult} */
  const result = {
    source: 'manifest',
    billboards: sanitizeFileList(data.billboards),
    overheads: sanitizeFileList(data.overheads)
  };
  return result;
}

/**
 * @param {'billboards'|'overheads'} kind
 * @returns {Promise<string[] | null>}
 */
async function listFolder(kind) {
  let response;
  try {
    response = await fetch(new URL(FOLDERS[kind], document.baseURI).href, { cache: 'no-store' });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let text;
  try {
    text = await response.text();
  } catch {
    return null;
  }
  const fromHtml = parseDirectoryListing(text);
  if (fromHtml.length) return fromHtml;
  return parseJsonListing(text);
}

/** @returns {Promise<DiscoveryResult | null>} */
async function discoverFromListing() {
  const [billboards, overheads] = await Promise.all([
    listFolder('billboards'),
    listFolder('overheads')
  ]);
  if (!billboards && !overheads) return null;
  /** @type {DiscoveryResult} */
  const result = {
    source: 'listing',
    billboards: billboards || [],
    overheads: overheads || []
  };
  if (!result.billboards.length && !result.overheads.length) return null;
  return result;
}

function manifestFromGlobal() {
  try {
    const data = /** @type {any} */ (/** @type {any} */ (window).__BAJAJ_AD_MANIFEST__);
    if (!data || typeof data !== 'object') return null;
    if (!Array.isArray(data.billboards) && !Array.isArray(data.overheads)) return null;
    /** @type {DiscoveryResult} */
    const result = {
      source: 'manifest',
      billboards: sanitizeFileList(data.billboards),
      overheads: sanitizeFileList(data.overheads)
    };
    return (result.billboards.length || result.overheads.length) ? result : null;
  } catch {
    return null;
  }
}

/** @returns {Promise<DiscoveryResult>} */
export async function discover() {
  // fetch к file:// браузер режет CORS и пишет ошибку в консоль ещё до catch.
  // Но локальный manifest.js может положить список в window — это работает и в file://.
  if (openedAsFile()) {
    const fromGlobal = manifestFromGlobal();
    if (fromGlobal) return fromGlobal;
    return { source: 'fallback', billboards: [], overheads: [] };
  }

  const cached = readDiscoveryCache();
  if (cached) return cached;

  const fromManifest = await discoverFromManifest();
  if (fromManifest) {
    writeDiscoveryCache(fromManifest);
    return fromManifest;
  }

  const fromListing = await discoverFromListing();
  if (fromListing) {
    writeDiscoveryCache(fromListing);
    return fromListing;
  }

  /** @type {DiscoveryResult} */
  const fallback = { source: 'fallback', billboards: [], overheads: [] };
  writeDiscoveryCache(fallback);
  return fallback;
}

export function warnDiscoveryOnce() {
  if (state.warnedDiscovery) return;
  state.warnedDiscovery = true;
  console.warn(openedAsFile() ? FILE_ORIGIN_WARNING : DISCOVERY_WARNING);
}
