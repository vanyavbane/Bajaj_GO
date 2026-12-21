import * as THREE from 'three';
import { SHOULDER } from './engine/road/shoulder.js';
import { BIOMES, type BiomeDef } from './engine/world/biomes.js';
import { G } from './state.js';
import { trackBiomeVisitByIndex } from './playerStats.js';
import { pushEvent } from './effects.js';
import { updateLiveDecor } from './decor/live.js';
import { resetMegaStructures } from './structures.js';
import { resetCableBridge, updateCableBridge } from './decor/cableBridge.js';
import { updateEmbankment } from './decor/embankment.js';
import type { BiomeState, BiomeTransition } from './game-state.d.ts';
import type { ShoulderProfile } from './engine/road/shoulder.js';

export let shoulderProfile: ShoulderProfile;

export let biomeTransition: BiomeTransition | null;

export let biomeDominant: number;

export let biomeState: BiomeState | null;

export let junctionView: 0 | 1;

/* =========================================================================
 * БИОМЫ: ДЕКОР, НЕБО, БАННЕРЫ
 * -------------------------------------------------------------------------
 * Где какой биом, решает дорога: у каждой дороги сети свой биом
 * (js/engine/road/road.ts), маршрут склеивает их по одометру (js/roads/).
 * Здесь только то, что из этого следует на экране: веса для неба и травы,
 * баннер локации и баннер развилки, меню. Декор стоит у дорог — js/decor/.
 * ========================================================================= */

/** Баннер развилки виден, пока до клина меньше этого. */
const SPLIT_BANNER_AHEAD = 420;

const TERRAIN_COLORS = BIOMES.map((biome) => new THREE.Color(biome.ground));

interface SplitDom {
  root: HTMLElement;
  head: HTMLElement | null;
  left: HTMLElement | null;
  right: HTMLElement | null;
  leftKey: HTMLElement | null;
  rightKey: HTMLElement | null;
  leftIco: HTMLElement | null;
  rightIco: HTMLElement | null;
  leftName: HTMLElement | null;
  rightName: HTMLElement | null;
}

interface SplitInfo {
  straight: number;
  exit: number;
  side: number;
  exiting: boolean;
  decided: boolean;
}

/* ---------- Баннеры и HUD ---------- */
let bannerTimer = 0;
let lastHudKey = '';
let lastSplitKey = '';
const _terrain = new THREE.Color();
const _terrainTmp = new THREE.Color();

function bannerEls(): {
  root: HTMLElement;
  icon: Element | null;
  name: Element | null;
  sub: Element | null;
} | null {
  const root = document.getElementById('biome-banner');
  if (!root) return null;
  return {
    root,
    icon: root.querySelector('.biome-ico'),
    name: root.querySelector('.biome-name'),
    sub: root.querySelector('.biome-sub'),
  };
}

function hexColor(value: number): string {
  const n = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0xffffff;
  return '#' + n.toString(16).padStart(6, '0');
}

export function showBiomeBanner(biome: BiomeDef): void {
  // Въезд в локацию — обычная плашка ленты по центру, а не отдельный баннер.
  if (pushEvent) {
    pushEvent({
      kind: 'land',
      key: 'biome',
      value: biome.short || biome.name,
      label: 'въезд',
      long: true,
      silent: true,
    });
    return;
  }
  const els = bannerEls();
  if (!els) return;
  if (els.icon) els.icon.setAttribute('name', biome.icon);
  if (els.name) els.name.textContent = biome.name;
  els.root.style.setProperty('--biome-accent', hexColor(biome.accent));
  els.root.classList.add('show');
  bannerTimer = 3.8;
}

export function hideBiomeBanner(): void {
  const els = bannerEls();
  if (els) els.root.classList.remove('show');
  bannerTimer = 0;
}

function updateBanner(dt: number): void {
  if (bannerTimer <= 0) return;
  bannerTimer -= dt;
  if (bannerTimer <= 0) hideBiomeBanner();
}

