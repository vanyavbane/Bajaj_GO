/* =========================================================================
 * КАСТОМИЗАЦИЯ: ПРОЦЕДУРНЫЕ ТЕКСТУРЫ НАКЛЕЕК И ПРОТЕКТОРА
 * -------------------------------------------------------------------------
 * Отрисовка наклеек и сезонных эмблем на Canvas, кэш текстур и data URL.
 * ========================================================================= */
import type * as THREE from 'three';
import { getSeasonSticker, type SeasonSticker } from '../seasonCosmetics.js';
import type { TireOption } from './catalog.js';
import { G } from '../state.js';

const stickerTextureCache = new Map<string, THREE.CanvasTexture>();
const treadTextureCache = new Map<TireOption['tread'], THREE.CanvasTexture>();
function drawStickerArt(ctx: CanvasRenderingContext2D, w: number, h: number, stickerId: string): void {
    ctx.clearRect(0, 0, w, h);
    if (stickerId === 'none') return;
    // Общая подложка-ореол, чтобы наклейка читалась на любом цвете.
    ctx.save();
    ctx.translate(w / 2, h / 2);
    // Рисунок описан в координатах текстуры 256×256. Превью в списке
    // (96 px) масштабируется, иначе края наклейки обрезались бы.
    const artScale = Math.min(w, h) / 256;
    if (artScale > 0 && artScale !== 1) ctx.scale(artScale, artScale);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 8;
    const drawHeart = (x: number, y: number, s: number, fill: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.moveTo(0, 26);
      ctx.bezierCurveTo(0, 8, -22, -6, -40, -6);
      ctx.bezierCurveTo(-66, -6, -66, 26, -66, 26);
      ctx.bezierCurveTo(-66, 52, -40, 74, 0, 98);
      ctx.bezierCurveTo(40, 74, 66, 52, 66, 26);
      ctx.bezierCurveTo(66, 26, 66, -6, 40, -6);
      ctx.bezierCurveTo(22, -6, 0, 8, 0, 26);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    // maxWidth поджимает шрифт, чтобы длинные слоганы влезли в наклейку.
    const label = (text: string, y: number, size: number, fill = '#11161d', stroke = 'rgba(255,255,255,0.9)', maxWidth = 0, rotate = 0) => {
      ctx.save();
      if (rotate) ctx.rotate(rotate);
      let fontSize = size;
      const font = () => `800 ${fontSize}px Impact, "Arial Black", sans-serif`;
      ctx.font = font();
      if (maxWidth > 0) {
        while (fontSize > 9 && ctx.measureText(text).width > maxWidth) {
          fontSize -= 2;
          ctx.font = font();
        }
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
    };

    if (stickerId === 'heart') {
      drawHeart(0, -10, 0.95, '#ff4d88');
      // Мини-байкер внутри сердца.
      ctx.fillStyle = '#1f252d';
      ctx.beginPath(); ctx.arc(-10, -10, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f6f7f8';
      ctx.fillRect(-28, 6, 44, 10);
      ctx.fillRect(-6, 16, 10, 22);
      ctx.fillStyle = '#11161d';
      ctx.beginPath(); ctx.arc(-28, 28, 12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(18, 28, 12, 0, Math.PI * 2); ctx.fill();
      label('RIDE LOVE', 92, 28, '#ffffff', 'rgba(0,0,0,0.28)');
    } else if (stickerId === 'sela_dala') {
      ctx.fillStyle = '#ffe082';
      roundRect(ctx, -102, -76, 204, 152, 22);
      ctx.fill(); ctx.stroke();
      label('СЕЛА', -18, 54, '#d62828', 'rgba(255,255,255,0.95)');
      label('ДАЛА', 38, 54, '#1a1d22', 'rgba(255,255,255,0.95)');
      ctx.strokeStyle = '#1a1d22'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-62, 74); ctx.lineTo(62, 74); ctx.stroke();
    } else if (stickerId === 'motocentrik') {
      ctx.fillStyle = '#10141a';
      roundRect(ctx, -104, -58, 208, 116, 18);
      ctx.fill();
      ctx.strokeStyle = '#ffcc33'; ctx.lineWidth = 6; ctx.stroke();
      label('MOTO', -10, 42, '#ffcc33', 'rgba(0,0,0,0.0)');
      label('CENTRIK', 30, 28, '#f5f7fa', 'rgba(0,0,0,0.0)');
      ctx.strokeStyle = '#ffcc33'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(-64, 0, 18, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(64, 0, 18, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-46, 0); ctx.lineTo(46, 0); ctx.stroke();
    } else if (stickerId === 'speed') {
      ctx.fillStyle = '#1565c0';
      ctx.beginPath(); ctx.moveTo(-96, 52); ctx.lineTo(30, -10); ctx.lineTo(-8, -10); ctx.lineTo(96, -72); ctx.lineTo(20, 4); ctx.lineTo(62, 4); ctx.closePath();
      ctx.fill(); ctx.stroke();
      label('SPEED', 78, 30, '#ffffff', 'rgba(0,0,0,0.3)');
    } else if (stickerId === 'mountain') {
      ctx.fillStyle = '#2e7d32';
      ctx.beginPath(); ctx.moveTo(-100, 72); ctx.lineTo(-28, -40); ctx.lineTo(18, 10); ctx.lineTo(42, -24); ctx.lineTo(104, 72); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f5f7fa';
      ctx.beginPath(); ctx.moveTo(-28, -40); ctx.lineTo(-4, -2); ctx.lineTo(-48, 2); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(42, -24); ctx.lineTo(60, 2); ctx.lineTo(26, 4); ctx.closePath(); ctx.fill();
      label('MOUNTAIN', 84, 24, '#f5f7fa', 'rgba(0,0,0,0.28)');
    } else if (stickerId === 'desert') {
      ctx.fillStyle = '#ffca28';
      ctx.beginPath(); ctx.arc(48, -52, 30, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Барханы.
      ctx.fillStyle = '#c98a3d';
      ctx.beginPath();
      ctx.moveTo(-108, 62); ctx.quadraticCurveTo(-42, 6, 24, 58);
      ctx.quadraticCurveTo(70, 90, 108, 60); ctx.lineTo(108, 88); ctx.lineTo(-108, 88);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e2b06e';
      ctx.beginPath();
      ctx.moveTo(-108, 78); ctx.quadraticCurveTo(-28, 34, 46, 76);
      ctx.quadraticCurveTo(80, 92, 108, 78); ctx.lineTo(108, 92); ctx.lineTo(-108, 92);
      ctx.closePath(); ctx.fill();
      // Кактус.
      ctx.fillStyle = '#2e7d32';
      roundRect(ctx, -76, -34, 18, 72, 8); ctx.fill(); ctx.stroke();
      roundRect(ctx, -100, -12, 26, 14, 6); ctx.fill(); ctx.stroke();
      ctx.fillRect(-100, -34, 9, 28);
      roundRect(ctx, -68, -50, 12, 22, 5); ctx.fill();
      label('DESERT', 98, 22, '#f5f7fa', 'rgba(0,0,0,0.3)', 190);
    } else if (stickerId === 'forest') {
      const pine = (x: number, baseY: number, h: number, w: number, fill: string) => {
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(x - 4, baseY - 4, 8, 16);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(x, baseY - h);
        ctx.lineTo(x - w, baseY);
        ctx.lineTo(x + w, baseY);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      };
      pine(-60, 64, 92, 34, '#2e7d32');
      pine(-6, 76, 118, 42, '#43a047');
      pine(54, 66, 86, 30, '#1b5e20');
      ctx.fillStyle = '#1b5e20';
      ctx.beginPath(); ctx.moveTo(-108, 80); ctx.quadraticCurveTo(0, 42, 108, 80);
      ctx.lineTo(108, 94); ctx.lineTo(-108, 94); ctx.closePath(); ctx.fill();
      label('FOREST', 100, 22, '#f5f7fa', 'rgba(0,0,0,0.3)', 190);
    } else if (stickerId === 'city') {
      ctx.fillStyle = '#ffb74d';
      ctx.beginPath(); ctx.arc(56, -62, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const building = (x: number, w: number, h: number, fill: string) => {
        ctx.fillStyle = fill;
        ctx.fillRect(x, 76 - h, w, h);
        ctx.strokeRect(x, 76 - h, w, h);
        ctx.fillStyle = '#ffd54f';
        for (let wy = 76 - h + 10; wy < 62; wy += 16) {
          for (let wx = x + 7; wx < x + w - 8; wx += 14) {
            if ((wx + wy) % 3 === 0) ctx.fillRect(wx, wy, 7, 9);
          }
        }
      };
      building(-96, 34, 74, '#37474f');
      building(-54, 40, 108, '#263238');
      building(-6, 30, 62, '#455a64');
      building(32, 44, 92, '#263238');
      building(84, 24, 56, '#37474f');
      ctx.fillStyle = '#1b1f24';
      ctx.fillRect(-108, 76, 216, 4);
      label('CITY', 100, 22, '#f5f7fa', 'rgba(0,0,0,0.35)', 190);
    } else if (stickerId === 'sea') {
      ctx.fillStyle = '#ffcc33';
      ctx.beginPath(); ctx.arc(46, -54, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Чайки.
      ctx.strokeStyle = '#f5f7fa'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(-58, -50, 12, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      ctx.beginPath(); ctx.arc(-28, -62, 9, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      // Волны.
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
      label('SEA', 100, 22, '#f5f7fa', 'rgba(0,0,0,0.3)', 190);
    } else if (stickerId === 'turn_away') {
      ctx.fillStyle = '#ffd600';
      roundRect(ctx, -108, -66, 216, 132, 18); ctx.fill();
      ctx.strokeStyle = '#11161d'; ctx.lineWidth = 8; ctx.stroke();
      // Стрелка «в сторону».
      ctx.strokeStyle = '#11161d'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(60, -44); ctx.lineTo(84, -30); ctx.lineTo(58, -18); ctx.stroke();
      label('ОТВЕРНИСЬ', -2, 44, '#11161d', 'rgba(255,255,255,0)', 190);
      label('НЕ ПОДГЛЯДЫВАЙ', 38, 18, '#6b5200', 'rgba(255,255,255,0)', 180);
    } else if (stickerId === 'smile') {
      ctx.fillStyle = '#ffcc33';
      ctx.beginPath(); ctx.arc(0, -38, 56, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#11161d';
      ctx.beginPath(); ctx.arc(-20, -48, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(20, -48, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#11161d'; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, -30, 30, Math.PI * 0.18, Math.PI * 0.82); ctx.stroke();
      label('УЛЫБНИСЬ', 66, 32, '#11161d', 'rgba(255,255,255,0.9)', 200);
    } else if (stickerId === 'flip') {
      // Надпись перевёрнута: её читают, наклонив голову.
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-84, -58); ctx.lineTo(-84, -20); ctx.lineTo(-96, -32); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-72, -58); ctx.lineTo(-72, -20); ctx.lineTo(-60, -32); ctx.stroke();
      label('ПЕРЕВЕРНИСЬ', 6, 38, '#ffffff', 'rgba(0,0,0,0.55)', 198, Math.PI);
    } else if (stickerId === 'not_critical') {
      ctx.fillStyle = '#11161d';
      roundRect(ctx, -112, -52, 224, 104, 14); ctx.fill();
      ctx.strokeStyle = '#c6ff00'; ctx.lineWidth = 5; ctx.stroke();
      label('#ЗАТОНЕВКРИТИТ', -8, 30, '#c6ff00', 'rgba(0,0,0,0)', 202);
      label('ВСЁ НОРМАЛЬНО', 32, 16, '#f5f7fa', 'rgba(0,0,0,0)', 188);
    } else if (stickerId === '4k') {
      // Глитч-двойник: красный и голубой сдвиги под белой надписью.
      ctx.save(); ctx.translate(-7, -5);
      label('4K', -4, 96, '#e53935', 'rgba(0,0,0,0)', 200);
      ctx.restore();
      ctx.save(); ctx.translate(7, 5);
      label('4K', -4, 96, '#00e5ff', 'rgba(0,0,0,0)', 200);
      ctx.restore();
      label('4K', -4, 96, '#ffffff', 'rgba(0,0,0,0.6)', 200);
      label('ULTRA HD', 66, 20, '#11161d', 'rgba(255,255,255,0.85)', 170);
    } else if (stickerId === 'dolbit_normalno') {
      ctx.fillStyle = '#11161d';
      roundRect(ctx, -112, -58, 224, 116, 12); ctx.fill();
      // Жёлто-чёрная предупреждающая окантовка.
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = '#ffd600'; ctx.lineWidth = 14;
      for (let x = -160; x < 160; x += 34) {
        ctx.beginPath(); ctx.moveTo(x, -80); ctx.lineTo(x + 70, 80); ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(17,22,29,0.93)';
      roundRect(ctx, -100, -34, 200, 68, 8); ctx.fill();
      label('DOLBIT', -8, 40, '#ffd600', 'rgba(0,0,0,0)', 188);
      label('NORMALNO', 24, 22, '#f5f7fa', 'rgba(0,0,0,0)', 188);
    } else if (stickerId.startsWith('sp_')) {
      // Сезонная награда: тема + форма. Данные — js/seasonCosmetics.js.
      const season = getSeasonSticker(stickerId);
      if (season) {
        drawSeasonEmblem(ctx, season);
        label(season.word || 'SEASON', 88, 20, '#f5f7fa', 'rgba(0,0,0,0.35)', 190);
      }
    }
    ctx.restore();
}

/**
 * Плашка сезонной наклейки: тёмная тема, цветная окантовка и силуэт формы.
 * Цвет и форма берутся из js/seasonCosmetics.js, поэтому 300 предметов
 * рисуются одним кодом без отдельных ассетов.
 */
function drawSeasonEmblem(ctx: CanvasRenderingContext2D, sticker: SeasonSticker): void {
  const color = sticker.color || '#00e5ff';
  const bg = sticker.bg || '#11161d';
  // Плашка под наклейку.
  ctx.fillStyle = bg;
  roundRect(ctx, -104, -104, 208, 200, 28);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.stroke();
  // Мягкое свечение за силуэтом.
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -12, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(0, -12);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.38)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (sticker.shapeId) {
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 70 : 30;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(-58, -64);
      ctx.lineTo(58, -64);
      ctx.lineTo(58, 8);
      ctx.quadraticCurveTo(58, 52, 0, 72);
      ctx.quadraticCurveTo(-58, 52, -58, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'bolt': {
      ctx.beginPath();
      ctx.moveTo(18, -74);
      ctx.lineTo(-46, 12);
      ctx.lineTo(-6, 12);
      ctx.lineTo(-20, 74);
      ctx.lineTo(48, -14);
      ctx.lineTo(8, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'circle': {
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(0, 0, 54, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'diamond': {
      ctx.beginPath();
      ctx.moveTo(0, -72);
      ctx.lineTo(64, 0);
      ctx.lineTo(0, 72);
      ctx.lineTo(-64, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'wing': {
      ctx.beginPath();
      ctx.moveTo(-8, 28);
      ctx.quadraticCurveTo(-74, -32, -96, -60);
      ctx.quadraticCurveTo(-52, -48, -8, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8, 28);
      ctx.quadraticCurveTo(74, -32, 96, -60);
      ctx.quadraticCurveTo(52, -48, 8, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'flame': {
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
      break;
    }
    case 'wave': {
      ctx.lineWidth = 14;
      for (let i = -1; i <= 1; i++) {
        const y = i * 34;
        ctx.beginPath();
        ctx.moveTo(-76, y);
        ctx.quadraticCurveTo(-38, y - 30, 0, y);
        ctx.quadraticCurveTo(38, y + 30, 76, y);
        ctx.stroke();
      }
      break;
    }
    case 'mountain': {
      ctx.beginPath();
      ctx.moveTo(-80, 58);
      ctx.lineTo(-18, -54);
      ctx.lineTo(18, 10);
      ctx.lineTo(46, -30);
      ctx.lineTo(84, 58);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'arrow': {
      ctx.beginPath();
      ctx.moveTo(-74, -8);
      ctx.lineTo(6, -8);
      ctx.lineTo(6, -48);
      ctx.lineTo(78, 0);
      ctx.lineTo(6, 48);
      ctx.lineTo(6, 8);
      ctx.lineTo(-74, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'skull': {
      ctx.beginPath();
      ctx.arc(0, -18, 54, Math.PI, 0);
      ctx.lineTo(42, 24);
      ctx.lineTo(22, 24);
      ctx.lineTo(16, 56);
      ctx.lineTo(-16, 56);
      ctx.lineTo(-22, 24);
      ctx.lineTo(-42, 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#11161d';
      ctx.beginPath();
      ctx.arc(-20, -16, 12, 0, Math.PI * 2);
      ctx.arc(20, -16, 12, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'crown': {
      ctx.beginPath();
      ctx.moveTo(-70, 42);
      ctx.lineTo(-58, -48);
      ctx.lineTo(-22, -6);
      ctx.lineTo(0, -62);
      ctx.lineTo(22, -6);
      ctx.lineTo(58, -48);
      ctx.lineTo(70, 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (const x of [-44, 0, 44]) {
        ctx.beginPath();
        ctx.arc(x, 18, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'pixel': {
      const cell = 24;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          if ((row * 4 + col) % 3 === 1) continue;
          ctx.fillRect(-48 + col * cell, -48 + row * cell, cell - 3, cell - 3);
        }
      }
      break;
    }
    case 'gear': {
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
      ctx.fillStyle = '#11161d';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'claw': {
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 34 - 16, -72);
        ctx.quadraticCurveTo(i * 34 + 28, -8, i * 34 + 6, 72);
        ctx.quadraticCurveTo(i * 34 - 6, 6, i * 34 - 28, -66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

const stickerDataUrlCache = new Map<string, string>();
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
  const tex = G.createCanvasTexture(256, 256, (ctx, w, h) => {
    drawStickerArt(ctx, w, h, stickerId);
  }, 1, 1, true);
  tex.needsUpdate = true;
  stickerTextureCache.set(stickerId, tex);
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function getTreadTexture(kind: TireOption['tread']): THREE.CanvasTexture {
  const cached = treadTextureCache.get(kind);
  if (cached) return cached;
  const tex = G.createCanvasTexture(128, 128, (ctx, w, h) => {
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
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
    } else {
      // road: мелкие канавки.
      for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 4);
      for (let y = 6; y < h; y += 32) {
        for (let x = 6; x < w; x += 22) ctx.fillRect(x, y, 6, 4);
      }
    }
  }, 2, 2, true);
  tex.needsUpdate = true;
  treadTextureCache.set(kind, tex);
  return tex;
}
