/* =========================================================================
 * НОВЫЙ ГОД: МЯГКИЙ ПУШИСТЫЙ СНЕГОПАД
 * -------------------------------------------------------------------------
 * Один THREE.Points на всю сцену (1 draw call), прогревается в warmAll().
 * Снежинки плавно кружатся вокруг активного фокуса (меню, заезд, ДТП, реплей),
 * прячутся в тоннеле и автоматически подстраивают плотность под пресет графики.
 * ========================================================================= */
import * as THREE from 'three';
import { smoothstep } from '../engine/math.js';
import { fxRandom } from '../engine/random.js';
import { isNewYearEnabled } from '../newYear/store.js';
import { createCanvasTexture } from '../render/canvasTexture.js';
import { getRenderFocus } from '../render/focus.js';
import { loadLevel } from '../render/graphicsState.js';
import { playerInTunnel } from '../roads/roof.js';
import { G } from '../state.js';
import { sunBody } from './sky.js';

const MAX_FLAKES = 900;
const BOX_W = 92;
const BOX_D = 128;
const BOX_H = 38;
const FLOOR_Y = -1.5;

const DAY_SNOW_COLOR = new THREE.Color(0.95, 0.97, 1.0);
const NIGHT_SNOW_COLOR = new THREE.Color(0.68, 0.78, 0.92);

const positions = new Float32Array(MAX_FLAKES * 3);
const sizes = new Float32Array(MAX_FLAKES);
const alphas = new Float32Array(MAX_FLAKES);
const fallSpeed = new Float32Array(MAX_FLAKES);
const swayPhase = new Float32Array(MAX_FLAKES);
const swayAmp = new Float32Array(MAX_FLAKES);
const swayFreq = new Float32Array(MAX_FLAKES);

const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

let material: THREE.ShaderMaterial | null = null;
let points: THREE.Points | null = null;
let snowTime = 0;
let fadeOpacity = 0;

function makeSnowflakeTexture(): THREE.CanvasTexture {
  return createCanvasTexture(
    64,
    64,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, w * 0.48);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.45, 'rgba(245,250,255,0.82)');
      grad.addColorStop(0.8, 'rgba(220,238,255,0.28)');
      grad.addColorStop(1, 'rgba(220,238,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Лёгкие 6-лучевые искорки в центре снежинки.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(14, 0);
        ctx.stroke();
        ctx.rotate(Math.PI / 3);
      }
      ctx.restore();
    },
    1,
    1,
    false
  );
}

function seedFlakes(): void {
  for (let i = 0; i < MAX_FLAKES; i++) {
    positions[i * 3] = (fxRandom() - 0.5) * BOX_W;
    positions[i * 3 + 1] = fxRandom() * BOX_H;
    positions[i * 3 + 2] = (fxRandom() - 0.5) * BOX_D;
    sizes[i] = 0.14 + fxRandom() * 0.24;
    alphas[i] = 0.45 + fxRandom() * 0.45;
    fallSpeed[i] = 3.4 + fxRandom() * 4.2;
    swayPhase[i] = fxRandom() * Math.PI * 2;
    swayAmp[i] = 0.65 + fxRandom() * 1.4;
    swayFreq[i] = 0.8 + fxRandom() * 1.1;
  }
  geometry.attributes.position.needsUpdate = true;
  geometry.attributes.aSize.needsUpdate = true;
  geometry.attributes.aAlpha.needsUpdate = true;
}

/** Инициализация до warmAll(): шейдер снега прогревается на загрузке. */
export function initSnow(): void {
  if (points || !G.scene || !G.renderer) return;
  seedFlakes();
  material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: makeSnowflakeTexture() },
      uPixelScale: { value: 780 },
      uOpacity: { value: 0 },
      uColor: { value: NIGHT_SNOW_COLOR.clone() },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      uniform float uPixelScale;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.2, -mv.z);
        gl_PointSize = clamp(aSize * uPixelScale / dist, 1.5, 22.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float alpha = texture2D(uMap, gl_PointCoord).a * vAlpha * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });

  points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.visible = false;
  G.scene.add(points);
}

export function resetSnow(): void {
  snowTime = 0;
  seedFlakes();
}

const wrap = (v: number, from: number, size: number): number => v - Math.floor((v - from) / size) * size;

export function updateSnow(dt: number): void {
  if (!points || !material) return;
  const want = isNewYearEnabled() && !playerInTunnel ? 1 : 0;
  const rate = want > fadeOpacity ? 0.9 : 2.8;
  fadeOpacity = want > fadeOpacity ? Math.min(want, fadeOpacity + dt * rate) : Math.max(want, fadeOpacity - dt * rate);

  if (fadeOpacity < 0.01) {
    points.visible = false;
    return;
  }

  const preset = G.graphics?.preset ?? 'high';
  let activeCount = preset === 'low' ? 360 : preset === 'medium' ? 620 : MAX_FLAKES;
  if (loadLevel <= 0) activeCount = Math.min(activeCount, 320);
  else if (loadLevel < 1) activeCount = Math.min(activeCount, 580);
  geometry.setDrawRange(0, activeCount);

  const renderer = G.renderer;
  const camera = G.camera;
  if (renderer && camera) {
    const h = renderer.domElement.height || 1;
    const fov = Math.max(1, camera.fov || 70);
    material.uniforms.uPixelScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
  }
  const day = smoothstep(8, 75, sunBody.position.y);
  (material.uniforms.uColor.value as THREE.Color).lerpColors(NIGHT_SNOW_COLOR, DAY_SNOW_COLOR, day);
  material.uniforms.uOpacity.value = fadeOpacity * 0.88;

  snowTime += dt;
  const focus = getRenderFocus();
  const minX = focus.x - BOX_W * 0.5;
  const minZ = focus.z - BOX_D * 0.5;
  const minY = focus.y + FLOOR_Y;

  for (let i = 0; i < activeCount; i++) {
    const idx = i * 3;
    const sway = Math.sin(snowTime * swayFreq[i]! + swayPhase[i]!) * swayAmp[i]!;
    const swayZ = Math.cos(snowTime * (swayFreq[i]! * 0.72) + swayPhase[i]!) * swayAmp[i]! * 0.6;
    positions[idx] = wrap(positions[idx]! + sway * dt, minX, BOX_W);
    positions[idx + 1] = wrap(positions[idx + 1]! - fallSpeed[i]! * dt, minY, BOX_H);
    positions[idx + 2] = wrap(positions[idx + 2]! + swayZ * dt, minZ, BOX_D);
  }
  geometry.attributes.position.needsUpdate = true;
  points.visible = true;
}
