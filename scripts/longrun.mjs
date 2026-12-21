// Длинный заезд: пять развязок подряд в настоящей игре, перемоткой (__bajaj.fastForward):
// симуляция та же, что в кадре, но без рисования и без ожидания — секунды, а не минуты.
// Проверяет, что сеть не копит дороги, сцена не копит геометрии, а шаг симуляции
// не даёт рывков (сборка кусков полотна, кладка развязки). Скорость рисования — npm run perf.
// Запуск: npm run longrun. LONGRUN_SHORT=1 — три развязки вместо пяти (для e2e).
import { DRIVER } from './drive.mjs';
import { report, withGame } from './headless.mjs';

const PLAN =
  process.env.LONGRUN_SHORT === '1' ? ['exit', 'straight', 'exit'] : ['exit', 'exit', 'straight', 'exit', 'straight'];

/** Один проезд развязки: подъезд за 150 м, руль клавишами, до 250 м после выхода. */
const PASS = `async (mode) => {
  ${DRIVER}
  const now = () => B.clock();
  /** Перемотка по кадру: самый долгий шаг симуляции — рывок, который увидит игрок. */
  let maxStep = 0;
  let worstOff = 0;
  const sleep = async (ms) => {
    for (let left = ms; left > 0; left -= 1000 / 60) {
      const t = performance.now();
      B.fastForward(1 / 60);
      maxStep = Math.max(maxStep, performance.now() - t);
      worstOff = Math.max(worstOff, B.offAsphalt());
    }
    await new Promise((r) => setTimeout(r, 0));
  };
  const { exit } = approach(mode, 110);
  await sleep(250);
  const startRoad = G.roads.ride.roadId;
  // Прямо — то же шоссе: развязка пройдена, когда кончилась её зона.
  const { endS } = G.roads.interchange().zone;
  // Курс самой дороги в её конце, там она прямая: под байком шоссе виляет волнами биома, а начало B бывает с поворотом.
  const axis = () => {
    const road = G.roads.net.get(G.roads.ride.roadId);
    return road.pose(road.to).heading;
  };
  const startHeading = axis();
  const seen = new Set();
  let leftAt = null;
  maxStep = 0;
  const t0 = now();
  while (now() - t0 < 40000) {
    G.accidentCooldown = 5;
    if (!G.roads.net.has(G.roads.ride.roadId)) {
      return { mode, lost: G.roads.ride, roadsNow: G.roads.net.all().map((r) => r.id + ':' + r.kind),
        trip: G.roads.trip.history(), legs: G.roads.route.all().map((l) => l.road.id), pruneLog: G.roads.pruneLog, playerS: G.playerS, errors: B.errors.slice(0, 3) };
    }
    const road = G.roads.net.get(G.roads.ride.roadId);
    seen.add(road.kind);
    steer(mode, road);
    if (road.kind === 'highway' && (road.id !== startRoad || G.roads.ride.s > endS)) leftAt = leftAt ?? G.playerS;
    if (leftAt != null && G.playerS - leftAt > 250) break;
    await sleep(60);
  }
  B.setKeys({ left: false, right: false });
  // Один нарисованный кадр: геометрии попадают в счётчик рендерера, только когда их рисуют.
  B.renderFrame(1 / 60);
  const snap = B.snapshot();
  let turned = axis() - startHeading;
  turned = Math.atan2(Math.sin(turned), Math.cos(turned));
  return {
    mode,
    type: exit.kind,
    expectedTurn: +exit.turn.toFixed(2),
    tookRamp: seen.has('ramp'),
    turned: +turned.toFixed(2),
    roads: G.roads.net.all().length,
    junctions: G.roads.net.junctions.length,
    geometries: snap.render ? snap.render.geometries : null,
    calls: snap.render ? snap.render.calls : null,
    maxStepMs: Math.round(maxStep),
    worstOff: +worstOff.toFixed(2),
    playerS: Math.round(G.playerS),
    biome: G.currentBiome,
    errors: B.errors.slice(0, 3),
  };
}`;

const failures = [];
const rows = [];
await withGame(async (cdp) => {
  await cdp.evaluate(`(() => { window.__bajaj.view('third'); window.__bajaj.startGame(); })()`);
  await new Promise((r) => setTimeout(r, 500));
  for (const mode of PLAN) {
    const row = await cdp.evaluate(`(${PASS})(${JSON.stringify(mode)})`, 120000);
    rows.push(row);
    console.log(JSON.stringify(row));
    if (row.lost)
      failures.push(`${mode}: байк потерял дорогу ${row.lost.roadId}, чистки ${JSON.stringify(row.pruneLog)}`);
    if (row.errors.length) failures.push(`${mode}: ошибки ${JSON.stringify(row.errors)}`);
    if (mode === 'exit' && !row.tookRamp) failures.push(`${mode}: не попал на съезд`);
    if (mode === 'straight' && row.tookRamp) failures.push(`${mode}: ушёл на съезд`);
    if (mode === 'exit' && Math.abs(row.turned - row.expectedTurn) > 0.05) {
      failures.push(`${mode} (${row.type}): повернул на ${row.turned}, ждали ${row.expectedTurn}`);
    }
    // Шаг симуляции дольше этого — рывок кадра, заметный игроку (норма 7–15 мс).
    if (row.worstOff > 0.6) failures.push(`${mode}: байк выезжал за асфальт на ${row.worstOff} м`);
    if (row.maxStepMs > 40) failures.push(`${mode}: шаг симуляции ${row.maxStepMs} мс — рывок`);
  }
  const roads = rows.map((r) => r.roads);
  const geos = rows.map((r) => r.geometries).filter((g) => g != null);
  // Чистка раз в секунду: между чистками дорог бывает до ~13, утечка — это рост без предела.
  if (Math.max(...roads) > 16) failures.push(`сеть копит дороги: ${roads.join(', ')}`);
  if (geos.length > 2 && geos.at(-1) > geos[1] * 1.6) failures.push(`геометрии растут: ${geos.join(', ')}`);
  if (cdp.errors.length) failures.push(`ошибки страницы: ${cdp.errors.slice(0, 3).join(' | ')}`);
});
report('длинный заезд', failures);
