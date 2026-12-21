/** Вода моста и набережной: ровный цвет и светлые штрихи ряби. */
import * as THREE from 'three';
import { fxRandom } from '../engine/random.js';
import { createCanvasTexture } from '../render/canvasTexture.js';

export function waterTexture(color: string, ripple: string, repeatX: number, repeatY: number): THREE.CanvasTexture {
  const paint = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 250; i++) {
      const x = fxRandom() * w;
      const y = fxRandom() * h;
      ctx.strokeStyle = `rgba(${ripple},${0.05 + fxRandom() * 0.15})`;
      ctx.lineWidth = 1 + fxRandom() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 9 + fxRandom() * 32, y + (fxRandom() - 0.5) * 3);
      ctx.stroke();
    }
  };
  const texture = createCanvasTexture(256, 256, paint, repeatX, repeatY);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
