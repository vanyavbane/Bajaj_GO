/* =========================================================================
 * UI: ЭКИПИРОВКА
 * -------------------------------------------------------------------------
 * Цвета экипировки и вращающийся 3D-предпросмотр гонщика.
 * ========================================================================= */
import * as THREE from 'three';
import { button, icon, page } from '@bajajgo/design';
import { outfitParts } from '../outfitRig.js';
import { G } from '../state.js';
import { showScreen } from './screen.js';
import {
  applyOutfit,
  clampOutfitToAchievements,
  loadOutfit,
  normalizeOutfit,
  OUTFIT_COLORS,
  resetOutfit,
  saveOutfit,
} from '../outfit.js';
import { buildDetailedRider } from '../outfitRig.js';
import { achievementRoman } from './achievementsScreen.js';
import { getPlayerStats } from '../playerStats.js';
import { renderMainMenu } from './mainMenu.js';

const $ = G.$;

type OutfitPart = 'helmet' | 'jacket' | 'pants' | 'boots';

interface OutfitPreviewState {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  root: THREE.Group;
  raf: number;
  resize: (() => void) | null;
  ro: ResizeObserver | null;
}

let outfitPreview: OutfitPreviewState | null = null;

export function disposeOutfitPreview(): void {
  if (!outfitPreview) return;
  if (outfitPreview.raf) cancelAnimationFrame(outfitPreview.raf);
  if (outfitPreview.resize) window.removeEventListener('resize', outfitPreview.resize);
  if (outfitPreview.ro) outfitPreview.ro.disconnect();
  if (outfitPreview.scene) {
    const shared = new Set<unknown>(Object.values(outfitParts));
    outfitPreview.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && !shared.has(m)) m.dispose();
      }
    });
  }
  if (outfitPreview.renderer) {
    outfitPreview.renderer.dispose();
    const c = outfitPreview.renderer.domElement;
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }
  outfitPreview = null;
}

function buildStandingRider() {
  const rig = buildDetailedRider('stand');
  // В предпросмотре шлем смотрит в камеру
  rig.joints.helmet.rotation.y = Math.PI;
  return rig;
}

function startOutfitPreview(canvas: HTMLCanvasElement | null): void {
  disposeOutfitPreview();
  if (!canvas) return;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.background = null;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556677, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(2.4, 3.8, 3.2);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xcfe3ff, 0.9);
  fill.position.set(-2.8, 2.2, 2.4);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.75);
  rim.position.set(-1.8, 2.6, -3.0);
  scene.add(rim);

  const root = new THREE.Group();
  scene.add(root);

  // Платформа, как в витрине магазина
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.78, 0.08, 48),
    new THREE.MeshStandardMaterial({ color: 0x2a3648, roughness: 0.72, metalness: 0.18 })
  );
  platform.position.y = -0.04;
  root.add(platform);
  const platformTop = new THREE.Mesh(
    new THREE.CircleGeometry(0.7, 48),
    new THREE.MeshStandardMaterial({ color: 0x3a4a62, roughness: 0.55, metalness: 0.12 })
  );
  platformTop.rotation.x = -Math.PI / 2;
  platformTop.position.y = 0.001;
  root.add(platformTop);

  const rider = buildStandingRider();
  const riderGroup = rider.group;
  const box = new THREE.Box3().setFromObject(riderGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  // Центр по X/Z, ноги на платформу (y=0)
  riderGroup.position.x -= center.x;
  riderGroup.position.z -= center.z;
  riderGroup.position.y -= box.min.y;
  root.add(riderGroup);

  // Кадрируем по райдеру
  const maxDim = Math.max(size.x, size.y, 0.001);
  const fov = camera.fov * (Math.PI / 180);
  let dist = maxDim / 2 / Math.tan(fov / 2);
  dist *= 1.55;
  camera.position.set(0, size.y * 0.52, dist);
  camera.near = 0.1;
  camera.far = Math.max(30, dist + 10);
  camera.lookAt(0, size.y * 0.48, 0);
  camera.updateProjectionMatrix();

  const state: OutfitPreviewState = { renderer, scene, camera, root, raf: 0, resize: null, ro: null };
  const resize = (): void => {
    const w = Math.max(1, canvas.clientWidth || 320);
    const h = Math.max(1, canvas.clientHeight || 420);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  state.resize = resize;
  window.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') {
    state.ro = new ResizeObserver(resize);
    state.ro.observe(canvas);
  }
  resize();
  requestAnimationFrame(resize);

  let dragging = false;
  let lastX = 0;
  let rotY = 0.35;
  let velY = 0.006;
  const onDown = (e: PointerEvent): void => {
    dragging = true;
    lastX = e.clientX;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent): void => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    rotY += dx * 0.008;
    velY = dx * 0.0003;
  };
  const onUp = (): void => {
    dragging = false;
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onUp);

  let lastT = performance.now();
  outfitPreview = state;
  const tick = (now = performance.now()): void => {
    if (!outfitPreview || outfitPreview !== state) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (rider.update) rider.update(dt);
    if (!dragging) rotY += velY;
    velY *= dragging ? 0 : 0.985;
    if (!dragging && Math.abs(velY) < 0.0035) velY = 0.0035 * Math.sign(velY || 1);
    root.rotation.y = rotY;
    renderer.render(scene, camera);
    state.raf = requestAnimationFrame(tick);
  };
  tick();
}

