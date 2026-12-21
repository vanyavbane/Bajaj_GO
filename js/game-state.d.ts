import type * as THREE from 'three';
import type { AudioSettings } from './engine/sound/audio.ts';
import type { BodycamSettings } from './engine/graphics/bodycam.js';
import type { GraphicsSettings } from './engine/graphics/quality.js';
import type { VehicleHandlingProfile } from './engine/ride/chassis.ts';
import type { GearboxState } from './engine/ride/gearbox.ts';
import type { StuntState } from './engine/ride/stunts.ts';
import type { SuspensionState } from './engine/ride/suspension.ts';
import type { WalkerStepState } from './engine/ride/walker.ts';
import type { TrafficModel } from './engine/world/biomes.js';
import type { LaneDirection } from './engine/road/lanes.js';
import type { OncomingState } from './engine/traffic/oncoming.js';
import type { Ride, RoadNetwork } from './engine/road/network.js';
import type { BiomeMix, Road, RoadLane, Section } from './engine/road/road.js';
import type { RouteView } from './engine/road/route.js';
import type { Trip } from './engine/road/trip.js';

export interface ColorSwatch {
  name: string;
  hex: number;
}

/** Наклейка на поверхности мотоцикла: точка и нормаль в локальных координатах. */
export interface StickerPlacement {
  uid: string;
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

/** Сохранённый кастом мотоцикла: цвет кузова, наклейки, выхлоп, фары и шины. */
export interface BikeCustomization {
  color: number | null;
  sticker: string;
  stickers: StickerPlacement[];
  exhaust: string;
  headlight: string;
  tires: string;
  smokeColor: string;
}

/** Награда уровня сезонного пропуска. */
export type SeasonPassRewardItem =
  | { kind: 'sticker'; id: string; name: string }
  | { kind: 'money'; amount: number }
  | { kind: 'tuning'; count: number }
  | { kind: 'tow'; count: number };

export interface SeasonPassReward {
  month: number;
  level: number;
  key: string;
  claimed: boolean;
  claimable?: boolean;
  items: SeasonPassRewardItem[];
}

/** Снимок пропуска для экрана: прогресс месяца и все 21 награда. */
export interface SeasonPassSnapshot {
  level: number;
  nextLevel: number | null;
  distanceM: number;
  progressM: number;
  levelNeedM: number;
  nextThresholdM: number | null;
  toNextM: number;
  progressPct: number;
  monthIndex: number;
  monthKey: string;
  resetLabel: string;
  freeTuningTokens: number;
  towTokens: number;
  unlockedCosmetics: string[];
  claimedKeys: string[];
  claimableCount: number;
  rewards: SeasonPassReward[];
}

export type VehicleKind = 'bike' | 'qute' | 'yura';

/** Анимации райдера: посадка на байк и бег без мотоцикла. */
export interface RiderRigApi {
  applyRide(): void;
  applyWalk(phaseTime: number): void;
  applyLimp(k: number, t: number, flail: number): void;
  joints?: {
    hips: THREE.Group;
    torso: THREE.Group;
    head: THREE.Group;
    helmet: THREE.Group;
    sides: Record<string, unknown>;
  };
}

/** Внешняя модель мотоцикла: обычный Pulsar, простой Boxer или чоппер Avenger. */
export type BikeVariant = 'pulsar' | 'boxer' | 'avenger';

/** Стиль приборной панели: цифровая штатная или аналоговая круглая. */
export type HudStyle = 'digital' | 'round';

export interface BikeStats {
  id: string;
  name: string;
  vType: VehicleKind;
  typeLabel: string;
  maxSpeed: number;
  price: number;
  color: number;
  accent: number;
  accel: number;
  massFactor: number;
  variant?: BikeVariant;
  hudStyle?: HudStyle;
  swatches?: ColorSwatch[];
  /** Пеший вариант: нет мотоцикла, передач и двигателя. */
  isWalker?: boolean;
  noGearbox?: boolean;
  /** Принудительно поставить карточку сразу после указанного id. */
  shopAfter?: string;
  /** Явный физический профиль шасси (2 колеса / 4 колеса / пеший). */
  handlingProfile?: Readonly<VehicleHandlingProfile>;
}

export interface AudioManagerApi {
  init(): AudioContext | null;
  context(): AudioContext | null;
  bus(name: string): GainNode | null;
  readonly settings: AudioSettings;
  readonly active: boolean;
  readonly engineId: string;
  readonly pitch: number;
  setPitch(value: number): void;
  setVolume(bus: string, value: number): void;
  setSoundOn(value: boolean): void;
  toggleSound(): void;
  reset(): void;
  startRun(bikeId?: string, nightish?: boolean): void;
  stopRun(): void;
  setGameplayActive(value: boolean): void;
  setPaused(value: boolean): void;
  setNight(value: boolean): void;
  setRain(level: number): void;
  setRainSound(level: number): void;
  playThunder(): void;
  playSfx(key: string, opts?: { rate?: number; volume?: number }): void;
  /** Процедурный удар подошвы: L или R. */
  playFootstep(side?: 'L' | 'R'): void;
  playTone(opts?: {
    freq?: number;
    dur?: number;
    type?: OscillatorType;
    level?: number;
    delay?: number;
    bus?: string;
    sweepTo?: number;
    filterFrom?: number;
    filterTo?: number;
  }): void;
  playClick(): void;
  update(
    dt: number,
    opts: {
      speed: number;
      maxSpeed: number;
      gas: boolean;
      night: boolean;
      rpmFrac?: number;
      gear?: number;
    }
  ): void;
  load(key: string): Promise<AudioBuffer | null>;
  snapshot(): {
    settings: AudioSettings;
    contextState: string;
    active: boolean;
    inRun: boolean;
    engineId: string;
    engineSourceKey: string;
    gear: number;
    rpmFrac: number;
    rate: number;
    buffers: number;
    failed: string[];
    rain: number;
    thunder: boolean;
    night: boolean;
  };
}

export interface TuningUpgrade {
  id: string;
  name: string;
  shortName: string;
  icon: string;
  basePrice: number;
  speedBonus: number;
  accelMult: number;
  brakeMult: number;
  effectLabel: string;
  /** Короткая подпись эффекта для строк интерфейса: «+10 км/ч», «+24% разгон». */
  effectShort?: string;
  desc: string;
  isWarn?: boolean;
}

export interface EffectiveStats {
  baseMaxSpeed: number;
  speedDelta: number;
  maxSpeed: number;
  baseAccel: number;
  accelBonusPct: number;
  accel: number;
  baseBrake: number;
  brakeBonusPct: number;
  brakeDecel: number;
  vType: VehicleKind;
  isQute: boolean;
  isYura: boolean;
  isWalker: boolean;
  noGearbox: boolean;
  wideTires: boolean;
  upgradedBrakes: boolean;
  /** Множитель сцепления шин кастомизации (1 — сток). */
  tireGripMult: number;
  /** id выбранных шин. */
  tireType: string;
  installedCount: number;
  ownedCount: number;
  wearBrakePct?: number;
  wearAccelPct?: number;
  wearSpeedPct?: number;
  /** Физический профиль шасси для выбранного транспорта. */
  profile: Readonly<VehicleHandlingProfile>;
}

export interface TuningRecord {
  owned: string[];
  installed: string[];
}

export interface JumpState {
  airborne: boolean;
  height: number;
  vy: number;
  pitch: number;
  startS: number;
  carsJumped: number;
  liveBonus: number;
  wobbleTimer: number;
}

export interface TrafficCar {
  model: {
    type: TrafficModel;
    root: THREE.Object3D;
    hiDetail: THREE.Object3D;
    loDetail: THREE.Object3D;
    wheels: Array<{ rotation: THREE.Euler }>;
    frontPivots: Array<{ rotation: THREE.Euler }>;
    alertSprite: THREE.Object3D;
    blinkers?: THREE.Object3D[];
    headGlows: THREE.Sprite[];
    halfWidth: number;
    halfLength: number;
    roofHeight: number;
    /** Локальные точки выхлопа для дыма. */
    exhaust: THREE.Vector3[];
  };
  /** Дорога сети, по которой машина едет, и s на ней. */
  roadId: string;
  roadS: number;
  /** Одометр маршрута байка, если дорога машины на маршруте в этой точке. Иначе null. */
  s: number | null;
  /** Индекс полосы в сечении дороги машины. */
  laneIdx: number;
  targetLaneIdx: number;
  /** Метры от оси дороги машины. */
  lateralOffset: number;
  speedKmh: number;
  changingLane: boolean;
  /** Из крайней правой попутной уйдёт в полосу торможения, если она появится. */
  wantsExit: boolean;
  /** Куда смотрит кузов: 0 по ходу, π навстречу. Доворачивается, а не прыгает. */
  heading: number;
  flashReactTimer: number;
  steerAngle: number;
  nearMissAwarded: boolean;
  jumpedInCurrentJump: boolean;
  /** Реакция на игрока, поехавшего по встречке: моргание, манёвр, кувырок. */
  oncoming: OncomingState;
  active: boolean;
  retiring: boolean;
  /** Машина дымит из выхлопа; бросок делается при каждом рождении из пула. */
  smokes?: boolean;
  /** Таймер до следующей частицы дыма, секунды. */
  smokeTimer?: number;
  /** Машина стоит в очереди перед ремонтом и не рециклится. */
  repairQueued?: boolean;
  /** Скорая просит уступить: соседняя полоса занята — притормозить. */
  ambulanceYield?: boolean;
}

/** Активный участок дорожных работ. */
/** Параметры ремонта для отладки: точная точка, полоса и длина зоны. */
export interface RepairSpawnOptions {
  s?: number;
  laneIdx?: number;
  length?: number;
  force?: boolean;
}

export interface RepairEvent {
  active: boolean;
  s: number;
  laneIdx: number;
  length: number;
  laneOffset: number;
  biome: string;
}

/** Переиспользуемая модель ремонта: дальний LOD, ближняя сцена и анимация. */
export interface RepairSlot {
  group: THREE.Group;
  far: THREE.Group;
  near: THREE.Group;
  workers: Array<{ head: THREE.Object3D; arm: THREE.Object3D }>;
  digger: { boom: THREE.Object3D; bucket: THREE.Object3D };
  active: boolean;
  s: number;
  laneIdx: number;
  lateralOffset: number;
  length: number;
}

interface DecorSiteBase {
  /** Номер слота обочины из 24: щит и портал встают на точку со своим номером. */
  idx: number;
  x: number;
  y: number;
  z: number;
  quaternion: THREE.Quaternion;
  biome: number;
  metro: boolean;
  rot: number;
}

/** Точки живого декора кусков дорог (js/decor/signs.ts, js/decor/scenery.ts). */
export type BillboardSite = DecorSiteBase & { kind: 'billboard'; side: number };
export type PortalSite = DecorSiteBase & { kind: 'portal'; scaleX: number };
export type DecorSite =
  | BillboardSite
  | PortalSite
  | {
      kind: 'windmill';
      x: number;
      y: number;
      z: number;
      quaternion: THREE.Quaternion;
      scale: number;
      speed: number;
      template: unknown;
    };

/** Куски дорог (js/roadSurface/chunks.ts). */
export interface RoadChunksApi {
  drawn: () => Array<{ roadId: string; from: number; to: number }>;
  group: THREE.Group;
  stats: { built: number; ms: number; maxMs: number; pending: number; decorBuilt: number; decorMs: number };
  lampsNear: (x: number, z: number, r: number) => Array<{ x: number; y: number; z: number; d: number }>;
  sitesNear: (x: number, z: number, r: number) => Array<DecorSite & { d: number }>;
}

/** Слот обочины: щит и/или портал, которые кадр ставит на точки у дороги. */
export interface RoadsideSlot {
  idx: number;
  /** Мировые метры для рекламы: видео играет, пока щит близко. */
  s: number;
  billboard: {
    group: THREE.Group;
    faceMat: THREE.MeshStandardMaterial;
    texIndex: number;
    biome: number;
    side: number;
    adVersion: number;
    banner: AdManagerBanner | null;
  } | null;
  portal: {
    group: THREE.Group;
    boardMat: THREE.MeshStandardMaterial;
    texIndex: number;
    biome: number;
    adVersion: number;
    banner: AdManagerBanner | null;
  } | null;
}

export interface WeatherState {
  rain: number;
  cloud: number;
  wet: number;
  raining: boolean;
  elapsed: number;
  nextRainAt: number;
  rainEndsAt: number;
  flashes: Array<{ at: number; fired: boolean }>;
  /** Отладка: зафиксировать погоду (`__bajaj.weather.hold = 'rain'`), null — по расписанию. */
  hold: 'clear' | 'cloud' | 'rain' | null;
}

export interface VisualSettings {
  motionBlur: boolean;
  motionBlurIntensity: number;
  motionBlurComfort: boolean;
  godRays: boolean;
  godRaysIntensity: number;
  godRaysLength: number;
  weakDevice: boolean;
}

/** Стенд, для которого AdManager выбирает баннер. */
export type AdSlotKind = 'billboard' | 'overhead';

export interface AdManagerSlot {
  kind: AdSlotKind;
  /** Материал стенда: AdManager меняет map у видео при приближении/удалении. */
  material?: THREE.MeshStandardMaterial;
  /** Внутренний слот обочины (roadsideSlots[i]) — для дистанции и видимости. */
  slot?: RoadsideSlot;
  /** Смещение стенда от slot.s (у билборда +6 м, у портала 0). */
  sOffset?: number;
  /** Уникальный id стенда в пуле. */
  id?: string;
  /** Готовые мировые метры, если слот не roadside. */
  s?: number;
}

/** Результат выбора баннера для одного стенда. */
export interface AdManagerBanner {
  texture: THREE.Texture;
  isVideo: boolean;
  videoEl?: HTMLVideoElement;
  videoTexture?: THREE.VideoTexture;
  posterTexture?: THREE.Texture;
  bannerId: string;
  file: string;
}

export interface AdManagerStats {
  billboardsLoaded: number;
  overheadsLoaded: number;
  billboardsTotal: number;
  overheadsTotal: number;
}

/** Баннер внешнего провайдера (заглушка под будущий Google Play). */
export interface ExternalAdBanner {
  id: string;
  type: 'image' | 'video';
  srcUrl: string;
  posterUrl?: string;
  duration?: number;
  enabled?: boolean;
  kind?: 'billboard' | 'overhead';
}

/** Внешний провайдер рекламы. Сейчас никем не зарегистрирован. */
export interface ExternalAdProvider {
  id: string;
  getName(): string;
  getBanners(): Promise<ExternalAdBanner[]>;
  onShown?(bannerId: string): void;
  onClicked?(bannerId: string): void;
}

export interface AdManagerApi {
  readonly version: number;
  init: () => void;
  pickBannerForSlot: (slot: AdManagerSlot) => AdManagerBanner | null;
  getStats: () => AdManagerStats;
  registerExternalProvider: (provider: ExternalAdProvider) => void;
  unregisterExternalProvider: (providerId: string) => void;
  reportImpression: (bannerId: string) => void;
  reportClick: (bannerId: string) => void;
  registerSettingsListeners: () => void;
  update: (dt: number) => void;
}

/** Состояние биомной системы: где игрок и какие локации смешиваются. */
export interface BiomeState {
  current: number;
  next: number;
  t: number;
  dominant: number;
  weights: number[];
  cityWeight: number;
  mkadWeight: number;
  id: string;
}

/** Состояние развилки: выбор ветки в реальном времени. */

export interface BiomeTransition {
  active: boolean;
  from: number;
  to: number;
  t: number;
}

export interface ScenerySpin {
  mesh: THREE.Object3D;
  speed: number;
}

/** Один объект декора на стороне слота. Город сюда не входит. */
export interface SceneryEntry {
  biome: number;
  group: THREE.Object3D;
  meshes: THREE.Object3D[];
  lodFar: boolean;
  yaw: number;
  /** Габарит в локальных осях группы, до поворота и масштаба. */
  box: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Лишний отступ вглубь обочины, если место есть. */
  extra: number;
  ds: number;
  spin: ScenerySpin | null;
}

/** Общее состояние игры. Известные поля типизированы, остальные пока any. */
/** Точка на дороге сети: дорога, s на ней, смещение от её оси. */
export interface RoadAnchor {
  roadId: string;
  s: number;
  lat: number;
}

export interface GameState {
  $: <T extends HTMLElement = HTMLElement>(id: string) => T;

  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;

