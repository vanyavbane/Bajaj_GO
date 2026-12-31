// smoke: реплей. Заезд с трамплином и съездом, потом меню и реплей из меню: мир тот же, что был в заезде.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function replay(t) {
  const { B, G, play, sleep, issues, step } = t;
  const { rampsPool } = B.parts();
  const ground = (o) => ({ x: o.position.x, z: o.position.z });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  /** Что видно рядом с байком. */
  const look = () => {
    const bike = ground(G.bikeRoot);
    const near = (list) => list.map((p, id) => ({ id, ...p })).filter((p) => p.shown && dist(p, bike) < 120);
    return {
      s: G.playerS,
      bike,
      cars: near(G.trafficPool.map((c) => ({ ...ground(c.model.root), shown: c.active && !c.motoCrash }))),
      ramps: near(rampsPool.map((r) => ({ ...ground(r.mesh), shown: r.mesh.visible }))),
      stops: near(B.exitPool.map((e) => ({ ...ground(e.group), shown: e.group.visible }))),
    };
  };

  step('реплей: заезд');
  B.view('third');
  B.startGame();
  await play(300);
  const first = G.roads.ride.roadId;
  const truth = [];
  const ride = (seconds) => {
    for (let i = 0; i < seconds * 60; i++) {
      G.accidentCooldown = 5;
      G.speed = 90;
      B.fastForward(1 / 60);
      if (i % 20 === 0) truth.push(look());
    }
  };
  const ramp = rampsPool.filter((r) => r.s > G.playerS + 40).sort((a, b) => a.s - b.s)[0];
  B.teleport(ramp.s - 60, ramp.lateralOffset);
  ride(4);
  B.teleport(G.playerS + G.roads.interchange().goreIn - 25);
  G.laneOffset = G.roads.section(G.playerS).lanes.find((l) => l.aux === 'decel').offset;
  ride(7);
  if (G.roads.ride.roadId === first) issues.push('реплей: байк в заезде не ушёл с шоссе, проверять нечего');

  step('реплей: из меню');
  B.renderMainMenu();
  await play(1000);
  document.getElementById('mm-replay').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await sleep(50);
  if (!B.replay().active) {
    issues.push('реплей из меню не открылся');
    return;
  }
  const worst = { bike: 0, cars: 0, ramps: 0, stops: 0 };
  const lost = { cars: 0, ramps: 0, stops: 0 };
  const total = { cars: 0, ramps: 0, stops: 0 };
  let k = 0;
  let last = -1;
  for (let i = 0; i < 60 * 15 && k < truth.length && G.playerS >= last; i++) {
    last = G.playerS;
    B.fastForward(1 / 60);
    const was = truth[k];
    if (G.playerS < was.s - 0.01) continue;
    k++;
    // Сверяем только совпавший кадр: сразу после переноса байка его может не быть.
    if (G.playerS - was.s > 1) continue;
    worst.bike = Math.max(worst.bike, dist(ground(G.bikeRoot), was.bike));
    const now = {
      cars: G.trafficPool.map((c) => c.model.root),
      ramps: rampsPool.map((r) => r.mesh),
      stops: B.exitPool.map((e) => e.group),
    };
    for (const kind of Object.keys(now))
      for (const p of was[kind]) {
        total[kind]++;
        const node = now[kind][p.id];
        if (!node.visible) lost[kind]++;
        else worst[kind] = Math.max(worst[kind], dist(ground(node), p));
      }
  }
  t.out.replay = { compared: k, of: truth.length, worst, lost, total };
  if (k < truth.length - 1) issues.push('реплей короче заезда: ' + k + ' точек из ' + truth.length);
  if (!total.cars || !total.ramps) issues.push('в заезде рядом не было машин или трамплинов');
  for (const kind of Object.keys(lost)) {
    if (lost[kind]) issues.push('в реплее не видно ' + kind + ': ' + lost[kind] + ' из ' + total[kind]);
    if (worst[kind] > 1.5) issues.push('в реплее ' + kind + ' не на своём месте: ' + worst[kind].toFixed(1) + ' м');
  }
  if (worst.bike > 1.5) issues.push('в реплее байк не на своём пути: ' + worst.bike.toFixed(1) + ' м');

  step('реплей: назад в меню');
  const exitButton = document.getElementById('replay-exit');
  if (!exitButton) {
    issues.push('реплей: кнопка выхода в меню не найдена');
    return;
  }
  exitButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await play(500);
  if (B.replay().active || G.currentScreen !== 'main') issues.push('из реплея не вышли в меню: ' + G.currentScreen);
}
