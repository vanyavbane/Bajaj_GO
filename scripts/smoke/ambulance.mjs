// smoke: скорая помощь. Вызов скорой, движение по трассе, конечные координаты.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function ambulance(t) {
  const { B, G, play, issues, step, finite } = t;
  step('скорая');
  if (typeof G.startAmbulance !== 'function') {
    issues.push('нет G.startAmbulance');
    return;
  }
  G.startAmbulance();
  const s0 = B.ambulance();
  if (!s0 || !s0.active) {
    issues.push('скорая не запустилась после G.startAmbulance()');
    return;
  }
  await play(1200);
  const s1 = B.ambulance();
  if (!s1 || !Number.isFinite(s1.s) || !Number.isFinite(s1.lateralOffset)) {
    issues.push('NaN в координатах скорой');
  } else if (s1.active && !(s1.s > s0.s)) {
    issues.push('скорая не едет вперёд: ' + s0.s + ' -> ' + s1.s);
  }
  if (!finite()) issues.push('NaN в позе байка при активной скорой');
  if (typeof G.resetAmbulance === 'function') G.resetAmbulance();
}
