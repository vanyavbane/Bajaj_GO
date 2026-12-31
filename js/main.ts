import { fontsReady } from '@bajajgo/design';
import { initI18n } from './i18n/index.js';
import { runSaveMigrations } from './storage.js';
import { initAdManager } from './ads/index.js';
import { initAudio } from './audio/index.js';
import { initBike } from './bike.js';
import { initBikeCustomization } from './customization/apply.js';
import { initBiome } from './biome.js';
import { initBackgroundWorld } from './decor/background.js';
import { initLiveDecor } from './decor/live.js';
import { initSceneryDecor } from './decor/scenery.js';
import { initCamera } from './camera/index.js';
import { initCatalog } from './catalog.js';
import { initControls } from './controls/index.js';
import { initDebug } from './debug.js';
import { initEconomy } from './economy/index.js';
import { initEffects } from './effects/particles.js';
import { initForestDecor } from './decor/forest.js';
import { initMountainDecor } from './decor/mountain.js';
import { initCableBridgeDecor } from './decor/cableBridge.js';
import { initEmbankmentDecor } from './decor/embankment.js';
import { initTunnelDecor } from './decor/tunnel.js';
import { applyGraphics, initGraphics } from './graphics.js';
import { initLoop } from './loop/index.js';
import { initProgress } from './progress.js';
import { initMileage } from './mileage.js';
import { initOutfit } from './outfit.js';
import { initPlayerStats } from './playerStats.js';
import { initPedestrians } from './pedestrians.js';
import { initPerf } from './perf/index.js';
import { initPostFx } from './postfx/index.js';
import { initGovernor } from './render/governor.js';
import { warmAll } from './render/warmup.js';
import { initNewYear } from './newYear/index.js';
import { initRepair } from './repair/index.js';
import { initSparePart } from './spareParts/index.js';
import { initReplayStore } from './replay/store.js';
import { initRoads } from './roads/index.js';
import { initRoadside } from './roadside/index.js';
import { initRoadSurface } from './roadSurface/index.js';
import { initScene } from './scene.js';
import { initSeasonPass } from './seasonPass.js';
import { initEnvironmentSystems } from './environment/index.js';
import { initStructures } from './structures/index.js';
import { initTraffic } from './traffic/index.js';
import { initThrown } from './traffic/thrownPool.js';
import { initUi } from './ui/index.js';
import { renderMainMenu } from './ui/mainMenu.js';
import { initRoadReflection } from './roadReflection.js';

/** Запуск игры. Ждёт шрифт интерфейса: надписи на текстурах рисуются один раз. */
function boot(): void {
  // Сохранение приводится к текущей версии до того, как модули его прочтут.
  runSaveMigrations();
  initI18n();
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
  initSceneryDecor();
  initLiveDecor();
  initForestDecor();
  initMountainDecor();
  initEmbankmentDecor();
  initCableBridgeDecor();
  initTunnelDecor();
  // Фоновый мир регистрируется последним: он дополняет все основные биомы,
  // не меняя ближние модели и пользуясь общей системой InstancedMesh.
  initBackgroundWorld();
  initEnvironmentSystems();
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
  initThrown();
  initBike();
  initBikeCustomization();
  // Пропуск после кастомизации: награды пишутся в уже загруженный список
  // купленных наклеек и не затирают его пустым массивом.
  initSeasonPass();
  initOutfit();
  initCamera();
  initPostFx();
  // Регулятор — после создания postFx: на слабом устройстве он сразу
  // снижает уровень, а applyGraphics настраивает пасы постобработки.
  initGovernor();
  applyGraphics();

  initUi();
  initControls();
  initEconomy();
  initRepair();
  initSparePart();
  initNewYear();
  initReplayStore();
  initLoop();
  initProgress();
  renderMainMenu();
  initDebug();
  initPerf();
  // Отладочный стенд физики только в разработке — в прод-сборку не попадает.
  if (import.meta.env.DEV) {
    import('./physicsLab/index.js').then((m) => m.initPhysicsLab());
  }
  // Последним: сцена собрана целиком (свет, пулы, съезды) — компилируем всё.
  warmAll();
}

// setTimeout: ошибка запуска — обычная ошибка страницы, а не отклонённый промис.
fontsReady().then(() => setTimeout(boot));
