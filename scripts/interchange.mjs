// Проезд развязки в настоящей игре: по съезду и прямо через мост.
// Безголовый Chrome, руль — клавишами, как у игрока. Игра перематывается
// (__bajaj.fastForward) по 60 мс игрового времени; кадры для глаз рисуются по ходу.
// Запуск: npm run interchange. Падает с ошибкой, если что-то из проверок не выполнено.
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openGame } from './headless.mjs';

/** Код сценария внутри страницы. Возвращает след и итог одного проезда. */
const DRIVE = `async (mode) => {
  const B = window.__bajaj, G = B.G;
  const now = () => B.clock();
  const sleep = async (ms) => {
    B.fastForward(ms / 1000);
    await new Promise((r) => setTimeout(r, 0));
  };
  B.view('third');
  B.startGame();
  await sleep(300);
  const ix = G.roads.interchange();
  const branch = ix.zone.branch;
  const withLanes = G.roads.withLanes(G.playerS);
  const startLat = mode === 'exit'
    ? (branch.side === -1 ? -Math.abs(withLanes.at(-1).offset) : withLanes.at(-1).offset)
    : withLanes[0].offset;
  B.teleport(G.playerS + ix.divergeIn - 150, startLat);
  G.speed = 100;
  B.setKeys({ gas: true, brake: false, left: false, right: false });
  // Позиция байка обновится только в следующем кадре: телепорт — не скачок.
  await sleep(250);
  const startHeading = G.roads.embed(G.playerS, 0).heading;
  const trace = [];
  const shots = {};
  const t0 = now();
  let prev = null;
  let maxJump = 0;
  let mergedAt = null;
  let crossedAt = null;
  let bridgeClearance = null;
  let underTraffic = null;
  while (now() - t0 < 45000) {
    G.accidentCooldown = 5;
    const road = G.roads.net.get(G.roads.ride.roadId);
    const sec = G.roads.section(G.playerS);
    const aux = sec.lanes.find((l) => l.aux);
    const core = sec.lanes.filter((l) => l.direction === 'with' && !l.aux);
    let want = mode === 'exit'
      ? (aux && aux.aux === 'decel' ? aux.offset : core.at(-1).offset)
      : core[0].offset;
    if (road.kind === 'ramp') want = 0;
    if (aux && aux.aux === 'accel') want = core.at(-1).offset;
    B.setKeys({ right: G.laneOffset < want - 0.35, left: G.laneOffset > want + 0.35 });
    const p = G.bikeRoot.position;
    const here = { x: p.x, y: p.y, z: p.z, t: now() };
    if (prev) {
      const dt = (here.t - prev.t) / 1000;
      const moved = Math.hypot(here.x - prev.x, here.z - prev.z);
      // Шаг байка за кадр: скорость мира плюс руль. Всё сверх — скачок.
      const expect = (G.speed / 3.6) * 1.45 * dt + 8 * dt;
      maxJump = Math.max(maxJump, moved - expect);
    }
    prev = here;
    trace.push({ road: road.id, kind: road.kind, s: +G.roads.ride.s.toFixed(1), lat: +G.laneOffset.toFixed(2),
      heading: +(G.roads.embed(G.playerS, 0).heading - startHeading).toFixed(3), y: +p.y.toFixed(2), biome: G.currentBiome });
    if (mode === 'exit') {
      if (road.kind === 'ramp' && !shots.ramp) { await sleep(400); shots.ramp = B.frame(); }
      if (road.kind === 'highway' && trace.some((t) => t.kind === 'ramp')) {
        mergedAt = mergedAt ?? G.playerS;
        if (G.playerS - mergedAt > 250) break;
      }
      if (!shots.gore && aux && aux.aux === 'decel' && G.roads.ride.s > G.roads.net.zoneOf(road.id)?.divergeS + 175) { shots.gore = B.frame(); }
      if (road.kind === 'highway' && mergedAt != null && G.playerS - mergedAt > 40 && !shots.merged) { shots.merged = B.frame(); }
    } else {
      const cross = road.crossings().find((c) => c.over === road);
      if (cross && !shots.approach && cross.overS - G.roads.ride.s < 140 && cross.overS - G.roads.ride.s > 100) shots.approach = B.frame();
      if (cross && Math.abs(G.roads.ride.s - cross.overS) < 3 && bridgeClearance == null) {
        bridgeClearance = p.y - cross.under.path.y(cross.underS);
        underTraffic = G.trafficPool.filter((c) => c.active && c.roadId === cross.under.id).length;
        shots.bridge = B.frame();
        crossedAt = G.playerS;
      }
      if (crossedAt != null && G.playerS - crossedAt > 150) break;
      if (!branch.hasOverpass && road.id !== ix.host.id) break;
    }
    await sleep(60);
  }
  B.setKeys({ gas: false, left: false, right: false });
  const roads = [...new Set(trace.map((t) => t.road + ':' + t.kind))];
  return {
    // Только данные: в ix лежат живые дороги, а они ссылаются друг на друга через узлы.
    mode,
    branch: branch.kind,
    hasOverpass: branch.hasOverpass,
    expectedTurn: +(branch.side * branch.angleRad).toFixed(3),
    ix: { straight: ix.straight, exit: ix.exit, divergeIn: ix.divergeIn, goreIn: ix.goreIn },
    roads,
    maxJump: +maxJump.toFixed(2),
    turned: +(G.roads.embed(G.playerS, 0).heading - startHeading).toFixed(3),
    finalKind: G.roads.net.get(G.roads.ride.roadId).kind,
    finalBiome: G.currentBiome,
    bridgeClearance: bridgeClearance == null ? null : +bridgeClearance.toFixed(2),
    underTraffic,
    ended: G.ended, errors: B.errors.slice(0, 5),
    samples: trace.filter((_, i) => i % 15 === 0),
    shots,
  };
}`;

