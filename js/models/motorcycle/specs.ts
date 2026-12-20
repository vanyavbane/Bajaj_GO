import type { BikeSpec } from './parts.js';

/** Пропорции 12 версий. Сборка читает их и не меняет. Qute и Юра здесь не описаны. */
export const BIKE_SPECS: Record<string, BikeSpec> = {
  boxer100es: {
    family: 'boxer', style: 'spokedDrum', darkFork: true, darkExhaust: true,
    tank: { kind: 'plain', w: 0.5, h: 0.34, len: 0.64 },
    seat: { kind: 'flat', leather: true }, tail: 'flat', headlight: 'round',
    bars: 'high', fenderKind: 'plain', roundDash: true, caliperGold: false,
  },
  boxer125: {
    family: 'boxer', style: 'spokedDisc', darkFork: true, darkExhaust: true,
    tank: { kind: 'plain', w: 0.53, h: 0.35, len: 0.68 },
    seat: { kind: 'flat' }, tail: 'flat', headlight: 'round',
    bars: 'high', fenderKind: 'plain', roundDash: true,
  },
  boxer150: {
    family: 'boxer', style: 'spokedDisc', darkFork: true, darkExhaust: true,
    tank: { kind: 'plain', w: 0.56, h: 0.36, len: 0.72, goldMold: true },
    seat: { kind: 'flat' }, tail: 'flat', headlight: 'round',
    bars: 'high', fenderKind: 'chrome', roundDash: true, twinGauges: true,
    oilCooler: true, extras: 'grabRail',
  },
  ns125: {
    family: 'pulsar', style: 'alloy5', tank: { kind: 'clinch', w: 0.54, h: 0.36, len: 0.72 },
    seat: { kind: 'step' }, tail: 'sharp', headlight: 'claw', bars: 'flat',
    fenderKind: 'accent', sideVents: true,
  },
  ns200: {
    family: 'pulsar', style: 'alloyPerf', tank: { kind: 'clinch', w: 0.56, h: 0.38, len: 0.74, pads: true },
    seat: { kind: 'step', stripe: true }, tail: 'sharp', headlight: 'claw', bars: 'flat',
    fenderKind: 'accent', sideVents: true, oilCooler: true, aluPegs: true,
  },
  n250: {
    family: 'pulsar', style: 'alloyPerf', tank: { kind: 'muscular', w: 0.58, h: 0.4, len: 0.76 },
    seat: { kind: 'step', stripe: true }, tail: 'sharp', headlight: 'claw', bars: 'flat',
    fenderKind: 'accent', sideVents: true, liquid: true, radiator: true, aluPegs: true,
  },
  pulsar150ns: {
    family: 'pulsar', style: 'alloy5', tank: { kind: 'clinch', w: 0.53, h: 0.36, len: 0.72 },
    seat: { kind: 'step' }, tail: 'sharp', headlight: 'claw', bars: 'flat',
    fenderKind: 'accent', oilCooler: true, fins: 7,
  },
  pulsar180: {
    family: 'pulsar', style: 'alloyPerf', tank: { kind: 'clinch', w: 0.55, h: 0.37, len: 0.73, pads: true },
    seat: { kind: 'step', stripe: true }, tail: 'sharp', headlight: 'claw', bars: 'flat',
    fenderKind: 'accent', sideVents: true, radiator: true,
  },
  dominar400: {
    family: 'pulsar', style: 'alloyPerf', tank: { kind: 'muscular', w: 0.62, h: 0.42, len: 0.78 },
    seat: { kind: 'step', stripe: true }, tail: 'x', headlight: 'led', bars: 'flat',
    fenderKind: 'plain', sideVents: true, liquid: true, radiator: true,
    caliperGold: true, goldShocks: true, aluPegs: true,
  },
  dominar250: {
    family: 'pulsar', style: 'alloyPerf', tank: { kind: 'muscular', w: 0.6, h: 0.4, len: 0.76 },
    seat: { kind: 'step', stripe: true }, tail: 'x', headlight: 'claw', bars: 'flat',
    fenderKind: 'plain', sideVents: true, liquid: true, radiator: true,
  },
  dominar1000: {
    family: 'pulsar', style: 'alloyPerf', tank: { kind: 'sport', w: 0.6, h: 0.4, len: 0.8 },
    seat: { kind: 'step', stripe: true }, tail: 'x', headlight: 'led', bars: 'flat',
    fenderKind: 'plain', sideVents: true, liquid: true, radiator: true,
    caliperGold: true, goldShocks: true, dualExhaust: true, sportFairing: true,
    windscreen: true, spoiler: true, aluPegs: true, fins: 6,
  },
  avenger220: {
    family: 'avenger', style: 'cruiser5', tank: { kind: 'teardrop', w: 0.56, h: 0.4, len: 1.0 },
    seat: { kind: 'cruiser', leather: true }, tail: 'long', headlight: 'cruiser',
    bars: 'cruiser', fenderKind: 'cruiser', roundDash: true, zAxle: -1.78,
    zHead: -1.42, forkGaiters: true, chainGuard: true, forwardControls: true,
  },
};
