const { connect } = require('./cdp.cjs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const c = await connect();
  const { evaluate, ws } = c;
  await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.biomeStoredMeters = 0; G.biomeOffsetM = 0; G.playerS = 0; G.forkLabChoice = -1;
    G.resetBiomeRun(); G.updateBiome(0); G.startGame();
    document.querySelector('#fork-lab button[data-choice="0"]')?.click();
    return true;
  })()`);
  await wait(400);
  const state = await evaluate(`(() => {
    const G = window.__bajaj.G;
    const p = document.querySelector('#fork-lab');
    return {
      active: G.forkLabActive, d: G.forkLabD, lat: G.forkLabLateral, s: G.playerS,
      seatButtons: [...p.querySelectorAll('[data-seat]')].map(b => [b.dataset.seat, b.getAttribute('aria-pressed')]),
      choices: [...p.querySelectorAll('[data-choice]')].map(b => [b.dataset.choice, b.getAttribute('aria-pressed')]),
      laneInput: p.querySelector('#fork-lane')?.value,
    };
  })()`, true);
  console.log(JSON.stringify(state, null, 2));
  for (const d of [0, 100, 290]) {
    G: await evaluate(`(() => { window.__bajaj.G.forkLabD = ${d}; return true; })()`);
    await wait(250);
    const row = await evaluate(`(() => {
      const G = window.__bajaj.G;
      const e = G.roadEdgesAt(G.playerS);
      const r = v => Math.round(v * 100) / 100;
      return { d: G.forkLabD, s: r(G.playerS), lat: r(G.forkLabLateral),
        mainLat: r((e.leftOuter + e.leftInner) / 2), exitLat: r((e.rightInner + e.rightOuter) / 2),
        onExit: G.onExitLane(), laneInput: document.querySelector('#fork-lab #fork-lane')?.value };
    })()`, true);
    console.log(JSON.stringify(row));
  }
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
