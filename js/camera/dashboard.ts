import { canvasFont } from '@bajajgo/design';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { applyWearToStats } from '../economy/store.js';
import { grouped, rubles, runDistance } from '../engine/economy/money.js';
import { clamp } from '../engine/math.js';
import { isWalkerBike, WALKER_NO_GEAR_TEXT } from '../engine/ride/walker.js';
import { t } from '../i18n/index.js';
import { frameStats } from '../loop/state.js';
import { accentMat, dashCtx, dashTex } from '../models/playerMaterials.js';
import { G } from '../state.js';

const TACH_BARS = 22;
const rad = (deg: number): number => (deg * Math.PI) / 180;
const formatGear = (gearText: string): string =>
  gearText === 'N' || gearText === WALKER_NO_GEAR_TEXT ? gearText : `G${gearText}`;

function linearGrad(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  stops: Array<[number, string]>
): CanvasGradient {
  const g = ctx.createLinearGradient(0, 0, x1, y1);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fill: string,
  align: CanvasTextAlign = 'center'
): void {
  ctx.fillStyle = fill;
  ctx.font = font;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function drawCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill?: string,
  stroke?: string | CanvasGradient,
  lineWidth = 0
): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawTachometer(
  ctx: CanvasRenderingContext2D,
  rpmFrac: number,
  y: number,
  h: number,
  barW: number,
  step: number
): void {
  for (let i = 0; i < TACH_BARS; i++) {
    const active = i / TACH_BARS <= rpmFrac;
    ctx.fillStyle = !active ? '#163042' : i > 17 ? '#ff1744' : i > 13 ? '#ffab00' : '#00e5ff';
    ctx.fillRect(24 + i * step, y, barW, h);
  }
}

const $ = G.$;

let lastDashDraw = 0;
let lastDashKey = '';
let lastThirdKey = '';
let lastExtraKey = '';
let grads: {
  roundBg: CanvasGradient;
  roundChrome: CanvasGradient;
  digBg: CanvasGradient;
  digYura: CanvasGradient;
} | null = null;

function ensureGrads(ctx: CanvasRenderingContext2D) {
  if (!grads) {
    grads = {
      roundBg: linearGrad(ctx, 0, 256, [
        [0, '#282828'],
        [0.55, '#1a1a1a'],
        [1, '#0e0e0e'],
      ]),
      roundChrome: linearGrad(ctx, 512, 256, [
        [0, '#f4f4f4'],
        [0.32, '#9a9a9a'],
        [0.55, '#ededed'],
        [1, '#5f5f5f'],
      ]),
      digBg: linearGrad(ctx, 0, 256, [
        [0, '#07131e'],
        [1, '#0d2233'],
      ]),
      digYura: linearGrad(ctx, 0, 256, [
        [0, '#140824'],
        [1, '#220e3b'],
      ]),
    };
  }
  return grads;
}

