// smoke: звук. Звук: контекст, двигатель, обороты, громкость, конец заезда.
// Функция выполняется в странице (fn.toString): только аргумент t, без замыканий модуля.
/** @param {any} t */
export default async function sound(t) {
  const { B, G, sleep, issues, step } = t;
  // 3. Звук: контекст, двигатель заезда, обороты, громкость, конец заезда.
  step('звук');
  const A = G.audio;
  A.init();
  B.startGame();
  await sleep(300);
  const snd = A.snapshot();
  if (snd.contextState === 'none') issues.push('звук: AudioContext не создан');
  if (!snd.city) issues.push('звук: город молчит — нет ни MP3, ни синтеза');
  if (!snd.inRun || !snd.engineId) issues.push('звук: на старте заезда нет голоса двигателя (' + snd.engineId + ')');
  // Кадр сам шлёт обороты в звук: на холостом и под газом тон двигателя разный.
  B.setKeys({ gas: false, brake: false });
  G.speed = 0;
  await sleep(300);
  const idleRate = A.snapshot().rate;
  B.setKeys({ gas: true });
  let topRate = idleRate;
  for (let i = 0; i < 15; i++) {
    await sleep(100);
    topRate = Math.max(topRate, A.snapshot().rate);
  }
  B.setKeys({ gas: false });
  if (!(topRate > idleRate * 1.15))
    issues.push('звук: под газом тон двигателя не растёт (' + idleRate.toFixed(2) + ' → ' + topRate.toFixed(2) + ')');
  const vol0 = A.settings.sfx;
  A.setVolume('sfx', 42);
  if (A.settings.sfx !== 42 || !String(localStorage.getItem('bajajGO_vol_sfx') ?? '').includes('42'))
    issues.push('звук: громкость не сохранилась');
  A.setVolume('sfx', vol0);
  A.playSfx('click');
  A.stopRun();

  if (A.snapshot().inRun) issues.push('звук: после конца заезда двигатель не заглушён');
}
