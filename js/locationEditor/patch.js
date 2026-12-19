/** Числа, текст и правка объекта карты без сцены. */
import * as THREE from 'three';
import { fxRandom } from '../engine/random.js';

export function uid() { return 'le_' + fxRandom().toString(36).slice(2, 10); }

export function clamp(v, a, b) { v = Number(v); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : a; }

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function escapeAttr(s) { return escapeHtml(s); }

const normQ = new THREE.Quaternion();
export const AXIS_X = new THREE.Vector3(1, 0, 0);
export const AXIS_Y = new THREE.Vector3(0, 1, 0);
export const AXIS_Z = new THREE.Vector3(0, 0, 1);

export function emptyScenePatch() {
  return { pos: [0, 0, 0], scale: [1, 1, 1], rot: [0, 0, 0, 1], hidden: false, label: '' };
}

export function normalizeScenePatch(raw) {
  const p = emptyScenePatch();
  if (!raw || typeof raw !== 'object') return p;
  const arr3 = (v, fallback, min, max) => Array.isArray(v) && v.length === 3
    ? v.map((n, i) => clamp(n ?? fallback[i], min, max))
    : fallback.slice();
  p.pos = arr3(raw.pos, p.pos, -10000, 10000);
  p.scale = arr3(raw.scale, p.scale, 0.05, 50);
  if (Array.isArray(raw.rot) && raw.rot.length === 4) {
    normQ.fromArray(raw.rot);
    if (normQ.lengthSq() > 1e-8) { normQ.normalize(); p.rot = normQ.toArray(); }
  }
  p.hidden = !!raw.hidden;
  p.label = typeof raw.label === 'string' ? raw.label.slice(0, 60) : '';
  return p;
}

export function vecNear(a, b, eps = 1e-4) {
  return !!a && !!b && Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps && Math.abs(a[2] - b[2]) < eps;
}

export function quatNear(a, b, eps = 1e-4) {
  if (!a || !b) return false;
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return dot > 1 - eps;
}
