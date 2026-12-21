/* =========================================================================
 * 17. ГЛАВНЫЙ ЦИКЛ СИМУЛЯЦИИ, ФИЗИКА ТЮНИНГА, ТРАМПЛИНОВ И РЕНДЕРИНГ
 * -------------------------------------------------------------------------
 * Кадр: slow-mo, пауза и окна, коробка и звук, шаг заезда или демо в меню,
 * затем мир (биом, камера, дорога, трафик, декор), HUD и рендер.
 *   ride.ts       — шаг заезда: скорость, трюки, руль, медиана, очки
 *   jumps.ts      — трамплины, полёт и посадка
 *   ../crash/     — падение гонщика и байка после аварии
 *   menuDemo.ts   — демо-заезд за главным меню
 *   pose.ts       — посадка байка на дорогу и вращение колёс
 *   driftSmoke.ts — дым дрифта
 * ========================================================================= */
import { updateAmbulance } from '../ambulance/index.js';
import { updateBiome } from '../biome.js';
import { initialGearboxState, stepGearbox } from '../engine/ride/gearbox.js';
import { oncomingMultiplier } from '../engine/ride/rules.js';
import { blankStuntState } from '../engine/ride/stunts.js';
import { isWalkerBike } from '../engine/ride/walker.js';
import { G } from '../state.js';
import { setRain } from '../audio/weather.js';
import { updateTrafficExhaust } from '../traffic/exhaust.js';
import { advanceMenuDemo } from './menuDemo.js';
import { placePlayer } from './pose.js';
import { stepCrash } from '../crash/index.js';
import { crash } from '../crash/state.js';
import { riderDirection, simulateRun } from './ride.js';
import { applyWearToStats } from '../economy/store.js';
import { updateTraffic } from '../traffic/index.js';
import { tickFeed, tickJumpParticles, slowMoFactor, updateSlowMo } from '../effects.js';
import { getBikeEffectiveStats, selectedBike } from '../catalog.js';
import { updateTilt } from '../controls/frame.js';
import { updateStops } from '../economy/stops/index.js';
import { updateDeliveryMarker } from '../economy/orders.js';
import { updateWeather } from '../weather.js';
import { renderMainMenu } from '../ui/mainMenu.js';
import { updateRepair } from '../repair/index.js';
import { updateEcoHud } from '../economy/index.js';
import { renderFrame } from '../render/frame.js';
import { updateFollowCamera } from '../camera/follow.js';
import { camPreviewActive, renderCameraPreview } from '../camera/settings.js';
import { updateCockpitDashboard } from '../camera/dashboard.js';
import { updateRoadSurface } from '../roadSurface/index.js';
import { updatePedestrians } from '../pedestrians.js';
import { recycleRamps, updateMegaStructures } from '../structures.js';
import { updateRoadside } from '../roadside/index.js';
import { updateFrameLighting } from '../lighting.js';
import { todIsNight, updateAtmosphereAndTimeOfDay } from '../atmosphere.js';
import { renderShopPreview, shopPreviewActive } from '../shopPreview.js';
import type { EffectiveStats } from '../game-state.d.ts';
import { postFx } from '../postfx/index.js';
import { stick } from '../controls/state.js';
import { AdManager } from '../ads/index.js';
import type { DriftSmokeParticle } from './driftSmoke.js';

export let driftSmoke: DriftSmokeParticle[];

export let frameStats: EffectiveStats | null;

const $ = G.$;

function tickTransientTimers(dt: number): void {
  if (G.highBeamTimer > 0) {
    G.highBeamTimer -= dt;
    if (G.highBeamTimer <= 0) $('badge-beam').hidden = true;
  }
  if (G.highBeamCooldown > 0) G.highBeamCooldown -= dt;
}

function updateHud(now: number): void {
  const activeMult = oncomingMultiplier(riderDirection());
  updateCockpitDashboard(now, G.speed, G.distance, G.score, activeMult, G.highBeamTimer > 0);
  updateEcoHud(now);
}

/**
 * Часы игры: время браузера плюс всё, что перемотано fastForward. Таймеры игры
 * (ремонт, пешеходы, приборка) получают `now` отсюда и не видят разрыва.
 */
let clockOffset = 0;
let fastForwarding = false;

function animate(browserNow: number): void {
  requestAnimationFrame(animate);
  if (fastForwarding) return;
  const now = browserNow + clockOffset;
  const realDt = Math.min(0.04, (now - G.lastTime) / 1000);
  G.lastTime = now;
  frame(now, realDt, true);
}

/**
 * Перемотка для проверок: `seconds` игрового времени шагами обычного кадра,
 * без рисования и без ожидания браузера. Симуляция та же, что в кадре: байк,
 * сеть, трафик, полотно, декор. Минуты езды проходят за секунды.
 */
