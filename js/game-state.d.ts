import type * as THREE from 'three';

/**
 * Временные «широкие» типы полей G, которые ещё не описаны точно. Имя поля
 * уже проверяется (опечатка или несуществующая функция — ошибка компиляции),
 * а тип уточняется по мере перевода модулей: grep AnyFn / AnyValue.
 */
// biome-ignore lint/suspicious/noExplicitAny: переходный тип, см. комментарий выше.
type AnyFn = (...args: any[]) => any;
// biome-ignore lint/suspicious/noExplicitAny: переходный тип, см. комментарий выше.
type AnyValue = any;
import type { AudioSettings } from './engine/sound/audio.ts';
import type { BodycamSettings } from './engine/graphics/bodycam.js';
import type { GraphicsSettings } from './engine/graphics/quality.js';
import type { VehicleHandlingProfile } from './engine/ride/chassis.ts';
import type { GearboxState } from './engine/ride/gearbox.ts';
import type { StuntState } from './engine/ride/stunts.ts';
import type { SuspensionState } from './engine/ride/suspension.ts';
import type { WorldContact } from './engine/world/surface.ts';
import type { WalkerStepState } from './engine/ride/walker.ts';
import type { BiomeDef, TrafficModel } from './engine/world/biomes.js';
import type { LaneDirection } from './engine/road/lanes.js';
import type { OncomingState } from './engine/traffic/oncoming.js';
import type { HandoffEvent, Ride, RoadNetwork } from './engine/road/network.js';
import type { BiomeMix, Road, RoadLane, Section } from './engine/road/road.js';
import type { RouteView } from './engine/road/route.js';
import type { ShoulderProfile } from './engine/road/shoulder.js';
import type { Trip } from './engine/road/trip.js';
import type { UpdateCockpitDashboardFn } from './camera/dashboard.js';
import type { CloudNode } from './clouds.js';
import type { FeedEvent, JumpParticle } from './effects.js';
import type { DriftSmokeParticle } from './loop/driftSmoke.js';
import type { TrafficExhaustSystem } from './traffic/exhaust.js';
import type { SettingsOrigin, SettingsTab } from './ui/settings/chrome.js';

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
  update(dt: number, opts: {
    speed: number;
    maxSpeed: number;
    gas: boolean;
    night: boolean;
    rpmFrac?: number;
    gear?: number;
  }): void;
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

