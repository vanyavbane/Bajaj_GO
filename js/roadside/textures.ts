/* =========================================================================
 * ОБОЧИНА: ТЕКСТУРЫ ЩИТОВ И УКАЗАТЕЛЕЙ
 * -------------------------------------------------------------------------
 * Процедурные рекламные щиты и зелёные указатели каждого биома.
 * ========================================================================= */
import { BIOMES, PROCEDURAL_BOARDS } from '../engine/world/biomes.js';
import type * as THREE from 'three';
import { createCanvasTexture } from '../render/canvasTexture.js';

type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

/** Рисует щиты и указатели. Возвращает их и номера щитов каждого биома. */
export function buildRoadsideTextures() {
  const billboardTextures: THREE.CanvasTexture[] = [];
  function buildBillboardTextures() {
    const specs: Paint[] = [
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#0d0d11');
        g.addColorStop(0.6, '#220508');
        g.addColorStop(1, '#c61a24');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ff2a36';
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'italic 900 44px Arial';
        ctx.fillText('BAJAJ PULSAR', 28, 72);
        ctx.fillStyle = '#ff3d47';
        ctx.font = '900 28px Arial';
        ctx.fillText('NS125 · NS200 · N250', 28, 114);
        ctx.fillStyle = '#d8dee9';
        ctx.font = '700 20px Arial';
        ctx.fillText('ЧИСТЫЙ ДРАЙВ В ПОТОКЕ', 28, 156);
      },
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#082618');
        g.addColorStop(1, '#1b6b45');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#69f0ae';
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        ctx.fillStyle = '#69f0ae';
        ctx.font = 'italic 900 42px Arial';
        ctx.fillText('DOMINAR 400', 26, 68);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 32px Arial';
        ctx.fillText('BAJAJ TOURING POWER', 26, 116);
        ctx.fillStyle = '#ffd54f';
        ctx.font = '800 22px Arial';
        ctx.fillText('cbpnk.com · Radio · SkyLands', 26, 158);
      },
      (ctx, w, h) => {
        ctx.fillStyle = '#0d4d29';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffb300';
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        const lg = ctx.createLinearGradient(0, 25, 0, 130);
        lg.addColorStop(0, '#ffee58');
        lg.addColorStop(0.5, '#ff9800');
        lg.addColorStop(1, '#e53935');
        ctx.fillStyle = lg;
        ctx.font = 'italic 900 64px Arial';
        ctx.fillText('bajaj GO', 28, 96);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 24px Arial';
        ctx.fillText('BAJAJ QUTE · УЖЕ В ГАРАЖЕ', 28, 148);
      },
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#5f0910');
        g.addColorStop(1, '#b71c1c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 9;
        ctx.strokeRect(12, 12, w - 24, h - 24);
        ctx.fillStyle = '#ffd700';
        ctx.font = '900 54px Arial';
        ctx.fillText('bass_by_vvb', 32, 86);
        ctx.fillStyle = '#fff8e1';
        ctx.font = '800 24px Arial';
        ctx.fillText('PREMIUM LOW SOUND', 32, 138);
      },
      (ctx, w, h) => {
        ctx.fillStyle = '#0b0c12';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 18; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#ff6d00' : '#ffab00';
          ctx.beginPath();
          const fx = 30 + i * 26;
          ctx.moveTo(fx, h);
          ctx.lineTo(fx + 16, 35 + (i % 3) * 22);
          ctx.lineTo(fx + 32, h);
          ctx.fill();
        }
        ctx.fillStyle = '#f5f5f5';
        ctx.fillRect(w / 2 - 46, 38, 92, 68);
        ctx.fillRect(w / 2 - 30, 106, 60, 32);
        ctx.fillStyle = '#00e5ff';
        ctx.fillRect(w / 2 - 32, 58, 22, 22);
        ctx.fillRect(w / 2 + 10, 58, 22, 22);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 24px Arial';
        ctx.fillText('QUTE ЮРЫ ВОЛКОВА · 350 КМ/Ч', 48, 174);
      },
      (ctx, w, h) => {
        ctx.fillStyle = '#142238';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#4fc3f7';
        ctx.font = '900 42px Arial';
        ctx.fillText('ГРУЗОПЕРЕВОЗКИ 24/7', 28, 74);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 24px Arial';
        ctx.fillText('ИП СОКОЛОВ · БЫСТРО', 28, 126);
      },
      (ctx, w, h) => {
        ctx.fillStyle = '#241236';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ea80fc';
        ctx.font = '900 42px Arial';
        ctx.fillText('VOXEL TUNING', 26, 74);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 24px Arial';
        ctx.fillText('НУЛЕВИК · КАРБЮРАТОР · ТОРМОЗА', 26, 126);
      },
      (ctx, w, h) => {
        ctx.fillStyle = '#1b3826';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ffd54f';
        ctx.font = '900 42px Arial';
        ctx.fillText('AB_ПОКОС', 24, 74);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 24px Arial';
        ctx.fillText('Покос участков ДОРОГО', 24, 126);
      },
      (ctx, w, h) => {
        ctx.fillStyle = '#2d1c14';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ff9e80';
        ctx.font = '900 42px Arial';
        ctx.fillText('БЕНЗИН АИ-100', 26, 74);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 24px Arial';
        ctx.fillText('ДЛЯ ЗАРЯЖЕННЫХ QUTE', 26, 126);
      },
    ];
    for (const fn of specs) billboardTextures.push(createCanvasTexture(512, 192, fn));
    if (billboardTextures.length !== PROCEDURAL_BOARDS) {
      throw new Error(`Процедурных щитов ${billboardTextures.length}, каталог ждёт ${PROCEDURAL_BOARDS}`);
    }
  }
  buildBillboardTextures();

  /* Указатели и набор щитов читаются из записи локации, в порядке каталога. */
  function paintSign(title: string, subtitle: string, arrows: number): THREE.CanvasTexture {
    const mark = arrows === 2 ? '  ⬇  ⬇' : '  ⬇';
    const titleSize = arrows === 2 ? 32 : 30;
    const subSize = arrows === 2 ? 24 : 22;
    return createCanvasTexture(512, 140, (ctx, w, h) => {
      ctx.fillStyle = '#006b2d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${titleSize}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText(title, w / 2, 54);
      ctx.fillStyle = '#ffeb3b';
      ctx.font = `800 ${subSize}px Arial`;
      ctx.fillText(subtitle + mark, w / 2, 102);
    });
  }
  const biomeSignTextures = BIOMES.map((biome) =>
    biome.signs.map((sign) => paintSign(sign.title, sign.subtitle, biome.signArrows))
  );
  const billboardIndexByBiome = BIOMES.map((biome) => biome.boards);
  return { billboardTextures, biomeSignTextures, billboardIndexByBiome };
}