/* ---------- Круглая аналоговая приборка Boxer / Avenger ---------- */
function drawRoundDashboard(
  ctx: CanvasRenderingContext2D,
  speedVal: number,
  distVal: number,
  scoreVal: number,
  multVal: number,
  highBeamActive: boolean,
  maxSpd: number,
  rpmFrac: number,
  gearText: string
): void {
  const { roundBg, roundChrome } = ensureGrads(ctx);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = roundBg;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fillRect(10, 10, 492, 236);
  ctx.strokeStyle = '#313131';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 492, 236);

  // Тахометр: та же шкала, что и на цифровой приборке, но над круглыми циферблатами.
  const tachBarW = (464 - 2 * (TACH_BARS - 1)) / TACH_BARS;
  drawTachometer(ctx, rpmFrac, 14, 7, tachBarW, tachBarW + 2);
  drawText(ctx, formatGear(gearText), 256, 34, canvasFont(900, 14), '#ffd54f');

  const accent = `#${accentMat.color.getHexString()}`;
  const speedFrac = clamp(maxSpd > 0 ? speedVal / maxSpd : 0, 0, 1);
  const gaugeStart = 150;
  const gaugeSweep = 240;

  const drawDial = (x: number, y: number, r: number, bezelW: number, bg: string) => {
    drawCircle(ctx, x, y, r, undefined, roundChrome, bezelW);
    drawCircle(ctx, x, y, r - bezelW, undefined, '#3d3d3d', 2);
    drawCircle(ctx, x, y, r - bezelW - 4, bg);
  };

  /* --- Круглый спидометр --- */
  const cx = 128;
  const cy = 126;
  const R = 104;
  drawDial(cx, cy, R, 8, '#151515');

  const maxTick = Math.max(10, Math.ceil(maxSpd / 10) * 10);
  for (let v = 0; v <= maxTick; v += 10) {
    const a = rad(gaugeStart + gaugeSweep * (v / maxTick));
    const major = v % 20 === 0;
    const r1 = R - 14;
    const r2 = R - (major ? 28 : 22);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.strokeStyle = major ? '#ffffff' : '#9e9e9e';
    ctx.lineWidth = major ? 2.5 : 1.4;
    ctx.stroke();
    if (major) {
      drawText(
        ctx,
        String(v),
        cx + Math.cos(a) * (R - 40),
        cy + Math.sin(a) * (R - 40),
        canvasFont(700, 12),
        '#d8d8d8'
      );
    }
  }

  // Дуга прогресса в цвете акцента байка.
  ctx.beginPath();
  ctx.arc(cx, cy, R - 46, rad(gaugeStart), rad(gaugeStart + gaugeSweep * speedFrac));
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Оранжевая стрелка.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rad(gaugeStart + gaugeSweep * speedFrac));
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(0, -4.5);
  ctx.lineTo(R - 32, 0);
  ctx.lineTo(0, 4.5);
  ctx.closePath();
  ctx.fillStyle = '#ff9800';
  ctx.fill();
  ctx.restore();
  drawCircle(ctx, cx, cy, 7, '#cfcfcf');
  drawCircle(ctx, cx, cy, 3, '#333333');

  drawText(ctx, String(Math.round(speedVal)), cx, cy + 32, canvasFont(900, 40), '#ffffff');
  drawText(ctx, t('unitKmh'), cx, cy + 56, canvasFont(700, 12), '#bdbdbd');
  if (highBeamActive) drawCircle(ctx, cx, cy - 58, 6, '#2196f3', '#90caf9', 1.2);

  /* --- Круглый одометр --- */
  const ox = 372;
  const oy = 126;
  const OR = 92;
  drawDial(ox, oy, OR, 7, '#141414');

  const digitStr = String(Math.max(0, Math.floor((distVal || 0) * 100)))
    .padStart(5, '0')
    .slice(-5);
  for (let i = 0; i < 5; i++) {
    const a = rad(215 + i * 27.5);
    ctx.save();
    ctx.translate(ox + Math.cos(a) * (OR - 24), oy + Math.sin(a) * (OR - 24));
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(-11, -14, 22, 28);
    ctx.strokeStyle = '#4a4a4a';
    ctx.lineWidth = 1;
    ctx.strokeRect(-11, -14, 22, 28);
    drawText(ctx, digitStr[i], 0, 1, '900 18px Consolas,monospace', '#f5f5f5');
    ctx.restore();
  }

  drawText(ctx, (distVal || 0).toFixed(2).padStart(6, '0'), ox, oy - 4, '900 26px Consolas,monospace', '#f2f2f2');
  drawText(ctx, t('hudOdometer'), ox, oy + 30, canvasFont(700, 10), '#9e9e9e');

  /* --- Баланс и множитель встречки --- */
  const scoreText = `${grouped(scoreVal)} ₽`;
  const multLabel = multVal > 1 ? ` ×${multVal}` : '';
  ctx.font = canvasFont(800, 15);
  const wScore = ctx.measureText(scoreText).width;
  let wMult = 0;
  if (multLabel) {
    ctx.font = canvasFont(900, 16);
    wMult = ctx.measureText(multLabel).width;
  }
  const sx = 256 - (wScore + wMult) / 2;
  drawText(ctx, scoreText, sx, 242, canvasFont(800, 15), '#ffcc80', 'left');
  if (multLabel) drawText(ctx, multLabel, sx + wScore, 242, canvasFont(900, 16), '#ff1744', 'left');
}

