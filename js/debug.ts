import { setVolume, soundSettings, soundSnapshot, stopRunSound } from './audio/index.js';
import { ensureContext } from './audio/core.js';
import { playSfx } from './audio/sfx.js';
import { ambulanceSnapshot, resetAmbulance, startAmbulance } from './ambulance/index.js';
import { devToolsEnabled } from './dev-flag.js';
import { closeOverlayToGame } from './economy/overlay.js';
import { placeAtStop, syncStopTrack } from './economy/stops/index.js';
import { BIOMES } from './engine/world/biomes.js';
import { crash } from './crash/state.js';
import { runCounters } from './runStats.js';
import { G } from './state.js';
import { getSeasonPass } from './seasonPass.js';
import { environmentStats } from './render/environment.js';
import { fastForward, gameClock } from './loop/index.js';
import { pushEvent } from './effects/feed.js';
import { selectedBike } from './catalog.js';
import { weather } from './environment/weather.js';
import { startGame } from './ui/run.js';
import { renderMainMenu } from './ui/mainMenu.js';
import { onAchievementUnlock } from './ui/toast.js';
import { showEcoToast } from './economy/overlay.js';
import { handleAccident } from './ui/runEnd.js';
import { togglePause } from './economy/pause.js';
import { openStopMenu } from './economy/menus.js';
import { createOrder } from './economy/orders.js';
import { setControlMode, setTiltInvert, setTiltSensitivity } from './controls/mode.js';
import { syncControlUi } from './controls/ui.js';
import { resetTrafficVehicle } from './traffic/spawn.js';
import { chooseGraphics, setGraphicsLoad } from './graphics.js';
import { repairLeftM, spawnRepair } from './repair/index.js';
import { exitPool } from './economy/stops/index.js';
import { frameProfile, renderFrame } from './render/frame.js';
import { syncVehicleAndCameraVisibility, toggleCameraMode } from './camera/follow.js';
import { biomeDominant, biomeTransition } from './biomeState.js';
import { assist, tilt } from './controls/state.js';
import { world } from './roads/world.js';
import { repair } from './repair/state.js';
import { holdTimeOfDay } from './environment/atmosphere.js';
import { currentRunSeed } from './engine/random.js';
import { megaStructures, rampsPool } from './structures/index.js';
import { pedestrians } from './pedestrians.js';
import { roadsideSlots } from './roadside/slots.js';
import { wetAsphalt } from './roadSurface/materials.js';
import { skyDome } from './environment/sky.js';
import { bodycamSettings, loadLevel } from './render/graphicsState.js';
import { renderFocusSnapshot } from './render/focus.js';
import { getReplayDiagnostics } from './replay/playback.js';
import { visual } from './postfx/visual.js';
import { customization } from './customization/state.js';
import {
  claimDailyLoginBonus,
  claimDailyQuest,
  getDailyQuestsState,
  reportDailyQuestAction,
  resetDailyQuestRunMemory,
  updateDailyQuestProgress,
} from './dailyQuests.js';

type KeyName = 'left' | 'right' | 'gas' | 'brake';

interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

function round(value: unknown, digits = 2): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return n;
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

function vec(v: Vec3Like | null | undefined): { x: number; y: number; z: number } | null {
  if (!v) return null;
  return { x: round(v.x), y: round(v.y), z: round(v.z) };
}

