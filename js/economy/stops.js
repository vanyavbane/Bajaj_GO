/* =========================================================================
 * ЭКОНОМИКА: ОСТАНОВКИ НА ТРАССЕ
 * -------------------------------------------------------------------------
 * Пять остановок (АЗС, СТО, тюнинг, рестораны) переиспользуются: ушедшая
 * назад переносится вперёд на 300–800 м. У каждой щит у обочины и светящаяся
 * зона в крайней попутной полосе. Медленнее 50 км/ч через зону — открывается
 * меню остановки (onStopEntered). В развязку остановка не встаёт.
 * ========================================================================= */
import * as THREE from 'three';
import { iconPaths } from '@bajajgo/design';
import { outerLane } from '../engine/road/lanes.js';
import { meters } from '../engine/economy/money.js';
import { EXIT_ENTER_SPEED, EXIT_ZONE_LENGTH, EXIT_ZONE_OFFSET, EXIT_ZONE_WIDTH, crossedExitBox, exitBoxCenter } from '../engine/ride/rules.js';
import { placeIfMoved } from '../engine/world/stream.js';
import { G } from '../state.js';
import {
  EXIT_COUNT, EXIT_HINT_ICONS, EXIT_HINT_LABELS, EXIT_MAX_GAP, EXIT_META, EXIT_MIN_GAP, EXIT_TYPES,
  RESTAURANT_EXIT_TYPES, SERVICE_EXIT_TYPES, isRestaurantExit
} from './catalog.js';
import { eco } from './store.js';

const $ = G.$;
const clamp = G.clamp;
const lerp = G.lerp;

/** Зелёный — еда/заказы, жёлтый — сервис (АЗС, СТО, тюнинг). */
const EXIT_MARKER_COLORS = { food: 0x3ce07d, service: 0xffd24a };
/** Подсказка о ближайшей остановке видна за столько метров. */
const EXIT_HINT_RANGE = 160;

/**
 * На какой обочине стоят остановки. 'right' — все на правой обочине:
 * маркер «левой» точки падал на внутреннюю попутную полосу посреди дороги.
 * Значения: 'right' | 'left' | 'both' (чередование).
 */
const POI_SIDES = /** @type {'right' | 'left' | 'both'} */ ('right');

/** Пул остановок. Лежит и на G.exitPool: его читают ремонт и отладка. */
export const exitPool = [];

let textures = null;
let exitPulseT = 0;
let exitHintKey = '';
let exitPrevS = null;
/**
 * Что делать, когда байк медленно проехал зону остановки. Подключает index.js.
 * @type {(exit: object) => void}
 */
let enterStop = () => {};

/** @param {(exit: object) => void} fn */
export function onStopEntered(fn) {
  enterStop = fn;
}

/* ---------- Текстуры щитов и маркеров ---------- */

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

/* ---------- Модели ---------- */

function createExitMarker() {
  const marker = new THREE.Group();

  // Полупрозрачная светящаяся зона на асфальте: emissive-вид за счёт
  // аддитивного смешивания, без реальных источников света и постобработки.
  const zoneMat = new THREE.MeshBasicMaterial({
    map: textures.zone,
    color: EXIT_MARKER_COLORS.food,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4
  });
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(EXIT_ZONE_WIDTH, EXIT_ZONE_LENGTH), zoneMat);
  zone.rotation.x = -Math.PI / 2;
  marker.add(zone);

  const iconMat = new THREE.SpriteMaterial({
    map: textures.icons.fuel,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  const icon = new THREE.Sprite(iconMat);
  icon.position.set(0, 2.75, 0);
  icon.scale.set(2.1, 2.1, 1);
  marker.add(icon);

  const labelMat = new THREE.SpriteMaterial({
    map: textures.labels.fuel,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  const label = new THREE.Sprite(labelMat);
  label.position.set(0, 1.35, 0);
  label.scale.set(4.2, 1.15, 1);
  marker.add(label);

  marker.visible = false;
  G.scene.add(marker);
  return { marker, zoneMat, iconSprite: icon, labelSprite: label };
}

function createExitObject() {
  const group = new THREE.Group();

  const spurMat = new THREE.MeshStandardMaterial({ color: 0x1d232e, roughness: 0.95, metalness: 0.05 });
  const spur = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.14, 30), spurMat);
  spur.position.y = 0.07;
  spur.receiveShadow = true;
  group.add(spur);

  const lineMat = new THREE.MeshStandardMaterial({
    color: 0x9a9a8a, emissive: 0x2a2a22, emissiveIntensity: 0.35, roughness: 0.7
  });
  for (const off of [-3.25, 3.25]) {
    const ln = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 28), lineMat);
    ln.position.set(off, 0.16, 0);
    group.add(ln);
  }
  for (const z of [-9, 0, 9]) {
    const chev = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.6), lineMat);
    chev.position.set(0, 0.17, z);
    group.add(chev);
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.7, metalness: 0.45 });
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.4, 0.22), poleMat);
  pole.position.set(0, 2.2, 5.5);
  group.add(pole);

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(6.3, 2.15, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.8 })
  );
  back.position.set(0, 4.0, 5.44);
  group.add(back);

  const signMat = new THREE.MeshBasicMaterial({ map: textures.signs.fuel.right });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 1.95), signMat);
  sign.position.set(0, 4.0, 5.52);
  group.add(sign);

  const lamp = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.14, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xc8a05a, emissive: 0x8a6a2a, emissiveIntensity: 0.8 })
  );
  lamp.position.set(0, 5.25, 5.5);
  group.add(lamp);

  const markerParts = createExitMarker();
  G.scene.add(group);
  return { group, signMat, ...markerParts };
}

