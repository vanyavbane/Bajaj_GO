/* =========================================================================
 * КАСТОМИЗАЦИЯ МОТОЦИКЛА
 * -------------------------------------------------------------------------
 * Цвет, наклейка, выхлоп, фары и шины. Настройки хранятся на байк,
 * открываются за достижения (и заглушку сезонного пропуска), применяются
 * один раз при выборе/загрузке. Превью обновляется сразу при изменении.
 * ========================================================================= */
import * as THREE from 'three';
import { G } from './state.js';
import { isQuteBody, isYuraType } from './engine/ride/vehicle.js';
import { isWalkerBike } from './engine/ride/walker.ts';
import { BIKE_SPECS } from './models/motorcycle/specs.js';
import { SEASON_STICKERS, getSeasonSticker } from './seasonCosmetics.js';

const STORE_KEY = 'bajajGO_customization';

// Сезонный пропуск доступен всем и не сгорает при месячном сбросе. Флаг
// открывает расширенную палитру и цветной дым; прогресс пропуска живёт
// отдельно в js/seasonPass.js.
export const SEASON_PASS_ACTIVE = true;

/** Одна наклейка на мотоцикле: тип, точка на поверхности и нормаль. */
export const STICKER_PRICE = 100;
export const STICKER_LIMIT = 30;

/** @typedef {{uid:string,id:string,x:number,y:number,z:number,nx:number,ny:number,nz:number}} StickerPlacement */
/** @typedef {{color:number|null,sticker:string,stickers:StickerPlacement[],exhaust:string,headlight:string,tires:string,smokeColor:string}} BikeCustomization */

export const CUSTOM_COLORS = [
  { id: 'default', name: 'Заводской', hex: null, unlock: null },
  { id: 'white', name: 'Белый', hex: 0xf2f4f7, unlock: null },
  { id: 'black', name: 'Чёрный', hex: 0x1a1d22, unlock: null },
  { id: 'blue', name: 'Синий', hex: 0x1e88e5, unlock: null },
  { id: 'orange', name: 'Оранжевый', hex: 0xff8f00, unlock: null },
  { id: 'lime', name: 'Лайм', hex: 0xaeea00, unlock: null },
  // TODO: уточнить условия/набор цветов.
  { id: 'gold', name: 'Золото', hex: 0xffc107, unlock: { achievement: 'collector', level: 2, label: '«Коллекционер» II' } },
  { id: 'neon', name: 'Неон', hex: 0x00e5ff, unlock: { achievement: 'speedDemon', level: 1, label: '«Бл#ь я второй» I' } },
  { id: 'crimson', name: 'Багровый', hex: 0xb71c1c, unlock: { achievement: 'closeCall', level: 1, label: '«В притирку» I' } }
];

// Сезонная палитра: любой оттенок и эти свотчи доступны только с пропуском.
const SEASON_COLOR_DEFS = /** @type {[string, string, number][]} */ ([
  ['sp_mint', 'Мята', 0x26e0b0],
  ['sp_aqua', 'Аква', 0x00d4ff],
  ['sp_sky', 'Небо', 0x64b5f6],
  ['sp_indigo', 'Индиго', 0x3949ab],
  ['sp_violet', 'Фиолет', 0x8e24aa],
  ['sp_magenta', 'Маджента', 0xe91e8c],
  ['sp_pink', 'Розовый', 0xff80ab],
  ['sp_rose', 'Роза', 0xff5252],
  ['sp_red', 'Алый', 0xe53935],
  ['sp_rust', 'Ржавый', 0xb44a2a],
  ['sp_sand', 'Песок', 0xd7b26b],
  ['sp_cream', 'Крем', 0xfff1c1],
  ['sp_olive', 'Олива', 0x8b9a2b],
  ['sp_forest', 'Хвоя', 0x1b5e20],
  ['sp_teal', 'Бирюза', 0x00796b],
  ['sp_steel', 'Сталь', 0x78909c],
  ['sp_graphite', 'Графит', 0x37474f],
  ['sp_silver', 'Серебро', 0xc9d1d9],
  ['sp_copper', 'Медь', 0xc06a3a],
  ['sp_bronze', 'Бронза', 0x8d6e3a],
  ['sp_champagne', 'Шампань', 0xe6d3a3],
  ['sp_acid', 'Кислота', 0xccff00],
  ['sp_cyan', 'Циан', 0x18ffff],
  ['sp_tangerine', 'Мандарин', 0xff6d00]
]);

export const SEASON_COLORS = SEASON_COLOR_DEFS.map(([id, name, hex]) => ({
  id,
  name,
  hex,
  season: true,
  unlock: { seasonPass: true, label: 'Сезонный пропуск' }
}));

