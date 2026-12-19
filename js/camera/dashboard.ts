import { canvasFont } from '@bajajgo/design';
import { grouped, rubles, runDistance } from '../engine/economy/money.js';
import { WALKER_NO_GEAR_TEXT, isWalkerBike } from '../engine/ride/walker.js';
import { G } from '../state.js';

export type UpdateCockpitDashboardFn = (
  now: number,
  speedVal: number,
  distVal: number,
  scoreVal: number,
  multVal: number,
  highBeamActive: boolean
) => void;

/** Цифровая и круглая приборки плюс плашки третьего лица. Камеру не двигает. */
export function createDashboard(): UpdateCockpitDashboardFn {
  const $ = G.$;
  const clamp = G.clamp;

  let lastDashDraw = 0;
  let lastDashKey = '';
  let lastThirdKey = '';
  let lastPills = '';
  let dashGrad: CanvasGradient | null = null;
  let dashGradYura: CanvasGradient | null = null;

  /* ---------- Круглая аналоговая приборка Boxer / Avenger ---------- */
  const roundDash: { bg: CanvasGradient | null; chrome: CanvasGradient | null } = { bg: null, chrome: null };

  function drawRoundDashboard(
    speedVal: number,
    distVal: number,
    scoreVal: number,
    multVal: number,
    highBeamActive: boolean,
    maxSpd: number,
    rpmFrac: number,
    gearText: string
  ): void {
    const ctx = G.dashCtx;
    if (!roundDash.bg || !roundDash.chrome) {
      roundDash.bg = ctx.createLinearGradient(0, 0, 0, 256);
      roundDash.bg.addColorStop(0, '#282828');
      roundDash.bg.addColorStop(0.55, '#1a1a1a');
      roundDash.bg.addColorStop(1, '#0e0e0e');
      roundDash.chrome = ctx.createLinearGradient(0, 0, 512, 256);
      roundDash.chrome.addColorStop(0, '#f4f4f4');
      roundDash.chrome.addColorStop(0.32, '#9a9a9a');
      roundDash.chrome.addColorStop(0.55, '#ededed');
      roundDash.chrome.addColorStop(1, '#5f5f5f');
    }

    ctx.fillStyle = roundDash.bg;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(10, 10, 492, 236);
    ctx.strokeStyle = '#313131';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 492, 236);

    // Тахометр: та же шкала, что и на цифровой приборке, но над круглыми циферблатами.
    const tachBars = 22;
    const tachGap = 2;
    const tachW = 464;
    const tachBarW = (tachW - tachGap * (tachBars - 1)) / tachBars;
    for (let i = 0; i < tachBars; i++) {
      const active = (i / tachBars) <= rpmFrac;
      ctx.fillStyle = !active ? '#163042' : (i > 17 ? '#ff1744' : i > 13 ? '#ffab00' : '#00e5ff');
      ctx.fillRect(24 + i * (tachBarW + tachGap), 14, tachBarW, 7);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd54f';
    ctx.font = canvasFont(900, 14);
    ctx.fillText((gearText === 'N' || gearText === WALKER_NO_GEAR_TEXT) ? gearText : `G${gearText}`, 256, 34);

    const accent = `#${G.accentMat.color.getHexString()}`;
    const speedFrac = clamp(maxSpd > 0 ? speedVal / maxSpd : 0, 0, 1);
    const gaugeStart = 150;
    const gaugeSweep = 240;
    const rad = (deg: number) => deg * Math.PI / 180;

    function ring(x: number, y: number, r: number, width: number, stroke: string | CanvasGradient): void {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }

    /* --- Круглый спидометр --- */
    const cx = 128;
    const cy = 126;
    const R = 104;
    ring(cx, cy, R, 8, roundDash.chrome);
    ring(cx, cy, R - 8, 2, '#3d3d3d');
    ctx.beginPath();
    ctx.arc(cx, cy, R - 12, 0, Math.PI * 2);
    ctx.fillStyle = '#151515';
    ctx.fill();

    const maxTick = Math.max(10, Math.ceil(maxSpd / 10) * 10);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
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
        const rt = R - 40;
        ctx.fillStyle = '#d8d8d8';
        ctx.font = canvasFont(700, 12);
        ctx.fillText(String(v), cx + Math.cos(a) * rt, cy + Math.sin(a) * rt);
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
    const na = rad(gaugeStart + gaugeSweep * speedFrac);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(na);
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(0, -4.5);
    ctx.lineTo(R - 32, 0);
    ctx.lineTo(0, 4.5);
    ctx.closePath();
    ctx.fillStyle = '#ff9800';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#cfcfcf';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#333333';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = canvasFont(900, 40);
    ctx.fillText(String(Math.round(speedVal)), cx, cy + 32);
    ctx.fillStyle = '#bdbdbd';
    ctx.font = canvasFont(700, 12);
    ctx.fillText('км/ч', cx, cy + 56);

    if (highBeamActive) {
      ctx.beginPath();
      ctx.arc(cx, cy - 58, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#2196f3';
      ctx.fill();
      ctx.strokeStyle = '#90caf9';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    /* --- Круглый одометр --- */
    const ox = 372;
    const oy = 126;
    const OR = 92;
    ring(ox, oy, OR, 7, roundDash.chrome);
    ring(ox, oy, OR - 7, 2, '#3d3d3d');
    ctx.beginPath();
    ctx.arc(ox, oy, OR - 11, 0, Math.PI * 2);
    ctx.fillStyle = '#141414';
    ctx.fill();

    const hundredths = Math.max(0, Math.floor((distVal || 0) * 100));
    const digitStr = String(hundredths).padStart(5, '0').slice(-5);
    for (let i = 0; i < 5; i++) {
      const a = rad(215 + i * 27.5);
      const dx = ox + Math.cos(a) * (OR - 24);
      const dy = oy + Math.sin(a) * (OR - 24);
      ctx.save();
      ctx.translate(dx, dy);
      ctx.fillStyle = '#0c0c0c';
      ctx.fillRect(-11, -14, 22, 28);
      ctx.strokeStyle = '#4a4a4a';
      ctx.lineWidth = 1;
      ctx.strokeRect(-11, -14, 22, 28);
      ctx.fillStyle = '#f5f5f5';
      ctx.font = '900 18px Consolas,monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(digitStr[i], 0, 1);
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f2f2';
    ctx.font = '900 26px Consolas,monospace';
    ctx.fillText((distVal || 0).toFixed(2).padStart(6, '0'), ox, oy - 4);
    ctx.fillStyle = '#9e9e9e';
    ctx.font = canvasFont(700, 10);
    ctx.fillText('ОБЩИЙ ПРОБЕГ', ox, oy + 30);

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
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffcc80';
    ctx.font = canvasFont(800, 15);
    ctx.fillText(scoreText, sx, 242);
    if (multLabel) {
      ctx.fillStyle = '#ff1744';
      ctx.font = canvasFont(900, 16);
      ctx.fillText(multLabel, sx + wScore, 242);
    }
  }

  function updateCockpitDashboard(
    now: number,
    speedVal: number,
    distVal: number,
    scoreVal: number,
    multVal: number,
    highBeamActive: boolean
  ): void {
    const effStats = G.frameStats || G.applyWearToStats(G.getBikeEffectiveStats(G.selectedBikeId));
    const maxSpd = effStats.maxSpeed;
    const bike = G.selectedBike();
    const isWalker = isWalkerBike(bike);
    const hudStyle = bike.hudStyle || 'digital';
    const gear = G.gearbox ? G.gearbox.gear : 0;
    const gearText = isWalker ? WALKER_NO_GEAR_TEXT : (gear === 0 ? 'N' : String(gear));
    // Обороты и передача приходят из коробки, а не из скорости по вариаторной кривой.
    const rpmFrac = isWalker ? 0 : (G.gearbox ? G.gearbox.rpmFrac : clamp(speedVal / maxSpd, 0, 1));
    const speedText = String(Math.round(speedVal));
    const distText = runDistance(distVal);
    const rubText = rubles(scoreVal);

    if ((isWalker || G.cameraMode === 'third') && G.started && !G.ended) {
      const thirdKey = `${speedText}|${gearText}|${distText}|${rubText}`;
      if (thirdKey !== lastThirdKey) {
        lastThirdKey = thirdKey;
        $('tp-speed').textContent = speedText;
        $('tp-gear').textContent = (gearText === 'N' || gearText === WALKER_NO_GEAR_TEXT) ? gearText : `G${gearText}`;
        $('tp-dist').textContent = distText;
        $('tp-rub').textContent = rubText;
      }
      let pills = '';
      if (multVal > 1) pills += `<span class="tp-pill x2">ВСТРЕЧКА ×${multVal}</span>`;
      if (G.jumpState.airborne) pills += `<span class="tp-pill jump">ПЕРЕЛЁТ: ${G.jumpState.carsJumped} (+${rubles(G.jumpState.liveBonus)})</span>`;
      if (pills !== lastPills) {
        lastPills = pills;
        $('tp-extra').innerHTML = pills;
      }
      return;
    }

    const dashKey = `${bike.id}|${hudStyle}|${speedText}|${distText}|${rubText}|${gearText}|${rpmFrac.toFixed(3)}|${maxSpd}|${multVal}|${highBeamActive ? 1 : 0}`;
    if (dashKey === lastDashKey || now - lastDashDraw < 30) return;
    lastDashKey = dashKey;
    lastDashDraw = now;

    if (hudStyle === 'round') {
      drawRoundDashboard(speedVal, distVal, scoreVal, multVal, highBeamActive, maxSpd, rpmFrac, gearText);
      G.dashTex.needsUpdate = true;
      return;
    }

    const isYura = effStats.isYura;

    if (!dashGrad || !dashGradYura) {
      dashGrad = G.dashCtx.createLinearGradient(0, 0, 0, 256);
      dashGrad.addColorStop(0, '#07131e');
      dashGrad.addColorStop(1, '#0d2233');
      dashGradYura = G.dashCtx.createLinearGradient(0, 0, 0, 256);
      dashGradYura.addColorStop(0, '#140824');
      dashGradYura.addColorStop(1, '#220e3b');
    }
    G.dashCtx.fillStyle = isYura ? dashGradYura : dashGrad;
    G.dashCtx.fillRect(0, 0, 512, 256);

    G.dashCtx.strokeStyle = isYura ? '#ff4081' : '#29b6f6';
    G.dashCtx.lineWidth = 5;
    G.dashCtx.strokeRect(8, 8, 496, 240);

    const bars = 22;
    for (let i = 0; i < bars; i++) {
      const active = (i / bars) <= rpmFrac;
      G.dashCtx.fillStyle = !active ? '#163042' : (i > 17 ? '#ff1744' : i > 13 ? '#ffab00' : '#00e5ff');
      G.dashCtx.fillRect(24 + i * 21, 16, 16, 16);
    }

    G.dashCtx.fillStyle = highBeamActive ? '#00b0ff' : '#132a3a';
    G.dashCtx.beginPath();
    G.dashCtx.arc(470, 46, 16, 0, Math.PI * 2);
    G.dashCtx.fill();
    G.dashCtx.fillStyle = highBeamActive ? '#ffffff' : '#375368';
    G.dashCtx.font = canvasFont(900, 15);
    G.dashCtx.textAlign = 'center';
    G.dashCtx.fillText('HI', 470, 51);

    G.dashCtx.fillStyle = '#ffffff';
    G.dashCtx.font = canvasFont(900, 96);
    G.dashCtx.textAlign = 'right';
    G.dashCtx.fillText(String(Math.round(speedVal)), 248, 142);

    G.dashCtx.textAlign = 'left';
    G.dashCtx.fillStyle = '#4fc3f7';
    G.dashCtx.font = canvasFont(900, 20);
    G.dashCtx.fillText('КМ/Ч', 264, 86);
    G.dashCtx.fillText(`MAX ${Math.round(maxSpd)}`, 264, 112);

    G.dashCtx.fillStyle = '#ffd54f';
    G.dashCtx.font = canvasFont(900, 28);
    G.dashCtx.fillText(`GEAR ${gearText}`, 264, 148);

    G.dashCtx.fillStyle = '#90caf9';
    G.dashCtx.font = canvasFont(800, 16);
    G.dashCtx.fillText('ДИСТАНЦИЯ', 24, 178);
    G.dashCtx.fillStyle = '#ffffff';
    G.dashCtx.font = canvasFont(900, 26);
    G.dashCtx.fillText(distText, 24, 208);

    G.dashCtx.fillStyle = '#ffcc80';
    G.dashCtx.font = canvasFont(800, 16);
    G.dashCtx.fillText(`РУБЛИ${multVal > 1 ? ` ×${multVal}` : ''}`, 264, 178);
    G.dashCtx.fillStyle = '#ffb64e';
    G.dashCtx.font = canvasFont(900, 26);
    G.dashCtx.fillText(grouped(scoreVal), 264, 208);

    G.dashTex.needsUpdate = true;
  }
  return updateCockpitDashboard;
}
