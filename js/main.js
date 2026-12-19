import { fontsReady } from '@bajajgo/design';
import { runSaveMigrations } from './storage.js';
import { initAdManager } from './ads/index.js';
import { initAudio } from './audio/index.js';
import { initAtmosphere } from './atmosphere.js';
import { initBike } from './bike.js';
import { initBikeCustomization } from './customization/index.js';
import { initBiome } from './biome.js';
import { initLiveDecor } from './decor/live.js';
import { initSceneryDecor } from './decor/scenery.js';
import { initCamera } from './camera/index.js';
import { initCatalog } from './catalog.js';
import { initControls } from './controls/index.js';
import { initDebug } from './debug.js';
import { G } from './state.js';
import { initEconomy } from './economy/index.js';
import { initEffects } from './effects.js';
import { initForestDecor } from './decor/forest.js';
import { initMountainDecor } from './decor/mountain.js';
import { initCableBridgeDecor } from './decor/cableBridge.js';
import { initEmbankmentDecor } from './decor/embankment.js';
import { initTunnelDecor } from './decor/tunnel.js';
import { initGraphics } from './graphics.js';
import { initHighbeam } from './highbeam.js';
import { initInput } from './input.js';
import { initLighting } from './lighting.js';
import { initLoop } from './loop/index.js';
import { initMileage } from './mileage.js';
import { initOutfit } from './outfit.js';
import { initPlayerStats } from './playerStats.js';
import { initPedestrians } from './pedestrians.js';
import { initPostFx } from './postfx/index.js';
import { initFrame } from './render/frame.js';
import { initWarmup } from './render/warmup.js';
import { initRepair } from './repair/index.js';
import { initRoad } from './road.js';
import { initRoads } from './roads/index.js';
import { initRoadside } from './roadside/index.js';
import { initRoadSurface } from './roadSurface/index.js';
import { initScene } from './scene.js';
import { initSeasonPass } from './seasonPass.js';
import { initShopPreview } from './shopPreview.js';
import { initSky } from './sky.js';
import { initStructures } from './structures.js';
import { initTraffic } from './traffic/index.js';
import { initUi } from './ui/index.js';
import { initWeather } from './weather.js';
import { initRoadReflection } from './roadReflection.js';

/** Запуск игры. Ждёт шрифт интерфейса: надписи на текстурах рисуются один раз. */
function boot() {
  // Сохранение приводится к текущей версии до того, как модули его прочтут.
  runSaveMigrations();
  // AudioManager ленив: слушатели жестов вешаются до инициализации остальных систем.
  initAudio();
  initGraphics();
  initCatalog();
  initMileage();

  // Сеть дорог первой: биом, полотно и декор читают маршрут.
  initRoads();
  initBiome();
  initPlayerStats();
  initScene();
  initRoad();
  initSceneryDecor();
  initLiveDecor();
  initForestDecor();
  initMountainDecor();
  initEmbankmentDecor();
  initCableBridgeDecor();
  initTunnelDecor();
  initSky();
  initWeather();
  initRoadSurface();
  initRoadReflection();
  // Реклама стартует до roadside: модуль уже существует, а файлы догружаются
  // асинхронно и в любой момент увеличивают version — слоты перевыберут баннер.
  initAdManager();
  initRoadside();
  initStructures();
  initEffects();
  initPedestrians();

  initTraffic();
  initBike();
  initBikeCustomization();
  // Пропуск после кастомизации: награды пишутся в уже загруженный список
  // купленных наклеек и не затирают его пустым массивом.
  initSeasonPass();
  initOutfit();
  initShopPreview();
  initCamera();
  initPostFx();
  initFrame();
  initWarmup();
  G.applyGraphics();
  initAtmosphere();
  initLighting();
  initHighbeam();

  initUi();
  initControls();
  initInput();
  initEconomy();
  initRepair();
  initLoop();
  initDebug();
  // Редактор локаций и отладочный стенд физики только в разработке — в прод-сборку не попадают.
  if (import.meta.env.DEV) {
    import('./locationEditor/index.js').then((m) => m.initLocationEditor());
    import('./physicsLab/index.js').then((m) => m.initPhysicsLab());
  }
  // Последним: сцена собрана целиком (свет, пулы, съезды) — компилируем всё.
  G.warmAll();
}

// setTimeout: ошибка запуска — обычная ошибка страницы, а не отклонённый промис.
fontsReady().then(() => setTimeout(boot));
