import * as THREE from 'three';
import { cachedMaterial, cachedTexture } from './shared.js';

/** Процедурные Canvas-текстуры постеров и перфопанели гаража. */

/** Синий постер: тёмно-синий фон, сетка, силуэт мотоцикла, надпись «MOTO SERVICE». */
function drawBluePoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0d2140');
  grad.addColorStop(1, '#123a6b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120, 170, 230, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#0a1626';
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.62, w * 0.13, 0, Math.PI * 2);
  ctx.arc(w * 0.7, h * 0.62, w * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7fb2e8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.3, h * 0.62);
  ctx.lineTo(w * 0.48, h * 0.42);
  ctx.lineTo(w * 0.62, h * 0.42);
  ctx.lineTo(w * 0.7, h * 0.62);
  ctx.stroke();
  ctx.strokeRect(w * 0.24, h * 0.36, w * 0.2, h * 0.1);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(10, 22, 38, ${(0.1 + rand() * 0.25).toFixed(2)})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
  }
  ctx.fillStyle = '#dbe9fb';
  ctx.font = `bold ${Math.round(w * 0.09)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('MOTO SERVICE', w / 2, h * 0.9);
}

/** Большой синий постер с ретро-автомобилем: небо-градиент, закат, силуэт купе. */
function drawRetroCarPoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#0e2a52');
  sky.addColorStop(0.7, '#2a5fa8');
  sky.addColorStop(1, '#d98e3f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f2b45e';
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.5, w * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#151a22';
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  ctx.fillStyle = '#0b0e14';
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.62);
  ctx.lineTo(w * 0.2, h * 0.52);
  ctx.lineTo(w * 0.42, h * 0.46);
  ctx.lineTo(w * 0.66, h * 0.46);
  ctx.lineTo(w * 0.86, h * 0.55);
  ctx.lineTo(w * 0.88, h * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1c2129';
  ctx.beginPath();
  ctx.arc(w * 0.24, h * 0.62, w * 0.07, 0, Math.PI * 2);
  ctx.arc(w * 0.74, h * 0.62, w * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9d4de';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.6);
  ctx.lineTo(w * 0.86, h * 0.6);
  ctx.stroke();
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(8, 12, 20, ${(0.1 + rand() * 0.3).toFixed(2)})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
  }
  ctx.fillStyle = '#f3d9b4';
  ctx.font = `bold ${Math.round(w * 0.11)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('RETRO 68', w / 2, h * 0.92);
}

/** Зелёный постер: градиент, гаечный ключ, надпись «SERVICE». */
function drawGreenPoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#1d5c2a');
  grad.addColorStop(1, '#2e7d3e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#dfe8dc';
  ctx.lineWidth = Math.round(w * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.28, h * 0.72);
  ctx.lineTo(w * 0.66, h * 0.3);
  ctx.stroke();
  ctx.lineWidth = Math.round(w * 0.07);
  ctx.beginPath();
  ctx.arc(w * 0.68, h * 0.27, w * 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.66, w * 0.1, 0, Math.PI * 1.2, true);
  ctx.stroke();
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = `rgba(12, 40, 18, ${(0.1 + rand() * 0.3).toFixed(2)})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
  }
  ctx.fillStyle = '#e8f2e4';
  ctx.font = `bold ${Math.round(w * 0.11)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SERVICE', w / 2, h * 0.92);
}

/** Оранжево-красный постер: вертикальный градиент, диагональные полосы, «SPEED». */
function drawOrangePoster(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#e8641c');
  grad.addColorStop(1, '#a8281a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255, 220, 160, 0.25)';
  ctx.lineWidth = Math.round(w * 0.05);
  for (let i = -4; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * w * 0.22, 0);
    ctx.lineTo(i * w * 0.22 + h * 0.6, h);
    ctx.stroke();
  }
  ctx.fillStyle = '#5c120c';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += w * 0.08) {
    ctx.lineTo(x + w * 0.04, h * (0.72 + rand() * 0.16));
    ctx.lineTo(x + w * 0.08, h);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe6c4';
  ctx.font = `bold ${Math.round(w * 0.16)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SPEED', w / 2, h * 0.4);
}

/** Перфорированная панель: тёмный металл с регулярной сеткой отверстий. */
function drawPerforated(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#1b1e22';
  ctx.fillRect(0, 0, w, h);
  const step = Math.round(w / 12);
  for (let y = step / 2; y < h; y += step) {
    const offset = Math.floor(y / step) % 2 === 1 ? step / 2 : 0;
    for (let x = offset; x < w; x += step) {
      ctx.fillStyle = '#0a0c0e';
      ctx.beginPath();
      ctx.arc(x, y, step * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(140, 150, 160, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

export const bluePosterTex = (key: string, seed: number): THREE.CanvasTexture =>
  cachedTexture(key, 256, 384, true, seed, drawBluePoster);

export const retroCarPosterTex = (): THREE.CanvasTexture =>
  cachedTexture('poster.retro', 384, 512, true, 41, drawRetroCarPoster);

export const greenPosterTex = (): THREE.CanvasTexture =>
  cachedTexture('poster.green', 256, 384, true, 71, drawGreenPoster);

export const orangePosterTex = (): THREE.CanvasTexture =>
  cachedTexture('poster.orange', 256, 384, true, 61, drawOrangePoster);

export const perforatedMaterial = (): THREE.MeshStandardMaterial =>
  cachedMaterial('props.perforated', () => {
    const map = cachedTexture('props.perforated', 256, 256, true, 3, drawPerforated);
    return new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.6 });
  });
