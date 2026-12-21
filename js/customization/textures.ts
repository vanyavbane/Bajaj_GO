/* =========================================================================
 * КАСТОМИЗАЦИЯ: ПРОЦЕДУРНЫЕ ТЕКСТУРЫ НАКЛЕЕК И ПРОТЕКТОРА
 * -------------------------------------------------------------------------
 * Отрисовка наклеек и сезонных эмблем на Canvas, кэш текстур и data URL.
 * ========================================================================= */
import type * as THREE from 'three';
import { type SeasonSticker, getSeasonSticker } from '../seasonCosmetics.js';
import type { TireOption } from './catalog.js';
import { createCanvasTexture } from '../render/canvasTexture.js';

const stickerTextureCache = new Map<string, THREE.CanvasTexture>();
const treadTextureCache = new Map<TireOption['tread'], THREE.CanvasTexture>();
const stickerDataUrlCache = new Map<string, string>();

type Ctx = CanvasRenderingContext2D;

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function poly(ctx: Ctx, pts: readonly number[], stroke = true): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fill();
  if (stroke) ctx.stroke();
}

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string, stroke = false): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (stroke) ctx.stroke();
}

function badge(ctx: Ctx, w: number, h: number, r: number, fill: string, stroke?: string, lw?: number): void {
  ctx.fillStyle = fill;
  roundRect(ctx, -w / 2, -h / 2, w, h, r);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    if (lw) ctx.lineWidth = lw;
    ctx.stroke();
  }
}

/** Подпись с поджимом шрифта под maxWidth. */
function label(
  ctx: Ctx,
  text: string,
  y: number,
  size: number,
  fill = '#11161d',
  stroke = 'rgba(255,255,255,0.9)',
  maxWidth = 0,
  rotate = 0
): void {
  ctx.save();
  if (rotate) ctx.rotate(rotate);
  let fontSize = size;
  const setFont = () => {
    ctx.font = `800 ${fontSize}px Impact, "Arial Black", sans-serif`;
  };
  setFont();
  while (maxWidth > 0 && fontSize > 9 && ctx.measureText(text).width > maxWidth) {
    fontSize -= 2;
    setFont();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, 0, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, y);
  ctx.restore();
}

