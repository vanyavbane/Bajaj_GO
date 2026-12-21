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
  tex.anisotropy = Math.min(8, G.renderer.capabilities.getMaxAnisotropy());
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

const plateTexts = [
  'А123ВС 77',
  'В456ЕК 50',
  'Е789МН 99',
  'К321ОР 47',
  'М654СТ 78',
  'Н987УХ 23',
  'О147АВ 116',
  'Р258ВЕ 61',
  'С369КМ 36',
  'Т741НР 52',
];
const plateMatCache = new Map<string, THREE.MeshStandardMaterial>();
/** Материал номера: один на текст, текст детерминирован по id транспорта. */
export function getPlateMat(key = ''): THREE.MeshStandardMaterial {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  const text = plateTexts[hash % plateTexts.length] ?? 'А123ВС 77';
  let mat = plateMatCache.get(text);
  if (!mat) {
    const tex = createCanvasTexture(256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#f5f5f5';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#111111';
      ctx.font = 'bold 38px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 2);
    });
    mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58, metalness: 0.08 });
    plateMatCache.set(text, mat);
  }
  return mat;
}
