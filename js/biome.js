import * as THREE from 'three';
import { icon } from '@bajajgo/design';
import { BIOMES, biomeIndexOf } from './engine/world/biomes.js';
import { SHOULDER, shoulderHeight, shoulderLats } from './engine/road/shoulder.js';
import { G } from './state.js';

/* =========================================================================
 * БИОМЫ: ДЕКОР, НЕБО, БАННЕРЫ
 * -------------------------------------------------------------------------
 * Где какой биом, решает дорога: у каждой дороги сети свой биом
 * (js/engine/road.ts), маршрут склеивает их по одометру (js/roads/).
 * Здесь только то, что из этого следует на экране: веса для неба и травы,
 * баннер локации и баннер развилки, меню. Слоты поля и МКАД — biomeScenery.js,
 * лес, горы и набережная — свои модули.
 * ========================================================================= */

/** Баннер развилки виден, пока до клина меньше этого. */
const SPLIT_BANNER_AHEAD = 420;

const EMBANKMENT = biomeIndexOf('embankment');
const TERRAIN_COLORS = BIOMES.map((biome) => new THREE.Color(biome.ground));

/* ---------- Земля сбоку от дороги ---------- */

function smooth01(v) {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
}

/**
 * Высота земли в точке lat от оси дороги маршрута. Тот же профиль, что у ленты откоса.
 * Набережная справа: пологая пешеходная зона и спуск к воде вместо откоса.
 */
function groundOffset(lat, s) {
  // На вантовом мосту под полотном вода: декор стоит на уровне полотна.
  if (G.roads.onBridge(s)) return 0;
  // В развязке земля ровная, на нуле: у горба моста декор стоит внизу, а не на высоте полотна.
  if (G.roads.nearJunction(s, 200)) return -G.roads.y(s) + SHOULDER.lipY;
  const side = lat >= 0 ? 1 : -1;
  const half = Math.abs(G.roads.edge(s, side));
  const lats = shoulderLats(half, SHOULDER.cityEdge * G.roads.cityWeight(s), SHOULDER);
  const embW = side > 0 ? smooth01((G.roads.embankmentWeight(s) - 0.02) / 0.4) : 0;
  if (embW > 0.01) {
    const mix = (a, b) => G.lerp(a, b, embW);
    const eLats = { lip: mix(lats.lip, half), berm: mix(lats.berm, 17), far: mix(lats.far, 30) };
    const eShoulder = Object.assign({}, SHOULDER, {
      lipY: mix(SHOULDER.lipY, 0.08),
      bermY: mix(SHOULDER.bermY, 0.08),
      farY: mix(SHOULDER.farY, -6),
    });
    return shoulderHeight(lat, eLats, eShoulder);
  }
  return shoulderHeight(lat, lats, SHOULDER);
}

/* ---------- Баннеры и HUD ---------- */
let bannerTimer = 0;
let lastHudKey = '';
let lastSplitKey = '';
const _terrain = new THREE.Color();
const _terrainTmp = new THREE.Color();

function bannerEls() {
  const root = document.getElementById('biome-banner');
  if (!root) return null;
  return {
    root,
    icon: root.querySelector('.biome-ico'),
    name: root.querySelector('.biome-name'),
    sub: root.querySelector('.biome-sub')
  };
}

function showBiomeBanner(biome) {
  const els = bannerEls();
  if (!els) return;
  if (els.icon) els.icon.setAttribute('name', biome.icon);
  if (els.name) els.name.textContent = biome.name;
  if (els.sub) els.sub.textContent = biome.sub;
  els.root.style.setProperty('--biome-accent', hexColor(biome.accent));
  els.root.classList.add('show');
  bannerTimer = 2.1;
}

function hexColor(value) {
  const n = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0xffffff;
  return '#' + n.toString(16).padStart(6, '0');
}

function hideBiomeBanner() {
  const els = bannerEls();
  if (els) els.root.classList.remove('show');
  bannerTimer = 0;
}

function updateBanner(dt) {
  if (bannerTimer <= 0) return;
  bannerTimer -= dt;
  if (bannerTimer <= 0) hideBiomeBanner();
}

function updateBiomeChip(biomeIndexValue) {
  const chip = document.getElementById('biome-chip');
  if (!chip) return;
  const biome = BIOMES[biomeIndexValue] || BIOMES[0];
  const key = biome.id;
  if (key === lastHudKey) return;
  lastHudKey = key;
  const ico = chip.querySelector('.chip-ico');
  const name = chip.querySelector('.chip-name');
  if (ico) ico.setAttribute('name', biome.icon);
  if (name) name.textContent = biome.short;
  chip.style.setProperty('--chip-accent', hexColor(biome.accent));
}