export const STICKERS = [
  { id: 'none', name: 'Нет', group: 'basic', unlock: null },
  { id: 'heart', name: 'В сердечке', group: 'basic', unlock: null },
  // TODO: уточнить условия/набор наклеек.
  { id: 'sela_dala', name: 'Села-дала', group: 'basic', unlock: { achievement: 'closeCall', level: 1, label: '«В притирку» I' } },
  { id: 'motocentrik', name: 'Мотоцентрик', group: 'basic', unlock: { achievement: 'collector', level: 1, label: '«Коллекционер» I' } },
  { id: 'speed', name: 'Скорость', group: 'basic', unlock: { achievement: 'speedDemon', level: 2, label: '«Бл#ь я второй» II' } },
  // Биомы: набор расширяем, условия пока свободные (TODO: привязать к достижениям).
  { id: 'mountain', name: 'Горы', group: 'biome', unlock: { achievement: 'mountaineer', level: 1, label: '«Горец» I' } },
  { id: 'desert', name: 'Пустыня', group: 'biome', unlock: null },
  { id: 'forest', name: 'Лес', group: 'biome', unlock: null },
  { id: 'city', name: 'Город', group: 'biome', unlock: null },
  { id: 'sea', name: 'Море', group: 'biome', unlock: null },
  // Слоганы: короткие надписи на кузов.
  { id: 'turn_away', name: 'Отвернись', group: 'slogan', unlock: null },
  { id: 'smile', name: 'Улыбнись', group: 'slogan', unlock: null },
  { id: 'flip', name: 'Перевернись', group: 'slogan', unlock: null },
  { id: 'not_critical', name: '#Затоневкритит', group: 'slogan', unlock: null },
  { id: '4k', name: '4K', group: 'slogan', unlock: null },
  { id: 'dolbit_normalno', name: 'Dolbit normalno', group: 'slogan', unlock: null },
  // Процедурный пул сезонного пропуска: 300 наклеек, скрытых до получения
  // награды. Генератор и данные — js/seasonCosmetics.js.
  ...SEASON_STICKERS
];

export const EXHAUST_OPTIONS = [
  { id: 'stock', name: 'Сток', desc: 'Без дыма', smoke: false, unlock: null },
  { id: 'sport', name: 'Спорт', desc: 'Лёгкий дым', smoke: true, unlock: null },
  // TODO: уточнить условия.
  { id: 'straight', name: 'Прямоток', desc: 'Густой дым', smoke: true, unlock: { achievement: 'speedDemon', level: 2, label: '«Бл#ь я второй» II' } }
];

export const HEADLIGHT_OPTIONS = [
  { id: 'halogen', name: 'Галогенки', desc: 'Тёплый свет', color: 0xfff0c8, emissive: 0xffe4a8, intensity: 1.0, glow: 1.0, unlock: null },
  // TODO: уточнить условия.
  { id: 'diode', name: 'Диоды', desc: 'Яркий белый', color: 0xf4fbff, emissive: 0xdaf3ff, intensity: 1.7, glow: 1.25, unlock: { achievement: 'mountaineer', level: 1, label: '«Горец» I' } }
];

export const TIRE_OPTIONS = [
  { id: 'road', name: 'Дорожные', desc: 'Баланс', gripMult: 1.0, tread: 'road', unlock: null },
  { id: 'sport', name: 'Спорт', desc: 'Лучше на асфальте', gripMult: 1.08, tread: 'sport', unlock: null },
  // TODO: уточнить условия.
  { id: 'offroad', name: 'Внедорожные', desc: 'Увереннее на обочине', gripMult: 1.14, tread: 'offroad', unlock: { achievement: 'mountaineer', level: 2, label: '«Горец» II' } }
];

export const SMOKE_COLORS = [
  { id: 'gray', name: 'Серый', hex: 0x3a3f45, unlock: null },
  { id: 'blue', name: 'Синий', hex: 0x3b82d8, unlock: { seasonPass: true, label: 'Сезонный пропуск' } },
  { id: 'red', name: 'Красный', hex: 0xd84a4a, unlock: { seasonPass: true, label: 'Сезонный пропуск' } },
  { id: 'violet', name: 'Фиолетовый', hex: 0x8b5cf6, unlock: { seasonPass: true, label: 'Сезонный пропуск' } }
];

// TODO: уточнить финальные условия/наборы разблокировок.
export const CUSTOMIZATION_UNLOCKS = {
  color: [...CUSTOM_COLORS, ...SEASON_COLORS],
  sticker: STICKERS,
  exhaust: EXHAUST_OPTIONS,
  headlight: HEADLIGHT_OPTIONS,
  tires: TIRE_OPTIONS,
  smokeColor: SMOKE_COLORS
};

function findById(list, id, fallbackId) {
  return list.find(item => item.id === id) || list.find(item => item.id === fallbackId) || list[0];
}

function numberOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

let stickerUidSeq = 0;
function nextStickerUid() {
  stickerUidSeq += 1;
  return `st${Date.now().toString(36)}${stickerUidSeq}`;
}