function updateExitSign(exit) {
  exit.signMat.map = textures.signs[exit.type][exit.side > 0 ? 'right' : 'left'];
  exit.signMat.needsUpdate = true;

  // Маркерная зона: цвет по типу точки интереса + своя иконка и подпись
  const isFood = isRestaurantExit(exit.type);
  exit.zoneMat.color.setHex(isFood ? EXIT_MARKER_COLORS.food : EXIT_MARKER_COLORS.service);
  exit.iconSprite.material.map = textures.icons[exit.type];
  exit.iconSprite.material.needsUpdate = true;
  exit.labelSprite.material.map = textures.labels[exit.type];
  exit.labelSprite.material.needsUpdate = true;
}

/** Пул остановок до EXIT_COUNT. Модели создаются один раз и переиспользуются. */
export function ensureStopPool() {
  for (let i = 0; i < EXIT_COUNT; i++) {
    if (exitPool[i]) continue;
    const obj = createExitObject();
    exitPool.push({
      group: obj.group,
      signMat: obj.signMat,
      marker: obj.marker,
      zoneMat: obj.zoneMat,
      iconSprite: obj.iconSprite,
      labelSprite: obj.labelSprite,
      s: 0,
      side: 1,
      type: 'fuel',
      used: false,
      zoneFlash: 0,
      pulsePhase: Math.random() * Math.PI * 2
    });
  }
}

/* ---------- Выбор типа и места ---------- */

/** Сторона точки интереса. Съезд не переносит их на другую обочину. */
function exitSideAt(_s) {
  if (POI_SIDES === 'left') return -1;
  if (POI_SIDES !== 'right') return Math.random() < 0.5 ? 1 : -1;
  return 1;
}

/** Попутная полоса у обочины дороги маршрута. Справа крайняя правая, слева крайняя левая попутная. */
export function stopLane(s, side) {
  const lanes = G.roads.section(s).lanes.filter((lane) => lane.aux == null);
  if (side >= 0) return outerLane(lanes, 'right', 'with')?.offset ?? 0;
  const left = outerLane(lanes, 'left', 'with');
  if (left) return left.offset;
  const forward = lanes.find((lane) => lane.direction === 'with');
  return forward ? forward.offset : 0;
}