export function renderOutfit(): void {
  disposeOutfitPreview();
  G.currentScreen = 'outfit';
  const rawOutfit = normalizeOutfit(G.outfit || loadOutfit());
  const current = clampOutfitToAchievements(rawOutfit);
  if (
    current.helmet !== rawOutfit.helmet ||
    current.jacket !== rawOutfit.jacket ||
    current.pants !== rawOutfit.pants ||
    current.boots !== rawOutfit.boots
  ) {
    saveOutfit(current);
    applyOutfit(current);
  }
  const achStats = getPlayerStats();
  const achList: Array<{ id: string; level?: number }> = Array.isArray(achStats.achievements)
    ? achStats.achievements
    : [];
  const achLevel = (id: string): number => {
    const a = achList.find((x) => x.id === id);
    return Math.max(0, Math.min(5, Number(a?.level) || 0));
  };
  const cats: Array<{ id: OutfitPart; label: string; ach: string; achName: string }> = [
    { id: 'helmet', label: 'Шлем', ach: 'mountaineer', achName: 'Горец' },
    { id: 'jacket', label: 'Куртка', ach: 'forester', achName: 'Лесник' },
    { id: 'pants', label: 'Штаны', ach: 'petersburger', achName: 'Питербуржец' },
    { id: 'boots', label: 'Ботинки', ach: 'mkadWarrior', achName: 'МКАД-ый воин' },
  ];

  const overlay = showScreen(
    'page',
    page({
      title: 'Экипировка',
      backId: 'outfit-back',
      pad: false,
      note: 'Цвета открываются уровнями достижений: Горец — шлем, Лесник — куртка, Питербуржец — штаны, МКАД-ый воин — ботинки.',
      actions: button({ id: 'outfit-reset', icon: 'arrow-counterclockwise', label: 'Сбросить' }),
      body: `
      <div class="outfit-body">
        <div class="outfit-left">
          ${cats
            .map((cat) => {
              const lvl = achLevel(cat.ach);
              return `
            <fieldset class="outfit-cat" data-cat="${cat.id}">
              <legend class="outfit-cat-title">${cat.label} <span class="outfit-cat-ach">${cat.achName}: ${achievementRoman(lvl)}</span></legend>
              <div class="outfit-swatches">
                ${OUTFIT_COLORS.map((c, i) => {
                  const unlocked = i === 0 || lvl >= i;
                  const need = i === 0 ? '' : ` (ур. ${i} «${cat.achName}»)`;
                  const title = unlocked ? c.name : `${c.name}${need}`;
                  const on = current[cat.id] === c.hex;
                  return `
                  <button class="outfit-swatch ${on ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}"
                    data-part="${cat.id}" data-color="${c.hex}" data-locked="${unlocked ? '0' : '1'}"
                    title="${title}" aria-label="${title}" ${unlocked ? '' : 'disabled'}>
                    <span style="background:${c.hex}"></span>
                    ${unlocked ? '' : `<i class="outfit-lock" aria-hidden="true">${icon('lock-fill')}</i>`}
                  </button>`;
                }).join('')}
              </div>
            </fieldset>`;
            })
            .join('')}
        </div>
        <div class="outfit-right">
          <div class="outfit-preview-wrap">
            <canvas id="outfit-preview-canvas" class="outfit-preview-canvas"></canvas>
          </div>
        </div>
      </div>`,
    })
  );

  overlay.querySelectorAll('.outfit-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.getAttribute('data-locked') === '1') return;
      const part = btn.getAttribute('data-part');
      const color = btn.getAttribute('data-color');
      if (!part || !color) return;
      const next = { ...(G.outfit || loadOutfit()), [part]: color };
      saveOutfit(next);
      applyOutfit(next);
      overlay
        .querySelectorAll(`.outfit-swatch[data-part="${part}"]`)
        .forEach((b) => b.classList.toggle('is-on', b === btn));
    });
  });

  $('outfit-back').addEventListener('click', () => {
    disposeOutfitPreview();
    renderMainMenu();
  });
  $('outfit-reset').addEventListener('click', () => {
    resetOutfit();
    renderOutfit();
  });

  const canvas = document.getElementById('outfit-preview-canvas');
  startOutfitPreview(canvas instanceof HTMLCanvasElement ? canvas : null);
}
