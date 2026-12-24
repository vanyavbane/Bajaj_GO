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
    document.querySelector('#fork-lab button[data-seat="road"]')?.click();
    G.forkLabChoice = 0;
    return true;
  })()`);
  await wait(600);
  for (const d of [290, 309.9, 310.1, 311, 320, 350]) {
    const row = await evaluate(`(() => {
      const G = window.__bajaj.G;
      G.forkLabD = ${d};
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
        const s = G.playerS;
        const e = G.roadEdgesAt(s);
        const lat = (e.leftOuter + e.leftInner) / 2;
        const p = G.embedRoad(s, lat);
        const r = (v) => Math.round(v * 100) / 100;
        resolve({ d: G.forkLabD, s: r(s), block: G.roadBlockAt(s)?.id ?? null,
          onExit: G.onExitLane(), seat: r(G.forkLabLateral), riderLat: r(G.riderLatAt(s)),
          way: G.roadsAt(s)?.way ?? null, x: r(p.x), z: r(p.z), fx: r(p.fx), fz: r(p.fz),
          bike: G.bikeRoot ? [r(G.bikeRoot.position.x), r(G.bikeRoot.position.z)] : null });
      })));
    })()`, true);
    await wait(150);
    console.log(JSON.stringify(row));
  }
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
