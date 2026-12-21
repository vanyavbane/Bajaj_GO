import { FOLDERS, fileNameFromHref, manifestUrl, sanitizeFileList } from './files.js';
import {
  type AdDiscoverySource,
  type AdFolderKind,
  DISCOVERY_KEY,
  DISCOVERY_WARNING,
  type DiscoveryResult,
  FILE_ORIGIN_WARNING,
  state,
} from './store.js';

/** Поиск списка баннеров: manifest, листинг папки, запасной пустой список. */

function openedAsFile(): boolean {
  try {
    return location.protocol === 'file:';
  } catch {
    return false;
  }
}

function parseDirectoryListing(text: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const hrefRe = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  for (let match = hrefRe.exec(text); match; match = hrefRe.exec(text)) {
    const file = fileNameFromHref(match[1] || match[2] || '');
    if (!file) continue;
    const key = file.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(file);
  }
  return names;
}

function parseJsonListing(text: string): string[] {
  try {
    const data = JSON.parse(text) as unknown;
    const raw = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray((data as { files?: unknown }).files)
        ? (data as { files: unknown[] }).files
        : null;
    if (!raw) return [];
    return sanitizeFileList(
      raw.map((item) =>
        typeof item === 'string'
          ? item
          : item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string'
            ? (item as { name: string }).name
            : ''
      )
    );
  } catch {
    return [];
  }
}

function ignoreCacheOnReload(): boolean {
  try {
    const entry = performance.getEntriesByType('navigation')[0];
    return !!entry && 'type' in entry && (entry as PerformanceNavigationTiming).type === 'reload';
  } catch {
    return false;
  }
}

function clearDiscoveryCache(): void {
  try {
    sessionStorage.removeItem(DISCOVERY_KEY);
  } catch {
    // sessionStorage может быть недоступен в приватном режиме.
  }
}

function readDiscoveryCache(): DiscoveryResult | null {
  if (ignoreCacheOnReload()) {
    clearDiscoveryCache();
    return null;
  }
  try {
    const raw = sessionStorage.getItem(DISCOVERY_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Record<string, unknown> | null;
    if (!data || data.version !== 1) return null;
    const source: AdDiscoverySource =
      data.source === 'manifest' || data.source === 'listing' || data.source === 'fallback' ? data.source : 'fallback';
    return {
      source,
      billboards: sanitizeFileList(data.billboards),
      overheads: sanitizeFileList(data.overheads),
    };
  } catch {
    return null;
  }
}

function writeDiscoveryCache(result: DiscoveryResult): void {
  try {
    sessionStorage.setItem(
      DISCOVERY_KEY,
      JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        source: result.source,
        billboards: result.billboards,
        overheads: result.overheads,
      })
    );
  } catch {
    // Без кэша игра тоже работает.
  }
}

async function discoverFromManifest(): Promise<DiscoveryResult | null> {
  let response: Response;
  try {
    response = await fetch(manifestUrl(), { cache: 'no-store' });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const obj = data as { billboards?: unknown; overheads?: unknown };
  if (!Array.isArray(obj.billboards) && !Array.isArray(obj.overheads)) return null;
  return {
    source: 'manifest',
    billboards: sanitizeFileList(obj.billboards),
    overheads: sanitizeFileList(obj.overheads),
  };
}

async function listFolder(kind: AdFolderKind): Promise<string[] | null> {
  let response: Response;
  try {
    response = await fetch(new URL(FOLDERS[kind], document.baseURI).href, { cache: 'no-store' });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let text: string;
  try {
    text = await response.text();
  } catch {
    return null;
  }
  const fromHtml = parseDirectoryListing(text);
  if (fromHtml.length) return fromHtml;
  return parseJsonListing(text);
}

async function discoverFromListing(): Promise<DiscoveryResult | null> {
  const [billboards, overheads] = await Promise.all([listFolder('billboards'), listFolder('overheads')]);
  if (!billboards && !overheads) return null;
  const result: DiscoveryResult = {
    source: 'listing',
    billboards: billboards || [],
    overheads: overheads || [],
  };
  if (!result.billboards.length && !result.overheads.length) return null;
  return result;
}

function manifestFromGlobal(): DiscoveryResult | null {
  try {
    const data = window.__BAJAJ_AD_MANIFEST__;
    if (!data || typeof data !== 'object') return null;
    if (!Array.isArray(data.billboards) && !Array.isArray(data.overheads)) return null;
    const result: DiscoveryResult = {
      source: 'manifest',
      billboards: sanitizeFileList(data.billboards),
      overheads: sanitizeFileList(data.overheads),
    };
    return result.billboards.length || result.overheads.length ? result : null;
  } catch {
    return null;
  }
}

export async function discover(): Promise<DiscoveryResult> {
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

  const fallback: DiscoveryResult = { source: 'fallback', billboards: [], overheads: [] };
  writeDiscoveryCache(fallback);
  return fallback;
}

export function warnDiscoveryOnce(): void {
  if (state.warnedDiscovery) return;
  state.warnedDiscovery = true;
  console.warn(openedAsFile() ? FILE_ORIGIN_WARNING : DISCOVERY_WARNING);
}