  /** Дороги, маршрут игрока и всё, что модули о дороге спрашивают. js/roads/. */
  roads: RoadsApi;

  currentBiome: number;
  laneAssistTarget: number | null;

  selectedBikeId: string;
  /** Кастомизация по каждому купленному мотоциклу. */
  bikeCustomization: Record<string, BikeCustomization>;
  /** Купленные наклейки (достижения/пропуск дают свои бесплатно). */
  ownedStickers?: string[];
  /** Сезонный пропуск активен: палитра и цветной дым доступны всем. */
  seasonPassActive: boolean;
  shopPreviewId?: string | null;
  bankPoints: number;
  cameraMode: 'cockpit' | 'third';
  started: boolean;
  /** Зерно текущего заезда (js/engine/random.ts): `?seed=…` повторяет заезд. */
  runSeed?: number;
  ended: boolean;
  /** Ножная коробка: передача и обороты общие для тахометра и двигателя. */
  gearbox: GearboxState;
  /** Пружинно-демпферная подвеска байка. */
  suspension?: SuspensionState;
  /** Фаза походки и число касаний дороги для пешего варианта. */
  walkerStep: WalkerStepState;
  speed: number;
  distance: number;
  score: number;
  totalJumpBonusRun: number;
  totalCarsJumpedRun: number;
  comboCount: number;
  comboTimer: number;
  playerS: number;
  laneOffset: number;
  lateralVelocity: number;
  steerVisual: number;
  slipDriftVel: number;
  accelPitchOffset: number;
  highBeamTimer: number;
  highBeamCooldown: number;
  keys: { left: boolean; right: boolean; gas: boolean; brake: boolean };
  /** Режим управления: кнопки, джойстик или наклон устройства. */
  controlMode: 'buttons' | 'stick' | 'tilt';
  /** Звуковая система: шины, заменяемые MP3 и настройки громкости. */
  audio: AudioManagerApi;
  jumpState: JumpState;
  trafficPool: TrafficCar[];
  accidentCooldown: number;
  /** Скорая после «Больницы»: старт, кадр и сброс на выходе/аварии. js/ambulance/. */
  repairEvent: RepairEvent;
  repairPool: RepairSlot[];
  visual: VisualSettings;
  M: {
    road: THREE.MeshStandardMaterial;
    chrome: THREE.MeshStandardMaterial;
    glass: THREE.MeshStandardMaterial;
    headlightMat: THREE.MeshStandardMaterial;
    rubber: THREE.MeshStandardMaterial;
    rubberDark: THREE.MeshStandardMaterial;
    grass: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    sidewalk: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    [key: string]: THREE.Material;
  };

