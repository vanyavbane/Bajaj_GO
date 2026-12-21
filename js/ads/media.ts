import * as THREE from 'three';
import { FOLDERS, assetUrl, isVideoFile } from './files.js';
import { pauseVideo } from './playback.js';
import {
  AD_VIDEO_MAX_DURATION_SEC,
  AD_VIDEO_MAX_RESOLUTION,
  AD_VIDEO_MAX_SIZE_MB,
  type AdAsset,
  type AdFolderKind,
  type AssetMeta,
  bumpVersion,
  state,
} from './store.js';

/** Картинки и видео: загрузка, постер, выгрузка. Выбор щита сюда не входит. */

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(`timeout: ${label}`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    window.clearTimeout(timer);
  });
}

function waitForMediaEvent(target: EventTarget, okEvent: string, timeoutMs: number, errorLabel: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onDone = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(`${errorLabel}: ${okEvent}`));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`timeout: ${okEvent}`));
    }, timeoutMs);
    function cleanup(): void {
      window.clearTimeout(timer);
      target.removeEventListener(okEvent, onDone);
      target.removeEventListener('error', onError);
    }
    target.addEventListener(okEvent, onDone, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

function makeBannerId(file: string, meta: AssetMeta | null | undefined): string {
  if (meta?.external && meta.provider) {
    return `${meta.provider.id}:${meta.providerBannerId || file}`;
  }
  return file;
}

function createFallbackPoster(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#141a26');
    gradient.addColorStop(0.55, '#243656');
    gradient.addColorStop(1, '#20242c');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#d9a878';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    ctx.fillStyle = '#d9a878';
    ctx.font = '900 38px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('ВИДЕО', canvas.width / 2, 124);
    ctx.fillStyle = '#e8eef5';
    ctx.font = '700 20px Arial';
    const text = String(label || '').slice(0, 42);
    ctx.fillText(text, canvas.width / 2, 166);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function textureFromDataUrl(dataUrl: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      dataUrl,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        resolve(texture);
      },
      undefined,
      reject
    );
  });
}

async function createVideoPoster(
  video: HTMLVideoElement,
  file: string
): Promise<{ texture: THREE.Texture; playable: boolean }> {
  try {
    if (video.readyState < 2) {
      await waitForMediaEvent(video, 'loadeddata', 6000, 'media error');
    }
    const target = Math.min(0.2, Math.max(0.01, (video.duration || 0) * 0.02));
    if (Math.abs(video.currentTime - target) > 0.001) {
      video.currentTime = target;
      await waitForMediaEvent(video, 'seeked', 6000, 'media error');
    }
    const width = Math.min(video.videoWidth || 1024, 1024);
    const height = Math.max(1, Math.round((width * (video.videoHeight || 576)) / (video.videoWidth || 1024)));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d недоступен');
    ctx.drawImage(video, 0, 0, width, height);
    // toDataURL заодно проверяет, не «испорчен» ли canvas cross-origin видео.
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return { texture: await textureFromDataUrl(dataUrl), playable: true };
  } catch (error) {
    console.warn(`AdManager: не удалось взять кадр видео ${file}, показываю постер-заглушку`, error);
    return { texture: createFallbackPoster(file), playable: false };
  }
}

async function remoteFileSize(url: string): Promise<number | null> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    if (!response.ok) return null;
    const raw = response.headers.get('content-length');
    if (!raw) return null;
    const size = Number(raw);
    return Number.isFinite(size) && size > 0 ? size : null;
  } catch {
    return null;
  }
}

export async function loadImageAsset(
  url: string,
  file: string,
  kind: AdFolderKind,
  meta?: AssetMeta | null
): Promise<AdAsset | null> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.src = url;
  if (typeof image.decode === 'function') {
    await withTimeout(image.decode(), 15000, `decode ${file}`);
  } else {
    await waitForMediaEvent(image, 'load', 15000, 'image error');
  }

  const texture = new THREE.Texture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return {
    file,
    url,
    kind,
    isVideo: false,
    videoPlayable: false,
    texture,
    posterTexture: null,
    videoEl: null,
    videoTexture: null,
    duration: 0,
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
    lastActive: 0,
    playing: false,
    external: !!meta?.external,
    provider: meta?.provider || null,
    providerBannerId: meta?.providerBannerId || '',
    bannerId: makeBannerId(file, meta),
    disabled: false,
  };
}

