/* =========================================================================
 * ОСТАНОВКИ: ТЕКСТУРЫ ЩИТОВ И МАРКЕРОВ
 * -------------------------------------------------------------------------
 * Щит у обочины, иконка и подпись над зоной, сама светящаяся зона. Рисуются
 * на canvas один раз при загрузке (buildStopTextures).
 * ========================================================================= */
import { canvasFont, iconPaths } from '@bajajgo/design';
import type * as THREE from 'three';
import {
  EXIT_HINT_ICONS,
  EXIT_HINT_LABELS,
  EXIT_META,
  EXIT_TYPES,
  type ExitType,
  isHospitalExit,
  isRestaurantExit,
} from '../catalog.js';
import { createCanvasTexture } from '../../render/canvasTexture.js';

export interface StopTextureSet {
  signs: Record<string, THREE.CanvasTexture>;
  zone: THREE.CanvasTexture;
  foodZone: THREE.CanvasTexture;
  icons: Record<string, THREE.CanvasTexture>;
  labels: Record<string, THREE.CanvasTexture>;
}

let textures: StopTextureSet | null = null;

/** Текстуры остановок: после buildStopTextures(). */
export function stopTextures(): StopTextureSet {
  return textures ?? buildStopTextures();
}

/** Уменьшает кегль, пока строка не влезет в отведённую ширину. */
function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  start: number,
  min: number,
  weight: number
): number {
  let size = start;
  while (size > min) {
    ctx.font = canvasFont(weight, size);
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function paintIcon(
  ctx: CanvasRenderingContext2D,
  name: string,
  cx: number,
  cy: number,
  size: number,
  fill: string
): void {
  const paths = iconPaths(name);
  if (!paths.length) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 16, size / 16);
  ctx.fillStyle = fill;
  for (const d of paths) ctx.fill(new Path2D(d));
  ctx.restore();
}

function buildExitSignTexture(type: ExitType): THREE.CanvasTexture {
  const meta = EXIT_META[type];
  return createCanvasTexture(512, 160, (ctx, w, h) => {
    ctx.fillStyle = '#101620';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#486090';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = meta.color || '#c8a05a';
    ctx.fillRect(20, 20, 96, 120);
    ctx.fillStyle = '#101620';
    const badgeSize = fitFontSize(ctx, meta.badge, 82, 26, 16, 900);
    ctx.font = canvasFont(900, badgeSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.badge, 68, 82);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e8eef5';
    const titleSize = fitFontSize(ctx, meta.title, 346, 42, 22, 900);
    ctx.font = canvasFont(900, titleSize);
    ctx.fillText(meta.title, 136, 68);
    ctx.fillStyle = meta.color || '#9cb8d8';
    ctx.font = canvasFont(800, 23);
    ctx.fillText(meta.sub, 136, 108);

    ctx.fillStyle = '#d6e2f1';
    ctx.font = canvasFont(900, 62);
    ctx.textAlign = 'right';
    ctx.fillText('→', w - 26, 104);
  });
}

/** Белая текстура зоны: цвет задаёт material.color (зелёный/жёлтый). */
function buildExitZoneTexture(): THREE.CanvasTexture {
  return createCanvasTexture(256, 288, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w / 2, h / 2, 16, w / 2, h / 2, w * 0.72);
    glow.addColorStop(0, 'rgba(255,255,255,0.10)');
    glow.addColorStop(0.62, 'rgba(255,255,255,0.16)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    roundRectPath(ctx, 18, 18, w - 36, h - 36, 14);
    ctx.fill();

    ctx.shadowColor = 'rgba(255,255,255,0.95)';
    ctx.shadowBlur = 24;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 9;
    roundRectPath(ctx, 18, 18, w - 36, h - 36, 14);
    ctx.stroke();

    ctx.shadowBlur = 10;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    roundRectPath(ctx, 34, 34, w - 68, h - 68, 9);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Шевроны указывают вперёд по ходу движения (к остановке)
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const cy of [h * 0.36, h * 0.5, h * 0.64]) {
      ctx.beginPath();
      ctx.moveTo(w * 0.34, cy + 18);
      ctx.lineTo(w * 0.5, cy - 18);
      ctx.lineTo(w * 0.66, cy + 18);
      ctx.stroke();
    }
  });
}

