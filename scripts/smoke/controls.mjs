// smoke: управление. Управление: наклон по знаку, инверсия, газ касанием.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function controls(t) {
  const { B, G, sleep, issues, step } = t;
  // 4. Управление: наклон рулит по знаку, правая половина экрана — газ.
  step('управление');
  B.startGame();
  await sleep(150);
  const hadTilt = B.tilt.available;
  B.tilt.available = false;
  const refused = await B.setControlMode('tilt');
  if (refused.ok || G.controlMode === 'tilt') issues.push('управление: наклон включился без датчиков');
  B.tilt.available = true;
  const tilt = await B.setControlMode('tilt');
  if (!tilt.ok || G.controlMode !== 'tilt')
    issues.push('управление: режим наклона не включился (' + (tilt.message || '') + ')');
  const orient = (gamma) =>
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma }));
  for (let i = 0; i < 20; i++) {
    orient(0);
    B.fastForward(1 / 60);
  } // калибровка в покое
  for (let i = 0; i < 25; i++) {
    orient(20);
    B.fastForward(1 / 60);
  } // наклон вправо
  const right = B.tilt.smoothed;
  B.setTiltInvert(true);
  for (let i = 0; i < 25; i++) {
    orient(20);
    B.fastForward(1 / 60);
  }
  const inverted = B.tilt.smoothed;
  B.setTiltInvert(false);
  if (!(right > 0.3)) issues.push('управление: наклон вправо не рулит вправо (' + right.toFixed(2) + ')');
  if (!(inverted < -0.3)) issues.push('управление: инверсия не разворачивает руль (' + inverted.toFixed(2) + ')');
  const press = (type) =>
    document.body.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 7,
        pointerType: 'touch',
        clientX: innerWidth * 0.8,
        clientY: innerHeight * 0.5,
      })
    );
  press('pointerdown');
  const gasOn = G.keys.gas;
  press('pointerup');
  if (!gasOn || G.keys.gas)
    issues.push('управление: касание правой половины не газует или не отпускает (' + gasOn + '/' + G.keys.gas + ')');
  B.setTiltSensitivity(9);
  if (B.tilt.sensitivity !== 2) issues.push('управление: чувствительность не ограничена (' + B.tilt.sensitivity + ')');
  B.setTiltSensitivity(1);
  await B.setControlMode('buttons');
  B.tilt.available = hadTilt;
  if (G.controlMode !== 'buttons') issues.push('управление: не вернулись на кнопки');
}