export async function loadVideoAsset(
  url: string,
  file: string,
  kind: AdFolderKind,
  meta?: AssetMeta | null
): Promise<AdAsset | null> {
  const size = await remoteFileSize(url);
  if (size != null && size > AD_VIDEO_MAX_SIZE_MB * 1024 * 1024) {
    console.warn(`AdManager: видео ${file} больше ${AD_VIDEO_MAX_SIZE_MB} МБ — пропуск`);
    return null;
  }

  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.volume = 0;
  video.playsInline = true;
  video.loop = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = url;
  video.load();

  try {
    await waitForMediaEvent(video, 'loadedmetadata', 10000, 'media error');
    if (!(video.duration > 0) || !Number.isFinite(video.duration)) {
      console.warn(`AdManager: у видео ${file} нет корректной длительности — пропуск`);
      return null;
    }
    if (video.duration > AD_VIDEO_MAX_DURATION_SEC + 0.1) {
      console.warn(`AdManager: видео ${file} длиннее ${AD_VIDEO_MAX_DURATION_SEC} с — пропуск`);
      return null;
    }
    if (video.videoWidth > AD_VIDEO_MAX_RESOLUTION || video.videoHeight > AD_VIDEO_MAX_RESOLUTION) {
      console.warn(`AdManager: видео ${file} больше ${AD_VIDEO_MAX_RESOLUTION} px по стороне — пропуск`);
      return null;
    }

    const poster = await createVideoPoster(video, file);
    return {
      file,
      url,
      kind,
      isVideo: true,
      videoPlayable: poster.playable,
      texture: poster.texture,
      posterTexture: poster.texture,
      videoEl: video,
      videoTexture: null,
      duration: video.duration,
      width: video.videoWidth,
      height: video.videoHeight,
      lastActive: 0,
      playing: false,
      external: !!meta?.external,
      provider: meta?.provider || null,
      providerBannerId: meta?.providerBannerId || '',
      bannerId: makeBannerId(file, meta),
      disabled: false,
    };
  } catch (error) {
    console.warn(`AdManager: не удалось загрузить ${file}`, error);
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // Элемент и так не используется.
    }
    return null;
  }
}

async function loadAsset(kind: AdFolderKind, file: string, meta?: AssetMeta | null): Promise<AdAsset | null> {
  const url = meta?.url || assetUrl(FOLDERS[kind], file);
  if (isVideoFile(file)) return loadVideoAsset(url, file, kind, meta);
  return loadImageAsset(url, file, kind, meta);
}

async function runWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  if (!items.length) return;
  let next = 0;
  const runners = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: runners }, async () => {
      while (next < items.length) {
        const item = items[next];
        next += 1;
        await worker(item);
      }
    })
  );
}

export async function loadFolder(kind: AdFolderKind, files: string[]): Promise<void> {
  const list = kind === 'billboards' ? state.billboards : state.overheads;
  await runWithConcurrency(files, 3, async (file) => {
    try {
      const asset = await loadAsset(kind, file, null);
      if (!asset) return;
      if (list.some((item) => item.file === file)) return;
      list.push(asset);
      if (asset.isVideo) state.videoAssets.push(asset);
      bumpVersion();
    } catch (error) {
      console.warn(`AdManager: не удалось загрузить ${file}`, error);
    }
  });
}

export function disposeAsset(asset: AdAsset): void {
  pauseVideo(asset);
  const disposed = new Set<THREE.Texture>();
  for (const texture of [asset.texture, asset.posterTexture, asset.videoTexture]) {
    if (texture && !disposed.has(texture)) {
      disposed.add(texture);
      texture.dispose();
    }
  }
  const video = asset.videoEl;
  if (video) {
    try {
      video.removeAttribute('src');
      video.load();
    } catch {
      // Элемент уже выгружен.
    }
  }
}
