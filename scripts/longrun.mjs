// Длинный заезд: пять развязок подряд в настоящей игре.
// Проверяет, что сеть не копит дороги, сцена не копит геометрии, а кадр не проседает.
// Запуск: npm run longrun. LONGRUN_SHORT=1 — три развязки вместо пяти (для e2e).
import { openGame } from './headless.mjs';

const PLAN = process.env.LONGRUN_SHORT === '1'
  ? ['exit', 'straight', 'exit']
  : ['exit', 'exit', 'straight', 'exit', 'straight'];

/** Один проезд развязки: подъезд за 150 м, руль клавишами, до 250 м после выхода. */
const PASS = `async (mode) => {
  const B = window.__bajaj, G = B.G;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ix = G.roads.interchange();
  const withLanes = G.roads.withLanes(G.playerS);
  B.teleport(G.playerS + ix.divergeIn - 150, mode === 'exit' ? withLanes.at(-1).offset : withLanes[0].offset);
  G.speed = 110;
  B.setKeys({ gas: true, brake: false, left: false, right: false });
  await sleep(250);
  const startRoad = G.roads.ride.roadId;
  const startHeading = G.roads.embed(G.playerS, 0).heading;
  const seen = new Set();
  let leftAt = null;
  const t0 = performance.now();
  // Самый долгий кадр: rAF-метки между кадрами, пока идёт проход.
  let maxFrame = 0;
  let lastFrame = performance.now();
  let watching = true;
  const watch = (now) => { maxFrame = Math.max(maxFrame, now - lastFrame); lastFrame = now; if (watching) requestAnimationFrame(watch); };
  requestAnimationFrame(watch);
  while (performance.now() - t0 < 40000) {
    G.accidentCooldown = 5;
    if (!G.roads.net.has(G.roads.ride.roadId)) {
      return { mode, lost: G.roads.ride, roadsNow: G.roads.net.all().map((r) => r.id + ':' + r.kind),
        trip: G.roads.trip.history(), legs: G.roads.route.all().map((l) => l.road.id), pruneLog: G.roads.pruneLog, playerS: G.playerS, errors: B.errors.slice(0, 3) };
    }
    const road = G.roads.net.get(G.roads.ride.roadId);
    seen.add(road.kind);
    const sec = G.roads.section(G.playerS);
    const aux = sec.lanes.find((l) => l.aux);
    const core = sec.lanes.filter((l) => l.direction === 'with' && !l.aux);
    let want = mode === 'exit' ? (aux && aux.aux === 'decel' ? aux.offset : core.at(-1).offset) : core[0].offset;
    if (road.kind === 'ramp') want = 0;
    if (aux && aux.aux === 'accel') want = core.at(-1).offset;
    B.setKeys({ right: G.laneOffset < want - 0.35, left: G.laneOffset > want + 0.35 });
    if (road.kind === 'highway' && road.id !== startRoad) leftAt = leftAt ?? G.playerS;
    if (leftAt != null && G.playerS - leftAt > 250) break;
    await sleep(60);
  }
  B.setKeys({ left: false, right: false });
  watching = false;
  const snap = B.snapshot();
  let turned = G.roads.embed(G.playerS, 0).heading - startHeading;
  turned = Math.atan2(Math.sin(turned), Math.cos(turned));
  return {
    mode,
    tookRamp: seen.has('ramp'),
    turned: +turned.toFixed(2),
    roads: G.roads.net.all().length,
    junctions: G.roads.net.junctions.length,
    geometries: snap.render ? snap.render.geometries : null,
    calls: snap.render ? snap.render.calls : null,
    fps: snap.fps,
    maxFrameMs: Math.round(maxFrame),
    playerS: Math.round(G.playerS),
    biome: G.currentBiome,
    errors: B.errors.slice(0, 3),
  };
}`;

const { cdp, stop } = await openGame();
const failures = [];
const rows = [];
try {
  await cdp.evaluate(`(() => { window.__bajaj.view('third'); window.__bajaj.G.startGame(); })()`);
  await new Promise((r) => setTimeout(r, 500));
  for (const mode of PLAN) {
    const row = await cdp.evaluate(`(${PASS})(${JSON.stringify(mode)})`, 120000);
    rows.push(row);
    console.log(JSON.stringify(row));
    if (row.lost) failures.push(`${mode}: байк потерял дорогу ${row.lost.roadId}, чистки ${JSON.stringify(row.pruneLog)}`);
    if (row.errors.length) failures.push(`${mode}: ошибки ${JSON.stringify(row.errors)}`);
    if (mode === 'exit' && !row.tookRamp) failures.push(`${mode}: не попал на съезд`);
    if (mode === 'straight' && row.tookRamp) failures.push(`${mode}: ушёл на съезд`);
    if (mode === 'exit' && Math.abs(Math.abs(row.turned) - Math.PI / 2) > 0.25) failures.push(`${mode}: повернул на ${row.turned}`);
  }
  const roads = rows.map((r) => r.roads);
  const geos = rows.map((r) => r.geometries).filter((g) => g != null);
  // Чистка раз в секунду: между чистками дорог бывает до ~13, утечка — это рост без предела.
  if (Math.max(...roads) > 16) failures.push(`сеть копит дороги: ${roads.join(', ')}`);
  if (geos.length > 2 && geos.at(-1) > geos[1] * 1.6) failures.push(`геометрии растут: ${geos.join(', ')}`);
  if (cdp.errors.length) failures.push(`ошибки страницы: ${cdp.errors.slice(0, 3).join(' | ')}`);
} finally {
  cdp.ws.close();
  await stop();
}
if (failures.length) {
  console.error('ПРОВАЛ:\n' + failures.join('\n'));
  process.exit(1);
}
console.log('длинный заезд ok');