/** Точка по умолчанию на боку бака: новая наклейка сразу видна и её можно тянуть. */
function defaultStickerPlacement(bikeId, index, stickerId, forcedUid) {
  const spec = getBikeSpec(bikeId);
  const tank = (spec && spec.tank) || {};
  const w = numberOr(tank.w, 0.52);
  const h = numberOr(tank.h, 0.36);
  const y = numberOr(tank.y, 0.95);
  const z = numberOr(tank.z, -0.52);
  const len = numberOr(tank.len, 0.7);
  const side = index % 2 === 0 ? 1 : -1;
  const spreadZ = ((index % 3) - 1) * Math.min(0.12, len * 0.18);
  const spreadY = (Math.floor(index / 6) % 2) * Math.min(0.05, h * 0.16);
  return {
    uid: forcedUid || nextStickerUid(),
    id: stickerId,
    x: side * (w / 2),
    y: y + spreadY,
    z: z + spreadZ,
    nx: side,
    ny: 0,
    nz: 0
  };
}

function normalizeStickerPlacement(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const option = findById(STICKERS, raw.id ?? raw.sticker, 'none');
  if (option.id === 'none') return null;
  const pos = raw.position && typeof raw.position === 'object' ? raw.position : raw;
  const uid = typeof raw.uid === 'string' && raw.uid ? raw.uid : `p${index}`;
  const nx = numberOr(raw.nx, 1);
  const ny = numberOr(raw.ny, 0);
  const nz = numberOr(raw.nz, 0);
  return {
    uid,
    id: option.id,
    x: numberOr(pos.x, 0),
    y: numberOr(pos.y, 0),
    z: numberOr(pos.z, 0),
    nx,
    ny,
    nz
  };
}

function normalizeStickerList(raw, bikeId) {
  if (!raw) {
    // Старый формат: одна наклейка в cfg.sticker. Переносим её в массив.
    const legacy = findById(STICKERS, raw === undefined ? 'none' : raw, 'none');
    return legacy.id === 'none'
      ? []
      : [defaultStickerPlacement(bikeId, 0, legacy.id, `legacy-${legacy.id}`)];
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => normalizeStickerPlacement(item, index))
    .filter(Boolean)
    .slice(0, STICKER_LIMIT);
}

export function defaultBikeCustomization() {
  return {
    color: null,
    sticker: 'none',
    stickers: [],
    exhaust: 'stock',
    headlight: 'halogen',
    tires: 'road',
    smokeColor: 'gray'
  };
}

export function normalizeBikeCustomization(raw, bikeId = G.selectedBikeId) {
  const d = defaultBikeCustomization();
  const src = raw && typeof raw === 'object' ? raw : {};
  const color = src.color;
  d.color = (typeof color === 'number' && Number.isFinite(color)) ? (color & 0xffffff) : null;
  // Сезонная палитра и произвольные оттенки живут только при активном пропуске.
  if (d.color !== null && !G.seasonPassActive && !CUSTOM_COLORS.some(c => c.hex === d.color)) {
    d.color = null;
  }
  d.stickers = normalizeStickerList(
    Array.isArray(src.stickers) ? src.stickers : undefined,
    bikeId
  );
  // Старый cfg.sticker мог сохраниться без массива — тогда мигрируем только его.
  if (!Array.isArray(src.stickers) && src.sticker && src.sticker !== 'none') {
    const legacy = findById(STICKERS, src.sticker, 'none');
    if (legacy.id !== 'none') {
      d.stickers = [defaultStickerPlacement(bikeId, 0, legacy.id, `legacy-${legacy.id}`)];
    }
  }
  d.sticker = d.stickers.length ? d.stickers[d.stickers.length - 1].id : 'none';
  const exhaustRaw = src.exhaust;
  const exhaustId = exhaustRaw && typeof exhaustRaw === 'object' ? exhaustRaw.type : exhaustRaw;
  d.exhaust = findById(EXHAUST_OPTIONS, exhaustId, 'stock').id;
  d.headlight = findById(HEADLIGHT_OPTIONS, src.headlight, 'halogen').id;
  d.tires = findById(TIRE_OPTIONS, src.tires, 'road').id;
  const smokeRaw = src.smokeColor ?? (exhaustRaw && typeof exhaustRaw === 'object' ? exhaustRaw.smokeColor : undefined);
  d.smokeColor = findById(SMOKE_COLORS, smokeRaw, 'gray').id;
  // При выключенном сезонном пропуске цвет дыма всегда серый.
  if (!G.seasonPassActive) d.smokeColor = 'gray';
  return d;
}

export function getAchievementLevel(id) {
  const stats = G.getPlayerStats ? G.getPlayerStats() : null;
  const list = stats && Array.isArray(stats.achievements) ? stats.achievements : [];
  const found = list.find(a => a && a.id === id);
  return found ? Math.max(0, Number(found.level) || 0) : 0;
}

/** Наклейка получена как награда сезонного пропуска и остаётся навсегда. */
export function isSeasonRewardUnlocked(option) {
  const id = option && typeof option === 'object' ? option.id : option;
  if (!id) return false;
  const unlocked = Array.isArray(G.seasonPassUnlockedCosmetics) ? G.seasonPassUnlockedCosmetics : [];
  return unlocked.includes(id);
}

