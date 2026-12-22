// smoke: старт. Заезд стартует, байк едет; трафик и обочина; бюджет вызовов; дорога позади старта.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function start(t) {
  const { B, G, play, issues, step, finite, DRAW_CALL_BUDGET } = t;
  // 1. Заезд стартует, байк едет.
  step('старт');
  B.startGame();
  B.setKeys({ gas: true, brake: false, left: false, right: false });
  await play(1200);
  if (!(G.playerS > 1)) issues.push('байк не поехал: playerS ' + G.playerS);
  if (!finite()) issues.push('NaN в позе после старта');
  // Трафик ездит: машины на дороге, позиции конечные.
  const cars = G.trafficPool.filter((c) => c.active);
  if (cars.length < 3) issues.push('на дороге почти нет машин: ' + cars.length);
  if (cars.some((c) => !Number.isFinite(c.roadS) || !Number.isFinite(c.lateralOffset)))
    issues.push('NaN в позиции машины');

  // Бюджет вызовов отрисовки в основном проходе. Каждая отдельная коробка модели —
  // вызов; несклеенная модель (js/mergeStatic.ts) поднимает их на сотни.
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
    if (calls > DRAW_CALL_BUDGET)
      issues.push(
        'вызовов отрисовки ' + calls + ' в основном проходе, бюджет ' + DRAW_CALL_BUDGET + ': новая модель не склеена?'
      );
  }

  // Под камерой на старте есть дорога: байк стоит на s = 0 первого шоссе, камера позади.
  {
    const first = G.roads.net.firstRoad();
    if (!G.roadChunks.drawn().some((d) => d.roadId === first.id && d.from <= -20))
      issues.push('позади старта нет дороги: под камерой пустота');
  }

  // Обочина: слоты стоят вдоль трассы, позиции конечные.
  const slots = B.parts().roadsideSlots;
  if (slots.length < 10) issues.push('слотов обочины мало: ' + slots.length);
  if (slots.some((sl) => sl.billboard && !Number.isFinite(sl.billboard.group.position.x)))
    issues.push('NaN в слоте обочины');
}
