// smoke: трамплин. Трамплин подбрасывает байк.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function ramp(t) {
  const { B, G, play, issues, step } = t;
  // Трамплин подбрасывает: наехал на 90 км/ч по его полосе — прыжок.
  step('трамплин');
  {
    B.startGame();
    await play(300);
    const { rampsPool } = B.parts();
    const ramp = rampsPool.filter((r) => r.s > G.playerS + 40).sort((a, b) => a.s - b.s)[0];
    if (!ramp) issues.push('впереди нет трамплина: ' + rampsPool.map((r) => Math.round(r.s)).join(', '));
    else {
      B.teleport(ramp.s - 60, ramp.lateralOffset);
      B.setKeys({ gas: true });
      let airborne = false;
      // Машины на полосе трамплина не мешают: проверяем трамплин, а не аварию.
      for (const car of G.trafficPool)
        if (car.active && Math.abs(car.s - ramp.s) < 120) B.resetTrafficVehicle(car, G.playerS + 400);
      for (let i = 0; i < 180 && !airborne; i++) {
        G.accidentCooldown = 5;
        G.speed = 90;
        G.laneOffset = G.roads.carry(ramp.lateralOffset, ramp.s);
        B.fastForward(1 / 60);
        airborne = G.jumpState.airborne;
      }
      if (!airborne)
        issues.push(
          'трамплин на ' +
            Math.round(ramp.s) +
            ' не подбросил байк' +
            (G.uiModal ? ' (открыто окно: ' + G.currentScreen + ')' : '')
        );
      await play(3000);
    }
  }
}