export function isCustomizationUnlocked(option) {
  const unlock = option && option.unlock;
  if (!unlock) return true;
  if (unlock.reward) return isSeasonRewardUnlocked(option);
  if (unlock.seasonPass) return !!G.seasonPassActive;
  if (unlock.achievement) return getAchievementLevel(unlock.achievement) >= (Number(unlock.level) || 1);
  return true;
}

export function unlockLabel(option) {
  const unlock = option && option.unlock;
  if (!unlock) return '';
  if (unlock.reward) return 'Награда сезонного пропуска';
  if (unlock.seasonPass) return 'Сезонный пропуск';
  if (unlock.label) return `Открывается: ${unlock.label}`;
  if (unlock.achievement) return `Открывается за достижение (${unlock.achievement})`;
  return 'Недоступно';
}

function storageObj() {
  return (G.bikeCustomization && typeof G.bikeCustomization === 'object') ? G.bikeCustomization : {};
}

function ownedStickerList() {
  if (!Array.isArray(G.ownedStickers)) G.ownedStickers = [];
  return G.ownedStickers;
}

export function isStickerOwned(stickerId) {
  const option = findById(STICKERS, stickerId, 'none');
  if (option.id === 'none') return true;
  if (ownedStickerList().includes(option.id)) return true;
  // Достижения и пропуск сразу дают наклейку бесплатно, магазинные — после покупки.
  if (option.unlock) return isCustomizationUnlocked(option);
  return false;
}

export function purchaseSticker(stickerId) {
  const option = findById(STICKERS, stickerId, 'none');
  if (option.id === 'none') return { ok: false, reason: 'none' };
  if (isStickerOwned(option.id)) return { ok: true, owned: true };
  if (!isCustomizationUnlocked(option)) return { ok: false, reason: 'locked' };
  if (!Number.isFinite(G.bankPoints) || G.bankPoints < STICKER_PRICE) {
    return { ok: false, reason: 'money' };
  }
  G.bankPoints -= STICKER_PRICE;
  ownedStickerList().push(option.id);
  saveBikeCustomization();
  if (G.audio) G.audio.playSfx('purchase');
  return { ok: true, owned: true };
}

export function getBikeCustomization(bikeId = G.selectedBikeId) {
  return normalizeBikeCustomization(storageObj()[bikeId], bikeId);
}

function sanitizeColorForBike(bikeId, color) {
  if (color === null) return null;
  if (typeof color !== 'number' || !Number.isFinite(color)) return null;
  const hex = color & 0xffffff;
  const option = [...CUSTOM_COLORS, ...SEASON_COLORS].find(c => c.hex === hex);
  if (option) return isCustomizationUnlocked(option) ? hex : null;
  // Любой оттенок вне базового набора — только с сезонным пропуском.
  return G.seasonPassActive ? hex : null;
}

export function setBikeCustomization(bikeId, patch) {
  const current = getBikeCustomization(bikeId);
  const next = normalizeBikeCustomization({ ...current, ...(patch || {}) }, bikeId);
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'color')) {
    next.color = sanitizeColorForBike(bikeId, patch.color);
    // «Заводской» должен вернуть именно заводской цвет, даже если в старом
    // сохранении customColors остался прежний выбор.
    if (next.color === null && G.customColors && typeof G.customColors === 'object') {
      delete G.customColors[bikeId];
    }
  }
  // Не даём выбрать заблокированное.
  if (!isCustomizationUnlocked(findById(EXHAUST_OPTIONS, next.exhaust, 'stock'))) next.exhaust = 'stock';
  if (!isCustomizationUnlocked(findById(HEADLIGHT_OPTIONS, next.headlight, 'halogen'))) next.headlight = 'halogen';
  if (!isCustomizationUnlocked(findById(TIRE_OPTIONS, next.tires, 'road'))) next.tires = 'road';
  if (!isCustomizationUnlocked(findById(SMOKE_COLORS, next.smokeColor, 'gray'))) next.smokeColor = 'gray';
  G.bikeCustomization = { ...storageObj(), [bikeId]: next };
  return next;
}

export function saveBikeCustomization() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      bikeCustomization: storageObj(),
      ownedStickers: ownedStickerList().slice()
    }));
  } catch {
    // localStorage может быть недоступен.
  }
  // Цвет кузова дублируется в старое сохранение для совместимости.
  if (typeof G.saveGarage === 'function') G.saveGarage();
}

