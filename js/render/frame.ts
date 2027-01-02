import { postFx } from '../postfx/index.js';
import { updateRoadReflection } from '../roadReflection.js';
import { updateGovernor } from './governor.js';
import { syncLivePaints } from './livePaint.js';
import { syncPaletteGlow } from './palette.js';

export interface FrameProfile {
  governor: number;
  passes: number;
  reflection: number;
  render: number;
  total: number;
}

/** Время шагов последнего кадра, мс. */
export const frameProfile: FrameProfile = { governor: 0, passes: 0, reflection: 0, render: 0, total: 0 };

export function renderFrame(dt: number): void {
  const profile = frameProfile;
  const t0 = performance.now();
  updateGovernor(dt);
  const t1 = performance.now();
  postFx.updatePasses(dt);
  const t2 = performance.now();
  updateRoadReflection(dt);
  const t3 = performance.now();
  syncLivePaints();
  syncPaletteGlow();
  postFx.renderComposited();
  const t4 = performance.now();
  profile.governor = t1 - t0;
  profile.passes = t2 - t1;
  profile.reflection = t3 - t2;
  profile.render = t4 - t3;
  profile.total = t4 - t0;
}
