/** Имена файлов и адреса папки AdManager/. Сеть здесь не ходит. */

export const MANIFEST_PATH = 'AdManager/manifest.json';

export const FOLDERS = {
  billboards: 'AdManager/billboards/',
  overheads: 'AdManager/overheads/'
};

const IMAGE_RE = /\.(?:jpe?g|png|webp)$/i;
const VIDEO_RE = /\.(?:mp4|webm)$/i;

export function isSupportedFile(name) {
  return IMAGE_RE.test(name) || VIDEO_RE.test(name);
}

export function isVideoFile(name) {
  return VIDEO_RE.test(name);
}

export function assetUrl(folder, file) {
  return new URL(folder + encodeURIComponent(file), document.baseURI).href;
}

export function manifestUrl() {
  return new URL(MANIFEST_PATH, document.baseURI).href;
}

export function sanitizeFileName(item) {
  if (typeof item !== 'string') return null;
  let value = item.trim();
  if (!value) return null;
  value = value.split('\\').pop() || '';
  value = value.split('/').pop() || '';
  try {
    value = decodeURIComponent(value);
  } catch {
    // Оставляем имя как есть: decodeURIComponent падает на одиночном `%`.
  }
  value = value.split('?')[0].split('#')[0];
  return isSupportedFile(value) ? value : null;
}

/** @param {any} raw */
export function sanitizeFileList(raw) {
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    const file = sanitizeFileName(item);
    if (!file) continue;
    const key = file.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(file);
  }
  return out;
}

/** @param {string} href */
export function fileNameFromHref(href) {
  if (!href) return null;
  try {
    const url = new URL(href, document.baseURI);
    return sanitizeFileName(url.pathname);
  } catch {
    return sanitizeFileName(href);
  }
}
