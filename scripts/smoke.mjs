// Быстрая проверка собранной игры в безголовом Chrome, ~15 с.
// Ловит то, чего не видят проверки движка: игра не грузится, бросает ошибку,
// байк не едет, на клине развязки ломается переход или поза уходит в NaN.
// Длинные сценарии (interchange, longrun, probe) — ручные инструменты расследования.
//
// Запуск: npm run smoke (сам собирает игру; --no-build — взять готовый dist/).
import { spawnSync } from 'node:child_process';
import { openGame, root } from './headless.mjs';

if (!process.argv.includes('--no-build')) {
  const build = spawnSync('npm', ['run', 'build', '--silent'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (build.status !== 0) {
    console.error('сборка упала');
    process.exit(1);
  }
}
process.env.BAJAJ_BUILT = '1';

/** Вызовов отрисовки в основном проходе на старте в городе. Было ~4900 до склейки, стало ~1000. */
const DRAW_CALL_BUDGET = 1500;

const SMOKE = `async () => {
  const DRAW_CALL_BUDGET = ${DRAW_CALL_BUDGET};
  const B = window.__bajaj, G = B.G;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Езда — перемоткой (__bajaj.fastForward): та же симуляция без ожидания.
  // Звук и окна, которые живут по часам браузера, ждут настоящее время (sleep).
  // Пока игра идёт, байк на асфальте: по кадру за кадром, а не только в конце.
  let worstOff = 0;
  const play = async (ms) => {
    for (let left = ms; left > 0; left -= 1000 / 60) {
      B.fastForward(1 / 60);
      worstOff = Math.max(worstOff, B.offAsphalt());
    }
    await new Promise((r) => setTimeout(r, 0));
  };
  const issues = [];
  const step = (name) => { window.__smokeStep = name; };
  const finite = () => [G.playerS, G.laneOffset, G.bikeRoot.position.x, G.bikeRoot.position.y, G.bikeRoot.position.z].every(Number.isFinite);

  // 1. Заезд стартует, байк едет.
  step('старт');
  G.startGame();
  B.setKeys({ gas: true, brake: false, left: false, right: false });
  await play(1200);
  if (!(G.playerS > 1)) issues.push('байк не поехал: playerS ' + G.playerS);
  if (!finite()) issues.push('NaN в позе после старта');
  // Трафик ездит: машины на дороге, позиции конечные.
  const cars = G.trafficPool.filter((c) => c.active);
  if (cars.length < 3) issues.push('на дороге почти нет машин: ' + cars.length);
  if (cars.some((c) => !Number.isFinite(c.roadS) || !Number.isFinite(c.lateralOffset))) issues.push('NaN в позиции машины');

  // Бюджет вызовов отрисовки в основном проходе. Каждая отдельная коробка модели —
  // вызов; несклеенная модель (js/mergeStatic.js) поднимает их на сотни.
  {
    const R = G.renderer;
    const sm = R.shadowMap.autoUpdate;
    R.shadowMap.autoUpdate = false;
    R.info.autoReset = false;
    R.info.reset();
    R.render(G.scene, G.camera);
    const calls = R.info.render.calls;
    R.info.autoReset = true;
    R.shadowMap.autoUpdate = sm;
    if (calls > DRAW_CALL_BUDGET) issues.push('вызовов отрисовки ' + calls + ' в основном проходе, бюджет ' + DRAW_CALL_BUDGET + ': новая модель не склеена?');
  }

  // Под камерой на старте есть дорога: байк стоит на s = 0 первого шоссе, камера позади.
  {
    const first = G.roads.net.firstRoad();
    if (!G.roadChunks.drawn().some((d) => d.roadId === first.id && d.from <= -20)) issues.push('позади старта нет дороги: под камерой пустота');
  }

  // Обочина: слоты стоят вдоль трассы, позиции конечные.
  const slots = G.roadsideSlots || [];
  if (slots.length < 10) issues.push('слотов обочины мало: ' + slots.length);
  if (slots.some((sl) => sl.billboard && !Number.isFinite(sl.billboard.group.position.x))) issues.push('NaN в слоте обочины');

  // Ремонт дороги: площадка встаёт и видна.
  step('ремонт');
  const repair = B.forceRepair({ force: true });
  await play(300);
  if (repair.spawned && !(G.repairPool || []).some((slot) => slot.active && slot.group.visible)) issues.push('ремонт есть, а площадки не видно');
  if (!Number.isFinite(G.repairEvent.s)) issues.push('NaN в месте ремонта');

  // Трамплин подбрасывает: наехал на 90 км/ч по его полосе — прыжок.
  step('трамплин');
  {
    G.startGame();
    await play(300);
    const ramp = G.rampsPool.filter((r) => r.s > G.playerS + 40).sort((a, b) => a.s - b.s)[0];
    if (!ramp) issues.push('впереди нет трамплина: ' + G.rampsPool.map((r) => Math.round(r.s)).join(', '));
    else {
      B.teleport(ramp.s - 60, ramp.lateralOffset);
      B.setKeys({ gas: true });
      let airborne = false;
      // Машины на полосе трамплина не мешают: проверяем трамплин, а не аварию.
      for (const car of G.trafficPool) if (car.active && Math.abs(car.s - ramp.s) < 120) G.resetTrafficVehicle(car, G.playerS + 400);
      for (let i = 0; i < 180 && !airborne; i++) {
        G.accidentCooldown = 5;
        G.speed = 90;
        G.laneOffset = G.roads.carry(ramp.lateralOffset, ramp.s);
        B.fastForward(1 / 60);
        airborne = G.jumpState.airborne;
      }
      if (!airborne) issues.push('трамплин на ' + Math.round(ramp.s) + ' не подбросил байк' + (G.uiModal ? ' (открыто окно: ' + G.modalKind + ')' : ''));
      await play(3000);
    }
  }

  // Декор принадлежит дороге: перестроился в полосу торможения — прогноз маршрута
  // ушёл на съезд, а дома, деревья, щиты и порталы впереди стоят где стояли.
  step('декор при смене полосы');
  {
    G.startGame();
    await play(150);
    const ix = G.roads.interchange();
    B.teleport(G.playerS + ix.goreIn - 120);
    G.laneOffset = G.roads.withLanes(G.playerS)[0].offset;
    G.speed = 0;
    await play(1000);
    const cars = new Set(G.trafficPool.map((c) => c.model.root));
    const peds = new Set((G.pedestrians || []).map((p) => p.group));
    const skip = new Set([G.scene.getObjectByName('roads'), G.scene.getObjectByName('roadCrossings'), G.bikeRoot, G.skyDome, ...cars, ...peds]);
    const M4 = G.camera.matrixWorld.constructor;
    const points = () => {
      const out = [];
      const m = new M4();
      for (const top of G.scene.children) {
        if (skip.has(top) || !top.visible || top.isLight || top.children.length === 0 && !top.isMesh) continue;
        if (top.isInstancedMesh) {
          for (let i = 0; i < top.count; i++) { top.getMatrixAt(i, m); out.push([m.elements[12], m.elements[14], top.name]); }
        } else {
          top.updateMatrixWorld(true);
          out.push([top.matrixWorld.elements[12], top.matrixWorld.elements[14], top.name || top.type]);
        }
      }
      return out;
    };
    const before = points();
    const aux = G.roads.section(G.playerS + 60).lanes.find((l) => l.aux === 'decel');
    G.laneOffset = G.roads.carry(aux.offset, G.playerS, G.playerS + 60);
    await play(200);
    const grid = new Set(points().map((p) => Math.round(p[0]) + ',' + Math.round(p[1])));
    const at = (x, z) => { for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (grid.has((Math.round(x) + dx) + ',' + (Math.round(z) + dz))) return true; return false; };
    const bike = G.bikeRoot.position;
    const lost = before.filter((p) => Math.hypot(p[0] - bike.x, p[1] - bike.z) < 450 && !at(p[0], p[1]));
    if (lost.length) issues.push('при смене полосы декор ушёл со своих мест: ' + lost.length + ' (' + lost.slice(0, 4).map((p) => p[2] + '@' + Math.round(Math.hypot(p[0] - bike.x, p[1] - bike.z)) + 'м').join(', ') + ')');
  }

  // 2. Клин развязки: из полосы торможения — на съезд, из своей полосы — прямо.
  const roadsBefore = [];
  for (const mode of ['exit', 'straight']) {
    step(mode + ': новый заезд');
    G.startGame();
    await play(150);
    const ix = G.roads.interchange();
    if (!ix) { issues.push('нет развязки впереди'); break; }
    // Ставим байк за 25 м до носа клина и даём проехать его на 110 км/ч.
    step(mode + ': телепорт к клину');
    B.teleport(G.playerS + ix.goreIn - 25);
    const sec = G.roads.section(G.playerS + 24);
    const aux = sec.lanes.find((l) => l.aux === 'decel');
    const core = sec.lanes.filter((l) => l.direction === 'with' && !l.aux);
    G.laneOffset = mode === 'exit' && aux ? G.roads.carry(aux.offset, G.playerS, G.playerS + 24) : core[0].offset;
    G.speed = 0;
    await play(250);
    // Перед клином каждая дорога в пределах видимости нарисована своими кусками
    // (roadSurface/chunks.js) — независимо от того, куда ведёт маршрут.
    step(mode + ': видимость дорог');
    for (let i = 0; i < 30 && G.roadChunks.stats.pending > 0; i++) await play(50);
    const here = G.roads.embed(G.playerS, G.laneOffset);
    const drawn = G.roadChunks.drawn();
    for (const road of G.roads.net.all()) {
      const span = road.drivable();
      for (let s = span.from; s <= span.to; s += 10) {
        const p = road.pose(s);
        if (Math.hypot(p.x - here.x, p.z - here.z) > 560) continue;
        const onChunk = drawn.some((d) => d.roadId === road.id && s >= d.from - 2 && s <= d.to + 2);
        if (!onChunk) { issues.push(mode + ': дорога ' + road.id + ' (' + road.kind + ') @' + Math.round(s) + ' в ' + Math.round(Math.hypot(p.x - here.x, p.z - here.z)) + ' м не рисуется'); break; }
      }
    }
    // Дороги лицом вверх: односторонний асфальт с нормалью вниз сверху не виден,
    // и дорога «пропадает», хотя в журнале отрисовки она есть.
    const net = G.scene.getObjectByName('roads');
    let flat = 0, down = 0;
    if (net) net.traverse((o) => {
      // Только плоские слои: у коробок (блоки МКАД, столбики) нижняя грань смотрит вниз по праву.
      const flatMats = [...G.roadWetMats, G.M.lineWhite, G.M.lineYellow, G.M.sidewalk, G.M.curbWhite];
      if (!o.isMesh || !o.geometry.attributes.normal || o.material.side === 2 || !flatMats.includes(o.material)) return;
      const n = o.geometry.attributes.normal;
      flat++;
      if (n.getY(0) < 0) down++;
    });
    if (!net || flat === 0) issues.push(mode + ': слой дорог пуст');
    else if (down) issues.push(mode + ': ' + down + ' из ' + flat + ' мешей дорог смотрят вниз — сверху их не видно');
    // Байк не под землёй развязки.
    for (const c of G.roads.net.crossings()) {
      const g = G.roads.net.groundAround(c);
      const dx = G.bikeRoot.position.x - g.x, dz = G.bikeRoot.position.z - g.z;
      const ph = c.over.pose(c.overS);
      const inside = Math.max(Math.abs(dx * ph.fx + dz * ph.fz), Math.abs(dx * ph.rx + dz * ph.rz)) < g.half;
      if (inside && G.bikeRoot.position.y < g.y - 0.05) issues.push(mode + ': байк под землёй развязки, y ' + G.bikeRoot.position.y.toFixed(2));
    }
    G.speed = 110;
    G.accidentCooldown = 10;
    const before = G.roads.ride.roadId;
    step(mode + ': проезд клина');
    await play(1400);
    const road = G.roads.net.get(G.roads.ride.roadId);
    roadsBefore.push(before + '→' + road.id);
    if (mode === 'exit' && road.kind !== 'ramp') issues.push('из полосы торможения байк не ушёл на съезд (' + road.id + ')');
    if (road.kind === 'ramp') {
      // Съезд однополосный: весь трафик биома в нём вставал в пробку.
      await play(1500);
      const onRamp = G.trafficPool.filter((c) => c.active && c.roadId === road.id);
      if (onRamp.length > 5) issues.push('на съезде ' + onRamp.length + ' машин — пробка');
      const stuck = onRamp.filter((c) => c.speedKmh < 3 && !c.repairQueued);
      if (stuck.length) issues.push('на съезде стоят ' + stuck.length + ' машин');
      // Мосты, эстакады и тоннели не над съездом и не в развязке, и не убежали вдаль.
      for (const ms of G.megaStructures || []) {
        const ds = ms.userData.s - G.playerS;
        if (ds > 3000) issues.push('мегаструктура убежала на ' + Math.round(ds) + ' м вперёд');
        else if (ds > -20 && G.roads.nearJunction(ms.userData.s, 0)) issues.push('мегаструктура в развязке на ' + Math.round(ds) + ' м: ' + (G.roads.locate(ms.userData.s).road.kind));
      }
      // Остановки впереди не в развязке (на съезде, в полосе торможения).
      for (const e of G.exitPool || []) {
        const ds = e.s - G.playerS;
        if (ds > 150 && G.roads.nearJunction(e.s, 0)) issues.push('остановка в развязке на ' + Math.round(ds) + ' м: ' + G.roads.locate(e.s).road.kind);
      }
      // Дороги одеты одинаково, по какой ни едешь: в городе у продолжения прямо слева
      // и у шоссе B до въезда тоже тротуар, а не голый асфальт на траве.
      const roadsLayer = G.scene.getObjectByName('roads');
      const cityRoads = new Set(G.roadChunks.drawn().filter((p) => {
        if (p.roadId === road.id) return false;
        const mix = G.roads.net.get(p.roadId).biome((p.from + p.to) / 2);
        return (mix.from === 0 ? 1 - mix.t : 0) + (mix.to === 0 ? mix.t : 0) > 0.5;
      }).map((p) => p.roadId));
      for (const id of cityRoads) {
        let walks = 0;
        roadsLayer.traverse((o) => { if (o.isMesh && o.material === G.M.sidewalk && o.parent.userData.roadId === id) walks++; });
        if (walks === 0) issues.push('дорога ' + id + ' в городе без тротуара: голый асфальт');
      }
    }
    if (mode === 'straight' && road.id !== before) issues.push('из своей полосы байк ушёл с шоссе (' + road.id + ')');
    if (!finite()) issues.push('NaN в позе на клине (' + mode + ')');
    if (Math.abs(G.laneOffset) > 40) issues.push('lat улетел на клине: ' + G.laneOffset);
  }
  if (worstOff > 0.6) issues.push('байк выезжал за асфальт на ' + worstOff.toFixed(2) + ' м (клин, съезд, старт)');
  B.setKeys({ gas: false });

  // 3. Звук: контекст, двигатель заезда, обороты, громкость, конец заезда.
  step('звук');
  const A = G.audio;
  A.init();
  G.startGame();
  await sleep(200);
  let snd = A.snapshot();
  if (snd.contextState === 'none') issues.push('звук: AudioContext не создан');
  if (!snd.inRun || !snd.engineId) issues.push('звук: на старте заезда нет голоса двигателя (' + snd.engineId + ')');
  // Кадр сам шлёт обороты в звук: на холостом и под газом тон двигателя разный.
  B.setKeys({ gas: false, brake: false });
  G.speed = 0;
  await sleep(300);
  const idleRate = A.snapshot().rate;
  B.setKeys({ gas: true });
  let topRate = idleRate;
  for (let i = 0; i < 15; i++) { await sleep(100); topRate = Math.max(topRate, A.snapshot().rate); }
  B.setKeys({ gas: false });
  if (!(topRate > idleRate * 1.15)) issues.push('звук: под газом тон двигателя не растёт (' + idleRate.toFixed(2) + ' → ' + topRate.toFixed(2) + ')');
  const vol0 = A.settings.sfx;
  A.setVolume('sfx', 42);
  if (A.settings.sfx !== 42 || !String(localStorage.getItem('bajajGO_vol_sfx') ?? '').includes('42')) issues.push('звук: громкость не сохранилась');
  A.setVolume('sfx', vol0);
  A.playSfx('click');
  A.stopRun();
  if (A.snapshot().inRun) issues.push('звук: после конца заезда двигатель не заглушён');

  // 4. Управление: наклон рулит по знаку, правая половина экрана — газ.
  step('управление');
  G.startGame();
  await sleep(150);
  const hadTilt = G.tiltAvailable;
  G.tiltAvailable = false;
  const refused = await G.setControlMode('tilt');
  if (refused.ok || G.controlMode === 'tilt') issues.push('управление: наклон включился без датчиков');
  G.tiltAvailable = true;
  const tilt = await G.setControlMode('tilt');
  if (!tilt.ok || G.controlMode !== 'tilt') issues.push('управление: режим наклона не включился (' + (tilt.message || '') + ')');
  const orient = (gamma) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma }));
  for (let i = 0; i < 20; i++) { orient(0); await sleep(16); }      // калибровка в покое
  for (let i = 0; i < 25; i++) { orient(20); await sleep(16); }     // наклон вправо
  const right = G.tiltSmoothed;
  G.setTiltInvert(true);
  for (let i = 0; i < 25; i++) { orient(20); await sleep(16); }
  const inverted = G.tiltSmoothed;
  G.setTiltInvert(false);
  if (!(right > 0.3)) issues.push('управление: наклон вправо не рулит вправо (' + right.toFixed(2) + ')');
  if (!(inverted < -0.3)) issues.push('управление: инверсия не разворачивает руль (' + inverted.toFixed(2) + ')');
  const press = (type) => document.body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: innerWidth * 0.8, clientY: innerHeight * 0.5 }));
  press('pointerdown');
  const gasOn = G.keys.gas;
  press('pointerup');
  if (!gasOn || G.keys.gas) issues.push('управление: касание правой половины не газует или не отпускает (' + gasOn + '/' + G.keys.gas + ')');
  G.setTiltSensitivity(9);
  if (G.tiltSensitivity !== 2) issues.push('управление: чувствительность не ограничена (' + G.tiltSensitivity + ')');
  G.setTiltSensitivity(1);
  await G.setControlMode('buttons');
  G.tiltAvailable = hadTilt;
  if (G.controlMode !== 'buttons') issues.push('управление: не вернулись на кнопки');

  // 5. Отладочный снимок дорог собирается.
  step('снимок дорог');
  const roads = B.roads();
  if (!roads.text || !roads.text.includes('сеть:')) issues.push('__bajaj.roads() не собрал снимок');
  if (B.errors.length) issues.push('ошибки страницы: ' + B.errors.slice(0, 3).join(' | '));
  return { issues, roads: roadsBefore, network: G.roads.net.all().length, repair: !!repair.spawned };
}`;

const t0 = performance.now();
const { cdp, stop } = await openGame();
let result;
try {
  try {
    result = await cdp.evaluate(`(${SMOKE})()`, 30000);
  } catch (err) {
    // Повис или упал — говорим, на каком шаге, и что видно на странице.
    const at = await cdp.evaluate(`JSON.stringify({ step: window.__smokeStep, s: window.__bajaj.G.playerS, ended: window.__bajaj.G.ended, modal: window.__bajaj.G.uiModal, errors: window.__bajaj.errors.slice(0, 3) })`, 3000).catch(() => 'страница не отвечает');
    result = { issues: [`${err.message} · ${at}`], roads: [], network: 0 };
  }
  if (cdp.errors.length) result.issues.push('ошибки страницы: ' + cdp.errors.slice(0, 3).join(' | '));
} finally {
  cdp.ws.close();
  await stop();
}
const s = Math.round((performance.now() - t0) / 1000);
if (result.issues.length) {
  console.error(`smoke ПРОВАЛ (${s} с):\n  ` + result.issues.join('\n  '));
  process.exit(1);
}
console.log(`smoke ok (${s} с): ${result.roads.join(', ')}, дорог в сети ${result.network}, ремонт ${result.repair ? 'встал' : 'не встал (биом без ремонта)'}`);
