/* =========================================================================
 * ПАЛИТРЫ ВРЕМЕНИ СУТОК И БИОМНЫХ АТМОСФЕР
 * -------------------------------------------------------------------------
 * Источник: референс `Cover art.bmp`.
 * Характер: тёмная холодная ночь с засветкой города, низкая насыщенность,
 * без неона. Небо и туман в сине-серых тонах, свет — нейтрально-холодный.
 * Меняя эти значения, обновляйте docs/STYLE.md.
 * ========================================================================= */
import * as THREE from 'three';
import { BIOMES } from '../engine/world/biomes.js';

/** Состояние суток. Рассвет встаёт между ночью и днём последнего сегмента цикла. */
export type TodState = 'day' | 'night' | 'sunset' | 'dawn';

export interface TodPalette {
  top: THREE.Color;
  mid: THREE.Color;
  bot: THREE.Color;
  fog: THREE.Color;
  cloud: THREE.Color;
  storm: THREE.Color;
  /** Свечение облаков из цвета солнца/луны: тёплая подсветка заката и
   *  рассвета, слабый лунный отсвет ночью, ноль днём (0…0.3). */
  cloudGlow: number;
  sunCol: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  sunInt: number;
  hemiInt: number;
  /** Целевой уровень ночной подсветки (0 — день, 1 — ночь). lighting.ts
   *  считает свой уровень от высоты солнца; этот — сглаженная цель для UI и меню. */
  glow: number;
}

export type BiomeColorKey = 'top' | 'mid' | 'bot' | 'fog' | 'cloud';

export const todPalettes: Record<TodState, TodPalette> = {
  day: {
    top: new THREE.Color(0x2a5c94),
    mid: new THREE.Color(0x7fa9c9),
    bot: new THREE.Color(0xc9dae8),
    fog: new THREE.Color(0x9ab8ce),
    cloud: new THREE.Color(0xe8eef5),
    storm: new THREE.Color(0x3f4b5e),
    cloudGlow: 0,
    sunCol: new THREE.Color(0xfff0d6),
    hemiSky: new THREE.Color(0xd6e6f2),
    hemiGround: new THREE.Color(0x2b3640),
    sunInt: 2.3,
    hemiInt: 1.25,
    glow: 0,
  },
  sunset: {
    top: new THREE.Color(0x241a3a),
    mid: new THREE.Color(0xa85a68),
    bot: new THREE.Color(0xd98455),
    fog: new THREE.Color(0x8f5a68),
    cloud: new THREE.Color(0xc98a74),
    storm: new THREE.Color(0x3b2438),
    cloudGlow: 0.3,
    sunCol: new THREE.Color(0xe08a5a),
    hemiSky: new THREE.Color(0xb48c86),
    hemiGround: new THREE.Color(0x2a2320),
    sunInt: 1.65,
    hemiInt: 0.85,
    glow: 0.35,
  },
  night: {
    top: new THREE.Color(0x121a30),
    mid: new THREE.Color(0x1e2a44),
    bot: new THREE.Color(0x2c3a58),
    fog: new THREE.Color(0x1b2740),
    cloud: new THREE.Color(0x36445e),
    storm: new THREE.Color(0x10151f),
    cloudGlow: 0.06,
    sunCol: new THREE.Color(0x9aabc4),
    hemiSky: new THREE.Color(0x5a6a86),
    hemiGround: new THREE.Color(0x141a26),
    sunInt: 0.4,
    hemiInt: 0.3,
    glow: 1,
  },
  // Рассвет: холодное индиго сверху, тёплый персиковый у горизонта, фонари ещё горят.
  dawn: {
    top: new THREE.Color(0x1e2444),
    mid: new THREE.Color(0x7c6080),
    bot: new THREE.Color(0xe0a078),
    fog: new THREE.Color(0x5e5268),
    cloud: new THREE.Color(0xb498a2),
    storm: new THREE.Color(0x262134),
    cloudGlow: 0.18,
    sunCol: new THREE.Color(0xf2ad80),
    hemiSky: new THREE.Color(0x948296),
    hemiGround: new THREE.Color(0x201c24),
    sunInt: 0.75,
    hemiInt: 0.5,
    glow: 0.55,
  },
};

/** Небо локации читается из каталога, в том же порядке, что и веса биома. */
export const biomeAtmos = BIOMES.map((biome) => ({
  top: new THREE.Color(biome.sky.top),
  mid: new THREE.Color(biome.sky.mid),
  bot: new THREE.Color(biome.sky.bot),
  fog: new THREE.Color(biome.sky.fog),
  cloud: new THREE.Color(biome.sky.cloud),
  fogMul: biome.sky.fogMul,
  cloudY: biome.sky.cloudY,
  cloudScale: biome.sky.cloudScale,
}));