/* ---------- Цифровая приборка ---------- */
function drawDigitalDashboard(
  ctx: CanvasRenderingContext2D,
  isYura: boolean,
  speedVal: number,
  distText: string,
  scoreVal: number,
  multVal: number,
  highBeamActive: boolean,
  maxSpd: number,
  rpmFrac: number,
  gearText: string
): void {
  const { digBg, digYura } = ensureGrads(ctx);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = isYura ? digYura : digBg;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = isYura ? '#ff4081' : '#29b6f6';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 496, 240);

  drawTachometer(ctx, rpmFrac, 16, 16, 16, 21);

  drawCircle(ctx, 470, 46, 16, highBeamActive ? '#00b0ff' : '#132a3a');
  drawText(ctx, 'HI', 470, 51, canvasFont(900, 15), highBeamActive ? '#ffffff' : '#375368');
  drawText(ctx, String(Math.round(speedVal)), 248, 142, canvasFont(900, 96), '#ffffff', 'right');
  drawText(ctx, t('hudSpeedUnit'), 264, 86, canvasFont(900, 20), '#4fc3f7', 'left');
  drawText(ctx, `MAX ${Math.round(maxSpd)}`, 264, 112, canvasFont(900, 20), '#4fc3f7', 'left');
  drawText(ctx, `GEAR ${gearText}`, 264, 148, canvasFont(900, 28), '#ffd54f', 'left');
  drawText(ctx, t('hudDistance'), 24, 178, canvasFont(800, 16), '#90caf9', 'left');
  drawText(ctx, distText, 24, 208, canvasFont(900, 26), '#ffffff', 'left');
  drawText(
    ctx,
    `${t('hudRubles')}${multVal > 1 ? ` ×${multVal}` : ''}`,
    264,
    178,
    canvasFont(800, 16),
    '#ffcc80',
    'left'
  );
  drawText(ctx, grouped(scoreVal), 264, 208, canvasFont(900, 26), '#ffb64e', 'left');
}

/** Цифровая и круглая приборки плюс плашки третьего лица. Камеру не двигает. */
export function updateCockpitDashboard(
  now: number,
  speedVal: number,
  distVal: number,
  scoreVal: number,
  multVal: number,
  highBeamActive: boolean
): void {
  const effStats = frameStats || applyWearToStats(getBikeEffectiveStats(G.selectedBikeId));
  const maxSpd = effStats.maxSpeed;
  const bike = selectedBike();
  const isWalker = isWalkerBike(bike);
  const hudStyle = bike.hudStyle || 'digital';
  const gear = G.gearbox ? G.gearbox.gear : 0;
  const gearText = isWalker ? WALKER_NO_GEAR_TEXT : gear === 0 ? 'N' : String(gear);
  // Обороты и передача приходят из коробки, а не из скорости по вариаторной кривой.
  const rpmFrac = isWalker ? 0 : G.gearbox ? G.gearbox.rpmFrac : clamp(speedVal / maxSpd, 0, 1);
  const speedText = String(Math.round(speedVal));
  const distText = runDistance(distVal);
  const rubText = rubles(scoreVal);

  if ((isWalker || G.cameraMode === 'third') && G.started && !G.ended) {
    const thirdKey = `${speedText}|${gearText}|${distText}|${rubText}`;
    if (thirdKey !== lastThirdKey) {
      lastThirdKey = thirdKey;
      $('tp-speed').textContent = speedText;
      $('tp-gear').textContent = formatGear(gearText);
      $('tp-dist').textContent = distText;
      $('tp-rub').textContent = rubText;
    }
    const oncomingText = multVal > 1 ? t('hudOncoming').replace('1.3', String(multVal)) : '';
    const jumpText = G.jumpState.airborne
      ? `${t('hudOverfly')}: ${G.jumpState.carsJumped} (+${rubles(G.jumpState.liveBonus)})`
      : '';
    const extraKey = `${oncomingText}|${jumpText}`;
    if (extraKey !== lastExtraKey) {
      lastExtraKey = extraKey;
      const pills: HTMLSpanElement[] = [];
      if (oncomingText) {
        const pill = document.createElement('span');
        pill.className = 'tp-pill x2';
        pill.textContent = oncomingText;
        pills.push(pill);
      }
      if (jumpText) {
        const pill = document.createElement('span');
        pill.className = 'tp-pill jump';
        pill.textContent = jumpText;
        pills.push(pill);
      }
      $('tp-extra').replaceChildren(...pills);
    }
    return;
  }

  const dashKey = `${bike.id}|${hudStyle}|${speedText}|${distText}|${rubText}|${gearText}|${rpmFrac.toFixed(3)}|${maxSpd}|${multVal}|${highBeamActive ? 1 : 0}`;
  if (dashKey === lastDashKey || now - lastDashDraw < 30) return;
  lastDashKey = dashKey;
  lastDashDraw = now;

  if (hudStyle === 'round') {
    drawRoundDashboard(dashCtx, speedVal, distVal, scoreVal, multVal, highBeamActive, maxSpd, rpmFrac, gearText);
  } else {
    drawDigitalDashboard(
      dashCtx,
      effStats.isYura,
      speedVal,
      distText,
      scoreVal,
      multVal,
      highBeamActive,
      maxSpd,
      rpmFrac,
      gearText
    );
  }
  dashTex.needsUpdate = true;
}