  /** Экономика и жизненный цикл заезда (js/economy/, js/ui/run.ts). */
  fuelM: number;
  limpMode: boolean;
  bankedOrderRun: number;
  paused: boolean;
  uiModal: boolean;
  currentScreen: ScreenId;

  loadLevel: number;

  /** Экипировка, пробег, статистика, достижения (js/outfit.ts, js/mileage.ts, js/playerStats.ts). */
  outfit: import('./outfit.js').OutfitColors;

  // ---- Поля G, найденные по присваиваниям (scripts: сгенерировано, уточнять по мере работы) ----
  bikeRoot: THREE.Group;
  bodycam: BodycamSettings;
  controlModeNotice?: string;
  graphics: GraphicsSettings;
  lastTime: number;
  megaStructures: THREE.Object3D[];
  pedestrians: import('./pedestrians.ts').Pedestrian[];
  rampsPool: RampItem[];
  roadChunks: RoadChunksApi;
  roadWetMats: THREE.MeshStandardMaterial[];
  roadsideSlots: RoadsideSlot[];
  runIntro: number;
  skyDome: THREE.Mesh;
  stunt: StuntState;
  todCycleTime: number;
  /** Отладка: зафиксировать время суток (0…1). */
  todHold?: number | null;
}

/** Трамплин на дороге (js/structures.ts). */
export interface RampItem {
  mesh: THREE.Group;
  width: number;
  length: number;
  height: number;
  anchor: RoadAnchor | null;
  s: number;
  lateralOffset: number;
  triggeredThisPass: boolean;
}

/** Ближайшая развязка впереди на маршруте. */
export interface InterchangeAhead {
  /** Зона шоссе с этой развязкой: где нос клина, мост, горб (js/engine/road/zone.ts). */
  zone: import('./engine/road/zone.js').Zone;
  straight: number;
  exit: number;
  divergeIn: number;
  goreIn: number;
  /** Впереди на маршруте уже съезд: байк в полосе торможения или на съезде. */
  exiting: boolean;
  host: Road;
  goreS: number;
  ramp: Road | null;
  rampGoreS: number;
}

/** Точка маршрута с позой: s — одометр, lat — метры от оси дороги маршрута. */
export interface RouteEmbed {
  x: number;
  y: number;
  z: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  heading: number;
  curvature: number;
}

export interface RoadsApi {
  reset: () => void;
  step: (dt?: number) => void;
  creditRun: () => void;
  persist: () => void;
  embed: (s: number, lat: number) => RouteEmbed;
  carry: (lat: number, s: number, from?: number) => number;
  locate: (odo: number) => { road: Road; s: number };
  odoOf: (roadId: string, roadS: number) => number | null;
  directionAt: (s: number, lat: number) => LaneDirection;
  y: (s: number) => number;
  slope: (s: number) => number;
  section: (s: number) => Section;
  edge: (s: number, side: number) => number;
  marks: (s: number) => import('./engine/road/marking.ts').Markings;
  withLanes: (s: number) => RoadLane[];
  randomWithLane: (s: number, roll?: number) => number;
  nearestLane: (s: number, lat: number, direction?: LaneDirection) => number;
  weights: (s: number) => number[];
  weight: (s: number, biome: number) => number;
  dominant: (s: number) => number;
  /** Можно ли поставить «Больницу» в точке: поля, горы и вантовый мост не подходят. */
  hospitalAllowed: (s: number) => boolean;
  poiAllowed: (s: number) => boolean;
  cityWeight: (s: number) => number;
  mkadWeight: (s: number) => number;
  embankmentWeight: (s: number) => number;
  interchange: () => InterchangeAhead | null;
  nearJunction: (s: number, margin?: number) => boolean;
  nearCrossing: (s: number, margin?: number) => boolean;
  bridgeWeight: (s: number) => number;
  onBridge: (s: number) => boolean;
  clear: (x: number, z: number, margin?: number, except?: Road | null) => boolean;
  /** Куски дорог сети вне маршрута байка: там рождается трафик вне маршрута. */
  offRoute: () => { road: Road; from: number; to: number }[];
  /** Якорь: точка на дороге {roadId, s, lat}. Объект на ней не перескакивает при смене маршрута. */
  anchorAt: (odo: number, lat?: number) => RoadAnchor;
  /** Одометр якоря, если его дорога там на маршруте; иначе null. */
  anchorOdo: (a: RoadAnchor | null) => number | null;
  anchorRoad: (a: RoadAnchor | null) => Road | null;
  anchorPoint: (a: RoadAnchor | null) => { x: number; y: number; z: number } | null;
  placeAtAnchor: (obj: THREE.Object3D, a: RoadAnchor, height?: number, yaw?: number) => boolean;
  nominalWidth: number;
  readonly version: number;
  readonly odometer: number;
  readonly net: RoadNetwork;
  readonly route: RouteView;
  readonly ride: Ride;
  readonly trip: Trip;
  /** Последние чистки сети: что выброшено и откуда. Для отладки. */
  pruneLog: { odo: number; current: string; kept: string[]; dropped: string[] }[];
  /** Снимок для отладки: поездка, маршрут, сечение, развязка, сеть; `text` — то же строками. */
  snapshot: () => { text: string; [key: string]: unknown };
}

export type { BiomeMix };

declare global {
  interface Window {
    __BAJAJ_AD_MANIFEST__?: {
      billboards?: unknown;
      overheads?: unknown;
    } | null;
  }
}

/** Что открыто: заезд ('playing'), меню, страница или шторка. Меняет только js/ui/screen.ts. */
export type ScreenId =
  | 'playing'
  | 'main'
  | 'pause'
  | 'modal'
  | 'crash'
  | 'settings'
  | 'effect'
  | 'camsettings'
  | 'shop'
  | 'customize'
  | 'outfit'
  | 'achievements'
  | 'seasonPass';