const STICKER_PAINTERS: Record<string, (ctx: Ctx) => void> = {
  heart(ctx) {
    ctx.save();
    ctx.translate(0, -10);
    ctx.scale(0.95, 0.95);
    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.bezierCurveTo(0, 8, -22, -6, -40, -6);
    ctx.bezierCurveTo(-66, -6, -66, 26, -66, 26);
    ctx.bezierCurveTo(-66, 52, -40, 74, 0, 98);
    ctx.bezierCurveTo(40, 74, 66, 52, 66, 26);
    ctx.bezierCurveTo(66, 26, 66, -6, 40, -6);
    ctx.bezierCurveTo(22, -6, 0, 8, 0, 26);
    ctx.closePath();
    ctx.fillStyle = '#ff4d88';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    disc(ctx, -10, -10, 12, '#1f252d');
    ctx.fillStyle = '#f6f7f8';
    ctx.fillRect(-28, 6, 44, 10);
    ctx.fillRect(-6, 16, 10, 22);
    disc(ctx, -28, 28, 12, '#11161d');
    disc(ctx, 18, 28, 12, '#11161d');
    label(ctx, 'RIDE LOVE', 92, 28, '#ffffff', 'rgba(0,0,0,0.28)');
  },
  sela_dala(ctx) {
    badge(ctx, 204, 152, 22, '#ffe082', 'rgba(0,0,0,0.22)');
    label(ctx, 'СЕЛА', -18, 54, '#d62828', 'rgba(255,255,255,0.95)');
    label(ctx, 'ДАЛА', 38, 54, '#1a1d22', 'rgba(255,255,255,0.95)');
    ctx.strokeStyle = '#1a1d22';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-62, 74);
    ctx.lineTo(62, 74);
    ctx.stroke();
  },
  motocentrik(ctx) {
    badge(ctx, 208, 116, 18, '#10141a', '#ffcc33', 6);
    label(ctx, 'MOTO', -10, 42, '#ffcc33', 'rgba(0,0,0,0)');
    label(ctx, 'CENTRIK', 30, 28, '#f5f7fa', 'rgba(0,0,0,0)');
    ctx.strokeStyle = '#ffcc33';
    ctx.lineWidth = 5;
    for (const x of [-64, 64]) {
      ctx.beginPath();
      ctx.arc(x, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-46, 0);
    ctx.lineTo(46, 0);
    ctx.stroke();
  },
  speed(ctx) {
    ctx.fillStyle = '#1565c0';
    poly(ctx, [-96, 52, 30, -10, -8, -10, 96, -72, 20, 4, 62, 4]);
    label(ctx, 'SPEED', 78, 30, '#ffffff', 'rgba(0,0,0,0.3)');
  },
  mountain(ctx) {
    ctx.fillStyle = '#2e7d32';
    poly(ctx, [-100, 72, -28, -40, 18, 10, 42, -24, 104, 72]);
    ctx.fillStyle = '#f5f7fa';
    poly(ctx, [-28, -40, -4, -2, -48, 2], false);
    poly(ctx, [42, -24, 60, 2, 26, 4], false);
    label(ctx, 'MOUNTAIN', 84, 24, '#f5f7fa', 'rgba(0,0,0,0.28)');
  },
  desert(ctx) {
    disc(ctx, 48, -52, 30, '#ffca28', true);
    ctx.fillStyle = '#c98a3d';
    ctx.beginPath();
    ctx.moveTo(-108, 62);
    ctx.quadraticCurveTo(-42, 6, 24, 58);
    ctx.quadraticCurveTo(70, 90, 108, 60);
    ctx.lineTo(108, 88);
    ctx.lineTo(-108, 88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2b06e';
    ctx.beginPath();
    ctx.moveTo(-108, 78);
    ctx.quadraticCurveTo(-28, 34, 46, 76);
    ctx.quadraticCurveTo(80, 92, 108, 78);
    ctx.lineTo(108, 92);
    ctx.lineTo(-108, 92);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2e7d32';
    roundRect(ctx, -76, -34, 18, 72, 8);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, -100, -12, 26, 14, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-100, -34, 9, 28);
    roundRect(ctx, -68, -50, 12, 22, 5);
    ctx.fill();
    label(ctx, 'DESERT', 98, 22, '#f5f7fa', 'rgba(0,0,0,0.3)', 190);
  },
  forest(ctx) {
    for (const [x, baseY, h, w, fill] of [
      [-60, 64, 92, 34, '#2e7d32'],
      [-6, 76, 118, 42, '#43a047'],
      [54, 66, 86, 30, '#1b5e20'],
    ] as const) {
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(x - 4, baseY - 4, 8, 16);
      ctx.fillStyle = fill;
      poly(ctx, [x, baseY - h, x - w, baseY, x + w, baseY]);
    }
    ctx.fillStyle = '#1b5e20';
    ctx.beginPath();
    ctx.moveTo(-108, 80);
    ctx.quadraticCurveTo(0, 42, 108, 80);
    ctx.lineTo(108, 94);
    ctx.lineTo(-108, 94);
    ctx.closePath();
    ctx.fill();
    label(ctx, 'FOREST', 100, 22, '#f5f7fa', 'rgba(0,0,0,0.3)', 190);
  },
  city(ctx) {
    disc(ctx, 56, -62, 24, '#ffb74d', true);
    for (const [x, w, h, fill] of [
      [-96, 34, 74, '#37474f'],
      [-54, 40, 108, '#263238'],
      [-6, 30, 62, '#455a64'],
      [32, 44, 92, '#263238'],
      [84, 24, 56, '#37474f'],
    ] as const) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, 76 - h, w, h);
      ctx.strokeRect(x, 76 - h, w, h);
      ctx.fillStyle = '#ffd54f';
      for (let wy = 76 - h + 10; wy < 62; wy += 16) {
        for (let wx = x + 7; wx < x + w - 8; wx += 14) if ((wx + wy) % 3 === 0) ctx.fillRect(wx, wy, 7, 9);
      }
    }
    ctx.fillStyle = '#1b1f24';
    ctx.fillRect(-108, 76, 216, 4);
    label(ctx, 'CITY', 100, 22, '#f5f7fa', 'rgba(0,0,0,0.35)', 190);
  },
  sea(ctx) {
    disc(ctx, 46, -54, 26, '#ffcc33', true);
    ctx.strokeStyle = '#f5f7fa';
    ctx.lineWidth = 4;
    for (const [x, y, r] of [
      [-58, -50, 12],
      [-28, -62, 9],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const y = 20 + i * 24;
      ctx.strokeStyle = i === 1 ? '#0288d1' : '#4fc3f7';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(-100, y);
      ctx.quadraticCurveTo(-50, y - 18, 0, y);
      ctx.quadraticCurveTo(50, y + 18, 100, y);
      ctx.stroke();
    }
    label(ctx, 'SEA', 100, 22, '#f5f7fa', 'rgba(0,0,0,0.3)', 190);
  },
  turn_away(ctx) {
    badge(ctx, 216, 132, 18, '#ffd600', '#11161d', 8);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(60, -44);
    ctx.lineTo(84, -30);
    ctx.lineTo(58, -18);
    ctx.stroke();
    label(ctx, 'ОТВЕРНИСЬ', -2, 44, '#11161d', 'rgba(255,255,255,0)', 190);
    label(ctx, 'НЕ ПОДГЛЯДЫВАЙ', 38, 18, '#6b5200', 'rgba(255,255,255,0)', 180);
  },
  smile(ctx) {
    disc(ctx, 0, -38, 56, '#ffcc33', true);
    disc(ctx, -20, -48, 7, '#11161d');
    disc(ctx, 20, -48, 7, '#11161d');
    ctx.strokeStyle = '#11161d';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, -30, 30, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    label(ctx, 'УЛЫБНИСЬ', 66, 32, '#11161d', 'rgba(255,255,255,0.9)', 200);
  },
  flip(ctx) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-84, -58);
    ctx.lineTo(-84, -20);
    ctx.lineTo(-96, -32);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-72, -58);
    ctx.lineTo(-72, -20);
    ctx.lineTo(-60, -32);
    ctx.stroke();
    label(ctx, 'ПЕРЕВЕРНИСЬ', 6, 38, '#ffffff', 'rgba(0,0,0,0.55)', 198, Math.PI);
  },
  not_critical(ctx) {
    badge(ctx, 224, 104, 14, '#11161d', '#c6ff00', 5);
    label(ctx, '#ЗАТОНЕВКРИТИТ', -8, 30, '#c6ff00', 'rgba(0,0,0,0)', 202);
    label(ctx, 'ВСЁ НОРМАЛЬНО', 32, 16, '#f5f7fa', 'rgba(0,0,0,0)', 188);
  },
  '4k'(ctx) {
    for (const [dx, dy, col] of [
      [-7, -5, '#e53935'],
      [7, 5, '#00e5ff'],
    ] as const) {
      ctx.save();
      ctx.translate(dx, dy);
      label(ctx, '4K', -4, 96, col, 'rgba(0,0,0,0)', 200);
      ctx.restore();
    }
    label(ctx, '4K', -4, 96, '#ffffff', 'rgba(0,0,0,0.6)', 200);
    label(ctx, 'ULTRA HD', 66, 20, '#11161d', 'rgba(255,255,255,0.85)', 170);
  },
  dolbit_normalno(ctx) {
    badge(ctx, 224, 116, 12, '#11161d');
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = '#ffd600';
    ctx.lineWidth = 14;
    for (let x = -160; x < 160; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, -80);
      ctx.lineTo(x + 70, 80);
      ctx.stroke();
    }
    ctx.restore();
    badge(ctx, 200, 68, 8, 'rgba(17,22,29,0.93)');
    label(ctx, 'DOLBIT', -8, 40, '#ffd600', 'rgba(0,0,0,0)', 188);
    label(ctx, 'NORMALNO', 24, 22, '#f5f7fa', 'rgba(0,0,0,0)', 188);
  },
};