/** @type {{root: HTMLElement, head: HTMLElement|null, hint: HTMLElement|null, left: HTMLElement|null, right: HTMLElement|null, leftIco: HTMLElement|null, leftName: HTMLElement|null, rightIco: HTMLElement|null, rightName: HTMLElement|null}|null|undefined} */
let splitDom;

/** Элементы баннера «прямо / съезд». Разметка статична, поэтому ищем один раз. */
function splitEls() {
  if (splitDom !== undefined) return splitDom;
  const root = document.getElementById('split-banner');
  if (!root) return (splitDom = null);
  const q = (sel) => /** @type {HTMLElement|null} */ (root.querySelector(sel));
  splitDom = {
    root,
    head: q('.split-head'),
    hint: q('.split-hint'),
    left: q('.split-opt.left'),
    right: q('.split-opt.right'),
    leftIco: q('.split-opt.left .split-ico'),
    leftName: q('.split-opt.left .split-name'),
    rightIco: q('.split-opt.right .split-ico'),
    rightName: q('.split-opt.right .split-name')
  };
  return splitDom;
}

/**
 * Баннер развязки: слева «прямо», справа «съезд». Подсвечен путь, по которому
 * байк сейчас едет; после клина выбор зафиксирован.
 * @param {{straight: number, exit: number, exiting: boolean, decided: boolean} | null} info
 */
function updateSplitBanner(info) {
  const els = splitEls();
  if (!els) return;
  if (!info) {
    if (!els.root.hidden) els.root.hidden = true;
    lastSplitKey = '';
    return;
  }
  const key = `${info.straight}|${info.exit}|${info.exiting ? 1 : 0}|${info.decided ? 1 : 0}`;
  if (key === lastSplitKey) return;
  lastSplitKey = key;

  const straightBiome = BIOMES[info.straight];
  const exitBiome = BIOMES[info.exit];
  if (els.leftIco) els.leftIco.setAttribute('name', straightBiome.icon);
  if (els.leftName) els.leftName.textContent = straightBiome.short;
  if (els.rightIco) els.rightIco.setAttribute('name', exitBiome.icon);
  if (els.rightName) els.rightName.textContent = exitBiome.short;
  if (els.left) {
    els.left.style.setProperty('--opt-accent', hexColor(straightBiome.accent));
    els.left.classList.toggle('active', !info.exiting);
  }
  if (els.right) {
    els.right.style.setProperty('--opt-accent', hexColor(exitBiome.accent));
    els.right.classList.toggle('active', info.exiting);
  }
  if (els.head) els.head.textContent = info.decided ? 'ПУТЬ ВЫБРАН' : 'ВЫБОР ПУТИ';
  if (els.hint) {
    els.hint.textContent = info.decided
      ? (info.exiting ? `Съезд · ${exitBiome.short}` : `Прямо · ${straightBiome.short}`)
      : 'Правая полоса — съезд. Остаёшься в своей — едешь прямо.';
  }
  els.root.hidden = false;
  els.root.classList.toggle('decided', info.decided);
}

function updateTerrainTint(weights) {
  const grass = G.M && G.M.grass;
  if (!grass) return;
  _terrain.setRGB(0, 0, 0);
  for (let i = 0; i < BIOMES.length; i++) {
    const w = weights[i];
    if (w <= 0.0001) continue;
    _terrainTmp.copy(TERRAIN_COLORS[i]).multiplyScalar(w);
    _terrain.add(_terrainTmp);
  }
  grass.color.copy(_terrain);
}

/* ---------- Кадр ---------- */

/** Ближайшая развязка для баннера, пока до клина меньше SPLIT_BANNER_AHEAD. */
function splitInfo() {
  const ix = G.roads.interchange();
  if (!ix || !(G.started && !G.ended) || G.roads.onBridge(G.playerS)) return null;
  if (ix.goreIn > SPLIT_BANNER_AHEAD) return null;
  return { straight: ix.straight, exit: ix.exit, exiting: !!ix.exiting, decided: ix.goreIn < 0 };
}

