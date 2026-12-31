import * as THREE from 'three';
import { G } from '../state.js';

/* Текстуры, нарисованные на canvas. Рендерер нужен к моменту вызова (анизотропия). */

/** Текстура, нарисованная на canvas: мипмапы, анизотропия по рендереру, sRGB. */
export function createCanvasTexture(
  w: number,
  h: number,
  drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  isSRGB = true
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Нет 2D-контекста для текстуры');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const maxAniso = G.renderer?.capabilities?.getMaxAnisotropy?.() ?? 1;
  tex.anisotropy = Math.min(8, maxAniso);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}
