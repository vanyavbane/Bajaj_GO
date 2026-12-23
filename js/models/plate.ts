/** Номерные знаки: материал один на текст и цвет, текст — по индексу или id машины. */
import * as THREE from 'three';
import { createCanvasTexture } from '../render/canvasTexture.js';

const TEXTS = [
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
const mats = new Map<string, THREE.MeshStandardMaterial>();

/** Материал ли это номера. */
export function isPlate(mat: THREE.Material | THREE.Material[]): boolean {
  return !Array.isArray(mat) && mat.name === 'plate';
}

export function plateMaterial(index: number, yellow = false): THREE.MeshStandardMaterial {
  const text = TEXTS[index % TEXTS.length]!;
  const key = (yellow ? 'y' : 'w') + text;
  let mat = mats.get(key);
  if (!mat) {
    const map = createCanvasTexture(256, 64, (ctx, w, h) => {
      ctx.fillStyle = yellow ? '#f2c200' : '#f5f5f5';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = yellow ? '#3a2c00' : '#181818';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#111111';
      ctx.font = 'bold 38px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 2);
    });
    mat = new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.1 });
    mat.name = 'plate';
    mats.set(key, mat);
  }
  return mat;
}

/** Номер транспорта игрока: у одного id он всегда один и тот же. */
export function plateFor(id = ''): THREE.MeshStandardMaterial {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return plateMaterial(hash);
}
