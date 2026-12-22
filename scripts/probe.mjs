// Сценарии, которые редко встречаются в обычной езде: отказ от съезда, авария
// на съезде, новый заезд посреди съезда, эвакуатор у развязки, вантовый мост,
// горы, демо-проезд в меню. Сторож раз в 100 мс игрового времени проверяет, что
// байк на асфальте своей дороги, а поза и камера — числа. Игра перематывается
// (__bajaj.fastForward), а не едет в реальном времени. Запуск: npm run probe.
import { openGame } from './headless.mjs';

/** Общие помощники внутри страницы. */
const PRELUDE = `
  const B = window.__bajaj, G = B.G;
  // Время — игровое: sleep перематывает игру (B.fastForward) отрезками по 100 мс,
  // между отрезками сторож проверяет позу. Минуты сценариев идут секунды.
  const now = () => B.clock();
  const issues = [];
  let watching = false;
  let worstOff = 0;
  let broken = false;
  const watchTick = () => {
    if (broken) return;
    worstOff = Math.max(worstOff, B.offAsphalt());
    const p = G.bikeRoot.position;
    const c = G.camera.position;
    if (![p.x, p.y, p.z, c.x, c.y, c.z, G.laneOffset, G.playerS].every(Number.isFinite)) {
      issues.push('NaN в позе байка или камеры на s=' + G.playerS);
      broken = true;
    }
  };
  const sleep = async (ms) => {
    for (let left = ms; left > 0; left -= 100) {
      B.fastForward(Math.min(100, left) / 1000);
      if (watching) watchTick();
      // Отдать ход браузеру: окна и клики игры живут в его очереди.
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const watch = () => { watching = true; };
  const done = (extra) => {
    watching = false;
    if (worstOff > 0.6) issues.push('байк вне асфальта на ' + worstOff.toFixed(2) + ' м');
    if (B.errors.length) issues.push('ошибки страницы: ' + B.errors.slice(0, 3).join(' | '));
    return { issues, ...extra };
  };
  const steerTo = (want) => B.setKeys({ right: G.laneOffset < want - 0.35, left: G.laneOffset > want + 0.35 });
  const coreWith = () => G.roads.section(G.playerS).lanes.filter((l) => l.direction === 'with' && !l.aux);
  const auxLane = () => G.roads.section(G.playerS).lanes.find((l) => l.aux === 'decel');
  const freshRun = async () => {
    // Бак сохраняется между перезагрузками: прошлые сценарии могли его выжечь,
    // и заезд встанет на окне «бензин закончился».
    if (G.fuelM < 3000) G.fuelM = 3000;
    G.limpMode = false;
    B.view('third');
    B.startGame();
    await sleep(300);
    G.accidentCooldown = 5;
  };
  const toDiverge = async (before) => {
    const ix = G.roads.interchange();
    B.teleport(G.playerS + ix.divergeIn - before, coreWith().at(-1).offset);
    G.speed = 90;
    B.setKeys({ gas: true, brake: false, left: false, right: false });
    await sleep(250);
    return ix;
  };
`;

