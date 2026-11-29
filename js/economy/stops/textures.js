/* =========================================================================
 * ОСТАНОВКИ: ТЕКСТУРЫ ЩИТОВ И МАРКЕРОВ
 * -------------------------------------------------------------------------
 * Щит у обочины, иконка и подпись над зоной, сама светящаяся зона. Рисуются
 * на canvas один раз при загрузке (buildStopTextures).
 * ========================================================================= */
import { iconPaths } from '@bajajgo/design';
import { G } from '../../state.js';
import { EXIT_HINT_ICONS, EXIT_HINT_LABELS, EXIT_META, EXIT_TYPES, isRestaurantExit } from '../catalog.js';

let textures = null;

/** Текстуры остановок: после buildStopTextures(). */
export function stopTextures() {
  return textures;
}

/** Уменьшает кегль, пока строка не влезет в отведённую ширину. */
function fitFontSize(ctx, text, maxWidth, start, min, weight) {
  let size = start;
  while (size > min) {
    ctx.font = `${weight} ${size}px system-ui,Segoe UI,Arial`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function roundRectPath(ctx, x, y, w, h, r) {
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

function paintIcon(ctx, name, cx, cy, size, fill) {
  const paths = iconPaths(name);
  if (!paths.length) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 16, size / 16);
  ctx.fillStyle = fill;
  for (const d of paths) ctx.fill(new Path2D(d));
  ctx.restore();
}

function buildExitSignTexture(type, side) {
  const meta = EXIT_META[type];
  return G.createCanvasTexture(512, 160, (ctx, w, h) => {
    ctx.fillStyle = '#101620';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#486090';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = meta.color || '#c8a05a';
    ctx.fillRect(20, 20, 96, 120);
    ctx.fillStyle = '#101620';
    const badgeSize = fitFontSize(ctx, meta.badge, 82, 26, 16, '900');
    ctx.font = `900 ${badgeSize}px system-ui,Segoe UI,Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.badge, 68, 82);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e8eef5';
    const titleSize = fitFontSize(ctx, meta.title, 346, 42, 22, '900');
    ctx.font = `900 ${titleSize}px system-ui,Segoe UI,Arial`;
    ctx.fillText(meta.title, 136, 68);
    ctx.fillStyle = meta.color || '#9cb8d8';
    ctx.font = '800 23px system-ui,Segoe UI,Arial';
    ctx.fillText(meta.sub, 136, 108);

    ctx.fillStyle = '#d6e2f1';
    ctx.font = '900 62px system-ui,Segoe UI,Arial';
    ctx.textAlign = 'right';
    ctx.fillText(side > 0 ? '→' : '←', w - 26, 104);
  });
}

/** Белая текстура зоны: цвет задаёт material.color (зелёный/жёлтый). */
function buildExitZoneTexture() {
  return G.createCanvasTexture(256, 288, (ctx, w, h) => {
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

function buildExitIconTexture(type) {
  const isFood = isRestaurantExit(type);
  const meta = EXIT_META[type];
  const color = isFood ? (meta.color || '#3ce07d') : '#ffd24a';
  const glyph = EXIT_HINT_ICONS[type];
  return G.createCanvasTexture(256, 256, (ctx, w, h) => {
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

function buildExitLabelTexture(type) {
  const isFood = isRestaurantExit(type);
  const meta = EXIT_META[type];
  const color = isFood ? (meta.color || '#3ce07d') : '#ffd24a';
  const title = EXIT_HINT_LABELS[type];
  return G.createCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(8,14,23,0.82)';
    roundRectPath(ctx, 6, 12, w - 12, h - 24, 20);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    roundRectPath(ctx, 6, 12, w - 12, h - 24, 20);
    ctx.stroke();
    ctx.fillStyle = '#eef7f2';
    const titleSize = fitFontSize(ctx, title, w - 44, 46, 20, '900');
    ctx.font = `900 ${titleSize}px system-ui,"Segoe UI",Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, h / 2 - 16);
    ctx.fillStyle = color;
    ctx.font = '800 26px system-ui,"Segoe UI",Arial';
    ctx.fillText('ДО 50 КМ/Ч', w / 2, h / 2 + 28);
  });
}

/** Все текстуры остановок: строятся один раз, когда сцена уже есть. */
export function buildStopTextures() {
  const signs = {};
  const icons = {};
  const labels = {};
  for (const t of EXIT_TYPES) {
    signs[t] = { right: buildExitSignTexture(t, 1), left: buildExitSignTexture(t, -1) };
    icons[t] = buildExitIconTexture(t);
    labels[t] = buildExitLabelTexture(t);
  }
  textures = { signs, zone: buildExitZoneTexture(), icons, labels };
}