const POLY_EMBLEMS: Record<string, readonly number[]> = {
  bolt: [18, -74, -46, 12, -6, 12, -20, 74, 48, -14, 8, -14],
  diamond: [0, -72, 64, 0, 0, 72, -64, 0],
  mountain: [-80, 58, -18, -54, 18, 10, 46, -30, 84, 58],
  arrow: [-74, -8, 6, -8, 6, -48, 78, 0, 6, 48, 6, 8, -74, 8],
};

const EMBLEM_SHAPES: Record<string, (ctx: Ctx) => void> = {
  star(ctx) {
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 70 : 30;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    poly(ctx, pts);
  },
  shield(ctx) {
    ctx.beginPath();
    ctx.moveTo(-58, -64);
    ctx.lineTo(58, -64);
    ctx.lineTo(58, 8);
    ctx.quadraticCurveTo(58, 52, 0, 72);
    ctx.quadraticCurveTo(-58, 52, -58, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  },
  circle(ctx) {
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
  },
  wing(ctx) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 8, 28);
      ctx.quadraticCurveTo(s * 74, -32, s * 96, -60);
      ctx.quadraticCurveTo(s * 52, -48, s * 8, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  },
  flame(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -76);
    ctx.quadraticCurveTo(34, -34, 22, 4);
    ctx.quadraticCurveTo(54, -6, 48, 30);
    ctx.quadraticCurveTo(42, 70, 0, 76);
    ctx.quadraticCurveTo(-42, 70, -48, 30);
    ctx.quadraticCurveTo(-54, -6, -22, 4);
    ctx.quadraticCurveTo(-34, -34, 0, -76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  },
  wave(ctx) {
    ctx.lineWidth = 14;
    for (let i = -1; i <= 1; i++) {
      const y = i * 34;
      ctx.beginPath();
      ctx.moveTo(-76, y);
      ctx.quadraticCurveTo(-38, y - 30, 0, y);
      ctx.quadraticCurveTo(38, y + 30, 76, y);
      ctx.stroke();
    }
  },
  skull(ctx) {
    ctx.beginPath();
    ctx.arc(0, -18, 54, Math.PI, 0);
    for (const [x, y] of [
      [42, 24],
      [22, 24],
      [16, 56],
      [-16, 56],
      [-22, 24],
      [-42, 24],
    ])
      ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    disc(ctx, -20, -16, 12, '#11161d');
    disc(ctx, 20, -16, 12, '#11161d');
  },
  crown(ctx) {
    poly(ctx, [-70, 42, -58, -48, -22, -6, 0, -62, 22, -6, 58, -48, 70, 42]);
    for (const x of [-44, 0, 44]) disc(ctx, x, 18, 6, 'rgba(255,255,255,0.55)');
  },
  pixel(ctx) {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) if ((r * 4 + c) % 3 !== 1) ctx.fillRect(-48 + c * 24, -48 + r * 24, 21, 21);
    }
  },
  gear(ctx) {
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      ctx.fillRect(-9, -76, 18, 24);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    disc(ctx, 0, 0, 18, '#11161d');
  },
  claw(ctx) {
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 34 - 16, -72);
      ctx.quadraticCurveTo(i * 34 + 28, -8, i * 34 + 6, 72);
      ctx.quadraticCurveTo(i * 34 - 6, 6, i * 34 - 28, -66);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  },
};

