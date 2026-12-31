import * as THREE from 'three';
import { setBiomeState } from './biomeState.js';
import { resetCableBridge, updateCableBridge } from './decor/cableBridge.js';
import { updateEmbankment } from './decor/embankment.js';
import { updateLiveDecor } from './decor/live.js';
import { pushEvent } from './effects/feed.js';
import { BIOMES, type BiomeDef, biomeRewardMultiplier } from './engine/world/biomes.js';
import { t } from './i18n/index.js';
import { biomeTitle, difficultyTier } from './i18n/world.js';
import { trackBiomeVisit } from './playerStats.js';
import { G } from './state.js';
import { resetMegaStructures } from './structures/index.js';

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
  leftIco: HTMLElement | null;
  rightIco: HTMLElement | null;
  leftName: HTMLElement | null;
  rightName: HTMLElement | null;
}

interface SplitInfo {
  straight: number;
  exit: number;
  exiting: boolean;
  decided: boolean;
}

/* ---------- Баннеры и HUD ---------- */
let lastSplitKey = '';
const _terrain = new THREE.Color();
const _terrainTmp = new THREE.Color();

function hexColor(value: number): string {
  const n = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0xffffff;
  return '#' + n.toString(16).padStart(6, '0');
}

/** Въезд в локацию — плашка в ленте событий со сложностью и множителем награды. */
function announceBiome(biome: BiomeDef): void {
  const tier = difficultyTier(biome.difficulty);
  const mult = biomeRewardMultiplier(biome.difficulty);
  pushEvent({
    kind: biome.difficulty >= 80 ? 'hard' : 'land',
    key: 'biome',
    value: biomeTitle(biome),
    label: `${biome.difficulty}% · ${tier} · ×${mult.toFixed(2)}`,
    long: true,
    silent: true,
  });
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
    leftIco: q('.split-opt.left .split-ico'),
    leftName: q('.split-opt.left .split-name'),
    rightIco: q('.split-opt.right .split-ico'),
    rightName: q('.split-opt.right .split-name'),
  };
  return splitDom;
}

/** Баннер развязки: слева прямо, справа съезд — как полосы на дороге. */
function updateSplitBanner(info: SplitInfo | null): void {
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

  const straight = BIOMES[info.straight];
  const exit = BIOMES[info.exit];
  const splitLabel = (biome: BiomeDef): string =>
    `${biomeTitle(biome)} · ${biome.difficulty}% · ${difficultyTier(biome.difficulty)}`;
  const splitTitle = (biome: BiomeDef): string =>
    `${biomeTitle(biome)}: ${biome.difficulty}% (${difficultyTier(biome.difficulty)}), ×${biomeRewardMultiplier(biome.difficulty).toFixed(2)}`;
  if (els.leftIco) els.leftIco.setAttribute('name', straight.icon);
  if (els.leftName) els.leftName.textContent = splitLabel(straight);
  if (els.rightIco) els.rightIco.setAttribute('name', exit.icon);
  if (els.rightName) els.rightName.textContent = splitLabel(exit);
  if (els.left) {
    els.left.title = splitTitle(straight);
    els.left.style.setProperty('--opt-accent', hexColor(straight.accent));
    els.left.classList.toggle('active', !info.exiting);
  }
  if (els.right) {
    els.right.title = splitTitle(exit);
    els.right.style.setProperty('--opt-accent', hexColor(exit.accent));
    els.right.classList.toggle('active', info.exiting);
  }
  if (els.head) els.head.textContent = info.decided ? t('splitChosen') : t('splitFork');
  els.root.hidden = false;
  els.root.classList.toggle('decided', info.decided);
}

function updateTerrainTint(weights: readonly number[]): void {
  const { grass } = G.M;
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
    exiting: !!ix.exiting,
    decided: ix.goreIn < 0,
  };
}

export function updateBiome(dt: number): void {
  G.roads.step(dt);
  syncBiomeVisuals(G.playerS, dt, true);
}

/**
 * Обновляет визуальное состояние биомов для точки `s` без шага дорожной сети,
 * статистики и записи в localStorage (используется в реплее).
 */
export function syncBiomeVisuals(s: number, dt = 0, showBanner = false): void {
  const mix = G.roads.route.biome(s);
  const dominant = mix.t < 0.5 ? mix.from : mix.to;
  // У развязки туман реже: с подъезда и с моста видно шоссе B.
  const ix = G.roads.interchange();
  setBiomeState(
    dominant,
    {
      active: G.started && !G.ended && mix.from !== mix.to && mix.t > 0.001 && mix.t < 0.999,
      from: mix.from,
      to: mix.to,
      t: mix.t,
    },
    ix && ix.divergeIn < 400 && ix.goreIn > -700 ? 1 : 0
  );

  updateTerrainTint(G.roads.weights(s));
  if (showBanner) updateSplitBanner(splitInfo());
  else updateSplitBanner(null);

  updateLiveDecor(dt);
  updateCableBridge();
  updateEmbankment(dt);
}

/** Сброс мира на старте заезда: новая сеть дорог в биоме, где остановились. */
export function resetBiomeRun(): void {
  G.roads.reset();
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

/** «Город (45% · СРЕДНЕ) → Горы 92% или МКАД 78% · 1.2 км» — подпись под кнопкой старта. */
export function biomeRouteText(): string {
  const info = biomeDisplayInfo();
  const { biome } = info;
  const here = t('routeDifficulty', {
    short: biomeTitle(biome),
    difficulty: biome.difficulty,
    tier: difficultyTier(biome.difficulty),
  });
  const next = info.choices
    .map((b) => t('routeChoice', { short: biomeTitle(BIOMES[b]), difficulty: BIOMES[b].difficulty }))
    .join(` ${t('routeOr')} `);
  return next ? t('routeTemplate', { here, next, dist: (info.leftM / 1000).toFixed(1) }) : here;
}

/** Дорога сама говорит, когда байк въехал в другой биом. */
export function onBiomeEntered(biome: number): void {
  trackBiomeVisit(biome);
  if (G.started && !G.ended) announceBiome(BIOMES[biome]);
}

/* ---------- Инициализация ---------- */
export function initBiome(): void {
  setBiomeState(0, { active: false, from: 0, to: 0, t: 0 }, 0);
  G.laneAssistTarget = null;
}