function updateBiomeChip(biomeIndexValue: number): void {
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

let splitDom: SplitDom | null | undefined;

/** Элементы баннера «прямо / съезд». Разметка статична, поэтому ищем один раз. */
function splitEls(): SplitDom | null {
  if (splitDom !== undefined) return splitDom;
  const root = document.getElementById('split-banner');
  if (!root) {
    splitDom = null;
    return null;
  }
  const q = (sel: string): HTMLElement | null => root.querySelector<HTMLElement>(sel);
  splitDom = {
    root,
    head: q('.split-head'),
    left: q('.split-opt.left'),
    right: q('.split-opt.right'),
    leftKey: q('.split-opt.left .split-key'),
    rightKey: q('.split-opt.right .split-key'),
    leftIco: q('.split-opt.left .split-ico'),
    leftName: q('.split-opt.left .split-name'),
    rightIco: q('.split-opt.right .split-ico'),
    rightName: q('.split-opt.right .split-name'),
  };
  return splitDom;
}

/**
 * Баннер развязки: положение «прямо / съезд» соответствует реальной стороне
 * отхода ветки (для левого съезда съезд слева, прямо справа).
 */
function updateSplitBanner(info: SplitInfo | null): void {
  const els = splitEls();
  if (!els) return;
  if (!info) {
    if (!els.root.hidden) els.root.hidden = true;
    lastSplitKey = '';
    return;
  }
  const key = `${info.straight}|${info.exit}|${info.side}|${info.exiting ? 1 : 0}|${info.decided ? 1 : 0}`;
  if (key === lastSplitKey) return;
  lastSplitKey = key;

  const leftExit = info.side === -1;
  const leftBiome = BIOMES[leftExit ? info.exit : info.straight];
  const rightBiome = BIOMES[leftExit ? info.straight : info.exit];
  if (els.leftKey) els.leftKey.textContent = leftExit ? '↖ СЪЕЗД' : '↑ ПРЯМО';
  if (els.rightKey) els.rightKey.textContent = leftExit ? '↑ ПРЯМО' : '↗ СЪЕЗД';
  if (els.leftIco) els.leftIco.setAttribute('name', leftBiome.icon);
  if (els.leftName) els.leftName.textContent = leftBiome.short;
  if (els.rightIco) els.rightIco.setAttribute('name', rightBiome.icon);
  if (els.rightName) els.rightName.textContent = rightBiome.short;
  if (els.left) {
    els.left.style.setProperty('--opt-accent', hexColor(leftBiome.accent));
    els.left.classList.toggle('active', leftExit ? info.exiting : !info.exiting);
  }
  if (els.right) {
    els.right.style.setProperty('--opt-accent', hexColor(rightBiome.accent));
    els.right.classList.toggle('active', leftExit ? !info.exiting : info.exiting);
  }
  if (els.head) els.head.textContent = info.decided ? 'Путь выбран' : 'Развилка';
  els.root.hidden = false;
  els.root.classList.toggle('decided', info.decided);
}

function updateTerrainTint(weights: readonly number[]): void {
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
function splitInfo(): SplitInfo | null {
  const ix = G.roads.interchange();
  if (!ix || !(G.started && !G.ended) || G.roads.onBridge(G.playerS)) return null;
  if (ix.goreIn > SPLIT_BANNER_AHEAD) return null;
  return {
    straight: ix.straight,
    exit: ix.exit,
    side: ix.zone.branch.side,
    exiting: !!ix.exiting,
    decided: ix.goreIn < 0,
  };
}

export function updateBiome(dt: number): void {
  G.roads.step(dt);
  const weights = G.roads.weights(G.playerS);
  const mix = G.roads.route.biome(G.playerS);
  const dominant = mix.t < 0.5 ? mix.from : mix.to;
  biomeState = {
    current: mix.from,
    next: mix.to,
    t: mix.t,
    dominant,
    weights,
    cityWeight: G.roads.cityWeight(G.playerS),
    mkadWeight: G.roads.mkadWeight(G.playerS),
    id: BIOMES[dominant].id,
  };
  biomeDominant = dominant;
  biomeTransition = {
    active: G.started && !G.ended && mix.from !== mix.to && mix.t > 0.001 && mix.t < 0.999,
    from: mix.from,
    to: mix.to,
    t: mix.t,
  };

  // У развязки туман реже: с подъезда и с моста видно шоссе B.
  const ix = G.roads.interchange();
  junctionView = ix && ix.divergeIn < 400 && ix.goreIn > -700 ? 1 : 0;

  updateBanner(dt);
  updateBiomeChip(G.currentBiome);
  updateTerrainTint(weights);
  updateSplitBanner(splitInfo());

  updateLiveDecor(dt);
  updateCableBridge(dt);
  updateEmbankment(dt);
}

/** Сброс мира на старте заезда: новая сеть дорог в биоме, где остановились. */
export function resetBiomeRun(): void {
  // Метры прошлого заезда идут в общий пробег до того, как одометр обнулится.
  if (G.distance > 0) G.roads.creditRun();
  G.roads.reset();
  hideBiomeBanner();
  updateSplitBanner(null);
  // Одометр обнулился и дорога новая: ключ placeIfMoved совпал бы со старым,
  // и декор остался бы на прошлых местах.
  resetCableBridge();
  resetMegaStructures();
}

/* ---------- Меню и пауза ---------- */
function biomeDisplayInfo(): { biome: BiomeDef; choices: number[]; leftM: number } {
  const current = G.currentBiome;
  const ix = G.roads.interchange();
  return {
    biome: BIOMES[current],
    choices: ix ? [ix.straight, ix.exit] : [],
    leftM: ix ? Math.max(0, ix.divergeIn) : 0,
  };
}

/** «Город · дальше Горы или МКАД» — подпись под кнопкой старта. */
export function biomeRouteText(): string {
  const info = biomeDisplayInfo();
  const next = info.choices.map((b) => BIOMES[b].short).join(' или ');
  return next ? `${info.biome.short} → ${next} · ${(info.leftM / 1000).toFixed(1)} км` : info.biome.short;
}

/** Дорога сама говорит, когда байк въехал в другой биом. */
export function onBiomeEntered(biome: number): void {
  updateBiomeChip(biome);
  trackBiomeVisitByIndex(biome);
  if (G.started && !G.ended) showBiomeBanner(BIOMES[biome]);
}

/* ---------- Инициализация ---------- */
export function initBiome(): void {
  shoulderProfile = SHOULDER;
  biomeState = null;
  junctionView = 0;
  biomeTransition = { active: false, from: 0, to: 0, t: 0 };
  G.laneAssistTarget = null;
}