/** Плашка сезонной наклейки: тёмная тема, цветная окантовка и силуэт формы. */
function drawSeasonEmblem(ctx: Ctx, sticker: SeasonSticker): void {
  const color = sticker.color || '#00e5ff';
  const bg = sticker.bg || '#11161d';
  ctx.fillStyle = bg;
  roundRect(ctx, -104, -104, 208, 200, 28);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.save();
  ctx.globalAlpha = 0.18;
  disc(ctx, 0, -12, 72, color);
  ctx.restore();

  ctx.save();
  ctx.translate(0, -12);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.38)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const polyPts = POLY_EMBLEMS[sticker.shapeId];
  if (polyPts) poly(ctx, polyPts);
  else if (EMBLEM_SHAPES[sticker.shapeId]) EMBLEM_SHAPES[sticker.shapeId](ctx);
  else {
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawStickerArt(ctx: Ctx, w: number, h: number, stickerId: string): void {
  ctx.clearRect(0, 0, w, h);
  if (stickerId === 'none') return;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  const artScale = Math.min(w, h) / 256;
  if (artScale > 0 && artScale !== 1) ctx.scale(artScale, artScale);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 8;

  const paint = STICKER_PAINTERS[stickerId];
  if (paint) {
    paint(ctx);
  } else if (stickerId.startsWith('sp_')) {
    const season = getSeasonSticker(stickerId);
    if (season) {
      drawSeasonEmblem(ctx, season);
      label(ctx, season.word || 'SEASON', 88, 20, '#f5f7fa', 'rgba(0,0,0,0.35)', 190);
    }
  }
  ctx.restore();
}

/** Превью наклейки для плитки в интерфейсе: тот же рисунок, без текстурной обёртки. */
export function stickerDataUrl(stickerId: string, size = 96): string {
  const key = `${stickerId || 'none'}:${size}`;
  const cached = stickerDataUrlCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawStickerArt(ctx, size, size, stickerId || 'none');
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