/** Точки живого декора кусков дорог (js/decor/signs.js, js/decor/scenery.js). */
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
  banner?: Record<string, unknown>;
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
  clamp: (v: number, a: number, b: number) => number;
  lerp: (a: number, b: number, t: number) => number;

  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;

  placeOnRoad: (
    obj: THREE.Object3D,
    s: number,
    lateralOffset?: number,
    heightOffset?: number,
    extraYaw?: number,
    extraPitch?: number,
    extraRoll?: number,
  ) => void;
  ROAD_EDGE: number;
  START_LANE: number;
  frameStats: EffectiveStats | null;
  shoulder: ShoulderProfile;
  /** 1 у развязки: туман реже, чтобы с подъезда и с моста было видно шоссе B. */
  junctionView: 0 | 1;
  /** Дороги, маршрут игрока и всё, что модули о дороге спрашивают. js/roads/. */
  roads: RoadsApi;
  placeOnNetwork: (
    obj: THREE.Object3D,
    road: Road,
    s: number,
    lat?: number,
    heightOffset?: number,
    extraYaw?: number,
    extraPitch?: number,
    extraRoll?: number,
  ) => void;
  onRoadHandoff: (event: HandoffEvent) => void;
  onBiomeEntered: (biome: number) => void;
  medianBlocksBike: (s: number, lat: number, halfPlayer: number) => { lat: number; clear: number } | null;
  roadEdgeMin: number;
  roadEdgeMax: number;
  roadY: (s: number) => number;

  biomeState: BiomeState | null;
  biomeDominant: number;
  currentBiome: number;
  visitCounts: number[];
  biomeTransition: BiomeTransition | null;
  BIOMES: readonly BiomeDef[];
  laneAssistTarget: number | null;
  persistBiome: () => void;
  biomeRouteText: () => string;
  showBiomeBanner: (biomeIndex: number) => void;

  selectedBikeId: string;
  selectedBike: () => BikeStats;
  bikeCatalog: BikeStats[];
  tuningCatalog: TuningUpgrade[];
  getBikeEffectiveStats: (bikeId?: string) => EffectiveStats;
  getUpgradePrice: (bike: BikeStats | null | undefined, upgrade: TuningUpgrade) => number;
  getBikeTuningRecord: (bikeId: string) => TuningRecord;
  customColors: Record<string, number>;
  /** Кастомизация по каждому купленному мотоциклу. */
  bikeCustomization: Record<string, BikeCustomization>;
  /** Купленные наклейки (достижения/пропуск дают свои бесплатно). */
  ownedStickers?: string[];
  getBikeCustomization: (bikeId?: string) => BikeCustomization;
  setBikeCustomization: (bikeId: string, patch: Partial<BikeCustomization>) => BikeCustomization;
  saveBikeCustomization: () => void;
  isStickerEditing?: (bikeId?: string) => boolean;
  getStickerPlacements?: (bikeId?: string) => StickerPlacement[];
  getSelectedStickerUid?: () => string | null;
  addBikeSticker?: (stickerId: string) => { ok: boolean; placement?: StickerPlacement; reason?: string };
  moveBikeSticker?: (uid: string, x: number, y: number, z: number, nx: number, ny: number, nz: number) => boolean;
  removeBikeSticker?: (uid: string) => boolean;
  leaveBikeCustomization?: () => void;
  getTireGripMult: (bikeId?: string) => number;
  getTireType: (bikeId?: string) => string;
  updateBikeStickerVisibility: (visible: boolean) => void;
  /** Сезонный пропуск активен: палитра и цветной дым доступны всем. */
  seasonPassActive: boolean;
  /** Наклейки, полученные как награды пропуска: остаются навсегда. */
  seasonPassUnlockedCosmetics?: string[];
  getSeasonPass?: () => SeasonPassSnapshot;
  claimSeasonReward?: (levelOrKey: number | string) => boolean;
  getFreeTuningTokens?: () => number;
  consumeFreeTuningToken?: () => boolean;
  getTowTokens?: () => number;
  consumeTowToken?: () => boolean;
  leaveSeasonPass?: () => void;
  headlightGlowScale?: number;
  headlightBeam?: { intensityMult?: number; distanceMult?: number; color?: number };
  headlightVersion?: number;
  playerExhaustSmoke?: {
    active: boolean;
    interval: number;
    size: number;
    colorHex: number;
    timer: number;
  };
  playerTireMat?: THREE.MeshStandardMaterial;
  playerTreadMat?: THREE.MeshStandardMaterial;
  bikeChassisGroup: THREE.Group;
  bikeStickerGroup?: THREE.Group;
  shopPreviewStickerGroup?: THREE.Group | null;
  shopPreviewActive?: boolean;
  shopPreviewId?: string | null;
  renderMainMenu: () => void;
  bankPoints: number;
  ownedBikes: string[];
  saveGarage: () => void;
  cameraMode: 'cockpit' | 'third';
  started: boolean;
  /** Зерно текущего заезда (js/engine/random.ts): `?seed=…` повторяет заезд. */
  runSeed?: number;
  ended: boolean;
  /** Ножная коробка: передача и обороты общие для тахометра и двигателя. */
  gearbox: GearboxState;
  /** Пружинно-демпферная подвеска байка. */
  suspension?: SuspensionState;
  /** Физический контакт с миром (биом, уклон, обочина, ветер, влажность). */
  worldContact?: WorldContact;
  /** Сила воздушного мешка (слипстрима), 0…1. */
  draft?: number;
  draftTarget?: number;
  isBraking?: boolean;
  frontSteerGroup?: THREE.Group;
  /** Фаза походки и число касаний дороги для пешего варианта. */
  walkerStep: WalkerStepState;
  bikeThirdPersonRider?: THREE.Group;
  bikeThirdPersonRig?: RiderRigApi;
  applyBikeVariant?: (bike?: BikeStats) => void;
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
  /** Физический угол заклада мотоцикла в поворот (рад, >0 — вправо). */
  leanAngle?: number;
  /** Боковое ускорение (центробежное + перестроение), м/с². */
  latAccel?: number;
  /** Доля срыва шин за предел сцепления, 0…1. */
  tireSlip?: number;
  /** Угол срыва заднего колеса (рад, >0 — хвост вправо). */
  rearSlipAngle?: number;
  /** Таймер активного подскальзывания, с. */
  slideTimer?: number;
  swayEnergy?: number;
  /** Загрузка круга сцепления (demand / mu). */
  tractionRatio?: number;
  accelPitchOffset: number;
  highBeamTimer: number;
  highBeamCooldown: number;
  keys: { left: boolean; right: boolean; gas: boolean; brake: boolean };
  /** Режим управления: кнопки, джойстик или наклон устройства. */
  controlMode: 'buttons' | 'stick' | 'tilt';
  soundMuted: boolean;
  setSoundMuted: (muted: boolean) => void;
  /** Звуковая система: шины, заменяемые MP3 и настройки громкости. */
  audio: AudioManagerApi;
  todIsNight: boolean;
  /** −1…1, горизонталь джойстика. */
  stickSteer: number;
  /** Палец на стике. Пока его нет, рулят клавиши. */
  stickHeld: boolean;
  stickGas: boolean;
  stickBrake: boolean;
  releaseStick: () => void;
  tiltAvailable: boolean;
  tiltSensitivity: number;
  tiltInvert: boolean;
  tiltCalibration: { beta: number; gamma: number; calibratedAt: number; axis: 'beta' | 'gamma' | ''; angle: number };
  tiltRaw: { beta: number; gamma: number; alpha: number };
  tiltSmoothed: number;
  /** Текущая ориентация экрана (0/90/180/270) и выбранная по ней ось наклона. */
  tiltOrientationAngle: number;
  tiltAxis: 'beta' | 'gamma';
  tiltGotEvent: boolean;
  tiltEventCount: number;
  tiltLastEventAt: number;
  tiltActive: boolean;
  tiltStartedAt: number;
  /** Идёт ли свайп-руление на #view (перебивает наклон). */
  swipeActive: boolean;
  stopTilt: () => void;
  startTiltSession: () => void;
  setControlMode: (mode: 'buttons' | 'stick' | 'tilt') => Promise<{ ok: boolean; message?: string }>;
  probeTiltSensors: (timeout?: number) => Promise<boolean>;
  calibrateTilt: () => boolean;
  setTiltSensitivity: (value: number) => void;
  setTiltInvert: (value: boolean) => void;
  updateTilt: (now: number) => void;
  syncControlUi: () => void;
  jumpState: JumpState;
  trafficPool: TrafficCar[];
  accidentCooldown: number;
  handleAccident: (car: TrafficCar | null) => void;
  resetTrafficVehicle: (car: TrafficCar, newS: number, forcedLane?: number | null) => void;
  /** Скорая после «Больницы»: старт, кадр и сброс на выходе/аварии. js/ambulance/. */
  repairEvent: RepairEvent;
  repairPool: RepairSlot[];
  repairProgress: number;
  repairNextS: number;
  spawnRepair: (options?: RepairSpawnOptions) => boolean;
  updateRepair: (dt: number, now: number) => void;
  resetRepair: () => void;
  weather: WeatherState;
  updateWeather: (dt: number) => void;
  resetWeather: () => void;
  setRainSound: (level: number) => void;
  playThunder: () => void;
  visual: VisualSettings;
  renderFrame: (dt: number) => void;
  saveVisualSettings: () => void;
  applyPostFxSize: () => void;
  inTunnel: boolean;
  smoothstep: (edge0: number, edge1: number, x: number) => number;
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

  /** Реклама из папки AdManager/ и будущих внешних провайдеров. */
  AdManager: AdManagerApi;
  updateAdManager: (dt: number) => void;

  /** Сезонный пропуск (js/seasonPass.ts + js/engine/economy/seasonPass.ts). */
  seasonPassActive: boolean;
  seasonPassUnlockedCosmetics: string[];
  getSeasonPass: () => import('./engine/economy/seasonPass.js').SeasonPassSnapshot;
  claimSeasonReward: (levelOrKey: number | string) => boolean;
  getFreeTuningTokens: () => number;
  consumeFreeTuningToken: () => boolean;
  getTowTokens: () => number;
  consumeTowToken: () => boolean;

  /** Экономика и жизненный цикл заезда (js/economy/, js/ui/run.js). */
  fuelM: number;
  limpMode: boolean;
  bankedOrderRun: number;
  LIMP_MAX_SPEED: number;
  paused: boolean;
  uiModal: boolean;
  modalKind: string | null;
  currentScreen: string;
  startGame: () => void;
  crashGame: (reason?: string) => void;
  togglePause: () => void;
  resumeGame: () => void;
  closeOverlayToGame: () => void;
  prepareRunEconomy: () => void;
  tickEconomy: (dt: number, traveled: number) => void;
  tickOrder: (dt: number) => void;
  updateEcoHud: (now: number) => void;
  updateExitWorld: (dt: number) => void;
  updateDeliveryMarker: () => void;
  showEcoToast: (text: string, bad?: boolean, sub?: string) => void;

  /** Рендер и графика (js/render/, js/graphics.js). */
  frameProfile: import('./render/frame.js').FrameProfile;
  environmentStats: import('./render/environment.js').EnvironmentStats;
  tierClone: (key: string, patch?: (m: THREE.Material) => void) => THREE.Material;
  applyGraphics: () => void;
  warmAll: () => void;
  warmShaders: () => void;
  paintEnvironment: (top?: THREE.Color, mid?: THREE.Color, bot?: THREE.Color) => void;
  applyMaterialTier: (tier: 'pbr' | 'lite') => void;
  setEnvironmentMode: (mode: string) => void;
  updateGovernor: (dt: number) => void;
  loadLevel: number;
  drawDistanceMeters: number;
  lodDistance: number;
  decorDensityFactor: number;
  fogEnabled: boolean;
  fogRangeScale: number;
  activeLampBudget: number;
  saveBodycam: () => void;
  setBodycamValue: (key: string, value: unknown) => void;
  chooseGraphics: (key: string, raw?: unknown) => void;
  setGraphicsValue: (key: string, value: unknown) => void;
  setGraphicsLoad: (level: number) => void;
  graphicsLabel: string;

  /** Экраны и предпросмотр (js/ui/, js/shopPreview.ts). */
  renderPauseMenu: () => void;
  renderSettings: (tab?: SettingsTab, from?: SettingsOrigin) => void;
  leaveSettings: () => void;
  renderCameraSettings: (returnFn?: () => void) => void;
  leaveCameraSettings: () => void;
  renderCameraPreview: (now: number) => void;
  openShopPreview: (bikeId: string) => void;
  closeShopPreview: () => void;
  renderShopPreview: (now: number) => void;

  /** Экипировка, пробег, статистика, достижения (js/outfit.ts, js/mileage.ts, js/playerStats.js). */
  outfit: import('./outfit.js').OutfitColors;
  outfitParts: {
    helmetMat?: THREE.MeshStandardMaterial;
    visorMat?: THREE.MeshStandardMaterial;
    jacketMat?: THREE.MeshStandardMaterial;
    stripeMat?: THREE.MeshStandardMaterial;
    pantsMat?: THREE.MeshStandardMaterial;
    bootsMat?: THREE.MeshStandardMaterial;
    gloveMat?: THREE.MeshStandardMaterial;
    soleMat?: THREE.MeshStandardMaterial;
    skinMat?: THREE.MeshStandardMaterial;
  };
  getBikeMileage: (bikeId?: string) => number;
  creditRunMileage: () => void;
  resetRunMileage: () => void;
  savePlayerStats: (force?: boolean) => void;
  tickPlayerStats: (dt: number) => void;
  resetRunPlayerStats: () => void;
  onAchievementUnlock: (item: { id?: string; title?: string; icon?: string; level?: number; unlocked?: boolean; type?: string }) => void;

  // ---- Поля G, найденные по присваиваниям (scripts: сгенерировано, уточнять по мере работы) ----
  /** Не найдено присваивание: кладётся в G иначе. */
  GameState?: AnyFn;
  /** js/sky.js */
  MAX_ACTIVE_LAMPS: number;
  /** js/roadside/index.js */
  NUM_ROADSIDE_SLOTS: number;
  /** js/roadside/index.js */
  SLOT_STEP: number;
  /** js/bike.js */
  accentMat: THREE.MeshStandardMaterial;
  /** js/bike.js */
  applyVisualTuningToModel: AnyFn;
  /** js/economy/index.ts */
  applyWearToStats: AnyFn;
  /** js/models/cockpit.js */
  avengerCockpitGroup: THREE.Group;
  /** js/models/cockpit.js */
  avengerCockpitTankGroup: THREE.Group;
  /** js/models/cockpit.js */
  bikeCockpitDashScreen: THREE.Mesh;
  /** js/models/cockpit.js */
  bikeCockpitGroup: THREE.Group;
  /** js/models/cockpit.js */
  bikeCockpitHandlebarGroup: THREE.Group;
  /** js/models/cockpit.js */
  bikeCockpitTankGroup: THREE.Group;
  /** js/bike.js */
  bikeParts: AnyValue;
  /** js/bike.js */
  bikeRoot: THREE.Group;
  /** js/bike.js: []; */
  bikeSpotLights: THREE.SpotLight[];
  /** js/models/motorcycle/index.js */
  bikeThirdPersonBody: THREE.Group;
  /** js/models/motorcycle/index.ts */
  bikeThirdPersonVariants: Record<BikeVariant, THREE.Group>;
  /** js/models/motorcycle/index.ts */
  bikeVariantGroups: { boxer: THREE.Group; avenger: THREE.Group };
  /** js/models/motorcycle/index.ts */
  bikeVersionGroups: Record<string, { chassis: THREE.Group; tp: THREE.Group; fender: THREE.Group; family: BikeVariant; style: string }>;
  /** js/models/motorcycle/index.ts */
  bikeWheelStyles: Record<string, { front: THREE.Group; rear: THREE.Group }>;
  /** js/graphics.js: sanitizeBodycam((() => { */
  bodycam: BodycamSettings;
  /** js/models/cockpit.js */
  boxerCockpitGroup: THREE.Group;
  /** js/models/cockpit.js */
  boxerCockpitTankGroup: THREE.Group;
  /** js/camera/index.ts: new THREE.Vector3(0, 1.2, -32); */
  camLookSmooth: THREE.Vector3;
  /** js/camera/index.ts: new THREE.Vector3(0, 3.1, 6.4); */
  camPosSmooth: THREE.Vector3;
  /** js/camera/settings.ts */
  camPreviewActive: boolean;
  /** js/effects.ts */
  clearFeed: () => void;
  /** js/clouds.ts */
  cloudMat: THREE.MeshLambertMaterial;
  /** js/clouds.ts: clouds.list; */
  clouds: CloudNode[];
  /** js/ui/settings/index.ts */
  controlModeNotice?: string;
  /** js/scene.js */
  createCanvasTexture: (
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    repeatX?: number,
    repeatY?: number,
    isSRGB?: boolean
  ) => THREE.CanvasTexture;
  /** js/playerStats.js */
  creditRunBiomeDistance: AnyFn;
  /** js/bike.js: dashCanvas.getContext('2d'); */
  dashCtx: CanvasRenderingContext2D;
  /** js/bike.js */
  dashTex: THREE.CanvasTexture;
  /** js/economy/index.ts */
  debugCreateOrder: AnyFn;
  /** js/economy/index.ts */
  debugOpenStop: AnyFn;
  /** js/economy/index.ts */
  debugPlaceAtExit: AnyFn;
  /** Не найдено присваивание: кладётся в G иначе. */
  debugRestoreStats?: AnyFn;
  /** Не найдено присваивание: кладётся в G иначе. */
  debugRoadRight?: AnyValue;
  /** js/economy/index.ts */
  debugStampExitTrack: AnyFn;
  /** js/models/cockpit.js */
  dominarCockpitGroup: THREE.Group;
  /** js/models/cockpit.js */
  dominarCockpitTankGroup: THREE.Group;
  /** js/loop/index.ts: G.driftSmoke || []; */
  driftSmoke: DriftSmokeParticle[];
  /** js/effects.ts */
  endSlowMo: () => void;
  /** js/economy/index.ts */
  exitPool: AnyValue;
  /** js/loop/index.ts */
  fastForward: typeof import('./loop/index.js').fastForward;
  /** js/models/motorcycle/index.js */
  frontWheelGroup: THREE.Group;
  /** js/loop/index.ts */
  gameClock: typeof import('./loop/index.js').gameClock;
  /** js/scene.js */
  getPlateMat: AnyFn;
  /** js/playerStats.js */
  getPlayerStats: AnyFn;
  /** js/scene.js: createCanvasTexture(128, 128, (ctx, w, h) => { */
  glowTex: THREE.CanvasTexture;
  /** js/graphics.ts: вычисленный effectiveGraphics(graphics, loadLevel). */
  draw: GraphicsSettings;
  /** js/graphics.ts */
  graphics: GraphicsSettings;
  /** js/catalog.ts */
  hasUpgradeInstalled: (bikeId: string, upgId: string) => boolean;
  /** js/catalog.ts */
  hasUpgradeOwned: (bikeId: string, upgId: string) => boolean;
  /** js/sky.js */
  hemiLight: THREE.HemisphereLight;
  /** js/effects.ts: []; */
  jumpParticles: JumpParticle[];
  /** js/roadside/models.js */
  lampHeadMat: THREE.MeshStandardMaterial;
  /** js/sky.js: []; */
  lampLights: THREE.PointLight[];
  /** js/ui/index.js: performance.now(); */
  lastTime: number;
  /** js/structures.js: []; */
  megaStructures: THREE.Object3D[];
  /** js/decor/scenery.js: MAT.mkadGlass; */
  mkadGlassMat: AnyValue;
  /** js/decor/scenery.js: MAT.mkadLight; */
  mkadLightMat: AnyValue;
  /** js/sky.js */
  moonBody: THREE.Group;
  /** js/lighting.ts */
  nightGlow: number;
  /** js/postfx/index.ts */
  onLoadLevel: (level: number) => void;
  /** js/pedestrians.js: []; */
  pedestrians: AnyValue;
  /** js/effects.ts */
  playExitChime: (isFood: boolean) => void;
  /** js/effects.ts */
  playJumpSound: (type?: 'launch' | 'overfly', combo?: number) => void;
  /** js/postfx/index.ts: { */
  postFx: AnyValue;
  /** js/models/cockpit.js */
  pulsarCockpitGroup: THREE.Group;
  /** js/catalog.ts */
  purchaseUpgrade: (bike: BikeStats, upg: TuningUpgrade) => { ok: true; owned?: boolean; free?: boolean } | { ok: false; missing: number };
  /** js/effects.ts */
  pushEvent: (ev: FeedEvent) => void;
  /** js/effects.ts */
  pushFeed: (text: string | number, tone?: string, level?: number) => void;
  /** js/decor/embankment.ts */
  quayLampMat: THREE.MeshLambertMaterial;
  /** js/models/cockpit.js */
  quteCockpitGroup: THREE.Group;
  /** js/models/qute.js */
  quteExteriorGroup: THREE.Group;
  /** js/models/qute.js: []; */
  quteFrontPivots: THREE.Object3D[];
  /** js/models/cockpit.js: {}; */
  /** js/models/cockpit.js */
  quteSteeringWheelPivot: THREE.Group;
  /** js/models/qute.js: []; */
  quteWheels: THREE.Object3D[];
  /** js/models/cockpit.js */
  quteYuraInteriorNeon: THREE.Group;
  /** js/weather.js */
  rainMat: THREE.MeshBasicMaterial;
  /** js/weather.js */
  rainMesh: THREE.InstancedMesh;
  /** js/structures.js: []; */
  rampsPool: RampItem[];
  /** js/models/motorcycle/index.js */
  rearWheelGroup: THREE.Group;
  /** js/structures.ts */
  recycleRamps: () => void;
  /** js/decor/cableBridge.js */
  resetCableBridge: AnyFn;
  /** js/loop/index.ts */
  resetDriftSmoke: () => void;
  /** js/structures.ts */
  resetMegaStructures: () => void;
  /** js/structures.ts */
  resetRamps: () => void;
  /** js/roadside/index.js */
  /** js/effects.ts */
  resetSlowMo: () => void;
  /** js/effects.ts */
  resetSlowMoJump: () => void;
  /** js/roadReflection.ts */
  resizeRoadReflection: () => void;
  /** js/models/cockpit.js */
  riderPivot: THREE.Group;
  /** js/roadSurface/chunks.ts: { drawn, group, stats, lampsNear, sitesNear }; */
  roadChunks: RoadChunksApi;
  /** js/roadSurface/index.ts: [G.M.road, rampMat]; */
  roadWetMats: THREE.MeshStandardMaterial[];
  /** js/roadside/index.js: []; */
  roadsideSlots: RoadsideSlot[];
  /** js/models/cockpit.js */
  roundDashBezelGroup: THREE.Group;
  /** js/ui/run.js */
  runIntro: number;
  /** js/graphics.js: draw.shadows; */
  shadowQuality?: GraphicsSettings['shadows'];
  /** js/sky.js */
  skyDome: THREE.Mesh;
  /** js/sky.js */
  skyDomeMat: THREE.ShaderMaterial;
  /** js/effects.js */
  slowMoFactor: number;
  /** js/effects.ts */
  spawnOverflyParticles: (worldPos: THREE.Vector3) => void;
  /** js/clouds.ts */
  stormCloudGroup: THREE.Group;
  /** js/clouds.ts */
  stormCloudMat: THREE.MeshLambertMaterial;
  /** js/clouds.ts: storm.list; */
  stormClouds: CloudNode[];
  /** js/loop/index.ts: G.stunt || blankStuntState(); */
  stunt: StuntState;
  /** js/sky.js */
  sunBody: THREE.Group;
  /** js/sky.js */
  sunLight: THREE.DirectionalLight;
  /** js/clouds.ts */
  syncCloudInstances: () => void;
  /** js/camera/index.ts: follow.syncVehicleAndCameraVisibility; */
  syncVehicleAndCameraVisibility: (forceMenuThirdPerson?: boolean) => void;
  /** js/bike.js */
  tailLightBrakeMat: THREE.MeshStandardMaterial;
  /** js/bike.js */
  tankMat: THREE.MeshStandardMaterial;
  /** js/effects.ts */
  tickFeed: (dt: number) => void;
  /** js/effects.ts */
  tickJumpParticles: (dt: number) => void;
  /** js/controls/tilt.ts */
  tiltCalibrationActive: boolean;
  /** js/controls/tilt.ts */
  tiltCalibrationAutoStop?: boolean;
  /** js/controls/tilt.ts: []; */
  tiltCalibrationSamples: { beta: number; gamma: number }[];
  /** js/controls/tilt.ts */
  tiltHandler: ((e: DeviceOrientationEvent) => void) | null;
  /** js/atmosphere.ts */
  todCycleTime: number;
  /** Отладка: зафиксировать время суток (0…1). */
  todHold?: number | null;
  /** js/camera/index.ts: follow.toggleCameraMode; */
  toggleCameraMode: () => void;
  /** js/catalog.ts */
  toggleUpgrade: (bike: BikeStats, upg: TuningUpgrade) => { ok: boolean; installed: boolean };
  /** js/playerStats.js */
  trackBikeBought: AnyFn;
  /** js/playerStats.js */
  trackBiomeVisitByIndex: AnyFn;
  /** js/playerStats.js */
  trackFlightDistance: AnyFn;
  /** js/playerStats.js */
  trackFuelTowCall: AnyFn;
  /** js/playerStats.js */
  trackFuelTowRefusal: AnyFn;
  /** js/playerStats.js */
  trackMaxCombo: AnyFn;
  /** js/playerStats.js */
  trackMaxSpeed: AnyFn;
  /** js/playerStats.js */
  trackStoRepair: AnyFn;
  /** js/playerStats.js */
  trackStoppieDistance: AnyFn;
  /** js/playerStats.js */
  trackSuccessfulDelivery: AnyFn;
  /** js/playerStats.js */
  trackWheelieDistance: AnyFn;
  /** js/models/vehicles/kit.js */
  trafficAmberMat: AnyValue;
  /** js/models/vehicles/kit.js */
  trafficBrakeMat: AnyValue;
  /** js/models/vehicles/kit.js */
  trafficDrlMat: AnyValue;
  /** js/traffic/exhaust.ts: { points, particles, pixelScaleUniform } */
  trafficExhaust: TrafficExhaustSystem;
  /** js/models/vehicles/kit.js */
  trafficGlowMat?: AnyValue;
  /** js/models/vehicles/kit.js */
  trafficHeadMat: AnyValue;
  /** js/models/vehicles/kit.js */
  trafficReverseMat: AnyValue;
  /** js/models/vehicles/kit.js */
  trafficTailMat: AnyValue;
  /** js/highbeam.ts */
  triggerHighBeam: () => void;
  /** js/effects.ts */
  triggerSlowMo: () => void;
  /** js/atmosphere.ts */
  tunnelBiomeWeight?: number;
  /** js/atmosphere.ts */
  updateAtmosphereAndTimeOfDay: (dt: number, playerS: number) => void;
  /** js/decor/cableBridge.js */
  updateCableBridge: AnyFn;
  /** js/camera/index.ts: createDashboard(); */
  updateCockpitDashboard: UpdateCockpitDashboardFn;
  /** js/decor/embankment.ts */
  updateEmbankment: (dt?: number) => void;
  /** js/camera/index.ts: follow.updateFollowCamera; */
  updateFollowCamera: (dt: number, profile: Readonly<VehicleHandlingProfile>) => void;
  /** js/lighting.ts */
  updateFrameLighting: () => void;
  /** js/decor/live.js */
  updateLiveDecor: AnyFn;
  /** js/structures.ts */
  updateMegaStructures: (dt: number) => void;
  /** js/pedestrians.js */
  updatePedestrians: AnyFn;
  /** js/roadReflection.ts */
  updateRoadReflection: (dt: number) => void;
  /** js/roadSurface/index.ts */
  updateRoadSurface: (playerS: number) => void;
  /** js/roadside/index.js */
  updateRoadside: () => void;
  /** js/effects.ts */
  updateSlowMo: (realDt: number) => number;
  /** js/traffic/index.ts */
  updateTraffic: typeof import('./traffic/index.js').updateTraffic;
  /** js/traffic/exhaust.ts */
  updateTrafficExhaust: typeof import('./traffic/exhaust.js').updateTrafficExhaust;
  /** Отладка: зафиксировать погоду (выставляют проверки и консоль). */
  weatherHold?: 'clear' | 'cloud' | 'rain' | null;
  /** js/decor/scenery.js */
  windmillHubTemplate: AnyFn;
  /** js/roadside/models.js */
  windowLitMat: THREE.MeshStandardMaterial;
  /** js/models/qute.js: []; */
  yuraFlames: THREE.Object3D[];
  /** js/models/qute.js */
  yuraTuningGroup: THREE.Group;
  /** js/bike.js */
  yuraUnderGlowLight: THREE.PointLight;
}

/** Трамплин на дороге (js/structures.js). */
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
  interface WaTabGroupElement extends HTMLElement {
    active?: string;
  }

  interface Window {
    __BAJAJ_AD_MANIFEST__?: {
      billboards?: unknown;
      overheads?: unknown;
    } | null;
  }
}
