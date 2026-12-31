import type * as THREE from 'three';
import type { BarsKind } from '../../engine/ride/bikeFrame.js';
import type { BikeVariant } from '../../game-state.js';

export interface WheelStyleOpts {
  spokes?: number;
  spokeW?: number;
  spokeD?: number;
  spokeMat?: THREE.Material;
  whitewall?: boolean;
  disc?: boolean;
  perf?: boolean;
  drum?: boolean;
}

/** Стили колёс: спицы у Boxer, литые у Pulsar и Dominar, круизерные у Avenger. */
export const WHEEL_STYLES = {
  spokedDrum: { spokes: 6, spokeW: 0.032, spokeD: 0.045, drum: true },
  spokedDisc: { spokes: 6, spokeW: 0.032, spokeD: 0.045, disc: true, drum: true },
  alloy5: { spokes: 5, spokeW: 0.055, spokeD: 0.12, disc: true },
  alloyPerf: { spokes: 5, spokeW: 0.058, spokeD: 0.13, disc: true, perf: true },
  cruiser5: { spokes: 5, spokeW: 0.075, spokeD: 0.15, disc: true, perf: true, whitewall: true },
} satisfies Record<string, WheelStyleOpts>;

export type TankKind = 'plain' | 'clinch' | 'muscular' | 'sport' | 'teardrop';

export interface BikeSpec {
  id?: string;
  family: BikeVariant;
  style: keyof typeof WHEEL_STYLES;
  tank: { kind: TankKind; w: number; h: number };
  headlight: 'round' | 'square' | 'cruiser' | 'wolf' | 'projector' | 'led' | 'twin';
  seat: { kind: 'flat' | 'step' | 'cruiser'; leather?: boolean; stripe?: boolean };
  tail: 'flat' | 'long' | 'sharp' | 'x';
  bars: BarsKind;
  /**
   * Выхлоп: `long` — труба вдоль колеса, `belly` — под мотором с коротким концом,
   * `stub` — короткая бочка, `twin` — задранная бочка с двумя концами.
   */
  exhaust: 'long' | 'belly' | 'stub' | 'twin';
  dualExhaust?: boolean;
  darkExhaust?: boolean;
  /** Один амортизатор под седлом вместо двух по бокам. */
  mono?: boolean;
  goldShocks?: boolean;
  /** Толстые верхние трубы вилки: золотые или чёрные. */
  usdFork?: 'gold' | 'dark';
  darkFork?: boolean;
  forkGaiters?: boolean;
  fenderKind?: 'plain' | 'accent' | 'cruiser';
  caliperGold?: boolean;
  liquid?: boolean;
  fins?: number;
  radiator?: boolean;
  oilCooler?: boolean;
  sideVents?: boolean;
  chainGuard?: boolean;
  /** Поддон под мотором, дуги перед ним, багажник за седлом. */
  bellyPan?: boolean;
  crashBars?: boolean;
  carrier?: boolean;
  windscreen?: boolean;
  spoiler?: boolean;
  roundDash?: boolean;
  twinGauges?: boolean;
}