function randomRestaurantType() {
  const ahead = exitPool
    .filter(o => o.s > G.playerS - 10)
    .map(o => o.type);
  const free = RESTAURANT_EXIT_TYPES.filter(t => !ahead.includes(t));
  const pool = free.length ? free : RESTAURANT_EXIT_TYPES;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Приоритет: АЗС → ресторан (если нет заказа) → СТО → тюнинг. */
function chooseExitType() {
  const ahead = exitPool.filter(o => o.s > G.playerS - 10).map(o => o.type);
  if (!ahead.includes('fuel')) return 'fuel';
  if (!eco.order && !ahead.some(isRestaurantExit)) return randomRestaurantType();
  if (!ahead.includes('sto')) return 'sto';
  if (!ahead.includes('tuning')) return 'tuning';
  // Когда все типы уже впереди, держим перевес в сторону сервиса,
  // но иногда подкидываем ещё один ресторан.
  if (!eco.order && Math.random() < 0.45) return randomRestaurantType();
  return SERVICE_EXIT_TYPES[Math.floor(Math.random() * SERVICE_EXIT_TYPES.length)];
}

/** Начало заезда: три сервиса и два разных ресторана впереди. */
export function resetStops() {
  let s = G.playerS + 360;
  const restOrder = RESTAURANT_EXIT_TYPES.slice().sort(() => Math.random() - 0.5);
  const rotation = ['fuel', restOrder[0], 'sto', restOrder[1], 'tuning'];
  for (let i = 0; i < exitPool.length; i++) {
    const e = exitPool[i];
    e.type = rotation[i % rotation.length];
    e.side = exitSideAt(e.s);
    e.s = s;
    e.used = false;
    e.zoneFlash = 0;
    e.pulsePhase = Math.random() * Math.PI * 2;
    updateExitSign(e);
    s += EXIT_MIN_GAP + Math.random() * (EXIT_MAX_GAP - EXIT_MIN_GAP);
  }
}

/** Пустой бак: ближайшая остановка впереди становится АЗС в 70 м. */
export function spawnEmergencyFuelStop() {
  let best = null;
  for (const e of exitPool) {
    if (e.s < G.playerS + 20) continue;
    if (!best || e.s < best.s) best = e;
  }
  if (!best) best = exitPool[0];
  best.type = 'fuel';
  best.side = 1;
  best.s = G.playerS + 70;
  best.used = false;
  updateExitSign(best);
}

/* ---------- Подсказка о ближайшей остановке ---------- */

/** Уровень свечения зон: 0.45 днём, 1.0 ночью (закат — плавный переход). */
function getExitGlowLevel() {
  const t = G.todCycleTime;
  if (t < 0.25) return 0.45;
  if (t < 0.4) return lerp(0.45, 0.8, G.smoothstep(0.25, 0.4, t));
  if (t < 0.55) return lerp(0.8, 1, G.smoothstep(0.4, 0.55, t));
  if (t < 0.82) return 1;
  return lerp(1, 0.45, G.smoothstep(0.82, 0.98, t));
}

function nearestExitAhead() {
  let best = null;
  let bestDist = Infinity;
  for (const e of exitPool) {
    if (e.used) continue;
    const dist = exitBoxCenter(e.s) - G.playerS;
    if (dist < -EXIT_ZONE_LENGTH * 0.5 || dist > EXIT_HINT_RANGE) continue;
    if (dist < bestDist) {
      best = e;
      bestDist = dist;
    }
  }
  return best ? { exit: best, dist: bestDist } : null;
}

function hideExitHint() {
  if (!exitHintKey) return;
  $('exit-hint').className = '';
  exitHintKey = '';
}

function refreshExitHint() {
  if (!G.started || G.ended || G.uiModal || G.paused) {
    hideExitHint();
    return;
  }
  const ahead = nearestExitAhead();
  if (!ahead) {
    hideExitHint();
    return;
  }
  const exit = ahead.exit;
  const sideWord = exit.side > 0 ? 'справа' : 'слева';
  const title = `${EXIT_HINT_LABELS[exit.type]} · ${sideWord.toUpperCase()} · ${meters(Math.max(0, ahead.dist))}`;
  const slow = G.speed < EXIT_ENTER_SPEED;
  const how = slow
    ? `${Math.round(G.speed)} км/ч · можно съехать`
    : `${Math.round(G.speed)} км/ч · сбрось ниже ${EXIT_ENTER_SPEED}`;
  const key = `${exit.type}|${title}|${slow ? 1 : 0}|${Math.round(G.speed)}`;
  if (key === exitHintKey) return;
  exitHintKey = key;
  $('exit-hint-ico').setAttribute('name', EXIT_HINT_ICONS[exit.type]);
  $('exit-hint-text').textContent = title;
  $('exit-hint-how').textContent = how;
  $('exit-hint').className = 'show' + (isRestaurantExit(exit.type) ? '' : ' service') + (slow ? ' slow' : ' fast');
}

function openExitFromBox(exit) {
  exit.used = true;
  exit.zoneFlash = 1;
  hideExitHint();
  G.playExitChime(isRestaurantExit(exit.type));
  enterStop(exit);
}

/* ---------- Кадр ---------- */

/** Запоминает точку байка: проезд коробки считается от неё до следующего кадра. */
export function syncStopTrack() {
  exitPrevS = G.playerS;
}

export function updateStops(dt = 0) {
  exitPulseT += dt;
  const fromS = exitPrevS == null ? G.playerS : exitPrevS;
  const glow = getExitGlowLevel();

  let maxS = G.playerS;
  for (const e of exitPool) if (e.s > maxS) maxS = e.s;

  for (const e of exitPool) {
    if (e.s < G.playerS - 50) {
      maxS += EXIT_MIN_GAP + Math.random() * (EXIT_MAX_GAP - EXIT_MIN_GAP);
      // Остановка не встаёт в развязку: там полоса торможения и съезд.
      // Шагов не больше 25 (3 км): если маршрут впереди кончается съездом, вся
      // даль — «развязка», и неограниченный цикл вешал игру на подъезде к клину.
      for (let tries = 0; tries < 25 && G.roads.nearJunction(maxS, 80); tries++) maxS += 120;
      e.s = maxS;
      e.side = exitSideAt(e.s);
      e.type = chooseExitType();
      e.used = false;
      e.zoneFlash = 0;
      e.pulsePhase = Math.random() * Math.PI * 2;
      updateExitSign(e);
    }
    const zoneS = e.s - EXIT_ZONE_OFFSET;
    const sideSign = e.side < 0 ? -1 : 1;
    const poiLat = G.roads.edge(e.s, sideSign) + sideSign * 3.1;
    const markerLat = stopLane(zoneS, e.side);
    e.placedS = placeIfMoved(e.placedS, e.s, () => {
      G.placeBeside(e.group, e.s, poiLat, 0);
      G.placeOnRoad(e.marker, zoneS, markerLat, 0.07);
    }, Math.round(poiLat * 50) * 10000 + Math.round(markerLat * 50) + G.roads.version * 1e8);

    // Маркерная зона в полосе остановки: пульсирует, к ночи светится ярче
    const dist = zoneS - G.playerS;
    e.marker.visible = dist > -35 && dist < 270;

    if (e.marker.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(exitPulseT * 3.2 + e.pulsePhase);
      e.zoneMat.opacity = Math.min(0.95,
        (0.24 + 0.22 * glow) * (0.85 + 0.3 * pulse) + e.zoneFlash * 0.45);
      const iconScale = 2.1 * (1 + pulse * 0.05 + e.zoneFlash * 0.28);
      e.iconSprite.scale.set(iconScale, iconScale, 1);
      e.iconSprite.material.opacity = Math.min(1, 0.82 + 0.18 * glow);

      e.labelSprite.visible = dist > -8 && dist < 105;
      if (e.labelSprite.visible) {
        e.labelSprite.material.opacity = clamp((105 - dist) / 38, 0, 1) * (0.78 + 0.22 * glow);
      }
    } else {
      e.labelSprite.visible = false;
    }
    if (e.zoneFlash > 0) e.zoneFlash = Math.max(0, e.zoneFlash - dt * 1.7);

    if (G.started && !G.ended && !G.uiModal && !G.paused && !e.used
      && G.speed < EXIT_ENTER_SPEED
      && crossedExitBox(fromS, G.playerS, G.roads.carry(G.laneOffset, zoneS), e.s, markerLat)) {
      openExitFromBox(e);
      break;
    }
  }

  exitPrevS = G.playerS;
  refreshExitHint();
}

/** Отладка: байк у ближайшей остановки — перед зоной, в ней или рядом. */
export function placeAtStop(inside, closeOverlay) {
  let best = null;
  let bestDist = Infinity;
  for (const e of exitPool) {
    const dist = exitBoxCenter(e.s) - G.playerS;
    if (dist < -EXIT_ZONE_LENGTH || dist >= bestDist) continue;
    best = e;
    bestDist = dist;
  }
  if (!best) best = exitPool[0];
  if (!best) return null;
  if (G.uiModal) closeOverlay();
  G.started = true;
  G.ended = false;
  G.accidentCooldown = 2;
  best.used = false;
  G.speed = 0;
  const where = inside === 'before' ? 'before' : (inside ? 'inside' : 'beside');
  G.playerS = exitBoxCenter(best.s) - (where === 'before' ? 30 : 0);
  G.roads.step(0);
  G.laneOffset = where === 'beside' ? 0 : stopLane(best.s, best.side);
  G.lateralVelocity = 0;
  G.slipDriftVel = 0;
  for (const car of G.trafficPool || []) {
    if (car.s != null && Math.abs(car.s - G.playerS) < 45) G.resetTrafficVehicle(car, G.playerS + 70);
  }
  syncStopTrack();
  return { type: best.type, side: best.side, s: best.s, inside: where === 'inside', where };
}
