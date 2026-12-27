/* =========================================================================
 * ТРАФИК: МОДЕЛИ БРОШЕННЫХ ПРЕДМЕТОВ
 * -------------------------------------------------------------------------
 * Модели создаются один раз и ходят по кругу. Кто и куда бросает — thrown.ts.
 * ========================================================================= */
import type * as THREE from 'three';
import { SweptGap } from '../engine/traffic/contact.js';
import type { Thrown, ThrownKind } from '../engine/traffic/thrown.js';
import type { TrafficCar } from '../game-state.d.ts';
import { THROWN_MODELS } from '../models/thrown.js';
import { G } from '../state.js';

export interface Slot {
  mesh: THREE.Group;
  /** Номер модели в THROWN_MODELS. */
  variant: number;
  item: Thrown | null;
  gap: SweptGap;
  /** Машины, которые этот предмет уже ударил. */
  felt: Set<TrafficCar>;
  /** Дорога под предметом: по ней он знает высоту земли. */
  roadId: string;
  roadS: number;
}

/** Место в пуле берётся по кругу: занятое — самое старое. */
interface Pool {
  slots: Slot[];
  next: number;
}

function makePool(kind: ThrownKind, size: number): Pool {
  // Модель каждого вида строится один раз, копии делят геометрию и материалы.
  const models = THROWN_MODELS[kind].map((build) => build());
  const slots = Array.from({ length: size }, (_, i) => {
    const variant = i % models.length;
    const mesh = models[variant]!.clone();
    mesh.visible = false;
    G.scene.add(mesh);
    return { mesh, variant, item: null, gap: new SweptGap(), felt: new Set<TrafficCar>(), roadId: '', roadS: 0 };
  });
  return { slots, next: 0 };
}

export let pools: Record<ThrownKind, Pool>;

export function initThrown(): void {
  pools = { trash: makePool('trash', 9), kettlebell: makePool('kettlebell', 3) };
}

/** Все меши пулов: их пишет реплей. */
export const thrownMeshes = (): THREE.Object3D[] =>
  Object.values(pools).flatMap((pool) => pool.slots.map((slot) => slot.mesh));