const SCENARIOS = {
  /** Заехал в полосу торможения и вернулся до клина: остаётся на шоссе. */
  abort: `async () => {${PRELUDE}
    await freshRun(); watch();
    await toDiverge(120);
    const host = G.roads.ride.roadId;
    let phase = 'in';
    let versionFlips = 0;
    let lastVersion = G.roads.version;
    const t0 = now();
    while (now() - t0 < 25000) {
      G.accidentCooldown = 5;
      const ix = G.roads.interchange();
      const aux = auxLane();
      if (phase === 'in') {
        steerTo(aux ? aux.offset : coreWith().at(-1).offset);
        if (aux && Math.abs(G.laneOffset - aux.offset) < 0.5) phase = 'out';
      } else {
        steerTo(coreWith().at(-1).offset);
      }
      if (G.roads.version !== lastVersion) { versionFlips++; lastVersion = G.roads.version; }
      if (ix && ix.goreIn < -150) break;
      await sleep(60);
    }
    B.setKeys({ left: false, right: false });
    const road = G.roads.net.get(G.roads.ride.roadId);
    if (phase !== 'out') issues.push('не успел заехать в полосу торможения');
    if (road.kind !== 'highway' || G.roads.ride.roadId !== host) issues.push('после отказа байк не на шоссе A: ' + road.id + '/' + road.kind);
    return done({ phase, versionFlips, road: road.id });
  }`,

  /** Рванул вправо в последний момент: полоса торможения кончилась, байк на шоссе. */
  late: `async () => {${PRELUDE}
    await freshRun(); watch();
    const ix0 = await toDiverge(60);
    const t0 = now();
    while (now() - t0 < 20000) {
      G.accidentCooldown = 5;
      const ix = G.roads.interchange();
      if (ix && ix.goreIn > 4) steerTo(coreWith().at(-1).offset);
      else B.setKeys({ right: true, left: false });
      if (ix && ix.goreIn < -120) break;
      await sleep(60);
    }
    B.setKeys({ left: false, right: false });
    const road = G.roads.net.get(G.roads.ride.roadId);
    return done({ road: road.id, kind: road.kind, lat: +G.laneOffset.toFixed(2), right: +G.roads.section(G.playerS).right.toFixed(2), ix0: ix0.goreIn });
  }`,

  /** Авария на съезде, лекарства — и дальше по съезду. */
  crashOnRamp: `async () => {${PRELUDE}
    await freshRun(); watch();
    await toDiverge(120);
    const t0 = now();
    while (now() - t0 < 20000) {
      G.accidentCooldown = 5;
      const road = G.roads.net.get(G.roads.ride.roadId);
      const aux = auxLane();
      if (road.kind === 'ramp') break;
      steerTo(aux ? aux.offset : coreWith().at(-1).offset);
      await sleep(60);
    }
    B.setKeys({ left: false, right: false });
    await sleep(800);
    const before = G.roads.ride.roadId;
    // Без заказа ДТП по правилам кончает заезд: окно лекарств только с активным заказом.
    B.createOrder();
    G.bankPoints = 100000;
    G.accidentCooldown = 0;
    B.handleAccident(null);
    await sleep(300);
    const med = document.getElementById('acc-med');
    const modal = !!G.uiModal;
    if (med) med.click();
    await sleep(800);
    const after = G.roads.net.has(G.roads.ride.roadId) ? G.roads.net.get(G.roads.ride.roadId).kind : 'нет дороги';
    if (!modal) issues.push('окно аварии не открылось');
    if (!med) issues.push('нет кнопки лекарств');
    if (G.uiModal) issues.push('окно аварии не закрылось');
    if (G.ended) issues.push('заезд кончился после лекарств');
    return done({ before, after, modal });
  }`,

  /** Новый заезд, пока байк на съезде: сеть с нуля, байк на первом шоссе. */
  restartOnRamp: `async () => {${PRELUDE}
    await freshRun(); watch();
    await toDiverge(120);
    const t0 = now();
    while (now() - t0 < 20000) {
      const road = G.roads.net.get(G.roads.ride.roadId);
      if (road.kind === 'ramp') break;
      const aux = auxLane();
      steerTo(aux ? aux.offset : coreWith().at(-1).offset);
      await sleep(60);
    }
    B.setKeys({ left: false, right: false });
    await sleep(500);
    B.startGame();
    await sleep(800);
    const road = G.roads.net.get(G.roads.ride.roadId);
    const pos = G.bikeRoot.position;
    if (road.kind !== 'highway') issues.push('новый заезд начался не на шоссе');
    if (Math.hypot(pos.x, pos.z) > 400) issues.push('байк нового заезда далеко от начала: ' + Math.round(pos.x) + ',' + Math.round(pos.z));
    if (G.trafficPool.some((c) => c.active && !G.roads.net.has(c.roadId))) issues.push('машины остались на дорогах старой сети');
    return done({ road: road.id, s: +G.roads.ride.s.toFixed(1), playerS: G.playerS });
  }`,

  /** Эвакуатор, пока байк в полосе торможения. */
  towNearGore: `async () => {${PRELUDE}
    await freshRun(); watch();
    await toDiverge(40);
    const t0 = now();
    while (now() - t0 < 8000) {
      const aux = auxLane();
      if (aux && Math.abs(G.laneOffset - aux.offset) < 0.5) break;
      steerTo(aux ? aux.offset : coreWith().at(-1).offset);
      await sleep(60);
    }
    B.setKeys({ left: false, right: false });
    // Бак кончается сам: экономика открывает окно, когда топливо дошло до нуля.
    G.fuelM = 0.5;
    G.bankPoints = 100000;
    const tf = now();
    while (!document.getElementById('fuel-tow') && now() - tf < 4000) await sleep(100);
    B.setKeys({ gas: false });
    const tow = document.getElementById('fuel-tow');
    if (tow) tow.click();
    await sleep(800);
    return done({ tow: !!tow, road: G.roads.ride.roadId, kind: G.roads.net.get(G.roads.ride.roadId).kind, lat: +G.laneOffset.toFixed(2) });
  }`,

  /** Заезд в биоме вантового моста: пролёт есть, байк по нему проезжает. */
  bridge: `async () => {${PRELUDE}
    return { reload: { v: 2, biome: 'cable_bridge', visits: { cable_bridge: 1 }, odometer: 0 } };
  }`,
  bridgeDrive: `async () => {${PRELUDE}
    await freshRun(); watch();
    G.speed = 110;
    B.setKeys({ gas: true });
    let sawBridge = false;
    let maxW = 0;
    const t0 = now();
    while (now() - t0 < 30000) {
      G.accidentCooldown = 5;
      steerTo(coreWith()[0].offset);
      const w = G.roads.bridgeWeight(G.playerS);
      maxW = Math.max(maxW, w);
      if (w >= 1) sawBridge = true;
      if (sawBridge && w === 0) break;
      await sleep(80);
    }
    B.setKeys({ gas: false, left: false, right: false });
    const first = G.roads.net.firstRoad();
    if (!first.bridges.length) issues.push('у первого шоссе моста нет: биом ' + B.BIOMES[G.currentBiome].id);
    if (!sawBridge) issues.push('байк не проехал пролёт (макс. вес ' + maxW.toFixed(2) + ')');
    localStorage.removeItem('bajajGO_roadPlan');
    return done({ biome: B.BIOMES[G.currentBiome].id, sawBridge, maxW });
  }`,

  /** Горы: волны высоты большие, развязка должна стоять на ровном. */
  mountains: `async () => {${PRELUDE}
    return { reload: { v: 2, biome: 'mountain', visits: { mountain: 1 }, odometer: 0 } };
  }`,
  mountainDrive: `async () => {${PRELUDE}
    await freshRun(); watch();
    const host = G.roads.net.firstRoad();
    const plan = G.roads.net.zonesOf(host.id)[0];
    let maxGrade = 0;
    for (let s = 1; s < host.to - 1; s += 2) maxGrade = Math.max(maxGrade, Math.abs(host.path.y(s + 1) - host.path.y(s - 1)) / 2);
    const yAtDiverge = host.path.y(plan.divergeS);
    await toDiverge(150);
    const t0 = now();
    while (now() - t0 < 25000) {
      G.accidentCooldown = 5;
      const road = G.roads.net.get(G.roads.ride.roadId);
      const aux = auxLane();
      steerTo(road.kind === 'ramp' ? 0 : (aux ? aux.offset : coreWith().at(-1).offset));
      if (road.kind === 'highway' && road !== host) break;
      await sleep(60);
    }
    B.setKeys({ gas: false, left: false, right: false });
    localStorage.removeItem('bajajGO_roadPlan');
    if (maxGrade > 0.16) issues.push('уклон шоссе в горах ' + (maxGrade * 100).toFixed(0) + '%');
    return done({ biome: B.BIOMES[G.currentBiome].id, maxGradePct: +(maxGrade * 100).toFixed(1), yAtDiverge: +yAtDiverge.toFixed(2), road: G.roads.ride.roadId });
  }`,

  /** Демо в меню: байк сам едет через развязку и не съезжает с асфальта. */
  menu: `async () => {${PRELUDE}
    // Прошлый сценарий мог оставить окно аварии: с окном цикл стоит на паузе.
    G.uiModal = false;
    G.paused = false;
    const overlay = document.getElementById('overlay');
    if (overlay) overlay.style.display = 'none';
    G.started = false;
    G.ended = false;
    if (B.renderMainMenu) B.renderMainMenu();
    watch();
    const start = G.playerS;
    const t0 = now();
    while (now() - t0 < 70000) {
      if (G.playerS - start > 1500) break;
      await sleep(200);
    }
    const travelled = Math.round(G.playerS - start);
    if (travelled < 300) issues.push('демо в меню стоит: проехало ' + travelled + ' м за ' + Math.round((now() - t0) / 1000) + ' с');
    return done({ travelled, road: G.roads.ride.roadId });
  }`,
};

