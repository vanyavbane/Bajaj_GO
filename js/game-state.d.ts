import type * as THREE from 'three';
import type { GraphicsSettings } from './engine/graphics/quality.js';
import type { VehicleHandlingProfile } from './engine/ride/chassis.ts';
import type { GearboxState } from './engine/ride/gearbox.ts';
import type { StuntState } from './engine/ride/stunts.ts';
import type { SuspensionState } from './engine/ride/suspension.ts';
import type { LaneDirection } from './engine/road/lanes.js';
import type { Ride, RoadNetwork } from './engine/road/network.js';
import type { BiomeMix, Road, RoadLane, Section } from './engine/road/road.js';
import type { RouteView } from './engine/road/route.js';
import type { Trip } from './engine/road/trip.js';
import type { DriverState } from './engine/traffic/driver.js';
import type { OncomingState } from './engine/traffic/oncoming.js';
import type { TrafficModel } from './engine/world/biomes.js';
import type { Key } from './i18n/types.js';

export interface ColorSwatch {
  name: Key;
  hex: number;
}

export type VehicleKind = 'bike' | 'qute' | 'yura';

/** Внешняя модель мотоцикла: обычный Pulsar, простой Boxer или чоппер Avenger. */
export type BikeVariant = 'pulsar' | 'boxer' | 'avenger';

/** Стиль приборной панели: цифровая штатная или аналоговая круглая. */
export type HudStyle = 'digital' | 'round';

export interface BikeStats {
  id: string;
  /** Имя модели — марка, не переводится. На экран — bikeName(). */
  name: string;
  nameKey?: Key;
  vType: VehicleKind;
  typeLabel: Key;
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

export interface TuningUpgrade {
  id: string;
  name: Key;
  desc: Key;
  icon: string;
  /** Цена одной покупки (в магазине), ₽. */
  purchasePrice: number;
  /** Сколько покупок нужно накопить для одной установки. */
  neededCount: number;
  speedBonus: number;
  accelMult: number;
  brakeMult: number;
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
  /** Накопленные покупки по каждому апгрейду (для следующей установки). */
  purchased: Record<string, number>;
  /** Сколько раз апгрейд установлен (на мотоцикле). */
  installed: Record<string, number>;
}

export interface JumpState {
  airborne: boolean;
  height: number;
  vy: number;
  pitch: number;
  /** Вращение сальто, рад/с, и начал ли его игрок в этом прыжке. */
  spin: number;
  flipping: boolean;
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
    /** Номера, видны только вблизи. */
    plates: THREE.Object3D[];
    halfWidth: number;
    halfLength: number;
    roofHeight: number;
    wheelRadius: number;
    /** Локальные точки выхлопа для дыма. */
    exhaust: THREE.Vector3[];
    /** Локальные координаты посадки водителя относительно модели. */
    driverSeat: THREE.Vector3;
    /** Водительская дверь; у мотоцикла и автобуса её нет. */
    door: import('./models/vehicles/kit.js').DriverDoor | null;
    /** Визуальный обвес «ебнутого» водителя: мигающий маячок/маркер над крышей. */
    crazyVisual?: import('./models/vehicles/kit.js').CrazyVisual;
    /** Детали трафик-мотоцикла: отдельный райдер для ragdoll и меши покраски. */
    riderGroup?: THREE.Group;
    riderSeatPos?: THREE.Vector3;
    riderSeatQuat?: THREE.Quaternion;
    /** Пивоты суставов райдера самоката для регдолл-анимации конечностей. */
    riderNodes?: import('./models/scooter/scooterRider.js').RiderNodes;
    painted?: THREE.Mesh[];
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
  /** Угол полосы к дороге под машиной, рад: полоса торможения отходит от шоссе под углом. */
  laneYaw: number;
  flashReactTimer: number;
  steerAngle: number;
  nearMissAwarded: boolean;
  jumpedInCurrentJump: boolean;
  /** Прыжок на трамплине (упрощённая вертикальная динамика трафика). */
  rampAir: boolean;
  rampVy: number;
  rampHeight: number;
  rampPitch: number;
  /** Реакция на игрока, поехавшего по встречке: моргание, манёвр, кувырок. */
  oncoming: OncomingState;
  /** Базовое состояние водителя: наличие, локальный якорь и вероятностные события. */
  driver: DriverState;
  /** Удар брошенным предметом: водитель тормозит и виляет. */
  startle: import('./engine/traffic/startle.js').StartleState;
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
  /** Состояние падения трафик-мотоцикла (ragdoll байка и райдера). */
  motoCrash?: import('./traffic/motoCrash.js').MotoCrashState | null;
  /** Плавный угол крена трафик-мотоцикла в поворотах и при перестроениях, рад. */
  motoLean?: number;
  /** Сколько ещё секунд трафик-мотоцикл держит полосу после перестроения. */
  motoLaneHold: number;
  /** Сценарий самоката: назначается один раз при спавне (basic/aggressive/fast). */
  scooterKind?: import('./engine/traffic/scooter.js').ScooterKind;
  /** Кулдаун до следующего резкого перестроения агрессивного самоката, с. */
  scooterCutCooldown?: number;
  /** Состояние падения самоката (ragdoll самоката и райдера); null пока аварии нет. */
  scooterCrash?: import('./traffic/scooterRagdoll.js').ScooterCrashState | null;
  /** Неадекватный водитель: агрессивные шашки, подрезания, визуальная маркировка. */
  crazy: boolean;
  /** Индивидуальная фаза строба и нервного виляния неадеквата, рад. */
  crazyPhase: number;
  /** Кулдаун до следующего подрезания игрока неадекватом, с. */
  crazyCutCooldown: number;
}

/** Активный участок дорожных работ. */
/** Параметры ремонта для отладки: точная точка, полоса и длина зоны. */
interface DecorSiteBase {
  /** Номер места по сетке 20 м, по кругу из 24: от него картинка портала. */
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
  /** Сколько кусков и декора ещё ждут сборки. */
  queue: { readonly pending: number };
  lampsNear: (
    x: number,
    z: number,
    r: number
  ) => Array<{
    x: number;
    y: number;
    z: number;
    d: number;
    groundX: number;
    groundY: number;
    groundZ: number;
  }>;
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
    /** Разрушен до пересадки на новую точку. */
    broken: boolean;
    siteKey?: string;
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

export interface BiomeTransition {
  active: boolean;
  from: number;
  to: number;
  t: number;
}

/** Точка на дороге сети: дорога, s на ней, смещение от её оси. */
export interface RoadAnchor {
  roadId: string;
  s: number;
  lat: number;
}

/** Общее состояние игры, к которому обращаются несколько модулей. */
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
  bankPoints: number;
  cameraMode: 'cockpit' | 'third';
  started: boolean;
  ended: boolean;
  /** Ножная коробка: передача и обороты общие для тахометра и двигателя. */
  gearbox: GearboxState;
  /** Пружинно-демпферная подвеска байка. */
  suspension?: SuspensionState;
  speed: number;
  distance: number;
  score: number;
  playerS: number;
  laneOffset: number;
  lateralVelocity: number;
  steerVisual: number;
  slipDriftVel: number;
  accelPitchOffset: number;
  keys: { left: boolean; right: boolean; gas: boolean; brake: boolean };
  /** Режим управления: кнопки, джойстик или наклон устройства. */
  controlMode: 'buttons' | 'stick' | 'tilt';
  /** Звуковая система: шины, заменяемые MP3 и настройки громкости. */
  jumpState: JumpState;
  trafficPool: TrafficCar[];
  accidentCooldown: number;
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
  paused: boolean;
  uiModal: boolean;
  currentScreen: ScreenId;

