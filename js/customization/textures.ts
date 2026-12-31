/* =========================================================================
 * КАСТОМИЗАЦИЯ: КЭШ ТЕКСТУР НАКЛЕЕК И ПРОТЕКТОРА
 * -------------------------------------------------------------------------
 * Оборачивает 2D-рисунки из stickerArt.ts в CanvasTexture/dataURL и строит
 * текстуры протектора шин.
 * ========================================================================= */
import type * as THREE from 'three';
import { createCanvasTexture } from '../render/canvasTexture.js';
import type { TireOption } from './catalog.js';
import { drawStickerArt } from './stickerArt.js';

const stickerTextureCache = new Map<string, THREE.CanvasTexture>();
const treadTextureCache = new Map<TireOption['tread'], THREE.CanvasTexture>();
const stickerDataUrlCache = new Map<string, string>();

/** Превью наклейки для плитки в интерфейсе: тот же рисунок, без текстурной обёртки. */
export function stickerDataUrl(stickerId: string, size = 96): string {
  const key = `${stickerId}:${size}`;
  const cached = stickerDataUrlCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawStickerArt(ctx, size, size, stickerId);
  const url = canvas.toDataURL('image/png');
  stickerDataUrlCache.set(key, url);
  return url;
}

export function makeStickerTexture(stickerId: string): THREE.CanvasTexture {
  const cached = stickerTextureCache.get(stickerId);
  if (cached) return cached;
  const tex = createCanvasTexture(256, 256, (ctx, w, h) => drawStickerArt(ctx, w, h, stickerId), 1, 1, true);
  tex.needsUpdate = true;
  stickerTextureCache.set(stickerId, tex);
  return tex;
}

export function getTreadTexture(kind: TireOption['tread']): THREE.CanvasTexture {
  const cached = treadTextureCache.get(kind);
  if (cached) return cached;
  const tex = createCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#1a1d22';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0b0d10';
      if (kind === 'sport') {
        for (let y = 0; y < h; y += 18) ctx.fillRect(0, y, w, 5);
        for (let y = 4; y < h; y += 36) {
          for (let x = -20; x < w + 20; x += 28) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(-0.35);
            ctx.fillRect(0, 0, 18, 5);
            ctx.restore();
          }
        }
      } else if (kind === 'offroad') {
        for (let y = -10; y < h + 10; y += 20) {
          for (let x = -10; x < w + 10; x += 24) {
            ctx.save();
            ctx.translate(x + ((y / 20) % 2) * 10, y);
            ctx.rotate(0.45);
            ctx.fillRect(-8, -4, 16, 8);
            ctx.restore();
          }
        }
        ctx.strokeStyle = '#2a2f36';
        ctx.lineWidth = 2;
        for (let y = 8; y < h; y += 20) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
      } else {
        for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 4);
        for (let y = 6; y < h; y += 32) for (let x = 6; x < w; x += 22) ctx.fillRect(x, y, 6, 4);
      }
    },
    2,
    2,
    true
  );
  tex.needsUpdate = true;
  treadTextureCache.set(kind, tex);
  return tex;
}