/** Две части идут одновременно, каждая в своём браузере: сценарии развязки и поездки по биомам. */
const PARTS = [
  ['abort', 'late', 'crashOnRamp', 'restartOnRamp', 'towNearGore'],
  ['bridge', 'bridgeDrive', 'mountains', 'mountainDrive', 'menu'],
];
/** Сценарию с перезагрузкой нужен его подготовительный шаг. */
const SETUP = { bridgeDrive: 'bridge', mountainDrive: 'mountains' };
const picked = process.argv[2] ? process.argv[2].split(',') : null;
const only = picked ? new Set(picked.flatMap((name) => (SETUP[name] ? [SETUP[name], name] : [name]))) : null;

/** Прогоняет свои сценарии по порядку в одном браузере, возвращает число проваленных. */
async function runPart(names, portShift) {
  const { cdp, stop } = await openGame({ portShift });
  let failed = 0;
  try {
    for (const name of names) {
      const out = await cdp.evaluate(`(${SCENARIOS[name]})()`, 120000);
      if (out && out.reload) {
        // План кладётся в новую страницу до запуска игры: при уходе со старой игра
        // сама сохраняет свой план (pagehide) и затёрла бы записанный заранее.
        const plan = JSON.stringify(JSON.stringify(out.reload));
        const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
          source: 'localStorage.setItem("bajajGO_roadPlan", ' + plan + ');',
        });
        // Метка на старой странице: ждём, пока её не станет, иначе ожидание видит старую.
        await cdp.evaluate(`window.__probeOldPage = true`);
        await cdp.send('Page.reload');
        const t0 = Date.now();
        while (Date.now() - t0 < 12000) {
          if (
            await cdp
              .evaluate(`!window.__probeOldPage && !!window.__bajaj && !!document.querySelector('#mm-start')`)
              .catch(() => false)
          )
            break;
          await new Promise((r) => setTimeout(r, 200));
        }
        // Дальше страница живёт сама: следующая перезагрузка плана не подменяет.
        await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        continue;
      }
      const bad = out.issues.length > 0;
      if (bad) failed++;
      console.log(`${bad ? 'ПРОБЛЕМА' : 'ok'} ${name}: ${JSON.stringify(out)}`);
    }
  } finally {
    cdp.ws.close();
    await stop();
  }
  return failed;
}

const parts = PARTS.map((names) => names.filter((name) => !only || only.has(name))).filter((names) => names.length);
const failed = await Promise.all(parts.map((names, i) => runPart(names, i * 20)));
process.exit(failed.some((n) => n > 0) ? 1 : 0);