  /** Объекты сцены, трассы и времени суток, общие для нескольких систем. */
  bikeRoot: THREE.Group;
  graphics: GraphicsSettings;
  roadChunks: RoadChunksApi;
  stunt: StuntState;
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
  roof: (s: number) => number;
  shellAt: (road: Road, s: number) => number;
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
  /** Сумма сдвигов отсчёта lat на переходах байка между дорогами. */
  readonly latShift: number;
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

/* ------------------------------------------------------------------ */
/* Ежедневные задания (js/dailyQuests.ts)                              */
/* ------------------------------------------------------------------ */

/** Категория ежедневного задания: раз в день выбирается по одному из каждой. */
export type DailyQuestCategory = 'road' | 'garage' | 'surprise';

/** Описание квеста из пула: id, категория, текст и цель. */
export interface DailyQuestDef {
  id: string;
  category: DailyQuestCategory;
  /** Ключи i18n названия и описания (js/i18n/ru.ts + переводы во всех локалях). */
  title: string;
  desc: string;
  /** Награда в рублях: 40..90, сумма трёх за день ≤ 250. */
  reward: number;
  /** Цель прогресса: км, Count, процент или «однократно» (trip). */
  target: number;
  unit: 'km' | 'count' | 'pct' | 'trip';
}

/** Квест за сегодня: описание, текущий прогресс, закрыт ли и забрана ли награда. */
export interface DailyQuestStateEntry {
  def: DailyQuestDef;
  progress: number;
  completed: boolean;
  claimed: boolean;
}

/** Снимок ежедневных заданий: getDailyQuestsState(). */
export interface DailyQuestsState {
  /** Локальная дата YYYY-MM-DD. */
  date: string;
  /** Три квеста дня: по одному из каждой категории. */
  quests: DailyQuestStateEntry[];
  /** Серия дней (закрытие ≥2 из 3 квестов). */
  streak: number;
  /** Дней с ≥2 закрытыми квестами за текущую неделю (до 5 из 7 — недельный сундук). */
  weekDays: string[];
  /** Недельный сундук доступен (5 дней и больше). */
  weeklyChestAvailable: boolean;
  /** Лестница ежедневного бонуса за вход: 10→15→20→25→30→35→50 ₽. */
  loginBonusToday: number;
  /** Бонус за вход уже забран сегодня. */
  loginBonusClaimed: boolean;
  /** Максимальная скорость за день, км/ч. */
  maxSpeedToday: number;
  /** Дистанция за день, метры. */
  distanceToday: number;
}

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
  | 'garage'
  | 'customize'
  | 'outfit'
  | 'achievements'
  | 'quests'
  | 'seasonPass'
  | 'credits'
  | 'changelog'
  | 'newYear'
  | 'replay';
