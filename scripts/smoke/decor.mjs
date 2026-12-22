// smoke: декор. Декор принадлежит дороге: при смене полосы впереди ничего не уходит со своих мест.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function decor(t) {
  const { B, G, play, issues, step } = t;
  // Декор принадлежит дороге: перестроился в полосу торможения — прогноз маршрута
  // ушёл на съезд, а дома, деревья, щиты и порталы впереди стоят где стояли.
  step('декор при смене полосы');
  {
    B.startGame();
    await play(150);
    const ix = G.roads.interchange();
    B.teleport(G.playerS + ix.goreIn - 120);
    G.laneOffset = G.roads.withLanes(G.playerS)[0].offset;
    G.speed = 0;
    await play(1000);
    const cars = new Set(G.trafficPool.map((c) => c.model.root));
    const peds = new Set(B.parts().pedestrians.map((p) => p.group));
    const skip = new Set([
      G.scene.getObjectByName('roads'),
      G.scene.getObjectByName('roadCrossings'),
      G.bikeRoot,
      B.parts().skyDome,
      ...cars,
      ...peds,
    ]);
    const M4 = G.camera.matrixWorld.constructor;
    const points = () => {
      const out = [];
      const m = new M4();
      for (const top of G.scene.children) {
        if (skip.has(top) || !top.visible || top.isLight || (top.children.length === 0 && !top.isMesh)) continue;
        if (top.isInstancedMesh) {
          for (let i = 0; i < top.count; i++) {
            top.getMatrixAt(i, m);
            out.push([m.elements[12], m.elements[14], top.name]);
          }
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
    const at = (x, z) => {
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) if (grid.has(Math.round(x) + dx + ',' + (Math.round(z) + dz))) return true;
      return false;
    };
    const bike = G.bikeRoot.position;
    const lost = before.filter((p) => Math.hypot(p[0] - bike.x, p[1] - bike.z) < 450 && !at(p[0], p[1]));
    if (lost.length)
      issues.push(
        'при смене полосы декор ушёл со своих мест: ' +
          lost.length +
          ' (' +
          lost
            .slice(0, 4)
            .map((p) => p[2] + '@' + Math.round(Math.hypot(p[0] - bike.x, p[1] - bike.z)) + 'м')
            .join(', ') +
          ')'
      );
  }
}
