// smoke: авария. Гонщик слетает с байка, окно итогов поверх живой сцены, рестарт чистый.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function crash(t) {
  const { B, G, play, issues, step } = t;
  step('авария');
  for (const cameraMode of ['third', 'cockpit']) {
    const name = 'авария (' + cameraMode + '): ';
    G.cameraMode = cameraMode;
    B.startGame();
    await play(200);
    const zero = B.runCounters();
    if (zero.jumps || zero.combos || zero.chirks) issues.push(name + 'счётчики не обнулились: ' + JSON.stringify(zero));
    for (const car of G.trafficPool) B.resetTrafficVehicle(car, G.playerS + 500);
    G.speed = 110;
    const s0 = G.bikeRoot.position.clone();
    const before = new Set(G.scene.children);
    B.handleAccident();
    // React монтирует полётную панель асинхронно относительно вызова handleAccident.
    await t.sleep(50);
    const riderModel = G.scene.children.find((o) => !before.has(o) && o !== G.camera);
    if (B.crash.phase !== 'crash' || !B.crash.rider || !B.crash.bike) {
      issues.push(name + 'падение не началось: ' + B.crash.phase);
      continue;
    }
    const overlay = document.getElementById('overlay');
    if (overlay.style.display === 'none' || !overlay.querySelector('[data-crash-flight]'))
      issues.push(name + 'не показана полётная панель аварии');
    if (overlay.querySelector('[data-crash-body]')) issues.push(name + 'итоги показаны до завершения падения');
    let lowest = Infinity;
    for (let i = 0; i < 300; i++) {
      B.fastForward(1 / 60);
      const r = B.crash.rider.pos;
      lowest = Math.min(lowest, r.y - G.roads.y(G.playerS));
      if (![r.x, r.y, r.z, G.camera.position.x].every(Number.isFinite)) {
        issues.push(name + 'координаты ушли в NaN на кадре ' + i);
        break;
      }
    }
    const { rider, bike } = B.crash;
    const flew = Math.hypot(rider.pos.x - s0.x, rider.pos.z - s0.z);
    const apart = Math.hypot(rider.pos.x - bike.pos.x, rider.pos.z - bike.pos.z);
    if (flew < 8) issues.push(name + 'гонщик не улетел: ' + flew.toFixed(1) + ' м');
    if (apart < 0.5) issues.push(name + 'гонщик не отделился от байка: ' + apart.toFixed(2) + ' м');
    if (lowest < -3) issues.push(name + 'гонщик провалился под дорогу: ' + lowest.toFixed(1) + ' м');
    if (G.camera.parent !== G.scene) issues.push(name + 'камера осталась на байке');
    // UI — React: дождаться commit после синхронного fastForward и считать
    // четыре карточки внутри актуального контейнера графиков, а не старый .ds-trend.
    await t.sleep(50);
    const charts = document.querySelectorAll('#overlay [data-crash-trends] > *').length;
    if (B.crash.phase !== 'dead' || charts !== 4)
      issues.push(name + 'в окне итогов графиков: ' + charts + ', фаза ' + B.crash.phase);
    // Не click(): у wa-button он работает только после первой отрисовки.
    document.getElementById('crash-restart').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await play(100);
    if (B.crash.phase !== 'ride' || G.camera.view?.enabled) issues.push(name + 'после рестарта осталась авария');
    if (G.bikeRoot.position.distanceTo(s0) > 400 || Math.abs(G.bikeRoot.rotation.z) > 0.6)
      issues.push(name + 'байк не встал на дорогу');
    const playerLamps = G.bikeRoot.children.filter((o) => o.isSpotLight);
    if (playerLamps.length !== 2 || playerLamps.some((lamp) => lamp.target.parent !== G.bikeRoot))
      issues.push(name + 'фары игрока не вернулись на байк');
    if (!riderModel || riderModel.parent === G.scene) issues.push(name + 'гонщик не вернулся на байк');
  }
  G.cameraMode = 'third';
}
