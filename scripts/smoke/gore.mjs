// smoke: клин. Клин развязки: из полосы торможения — на съезд, из своей полосы — прямо; видимость, нормали, земля, пробка, остановки, мегаструктуры.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function gore(t) {
  const { B, G, play, issues, step, finite } = t;
  // 2. Клин развязки: из полосы торможения — на съезд, из своей полосы — прямо.
  const roadsBefore = t.out.roads;
  for (const mode of ['exit', 'straight']) {
    step(mode + ': новый заезд');
    B.view('third');
    B.startGame();
    await play(150);
    const ix = G.roads.interchange();
    if (!ix) {
      issues.push('нет развязки впереди');
      break;
    }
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
    for (let i = 0; i < 30 && G.roadChunks.queue.pending > 0; i++) await play(50);
    const here = G.roads.embed(G.playerS, G.laneOffset);
    const drawn = G.roadChunks.drawn();
    for (const road of G.roads.net.all()) {
      const span = road.drivable();
      for (let s = span.from; s <= span.to; s += 10) {
        const p = road.pose(s);
        if (Math.hypot(p.x - here.x, p.z - here.z) > 560) continue;
        const onChunk = drawn.some((d) => d.roadId === road.id && s >= d.from - 2 && s <= d.to + 2);
        if (!onChunk) {
          issues.push(
            mode +
              ': дорога ' +
              road.id +
              ' (' +
              road.kind +
              ') @' +
              Math.round(s) +
              ' в ' +
              Math.round(Math.hypot(p.x - here.x, p.z - here.z)) +
              ' м не рисуется'
          );
          break;
        }
      }
    }
    // Дороги лицом вверх: односторонний асфальт с нормалью вниз сверху не виден,
    // и дорога «пропадает», хотя в журнале отрисовки она есть.
    const net = G.scene.getObjectByName('roads');
    let flat = 0,
      down = 0;
    if (net)
      net.traverse((o) => {
        // Только плоские слои: у коробок (блоки МКАД, столбики) нижняя грань смотрит вниз по праву.
        const flatMats = [...B.parts().wetAsphalt, G.M.lineWhite, G.M.lineYellow, G.M.sidewalk, G.M.curbWhite];
        if (!o.isMesh || !o.geometry.attributes.normal || o.material.side === 2 || !flatMats.includes(o.material))
          return;
        const n = o.geometry.attributes.normal;
        flat++;
        if (n.getY(0) < 0) down++;
      });
    if (!net || flat === 0) issues.push(mode + ': слой дорог пуст');
    else if (down) issues.push(mode + ': ' + down + ' из ' + flat + ' мешей дорог смотрят вниз — сверху их не видно');
    // Байк не под землёй развязки.
    for (const c of G.roads.net.crossings()) {
      const g = G.roads.net.groundAround(c);
      const dx = G.bikeRoot.position.x - g.x,
        dz = G.bikeRoot.position.z - g.z;
      const ph = c.over.pose(c.overS);
      const inside = Math.max(Math.abs(dx * ph.fx + dz * ph.fz), Math.abs(dx * ph.rx + dz * ph.rz)) < g.half;
      if (inside && G.bikeRoot.position.y < g.y - 0.05)
        issues.push(mode + ': байк под землёй развязки, y ' + G.bikeRoot.position.y.toFixed(2));
    }
    G.speed = 110;
    G.accidentCooldown = 10;
    const before = G.roads.ride.roadId;
    step(mode + ': проезд клина');
    // На стыке меняется отсчёт lat и курс дороги, но не мир: нос байка и камера не дёргаются.
    const track = [];
    for (let i = 0; i < 84; i++) {
      await play(1000 / 60);
      // fastForward не вызывает renderer: обновляем мировые матрицы явно,
      // иначе smoke сравнивает байк с камерой из прошлого отрисованного кадра.
      G.scene.updateMatrixWorld(true);
      const bike = G.bikeRoot.matrixWorld.elements;
      const cam = G.camera.matrixWorld.elements;
      const yaw = Math.atan2(-bike[8], bike[10]);
      // Насколько байк в стороне от камеры, поперёк его курса.
      const side = (bike[12] - cam[12]) * Math.cos(yaw) + (bike[14] - cam[14]) * Math.sin(yaw);
      track.push({ road: G.roads.ride.roadId, yaw, side });
    }
    const at = track.findIndex((f) => f.road !== before);
    if (at > 0) {
      const near = track.slice(at - 1, at + 12);
      const turns = near.slice(1).map((f, i) => Math.abs(Math.sin(f.yaw - near[i].yaw)));
      const turnRate = (Math.max(...turns) * 60 * 180) / Math.PI;
      const slide = Math.max(...near.map((f) => Math.abs(f.side - near[0].side)));
      if (turnRate > 25) issues.push('на клине нос байка дёрнулся: ' + turnRate.toFixed(0) + '°/с');
      if (slide > 1.5) issues.push('на клине камеру унесло вбок на ' + slide.toFixed(1) + ' м');
    }
    const road = G.roads.net.get(G.roads.ride.roadId);
    roadsBefore.push(before + '→' + road.id);
    if (mode === 'exit' && road.kind !== 'ramp')
      issues.push('из полосы торможения байк не ушёл на съезд (' + road.id + ')');
    if (road.kind === 'ramp') {
      // Съезд однополосный: весь трафик биома в нём вставал в пробку.
      await play(1500);
      const onRamp = G.trafficPool.filter((c) => c.active && c.roadId === road.id);
      if (onRamp.length > 5) issues.push('на съезде ' + onRamp.length + ' машин — пробка');
      const stuck = onRamp.filter((c) => c.speedKmh < 3 && !c.repairQueued);
      if (stuck.length) issues.push('на съезде стоят ' + stuck.length + ' машин');
      // Мосты, эстакады и тоннели не над съездом и не в развязке, и не убежали вдаль.
      for (const ms of B.parts().megaStructures) {
        const ds = ms.userData.s - G.playerS;
        if (ds > 3000) issues.push('мегаструктура убежала на ' + Math.round(ds) + ' м вперёд');
        else if (ds > -20 && G.roads.nearJunction(ms.userData.s, 0))
          issues.push(
            'мегаструктура в развязке на ' + Math.round(ds) + ' м: ' + G.roads.locate(ms.userData.s).road.kind
          );
      }
      // Остановки впереди не в развязке (на съезде, в полосе торможения).
      for (const e of B.exitPool) {
        const ds = e.s - G.playerS;
        if (ds > 150 && G.roads.nearJunction(e.s, 0))
          issues.push('остановка в развязке на ' + Math.round(ds) + ' м: ' + G.roads.locate(e.s).road.kind);
      }
      // Дороги одеты одинаково, по какой ни едешь: в городе у продолжения прямо слева
      // и у шоссе B до въезда тоже тротуар, а не голый асфальт на траве.
      const roadsLayer = G.scene.getObjectByName('roads');
      const cityRoads = new Set(
        G.roadChunks
          .drawn()
          .filter((p) => {
            if (p.roadId === road.id) return false;
            const mix = G.roads.net.get(p.roadId).biome((p.from + p.to) / 2);
            return (mix.from === 0 ? 1 - mix.t : 0) + (mix.to === 0 ? mix.t : 0) > 0.5;
          })
          .map((p) => p.roadId)
      );
      for (const id of cityRoads) {
        let walks = 0;
        roadsLayer.traverse((o) => {
          if (o.isMesh && o.material === G.M.sidewalk && o.parent.userData.roadId === id) walks++;
        });
        if (walks === 0) issues.push('дорога ' + id + ' в городе без тротуара: голый асфальт');
      }
    }
    if (mode === 'straight' && road.id !== before) issues.push('из своей полосы байк ушёл с шоссе (' + road.id + ')');
    if (!finite()) issues.push('NaN в позе на клине (' + mode + ')');
    if (Math.abs(G.laneOffset) > 40) issues.push('lat улетел на клине: ' + G.laneOffset);
  }
  if (t.worstOff() > 0.6)
    issues.push('байк выезжал за асфальт на ' + t.worstOff().toFixed(2) + ' м (клин, съезд, старт)');
  B.setKeys({ gas: false });
}
