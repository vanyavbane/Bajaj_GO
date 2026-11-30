// smoke: управление. Управление: наклон по знаку, инверсия, газ касанием.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function controls(t) {
  const { G, sleep, issues, step } = t;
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

}
