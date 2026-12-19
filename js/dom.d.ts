declare module '*.css';

interface ImportMeta {
  env?: { DEV?: boolean };
  /** Vite: импорт набора файлов по маске во время сборки. */
  glob<T = unknown>(pattern: string | string[], options?: { eager?: boolean; query?: string; import?: string }): Record<string, T>;
}

interface Window {
  webkitAudioContext?: typeof AudioContext;
  __bajaj?: {
    snapshot: () => unknown;
    ride: (ms?: number) => Promise<unknown>;
    fastForward: (seconds: number, step?: number) => void;
    clock: () => number;
    offAsphalt: () => number;
    setKeys: (partial: Record<string, boolean>) => void;
    frame: () => string;
    errors: string[];
    feed: (text: string, tone?: string, level?: number) => { count: number; texts: string[] };
    placeAtExit: (inside: boolean | 'before', speed?: number) => unknown;
    replayAfterMenu: () => unknown;
    exitHint: () => { shown: boolean; text: string; how: string; slow: boolean; fast: boolean; modal: boolean; feed: string[] };
    teleport: (s: number, lane?: number) => unknown;
    probe: (ms?: number) => Promise<unknown>;
    forceWeather: (on?: boolean) => unknown;
    view: (mode?: string) => unknown;
    startAt: (meters: number, viewMode?: string) => unknown;
    forceRepair: (...args: unknown[]) => unknown;
    repairApproach: (offset?: number, lane?: number) => unknown;
    repairSnapshot: () => unknown;
    ambulance: () => unknown;
    startAmbulance: () => unknown;
    resetAmbulance: () => void;
    roads: () => { text: string; [key: string]: unknown };
    restoreStats: () => unknown;
    G?: unknown;
  };
}
