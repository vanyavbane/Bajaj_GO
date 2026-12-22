// Повторяемость заезда: два независимых запуска браузера (чистый профиль) с одним
// и тем же ?seed= должны дать один и тот же заезд — траекторию, трафик, остановки.
// Если расходятся, в игровую логику попало что-то кроме зерна: Math.random мимо
// js/engine/random.ts, реальное время вместо игрового, состояние из меню.
//
// Запуск: npm run determinism (сам собирает игру; BAJAJ_BUILT=1 — без сборки). ~3 с.
import { ensureBuilt, openGame } from './headless.mjs';

await ensureBuilt();
const SEED = 42;
const SECONDS = 20;

async function oneRun(portShift) {
  const { cdp, stop } = await openGame({ portShift });
  try {
    return await cdp.evaluate(
      `(() => { const B = window.__bajaj, G = B.G;
      history.replaceState(null, '', location.pathname + '?debug=1&seed=${SEED}');
      G.fuelM = 25000; B.startGame(); B.setKeys({ gas: true });
      const trace = [];
      for (let i = 0; i < ${SECONDS}; i++) {
        G.speed = Math.max(G.speed, 50); B.fastForward(1);
        if (G.uiModal) B.closeOverlayToGame();
        trace.push(Math.round(G.playerS * 10) / 10);
        if (G.ended) break;
      }
      const cars = G.trafficPool.filter((c) => c.s != null).map((c) => Math.round(c.s * 10) / 10).sort((a, b) => a - b);
      const exits = B.exitPool.map((e) => e.type + '@' + Math.round(e.s));
      return JSON.stringify({ seed: B.runSeed(), ended: G.ended, trace, cars, exits }); })()`,
      120000
    );
  } finally {
    await stop();
  }
}

// Одновременно: шаг времени в перемотке постоянный, от загрузки машины заезд не зависит.
const [a, b] = await Promise.all([oneRun(60), oneRun(80)]);
if (a !== b) {
  console.error('determinism ПРОВАЛ: заезды с одним seed разошлись');
  console.error('  1: ' + a.slice(0, 400));
  console.error('  2: ' + b.slice(0, 400));
  process.exit(1);
}
console.log(`determinism ok: seed ${SEED}, ${SECONDS} с, заезд повторился`);