export function loadBikeCustomization() {
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  } catch {
    parsed = null;
  }
  const src = parsed && typeof parsed === 'object' && parsed.bikeCustomization && typeof parsed.bikeCustomization === 'object'
    ? parsed.bikeCustomization
    : {};
  // Флаг сезонного пропуска нужен нормализации раньше, чем читаются записи.
  G.seasonPassActive = SEASON_PASS_ACTIVE;
  const knownSticker = (id) => STICKERS.some(s => s.id === id && s.id !== 'none');
  G.ownedStickers = parsed && Array.isArray(parsed.ownedStickers)
    ? parsed.ownedStickers.filter(knownSticker)
    : [];
  // Совместимость с задачей 22: наклейки тогда были бесплатными, поэтому
  // всё, что уже стоит на байках, считаем купленным.
  for (const raw of Object.values(src)) {
    if (!raw || typeof raw !== 'object') continue;
    if (Array.isArray(raw.stickers)) {
      for (const item of raw.stickers) {
        const id = item && typeof item === 'object' ? item.id || item.sticker : null;
        if (knownSticker(id) && !G.ownedStickers.includes(id)) G.ownedStickers.push(id);
      }
    } else if (knownSticker(raw.sticker)) {
      if (!G.ownedStickers.includes(raw.sticker)) G.ownedStickers.push(raw.sticker);
    }
  }
  const out = /** @type {Record<string, BikeCustomization>} */ ({});
  for (const [bikeId, raw] of Object.entries(src)) out[bikeId] = normalizeBikeCustomization(raw, bikeId);
  G.bikeCustomization = out;
  return out;
}

// Лёгкое чтение шин для кадра: без нормализации и лишних объектов.
function storedTireOption(bikeId) {
  const raw = storageObj()[bikeId];
  const id = raw && typeof raw === 'object' ? raw.tires : 'road';
  return findById(TIRE_OPTIONS, id, 'road');
}

export function getTireGripMult(bikeId = G.selectedBikeId) {
  return storedTireOption(bikeId).gripMult || 1;
}

export function getTireType(bikeId = G.selectedBikeId) {
  return storedTireOption(bikeId).id;
}

export function canCustomizeBike(bike) {
  if (!bike) return false;
  if (isWalkerBike(bike) || isQuteBody(bike.vType) || isYuraType(bike.vType)) return false;
  return true;
}

const stickerTextureCache = new Map();
const treadTextureCache = new Map();