function saveShot(name, dataUrl) {
  if (!dataUrl) return null;
  const file = join(tmpdir(), `bajaj-interchange-${name}.jpg`);
  return writeFile(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')).then(() => file);
}

const { cdp, stop } = await openGame();
const failures = [];
try {
  for (const mode of ['exit', 'straight']) {
    const run = await cdp.evaluate(`(${DRIVE})(${JSON.stringify(mode)})`, 60000);
    const files = {};
    for (const [name, data] of Object.entries(run.shots)) files[name] = await saveShot(`${mode}-${name}`, data);
    delete run.shots;
    console.log(JSON.stringify({ ...run, files }, null, 2));
    if (run.errors.length || cdp.errors.length)
      failures.push(`${mode}: ошибки страницы ${JSON.stringify([...run.errors, ...cdp.errors])}`);
    if (run.ended) failures.push(`${mode}: заезд кончился`);
    if (run.maxJump > 1.5) failures.push(`${mode}: байк прыгнул на ${run.maxJump} м`);
    if (mode === 'exit') {
      if (!run.roads.some((r) => r.endsWith(':ramp'))) failures.push('съезд: байк не попал на съезд');
      if (run.finalKind !== 'highway') failures.push('съезд: байк не вышел на шоссе B');
      if (Math.abs(run.turned - run.expectedTurn) > 0.25)
        failures.push(`съезд (${run.branch}): курс повернул на ${run.turned}, ждали ${run.expectedTurn}`);
      if (run.finalBiome !== run.ix.exit) failures.push(`съезд: биом ${run.finalBiome}, ждали ${run.ix.exit}`);
    } else {
      if (run.roads.some((r) => r.endsWith(':ramp'))) failures.push('прямо: байк ушёл на съезд');
      if (run.hasOverpass) {
        if (run.bridgeClearance == null || run.bridgeClearance < 5)
          failures.push(`прямо: над B только ${run.bridgeClearance} м`);
        if (!(run.underTraffic > 0)) failures.push('прямо: на шоссе B под мостом нет машин');
      }
    }
  }
} finally {
  cdp.ws.close();
  await stop();
}
if (failures.length) {
  console.error('ПРОВАЛ:\n' + failures.join('\n'));
  process.exit(1);
}
console.log('развязка ok');