function updateBiome(dt) {
  G.roads.step(dt);
  const weights = G.roads.weights(G.playerS);
  const mix = G.roads.route.biome(G.playerS);
  const dominant = mix.t < 0.5 ? mix.from : mix.to;
  G.biomeState = {
    current: mix.from,
    next: mix.to,
    t: mix.t,
    dominant,
    weights,
    cityWeight: G.roads.cityWeight(G.playerS),
    mkadWeight: G.roads.mkadWeight(G.playerS),
    id: BIOMES[dominant].id,
  };
  G.biomeDominant = dominant;
  G.biomeTransition = {
    active: G.started && !G.ended && mix.from !== mix.to && mix.t > 0.001 && mix.t < 0.999,
    from: mix.from,
    to: mix.to,
    t: mix.t,
  };

  // У развязки туман реже: с подъезда и с моста видно шоссе B.
  const ix = G.roads.interchange();
  G.junctionView = ix && ix.divergeIn < 400 && ix.goreIn > -700 ? 1 : 0;

  updateBanner(dt);
  updateBiomeChip(G.currentBiome);
  updateTerrainTint(weights);
  updateSplitBanner(splitInfo());

  if (G.updateBiomeScenery) G.updateBiomeScenery(dt);
  if (G.updateCableBridge) G.updateCableBridge(dt);
  if (G.updateForest) G.updateForest();
  if (G.updateMountain) G.updateMountain();
  if (G.updateEmbankment) G.updateEmbankment(dt);
}

/** Сброс мира на старте заезда: новая сеть дорог в биоме, где остановились. */
function resetBiomeRun() {
  // Метры прошлого заезда идут в общий пробег до того, как одометр обнулится.
  if (G.distance > 0) G.roads.creditRun();
  G.roads.reset();
  hideBiomeBanner();
  updateSplitBanner(null);
  if (G.resetBiomeScenery) G.resetBiomeScenery();
  if (G.resetForest) G.resetForest();
  if (G.resetMountain) G.resetMountain();
  if (G.resetEmbankment) G.resetEmbankment();
  // Одометр обнулился и дорога новая: ключ placeIfMoved совпал бы со старым,
  // и декор остался бы на прошлых местах.
  if (G.resetCableBridge) G.resetCableBridge();
  if (G.resetRoadside) G.resetRoadside();
  if (G.resetMegaStructures) G.resetMegaStructures();
}

/* ---------- Меню и пауза ---------- */
function biomeDisplayInfo() {
  const current = G.currentBiome;
  const ix = G.roads.interchange();
  return {
    biome: BIOMES[current],
    choices: ix ? [ix.straight, ix.exit] : [],
    leftM: ix ? Math.max(0, ix.divergeIn) : 0,
  };
}

function biomeMenuMarkup() {
  const info = biomeDisplayInfo();
  const visits = G.visitCounts || [];
  const marks = info.choices.map((b) => {
    const biome = BIOMES[b];
    return `<span title="посещений: ${visits[b] || 0}/2">${icon(biome.icon)} ${biome.short}</span>`;
  }).join('<i>·</i>');
  return `<div class="biome-strip">
    <span class="biome-strip-icon">${icon(info.biome.icon)}</span>
    <div class="biome-strip-main">
      <div class="biome-strip-row"><b>${info.biome.short}</b><span>развилка: ${marks} · ${(info.leftM / 1000).toFixed(1)} км</span></div>
    </div>
  </div>`;
}

function biomePauseValue() {
  const info = biomeDisplayInfo();
  return info.biome.short;
}

/* ---------- Инициализация ---------- */
export function initBiome() {
  G.shoulder = SHOULDER;
  G.groundOffset = groundOffset;
  G.biomeState = null;
  G.junctionView = 0;
  G.biomeTransition = { active: false, from: 0, to: 0, t: 0 };
  G.laneAssistTarget = null;
  G.updateBiome = updateBiome;
  G.resetBiomeRun = resetBiomeRun;
  G.persistBiome = () => G.roads.persist();
  G.biomeMenuMarkup = biomeMenuMarkup;
  G.biomePauseValue = biomePauseValue;
  G.hideBiomeBanner = hideBiomeBanner;
  G.showBiomeBanner = (biomeIndexValue) => showBiomeBanner(BIOMES[biomeIndexValue] || BIOMES[0]);
  // Дорога сама говорит, когда байк въехал в другой биом.
  G.onBiomeEntered = (biome) => {
    updateBiomeChip(biome);
    if (G.trackBiomeVisitByIndex) G.trackBiomeVisitByIndex(biome);
    if (G.started && !G.ended) showBiomeBanner(BIOMES[biome]);
  };
  G.BIOMES = BIOMES;
}