export function fastForward(seconds: number, step = 1 / 60): void {
  fastForwarding = true;
  // Часы перемотки идут строго по шагам симуляции: без performance.now(),
  // иначе время в кадре зависело бы от скорости машины и заезд с тем же
  // seed не повторялся бы. После перемотки обычное время продолжается отсюда.
  const base = gameClock();
  const steps = Math.max(1, Math.round(seconds / step));
  let now = base;
  try {
    for (let i = 0; i < steps; i++) {
      now = base + (i + 1) * step * 1000;
      G.lastTime = now;
      frame(now, step, false);
    }
  } finally {
    clockOffset = now - performance.now();
    fastForwarding = false;
  }
}

/** Игровое время, мс: то же, что получает кадр. */
export function gameClock(): number {
  return performance.now() + clockOffset;
}

/** Один кадр игры. `draw` — рисовать ли (перемотка не рисует и не трогает HUD). */
function frame(now: number, realDt: number, draw: boolean): void {
  // Slow-Mo замедляет весь игровой мир (трафик, частицы, анимации),
  // но не влияет на паузу. Модальные окна не останавливают плавный
  // возврат времени, чтобы эффект завершился до продолжения заезда.
  const dt = realDt * (G.paused ? slowMoFactor() : updateSlowMo(realDt));

  // Живой предпросмотр камеры в настройках (лёгкий рендер ~30 fps)
  if (draw && camPreviewActive) renderCameraPreview(now);
  if (draw && shopPreviewActive) renderShopPreview(now);

  tickFeed(dt);

  // Наклон устройства и видимость tilt-оверлея обновляются даже в паузе,
  // чтобы оверлей успевал скрыться вместе с открытием меню.
  updateTilt(now);

  // Пауза и открытые модальные окна останавливают симуляцию целиком.
  if (G.paused || G.uiModal) {
    G.audio.setGameplayActive(false);
    setRain(0);
    // Скорая замирает вместе с заездом: мигалки и сирена гаснут, таймеры стоят.
    updateAmbulance(0);
    if (!draw) return;
    renderFrame(realDt);
    return;
  }

  tickTransientTimers(dt);

  const bike = selectedBike();
  const isWalker = isWalkerBike(bike);
  const effStats = getBikeEffectiveStats(bike.id);
  // У пешего варианта нет двигателя: износ не должен поднимать его максималку до 45 км/ч.
  if (!isWalker) applyWearToStats(effStats);
  frameStats = effStats;
  const { profile } = effStats;

  // Коробка крутит тахометр и двигатель: обороты растут внутри передачи
  // и падают при переключении. Пеший вариант её вообще не использует.
  G.gearbox = isWalker ? initialGearboxState() : stepGearbox(G.gearbox, G.speed, effStats.maxSpeed, realDt);

  if (G.audio) {
    G.audio.setGameplayActive(G.started && !G.ended);
    G.audio.update(realDt, {
      speed: G.speed,
      maxSpeed: effStats.maxSpeed,
      gas: !!(G.keys.gas || (G.controlMode === 'stick' && stick.gas)),
      night: !!todIsNight,
      rpmFrac: G.gearbox.rpmFrac,
      gear: G.gearbox.gear,
    });
  }

  if (!G.started && !G.ended) advanceMenuDemo(dt, now);
  if (G.started && !G.ended) {
    simulateRun(dt, now, bike, effStats);
  }

  // Биом читает уже сдвинутый playerS: профиль, трафик, декорации и небо
  // в одном кадре видят одну и ту же точку маршрута.
  updateBiome(dt);
  if (crash.phase === 'ride') placePlayer(profile, dt);
  else stepCrash(dt);
  updateWeather(dt);
  updateFollowCamera(dt, profile);
  updateRoadSurface(G.playerS);
  updateAtmosphereAndTimeOfDay(dt, G.playerS);
  updateFrameLighting();
  recycleRamps();
  updateRepair(dt, now);
  tickJumpParticles(dt);
  updateRoadside();
  AdManager.update(dt);
  updateMegaStructures(dt);
  updateStops(dt);
  updateDeliveryMarker();
  updatePedestrians(dt, now);
  updateAmbulance(dt);
  updateTraffic(dt, now, profile.hitHalfWidthM);
  updateTrafficExhaust(dt, now);
  if (!draw) return;
  updateHud(now);
  renderFrame(realDt);
}

export function initLoop(): void {
  G.stunt = G.stunt || blankStuntState();
  driftSmoke = driftSmoke || [];

  renderMainMenu();

  addEventListener('resize', () => {
    G.camera.aspect = innerWidth / innerHeight;
    G.camera.updateProjectionMatrix();
    G.renderer.setSize(innerWidth, innerHeight);
    postFx.applySize();
  });

  requestAnimationFrame(animate);
}