/** Особая зона ресторанов: скоростной коридор «хватай на ходу» со стрелками и точкой захвата. */
function buildFoodZoneTexture(): THREE.CanvasTexture {
  return createCanvasTexture(256, 288, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // Мягкий коридор-градиент без жёсткого «стоп-прямоугольника».
    const lane = ctx.createLinearGradient(0, 0, w, 0);
    lane.addColorStop(0, 'rgba(255,255,255,0)');
    lane.addColorStop(0.16, 'rgba(255,255,255,0.22)');
    lane.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    lane.addColorStop(0.84, 'rgba(255,255,255,0.22)');
    lane.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lane;
    ctx.fillRect(0, 10, w, h - 20);

    // Боковые скоростные штрихи (коридор выдачи на ходу).
    ctx.shadowColor = 'rgba(255,255,255,0.95)';
    ctx.shadowBlur = 18;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 10;
    ctx.setLineDash([28, 16]);
    for (const x of [24, w - 24]) {
      ctx.beginPath();
      ctx.moveTo(x, 14);
      ctx.lineTo(x, h - 14);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Кольцо точки захвата в центре зоны + скоростные двойные шевроны спереди и сзади.
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 54, 0, Math.PI * 2);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const cy of [h * 0.19, h * 0.81]) {
      ctx.beginPath();
      ctx.moveTo(w * 0.3, cy + 16);
      ctx.lineTo(w * 0.5, cy - 16);
      ctx.lineTo(w * 0.7, cy + 16);
      ctx.stroke();
    }
    paintIcon(ctx, 'basket', w / 2, h / 2, 46, 'rgba(255,255,255,0.95)');
  });
}

function exitAccent(type: ExitType): string {
  const meta = EXIT_META[type];
  if (isRestaurantExit(type)) return meta.color || '#3ce07d';
  if (isHospitalExit(type)) return meta.color || '#e53935';
  return '#ffd24a';
}

function buildExitIconTexture(type: ExitType): THREE.CanvasTexture {
  const color = exitAccent(type);
  const glyph = EXIT_HINT_ICONS[type];
  return createCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.shadowColor = color;
    ctx.shadowBlur = 34;
    ctx.fillStyle = 'rgba(8,14,23,0.9)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    paintIcon(ctx, glyph, w / 2, h / 2, 96, '#f4f7fb');
  });
}

function buildExitLabelTexture(type: ExitType): THREE.CanvasTexture {
  const color = exitAccent(type);
  const title = EXIT_HINT_LABELS[type];
  return createCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(8,14,23,0.82)';
    roundRectPath(ctx, 6, 12, w - 12, h - 24, 20);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    roundRectPath(ctx, 6, 12, w - 12, h - 24, 20);
    ctx.stroke();
    ctx.fillStyle = '#eef7f2';
    const titleSize = fitFontSize(ctx, title, w - 44, 46, 20, 900);
    ctx.font = canvasFont(900, titleSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, h / 2 - 16);
    ctx.fillStyle = color;
    ctx.font = canvasFont(800, 26);
    ctx.fillText(isRestaurantExit(type) ? 'ХВАТАЙ НА ХОДУ!' : 'ДО 50 КМ/Ч', w / 2, h / 2 + 28);
  });
}

/** Все текстуры остановок: строятся один раз, когда сцена уже есть. */
export function buildStopTextures(): StopTextureSet {
  const signs: Record<string, THREE.CanvasTexture> = {};
  const icons: Record<string, THREE.CanvasTexture> = {};
  const labels: Record<string, THREE.CanvasTexture> = {};
  for (const t of EXIT_TYPES) {
    signs[t] = buildExitSignTexture(t);
    icons[t] = buildExitIconTexture(t);
    labels[t] = buildExitLabelTexture(t);
  }
  textures = { signs, zone: buildExitZoneTexture(), foodZone: buildFoodZoneTexture(), icons, labels };
  return textures;
}