/** window.__bajaj: снимок сцены и действия игры для проверок. Имена сверяет scripts/check-api.mjs. */
function debugApi() {
  const errors: string[] = [];
  const pushError = (text: unknown): void => {
    errors.push(String(text));
    if (errors.length > 20) errors.shift();
  };
  addEventListener('error', (e) => pushError(e.message));
  addEventListener('unhandledrejection', (e) => pushError(e.reason));
  const consoleError = console.error;
  console.error = (...args: unknown[]) => {
    pushError(args.map((item) => (item instanceof Error ? item.message : String(item))).join(' '));
    consoleError.apply(console, args);
  };

  let frames = 0;
  let fps = 0;
  let acc = 0;
  let last = performance.now();
  const countFrames = (now: number): void => {
    frames += 1;
    acc += now - last;
    last = now;
    if (acc >= 500) {
      fps = Math.round((frames * 1000) / acc);
      frames = 0;
      acc = 0;
    }
    requestAnimationFrame(countFrames);
  };
  requestAnimationFrame(countFrames);

  function tally(): { meshes: number; visible: number; lights: number } {
    let meshes = 0;
    let visible = 0;
    let lights = 0;
    G.scene.traverse((obj) => {
      if ('isLight' in obj && obj.isLight) lights += 1;
      if ('isMesh' in obj && obj.isMesh) {
        meshes += 1;
        if (obj.visible) visible += 1;
      }
    });
    return { meshes, visible, lights };
  }

  function repairSnapshot() {
    const { site } = repair;
    return {
      active: !!site,
      s: site?.s == null ? null : round(site.s, 1),
      roadId: site?.anchor.roadId ?? null,
      lat: site ? round(site.anchor.lat, 2) : null,
      length: site ? round(site.length, 1) : null,
      leftM: round(repairLeftM, 1),
      queue: G.trafficPool.filter((car) => car.repairQueued).length,
    };
  }

  function snapshot() {
    const info = G.renderer && G.renderer.info;
    const bike = selectedBike();
    return {
      fps,
      screen: G.currentScreen,
      started: !!G.started,
      paused: !!G.paused,
      ended: !!G.ended,
      speed: round(G.speed, 1),
      gear: G.gearbox ? G.gearbox.gear : 0,
      rpm: G.gearbox ? round(G.gearbox.rpmFrac, 3) : 0,
      playerS: round(G.playerS, 1),
      lane: round(G.laneOffset, 2),
      airborne: !!(G.jumpState && G.jumpState.airborne),
      bike: bike ? bike.id : null,
      cameraMode: G.cameraMode,
      camera: {
        position: vec(G.camera && G.camera.position),
        parent: G.camera && G.camera.parent ? (G.camera.parent === G.scene ? 'scene' : 'rider') : null,
      },
      bikePosition: vec(G.bikeRoot && G.bikeRoot.position),
      graphics: G.graphics || null,
      biome: {
        current: G.currentBiome,
        dominant: biomeDominant,
        transition: biomeTransition || null,
        visits: world.plan.visits.slice(),
      },
      road: roadState(),
      repair: repairSnapshot(),
      audio: soundSnapshot(),
      interchange: interchangeState(),
      render: info
        ? {
            calls: info.render.calls,
            triangles: info.render.triangles,
            geometries: info.memory.geometries,
            textures: info.memory.textures,
          }
        : null,
      scene: G.scene ? tally() : null,
      errors: errors.slice(),
    };
  }

  function setKeys(partial: Partial<Record<KeyName, boolean>>): void {
    for (const key of ['left', 'right', 'gas', 'brake'] as const) {
      if (Object.hasOwn(partial, key)) G.keys[key] = !!partial[key];
    }
  }

  /** Снимок текущего состояния. Сначала рисует кадр: после перемотки (fastForward) холст ещё старый. */
  function frame(): string {
    renderFrame(1 / 60);
    return G.renderer.domElement.toDataURL('image/jpeg', 0.6);
  }

  function placeAtExit(inside: 'before' | boolean, speed?: number) {
    setKeys({ gas: false, brake: false, left: false, right: false });
    const placed = placeAtStop(inside, closeOverlayToGame);
    if (speed != null && Number.isFinite(Number(speed))) G.speed = Number(speed);
    return placed;
  }

  /** Развязка впереди как данные: дороги — по id, а не живыми объектами (они ссылаются друг на друга через узлы). */
  function interchangeState() {
    const ix = G.roads.interchange();
    if (!ix) return null;
    const { host, ramp, zone, ...rest } = ix;
    return { ...rest, host: host.id, ramp: ramp ? ramp.id : null, zone: zone.describe() };
  }

  /** Где байк на сети дорог: дорога, s на ней, lat, кромки сечения. */
  function roadState() {
    const rideState = G.roads.ride;
    const road = rideState ? G.roads.net.get(rideState.roadId) : null;
    const sec = G.roads.section(G.playerS);
    return road && rideState
      ? {
          id: road.id,
          kind: road.kind,
          s: round(rideState.s, 1),
          lat: round(G.laneOffset, 2),
          left: round(sec.left, 2),
          right: round(sec.right, 2),
          lanes: sec.lanes.map((lane) => ({ offset: round(lane.offset, 2), direction: lane.direction, aux: lane.aux })),
          heading: round(G.roads.embed(G.playerS, 0).heading, 4),
        }
      : null;
  }

  /** Ставит байк в точку маршрута, не перезапуская заезд. Только для проверок. */
  function teleport(s: number, lane?: number) {
    const to = Math.max(0, Number(s));
    if (Number.isFinite(to)) G.playerS = to;
    // Сеть доезжает до новой точки раньше, чем ставится полоса: полоса — в кадре этой дороги.
    G.roads.step(0);
    if (lane != null && Number.isFinite(Number(lane))) G.laneOffset = Number(lane);
    G.lateralVelocity = 0;
    G.slipDriftVel = 0;
    syncStopTrack();
    return {
      playerS: round(G.playerS, 1),
      lane: round(G.laneOffset, 2),
      road: roadState(),
      interchange: interchangeState(),
    };
  }

  /** Принудительный дождь для проверки мокрого асфальта. */
  function forceWeather(on = true) {
    weather.raining = !!on;
    weather.rain = on ? 1 : 0;
    weather.cloud = on ? 1 : 0;
    weather.wet = on ? 1 : 0;
    weather.rainEndsAt = on ? 1e9 : 0;
    weather.nextRainAt = on ? 0 : 1e9;
    const { road } = G.M;
    return {
      raining: weather.raining,
      wet: weather.wet,
      roadRoughness: round(road.roughness, 3),
      roadMetalness: round(road.metalness, 3),
    };
  }

  /** Переключает вид камеры без похода в настройки. */
  function view(mode?: string) {
    const want = mode === 'cockpit' ? 'cockpit' : 'third';
    if (G.cameraMode !== want) toggleCameraMode();
    return {
      cameraMode: G.cameraMode,
      parent: G.camera && G.camera.parent ? (G.camera.parent === G.scene ? 'scene' : 'rider') : null,
    };
  }

  /** Ремонт в точке `s` одометра (байк встаёт за 200 м до неё) или на первом свободном месте. */
  function forceRepair(s?: number) {
    if (!G.started) startGame();
    if (s != null) G.playerS = Math.max(0, s - 200);
    G.accidentCooldown = 0;
    return { spawned: spawnRepair(s ?? G.playerS + 200), ...repairSnapshot() };
  }

  return {
    /** Перемотка без рисования: секунды игрового времени за доли секунды. */
    fastForward: (seconds: number, step?: number) => fastForward(Number(seconds) || 0, step),
    /** Игровое время, мс: идёт и в перемотке. */
    clock: () => gameClock(),
    /** На сколько метров байк за кромкой асфальта под ним (0 — на асфальте). Правило для всех проверок. */
    offAsphalt: () => {
      const sec = G.roads.section(G.playerS);
      return Math.max(0, sec.left - G.laneOffset, G.laneOffset - sec.right);
    },
    snapshot,
    setKeys,
    frame,
    errors,
    placeAtExit,
    teleport,
    forceWeather,
    view,
    forceRepair,
    repairSnapshot,
    // Скорая: активность, фаза, одометр и полоса — для проверок.
    ambulance: () => ambulanceSnapshot(),
    startAmbulance: () => {
      startAmbulance();
      return ambulanceSnapshot();
    },
    resetAmbulance: () => resetAmbulance(),
    /** Дороги: где байк, маршрут, развязка и вся сеть. console.log(__bajaj.roads().text) */
    roads: () => G.roads.snapshot(),
    /** Остановки на трассе: тип и место. */
    exitPool,
    // Действия игры для сценариев проверок и снимков интерфейса.
    startGame,
    renderMainMenu,
    togglePause,
    closeOverlayToGame,
    showEcoToast,
    handleAccident,
    setControlMode,
    setTiltSensitivity,
    setTiltInvert,
    syncControlUi,
    onAchievementUnlock,
    resetTrafficVehicle,
    /** Авария: фаза и тела гонщика и байка. */
    crash,
    /** Единый центр рендера и LOD: источник (байк/райдер), координаты и дистанции. */
    focus: renderFocusSnapshot,
    /** Полная диагностика реплея: фаза, фокус, LOD трафика и байк. */
    replay: getReplayDiagnostics,
    runCounters,
    chooseGraphics,
    renderFrame,
    frameProfile,
    syncVehicleAndCameraVisibility,
    environmentStats,
    getSeasonPass,
    setGraphicsLoad,
    pushEvent,
    /** Живое состояние погоды: проверки ставят влажность напрямую. */
    weather,
    /** Ежедневные задания: снимок для UI и действия для сценариев проверок. */
    dailyQuests: () => getDailyQuestsState(),
    claimDailyQuest,
    claimDailyLoginBonus,
    reportDailyQuestAction,
    updateDailyQuestProgress,
    resetDailyQuestRunMemory,
    BIOMES,
    tilt,
    holdTimeOfDay,
    runSeed: currentRunSeed,
    loadLevel: () => loadLevel,
    /** Живые объекты сцены, которыми владеют модули. */
    parts: () => ({ megaStructures, rampsPool, pedestrians, roadsideSlots, wetAsphalt, skyDome, repair }),
    /** Сохраняемые настройки и покупки, которые не лежат в G. */
    saved: () => ({ bodycam: bodycamSettings, visual, customization, sound: soundSettings(), assist }),
    /** Звук: контекст без жеста, громкость, снимок. */
    sound: { ensureContext, setVolume, playSfx, stopRunSound, snapshot: soundSnapshot },
    /** Активный заказ: с ним ДТП открывает окно лекарств, а не кончает заезд. */
    createOrder: (name = 'Проверка') => createOrder(name),
    /** Меню остановки по типу (fuel, sto, tuning, rest_N). */
    openStop: (type: string) => openStopMenu({ type }),
    G,
  };
}

export type DebugApi = ReturnType<typeof debugApi>;

/** Только в разработке и по `?debug`: в обычной игре объекта нет. */
export function initDebug(): void {
  if (devToolsEnabled()) window.__bajaj = debugApi();
}