function colorCss(hex) {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function drawStickerArt(ctx, w, h, stickerId) {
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
    const drawHeart = (x, y, s, fill) => {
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
    const label = (text, y, size, fill = '#11161d', stroke = 'rgba(255,255,255,0.9)', maxWidth = 0, rotate = 0) => {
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
      const pine = (x, baseY, h, w, fill) => {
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
      const building = (x, w, h, fill) => {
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
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ color?: string, bg?: string, shapeId?: string }} sticker
 */
function drawSeasonEmblem(ctx, sticker) {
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

const stickerDataUrlCache = new Map();
/** Превью наклейки для плитки в интерфейсе: тот же рисунок, без текстурной обёртки. */
export function stickerDataUrl(stickerId, size = 96) {
  const key = `${stickerId || 'none'}:${size}`;
  if (stickerDataUrlCache.has(key)) return stickerDataUrlCache.get(key);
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

function makeStickerTexture(stickerId) {
  if (stickerTextureCache.has(stickerId)) return stickerTextureCache.get(stickerId);
  const tex = G.createCanvasTexture(256, 256, (ctx, w, h) => {
    drawStickerArt(ctx, w, h, stickerId);
  }, 1, 1, true);
  tex.needsUpdate = true;
  stickerTextureCache.set(stickerId, tex);
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function createStickerDecalMaterial(stickerId) {
  if (!stickerId || stickerId === 'none') return null;
  return new THREE.MeshBasicMaterial({
    map: makeStickerTexture(stickerId),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    side: THREE.FrontSide
  });
}

export function getTreadTexture(kind) {
  return makeTreadTexture(kind || 'road');
}

function makeTreadTexture(kind) {
  if (treadTextureCache.has(kind)) return treadTextureCache.get(kind);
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

function getBikeSpec(bikeId) {
  return BIKE_SPECS[bikeId] || null;
}

/** Общий размер наклейки: чуть меньше бака, чтобы читалась и не вылезала. */
export function stickerSize(bikeId) {
  const spec = getBikeSpec(bikeId);
  const tank = (spec && spec.tank) || {};
  const len = numberOr(tank.len, 0.72);
  const h = numberOr(tank.h, 0.36);
  return Math.max(0.13, Math.min(0.26, Math.min(len * 0.3, h * 0.55)));
}

let stickerGeometry = null;
function getStickerGeometry() {
  if (!stickerGeometry) stickerGeometry = new THREE.PlaneGeometry(1, 1);
  return stickerGeometry;
}

const stickerMaterialCache = new Map();

function getStickerMaterial(stickerId) {
  if (!stickerId || stickerId === 'none') return null;
  if (!stickerMaterialCache.has(stickerId)) {
    stickerMaterialCache.set(stickerId, new THREE.MeshBasicMaterial({
      map: makeStickerTexture(stickerId),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      side: THREE.FrontSide
    }));
  }
  return stickerMaterialCache.get(stickerId);
}

const FLAT_NORMAL = new THREE.Vector3(0, 0, 1);

// Обводка выбранной наклейки: тонкое кольцо по краю плоскости.
let stickerRingGeometry = null;
let stickerRingMaterial = null;

function ensureSelectionRing(mesh) {
  let ring = mesh.getObjectByName('stickerSelection');
  if (ring) return ring;
  if (!stickerRingGeometry) stickerRingGeometry = new THREE.RingGeometry(0.43, 0.5, 40);
  if (!stickerRingMaterial) {
    stickerRingMaterial = new THREE.MeshBasicMaterial({
      color: 0x6fc3e8,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false
    });
  }
  ring = new THREE.Mesh(stickerRingGeometry, stickerRingMaterial);
  ring.name = 'stickerSelection';
  ring.position.z = 0.002;
  ring.renderOrder = 31;
  // Кольцо — часть наклейки: клик по нему тоже выделяет наклейку.
  ring.userData.stickerUid = mesh.userData.stickerUid;
  mesh.add(ring);
  return ring;
}

function stickerMeshMap(group) {
  const cached = group.userData.meshes;
  if (cached instanceof Map) return cached;
  const map = new Map();
  for (const child of group.children) {
    const uid = child && child.userData && child.userData.stickerUid;
    if (uid) map.set(uid, child);
  }
  group.userData.meshes = map;
  return map;
}

export function applyStickerTransform(mesh, placement, bikeId, selected) {
  if (!mesh || !placement) return;
  const nx = numberOr(placement.nx, 1);
  const ny = numberOr(placement.ny, 0);
  const nz = numberOr(placement.nz, 0);
  const normal = new THREE.Vector3(nx, ny, nz);
  if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0);
  normal.normalize();
  const size = stickerSize(bikeId) * (selected ? 1.12 : 1);
  // Небольшой отступ по нормали: наклейка лежит на поверхности без мерцания.
  mesh.position.set(
    numberOr(placement.x, 0) + normal.x * 0.004,
    numberOr(placement.y, 0) + normal.y * 0.004,
    numberOr(placement.z, 0) + normal.z * 0.004
  );
  mesh.quaternion.setFromUnitVectors(FLAT_NORMAL, normal);
  mesh.scale.set(size, size, 1);
  mesh.visible = true;
  ensureSelectionRing(mesh).visible = !!selected;
}

/**
 * Приводит группу плоскостей к списку наклеек. Меши переиспользуются по uid,
 * поэтому перетаскивание не создаёт мусор и не дёргает сцену.
 * @param {THREE.Group | null | undefined} group
 * @param {StickerPlacement[] | null | undefined} placements
 * @param {string} bikeId
 * @param {string | null} [selectedUid]
 */
export function syncStickerGroup(group, placements, bikeId, selectedUid = null) {
  if (!group) return;
  const list = Array.isArray(placements) ? placements : [];
  const byUid = new Map();
  for (const item of list) {
    if (item && typeof item.uid === 'string' && item.uid) byUid.set(item.uid, item);
  }
  const meshes = stickerMeshMap(group);
  for (const [uid, mesh] of Array.from(meshes.entries())) {
    if (byUid.has(uid)) continue;
    group.remove(mesh);
    meshes.delete(uid);
  }
  for (const placement of list) {
    const material = getStickerMaterial(placement.id);
    if (!material) continue;
    let mesh = meshes.get(placement.uid);
    if (!mesh) {
      mesh = new THREE.Mesh(getStickerGeometry(), material);
      mesh.name = `bikeSticker-${placement.uid}`;
      mesh.userData.stickerUid = placement.uid;
      group.add(mesh);
      meshes.set(placement.uid, mesh);
    }
    if (mesh.material !== material) mesh.material = material;
    mesh.renderOrder = 30;
    applyStickerTransform(mesh, placement, bikeId, placement.uid === selectedUid);
  }
  group.userData.placements = list.map(item => ({ ...item }));
  group.userData.placementCount = list.length;
  group.userData.stickerId = list.length ? list[list.length - 1].id : 'none';
  group.visible = list.length > 0;
}

export function createBikeStickerGroup() {
  const group = new THREE.Group();
  group.name = 'bikeStickers';
  group.userData = { stickerId: 'none', placementCount: 0, meshes: new Map() };
  return group;
}

/* =========================================================================
 * ПРИМЕНЕНИЕ К ИГРОКУ
 * -------------------------------------------------------------------------
 * Всё вызывается один раз при выборе/загрузке байка и при изменении настроек.
 * Материалы не пересоздаются: меняются map/color/emissive у уже собранной
 * модели. Наклейка — две плоскости, добавленные после склейки шасси.
 * ========================================================================= */

const HEADLIGHT_BASE = { color: 0xfff8e1, emissive: 0xfff4d6 };

export function headlightOption(id) {
  return findById(HEADLIGHT_OPTIONS, id, 'halogen');
}

export function tireOption(id) {
  return findById(TIRE_OPTIONS, id, 'road');
}

export function exhaustOption(id) {
  return findById(EXHAUST_OPTIONS, id, 'stock');
}

export function smokeColorOption(id) {
  return findById(SMOKE_COLORS, id, 'gray');
}

export function ensurePlayerStickerGroup() {
  if (G.bikeStickerGroup) return G.bikeStickerGroup;
  if (!G.bikeChassisGroup) return null;
  G.bikeStickerGroup = createBikeStickerGroup();
  G.bikeChassisGroup.add(G.bikeStickerGroup);
  return G.bikeStickerGroup;
}

export function updateBikeStickerVisibility(visible) {
  const group = G.bikeStickerGroup;
  if (!group) return;
  group.visible = !!visible && (group.userData.placementCount || 0) > 0;
}

function applyHeadlight(cfg) {
  const opt = headlightOption(cfg.headlight);
  if (G.M && G.M.headlightMat) {
    G.M.headlightMat.color.setHex(opt.color);
    G.M.headlightMat.emissive.setHex(opt.emissive);
  }
  G.headlightGlowScale = opt.glow || 1;
  G.headlightBeam = {
    intensityMult: opt.intensity || 1,
    distanceMult: 1 + Math.max(0, (opt.intensity || 1) - 1) * 0.5,
    color: opt.color
  };
  G.headlightVersion = (G.headlightVersion || 0) + 1;
}

function applyTires(cfg) {
  const opt = tireOption(cfg.tires);
  const map = getTreadTexture(opt.tread);
  for (const mat of [G.playerTireMat, G.playerTreadMat]) {
    if (!mat) continue;
    if (mat.map !== map) {
      mat.map = map;
      mat.needsUpdate = true;
    }
  }
}

function applyExhaust(cfg) {
  const opt = exhaustOption(cfg.exhaust);
  const color = smokeColorOption(cfg.smokeColor);
  const smoky = !!opt.smoke;
  G.playerExhaustSmoke = {
    active: smoky,
    interval: opt.id === 'straight' ? 0.16 : 0.32,
    size: opt.id === 'straight' ? 0.34 : 0.22,
    colorHex: color.hex,
    timer: 0
  };
}

function applyStickers(cfg, bikeId) {
  const group = ensurePlayerStickerGroup();
  if (!group) return;
  syncStickerGroup(group, cfg.stickers, bikeId, null);
}

/** Сброс к заводскому виду: qute/Юра/пеший и выход в меню без кастома. */
export function resetPlayerCustomization() {
  if (G.M && G.M.headlightMat) {
    G.M.headlightMat.color.setHex(HEADLIGHT_BASE.color);
    G.M.headlightMat.emissive.setHex(HEADLIGHT_BASE.emissive);
  }
  G.headlightGlowScale = 1;
  G.headlightBeam = { intensityMult: 1, distanceMult: 1, color: 0xfff6d6 };
  G.headlightVersion = (G.headlightVersion || 0) + 1;
  for (const mat of [G.playerTireMat, G.playerTreadMat]) {
    if (!mat) continue;
    if (mat.map) {
      mat.map = null;
      mat.needsUpdate = true;
    }
  }
  G.playerExhaustSmoke = { active: false, interval: 0, size: 0, colorHex: 0x3a3f45, timer: 0 };
  const group = G.bikeStickerGroup;
  if (group) {
    syncStickerGroup(group, [], G.selectedBikeId, null);
    group.visible = false;
  }
}

export function applyBikeCustomization(bikeId = G.selectedBikeId) {
  const bike = (G.bikeCatalog || []).find(b => b && b.id === bikeId);
  const cfg = getBikeCustomization(bikeId);
  if (!bike || !canCustomizeBike(bike)) {
    resetPlayerCustomization();
    return cfg;
  }
  applyHeadlight(cfg);
  applyTires(cfg);
  applyExhaust(cfg);
  applyStickers(cfg, bikeId);
  return cfg;
}

/* =========================================================================
 * РЕДАКТИРОВАНИЕ НАКЛЕЕК В ВИТРИНЕ
 * -------------------------------------------------------------------------
 * Пока открыт экран кастомизации, наклейки живут в pending-массиве. Это
 * позволяет двигать/добавлять их без записи в сохранение: «Сохранить»
 * переносит pending в конфиг байка, «Отмена»/Escape/уход — откатывают.
 * ========================================================================= */

/** @type {{bikeId:string, placements:StickerPlacement[], selectedUid:string|null} | null} */
let stickerEdit = null;

function syncEditingPreview() {
  if (!stickerEdit) return;
  const group = G.shopPreviewStickerGroup;
  if (!group) return;
  syncStickerGroup(group, stickerEdit.placements, stickerEdit.bikeId, stickerEdit.selectedUid);
}

export function beginStickerEdit(bikeId = G.selectedBikeId) {
  if (stickerEdit && stickerEdit.bikeId === bikeId) return stickerEdit.placements;
  const cfg = getBikeCustomization(bikeId);
  stickerEdit = {
    bikeId,
    placements: cfg.stickers.map(item => ({ ...item })),
    selectedUid: null
  };
  return stickerEdit.placements;
}

export function isStickerEditing(bikeId) {
  return !!stickerEdit && (!bikeId || stickerEdit.bikeId === bikeId);
}

export function getStickerPlacements(bikeId = G.selectedBikeId) {
  if (stickerEdit && stickerEdit.bikeId === bikeId) return stickerEdit.placements;
  return getBikeCustomization(bikeId).stickers;
}

export function getSelectedStickerUid() {
  return stickerEdit ? stickerEdit.selectedUid : null;
}

export function selectBikeSticker(uid) {
  if (!stickerEdit) return;
  stickerEdit.selectedUid = uid || null;
  syncEditingPreview();
}

export function addBikeSticker(stickerId) {
  if (!stickerEdit) return { ok: false, reason: 'not-editing' };
  if (stickerEdit.placements.length >= STICKER_LIMIT) return { ok: false, reason: 'limit' };
  const option = findById(STICKERS, stickerId, 'none');
  if (option.id === 'none') return { ok: false, reason: 'none' };
  if (!isStickerOwned(option.id)) return { ok: false, reason: 'locked' };
  const placement = defaultStickerPlacement(
    stickerEdit.bikeId,
    stickerEdit.placements.length,
    option.id
  );
  stickerEdit.placements.push(placement);
  stickerEdit.selectedUid = placement.uid;
  syncEditingPreview();
  return { ok: true, placement };
}

export function moveBikeSticker(uid, x, y, z, nx, ny, nz) {
  if (!stickerEdit) return false;
  const placement = stickerEdit.placements.find(item => item.uid === uid);
  if (!placement) return false;
  placement.x = numberOr(x, placement.x);
  placement.y = numberOr(y, placement.y);
  placement.z = numberOr(z, placement.z);
  placement.nx = numberOr(nx, placement.nx);
  placement.ny = numberOr(ny, placement.ny);
  placement.nz = numberOr(nz, placement.nz);
  syncEditingPreview();
  return true;
}

export function removeBikeSticker(uid) {
  if (!stickerEdit) return false;
  const before = stickerEdit.placements.length;
  stickerEdit.placements = stickerEdit.placements.filter(item => item.uid !== uid);
  if (stickerEdit.selectedUid === uid) stickerEdit.selectedUid = null;
  if (stickerEdit.placements.length === before) return false;
  syncEditingPreview();
  return true;
}

export function saveStickerEdit() {
  if (!stickerEdit) return false;
  const bikeId = stickerEdit.bikeId;
  const stickers = stickerEdit.placements.map(item => ({ ...item }));
  setBikeCustomization(bikeId, {
    stickers,
    sticker: stickers.length ? stickers[stickers.length - 1].id : 'none'
  });
  stickerEdit = null;
  saveBikeCustomization();
  if (bikeId === G.selectedBikeId) applyBikeCustomization(bikeId);
  return true;
}

export function cancelStickerEdit() {
  if (!stickerEdit) return false;
  const bikeId = stickerEdit.bikeId;
  stickerEdit = null;
  const group = G.shopPreviewStickerGroup;
  if (group) syncStickerGroup(group, getBikeCustomization(bikeId).stickers, bikeId, null);
  return true;
}

export function initBikeCustomization() {
  loadBikeCustomization();

  // Старые сохранения хранили только цвет в customColors. Переносим его в
  // новую секцию, чтобы палитра кастомизации показывала текущий цвет.
  const seeded = { ...(G.bikeCustomization || {}) };
  const legacy = G.customColors && typeof G.customColors === 'object' ? G.customColors : {};
  for (const [bikeId, hex] of Object.entries(legacy)) {
    if (seeded[bikeId] || typeof hex !== 'number' || !Number.isFinite(hex)) continue;
    seeded[bikeId] = normalizeBikeCustomization({ color: hex });
  }
  G.bikeCustomization = seeded;

  G.seasonPassActive = SEASON_PASS_ACTIVE;
  G.getBikeCustomization = getBikeCustomization;
  G.setBikeCustomization = setBikeCustomization;
  G.saveBikeCustomization = saveBikeCustomization;
  G.getTireGripMult = getTireGripMult;
  G.getTireType = getTireType;
  G.applyBikeCustomization = applyBikeCustomization;
  G.resetPlayerCustomization = resetPlayerCustomization;
  G.updateBikeStickerVisibility = updateBikeStickerVisibility;
  G.beginStickerEdit = beginStickerEdit;
  G.isStickerEditing = isStickerEditing;
  G.getStickerPlacements = getStickerPlacements;
  G.getSelectedStickerUid = getSelectedStickerUid;
  G.selectBikeSticker = selectBikeSticker;
  G.addBikeSticker = addBikeSticker;
  G.moveBikeSticker = moveBikeSticker;
  G.removeBikeSticker = removeBikeSticker;
  G.saveStickerEdit = saveStickerEdit;
  G.cancelStickerEdit = cancelStickerEdit;
  G.purchaseSticker = purchaseSticker;
  G.isStickerOwned = isStickerOwned;

  ensurePlayerStickerGroup();
  applyBikeCustomization(G.selectedBikeId);
}
