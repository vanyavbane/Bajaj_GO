const { connect } = require('./cdp.cjs');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const c = await connect();
  const { evaluate, ws } = c;
  await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.biomeStoredMeters = 0; G.biomeOffsetM = 0; G.playerS = 0; G.forkLabChoice = -1;
    G.resetBiomeRun(); G.updateBiome(0); G.startGame();
    const b = document.querySelector('#fork-lab button[data-choice="1"]'); if (b) b.click();
    G.forkLabChoice = 1;
    return true;
  })()`);
  await wait(500);
  for (const d of [290, 300, 305, 309, 309.9, 310.1, 311, 315, 320, 330, 350]) {
    const row = await evaluate(`(() => {
      const G = window.__bajaj.G;
      G.forkLabD = ${d};
      const s = G.playerS;
      const e = G.roadEdgesAt(s);
      const lat = (e.rightInner + e.rightOuter) / 2;
      const p = G.embedRoad(s, lat);
      const r = (v) => Math.round(v * 100) / 100;
      return { d: G.forkLabD, s: r(s), block: G.roadBlockAt(s)?.id ?? null, edges: Object.fromEntries(Object.entries(e).map(([k,v])=>[k,r(v)])), lat: r(lat), x: r(p.x), z: r(p.z), fx: r(p.fx), fz: r(p.fz), bike: G.bikeRoot ? [r(G.bikeRoot.position.x), r(G.bikeRoot.position.z)] : null, errors: window.__bajaj.errors.slice(-2) };
    })()`);
    await wait(120);
    console.log(JSON.stringify(row));
  }
  ws.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
