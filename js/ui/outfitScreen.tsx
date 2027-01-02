/* =========================================================================
 * UI: ЭКИПИРОВКА — REACT + SHADCN/UI
 * -------------------------------------------------------------------------
 * Цвета экипировки и вращающийся 3D-предпросмотр гонщика.
 * ========================================================================= */
import { RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { ColorSwatch } from '@/ui/components/ColorSwatch.js';
import { Badge } from '@/ui/components/ui/badge.js';
import { Button } from '@/ui/components/ui/button.js';
import { Card } from '@/ui/components/ui/card.js';
import { ACHIEVEMENT_KEYS } from '../i18n/achievementKeys.js';
import { t } from '../i18n/index.js';
import { onLifecycle } from '../lifecycle.js';
import {
  isColorUnlocked,
  OUTFIT_COLORS,
  OUTFIT_PARTS,
  type OutfitPart,
  resetOutfit,
  wearOutfit,
  wornOutfit,
} from '../outfit.js';
import { levelOf } from '../playerStats.js';
import { createRiderMaterials, playerRiderMaterials } from '../rider/materials.js';
import { RiderRig } from '../rider/rig.js';
import { startShowcase } from '../rider/showcase.js';
import { achievementRoman } from '../engine/progress/achievements.js';
import { registerScreenRedraw, showReactPage } from './screen.js';

let stopPreview: (() => void) | null = null;

function disposeOutfitPreview(): void {
  stopPreview?.();
  stopPreview = null;
}

onLifecycle('enterMenu', disposeOutfitPreview, 'outfitPreview:menu');

function startOutfitPreview(canvas: HTMLCanvasElement): void {
  disposeOutfitPreview();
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

  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.78, 0.08, 48),
    new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.72, metalness: 0.18 })
  );
  platform.position.y = -0.04;
  root.add(platform);
  const platformTop = new THREE.Mesh(
    new THREE.CircleGeometry(0.7, 48),
    new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.55, metalness: 0.12 })
  );
  platformTop.rotation.x = -Math.PI / 2;
  platformTop.position.y = 0.001;
  root.add(platformTop);

  const materials = createRiderMaterials();
  const rider = new RiderRig(materials);
  const animate = startShowcase(rider);
  const riderGroup = rider.group;
  const box = new THREE.Box3().setFromObject(riderGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  riderGroup.position.x -= center.x;
  riderGroup.position.z -= center.z;
  riderGroup.position.y -= box.min.y;
  root.add(riderGroup);

  const maxDim = Math.max(size.x, size.y, 0.001);
  const fov = camera.fov * (Math.PI / 180);
  let dist = maxDim / 2 / Math.tan(fov / 2);
  dist *= 1.55;
  camera.position.set(0, size.y * 0.52, dist);
  camera.near = 0.1;
  camera.far = Math.max(30, dist + 10);
  camera.lookAt(0, size.y * 0.48, 0);
  camera.updateProjectionMatrix();

  const resize = (): void => {
    const w = Math.max(1, canvas.clientWidth || 320);
    const h = Math.max(1, canvas.clientHeight || 420);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  let dragging = false;
  let lastX = 0;
  let rotY = 0.35;
  let velY = 0.006;
  const onDown = (e: PointerEvent): void => {
    dragging = true;
    lastX = e.clientX;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* указатель мог исчезнуть до захвата */
    }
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
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onUp);

  let lastT = performance.now();
  let raf = 0;
  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    for (const { id } of OUTFIT_PARTS) materials[id].color.copy(playerRiderMaterials[id].color);
    animate(dt);
    if (!dragging) rotY += velY;
    velY *= dragging ? 0 : 0.985;
    if (!dragging && Math.abs(velY) < 0.0035) velY = 0.0035 * Math.sign(velY || 1);
    root.rotation.y = rotY;
    renderer.render(scene, camera);
  };
  tick(lastT);

  stopPreview = () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('pointerleave', onUp);
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.geometry.dispose();
      for (const m of [obj.material].flat()) m.dispose();
    });
    renderer.dispose();
  };
}

export function renderOutfit(onBack: () => void): void {
  drawOutfit(onBack);
  const canvas = document.querySelector<HTMLCanvasElement>('#outfit-preview-canvas');
  if (canvas) startOutfitPreview(canvas);
}

function drawOutfit(onBack: () => void): void {
  registerScreenRedraw(() => drawOutfit(onBack));
  const pick = (part: OutfitPart, color: string) => {
    wearOutfit({ ...wornOutfit, [part]: color });
    drawOutfit(onBack);
  };
  const reset = () => {
    resetOutfit();
    drawOutfit(onBack);
  };
  const parts = OUTFIT_PARTS.map((part) => ({
    ...part,
    label: t(part.label),
    title: t(ACHIEVEMENT_KEYS[part.achievement].title),
  }));

  showReactPage('outfit', {
    title: t('outfit'),
    onBack,
    pad: false,
    note: t('achKicker', { list: parts.map((p) => `${p.title} — ${p.label}`).join(', ') }),
    actions: (
      <Button variant="outline" onClick={reset}>
        <RotateCcw />
        <span>{t('outfitReset')}</span>
      </Button>
    ),
    body: (
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 sm:p-6 md:grid-cols-[minmax(320px,440px)_1fr]">
        <div data-morph="outfit-panel" className="flex flex-col gap-3 overflow-y-auto pr-1">
          {parts.map(({ id, label, achievement, title }) => (
            <Card key={id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 text-sm font-semibold text-foreground">{label}</h2>
                <Badge variant="default">
                  {title}: {achievementRoman(levelOf(achievement))}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                {OUTFIT_COLORS.map((c, i) => {
                  const locked = !isColorUnlocked(id, c.hex);
                  return (
                    <ColorSwatch
                      key={c.hex}
                      color={c.hex}
                      title={locked ? `${t(c.name)} (${t('outfitLevelHint', { level: i, title })})` : t(c.name)}
                      active={wornOutfit[id] === c.hex}
                      locked={locked}
                      onClick={() => pick(id, c.hex)}
                    />
                  );
                })}
              </div>
            </Card>
          ))}
        </div>

        <Card
          data-morph="outfit-stage"
          className="relative flex min-h-[280px] items-center justify-center overflow-hidden bg-card/50 p-0"
        >
          <canvas id="outfit-preview-canvas" className="h-full w-full cursor-grab active:cursor-grabbing" />
        </Card>
      </div>
    ),
  });
}
