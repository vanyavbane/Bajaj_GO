/* =========================================================================
 * ЗВУК: ОБЩЕЕ СОСТОЯНИЕ
 * Контекст, шины, кэш файлов и голоса, которые делят разделы звука.
 * ========================================================================= */
import { DEFAULT_AUDIO_SETTINGS, type AudioBus, type AudioSettings, type EngineVoice } from '../engine/sound/audio.js';

export interface AudioLoopHandle {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export interface SurfaceLoopHandle {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

export interface EngineSynthHandle {
  sources: AudioScheduledSourceNode[];
  subOsc: OscillatorNode;
  mainOsc: OscillatorNode;
  detuneOsc: OscillatorNode;
  noiseFilter: BiquadFilterNode | null;
  noiseGain: GainNode | null;
  bodyEq: BiquadFilterNode;
  lp1: BiquadFilterNode;
  lp2: BiquadFilterNode;
  trim: GainNode;
  baseCutoff: number;
}

export interface AudioRuntimeState {
  settings: AudioSettings;
  ctx: AudioContext | null;
  master: GainNode | null;
  gameplayGain: GainNode | null;
  buses: Partial<Record<AudioBus, GainNode>>;
  buffers: Map<string, AudioBuffer>;
  pending: Map<string, Promise<AudioBuffer | null>>;
  failed: Set<string>;
  warned: Set<string>;
  lastPlayed: Record<string, number>;
  inRun: boolean;
  active: boolean;
  engineId: string;
  engineVoice: EngineVoice | null;
  engineSourceKey: string;
  engineSource: AudioBufferSourceNode | null;
  engineLevel: GainNode | null;
  engineSynth: EngineSynthHandle | null;
  electricOsc: OscillatorNode | null;
  electricGain: GainNode | null;
  cityLoops: Record<string, AudioLoopHandle | null>;
  windLoop: AudioLoopHandle | null;
  skidLoop: SurfaceLoopHandle | null;
  shoulderLoop: SurfaceLoopHandle | null;
  rainLoop: AudioLoopHandle | null;
  rainWanted: number;
  thunderSource: AudioBufferSourceNode | null;
  noiseBuffer: AudioBuffer | null;
  night: boolean;
  pitch: number;
  lastSpeed: number;
  lastRpmFrac: number;
  lastGear: number;
  lastRate: number;
  lastGas: boolean;
  boostUntil: number;
  lastModAt: number;
}

export const st: AudioRuntimeState = {
  // До initAudio — значения по умолчанию; initAudio читает сохранённые.
  settings: { ...DEFAULT_AUDIO_SETTINGS },
  ctx: null,
  master: null,
  gameplayGain: null,
  buses: Object.create(null),
  buffers: new Map(),
  pending: new Map(),
  failed: new Set(),
  warned: new Set(),
  lastPlayed: Object.create(null),
  inRun: false,
  active: false,
  engineId: '',
  engineVoice: null,
  engineSourceKey: '',
  engineSource: null,
  engineLevel: null,
  engineSynth: null,
  electricOsc: null,
  electricGain: null,
  cityLoops: Object.create(null),
  windLoop: null,
  skidLoop: null,
  shoulderLoop: null,
  rainLoop: null,
  rainWanted: 0,
  thunderSource: null,
  noiseBuffer: null,
  night: false,
  pitch: 1,
  lastSpeed: 0,
  lastRpmFrac: 0,
  lastGear: 0,
  lastRate: 1,
  lastGas: false,
  boostUntil: 0,
  lastModAt: 0,
};
