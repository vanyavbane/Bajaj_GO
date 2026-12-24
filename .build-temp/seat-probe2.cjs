const { connect } = require('./cdp.cjs');
(async () => {
  const { evaluate, ws } = await connect();
  const out = await evaluate(`(() => {
    const G = window.__bajaj.G;
    G.forkLabActive = false;
    G.forkLabChoice = -1;
    G.biomeStoredMeters = 0;
    G.biomeOffsetM = 0;
    G.playerS = 0;
    G.currentBiome = 0;
    G.pendingBiome = null;
    G.laneOffset = 2.38;
    G.lateralVelocity = 0;
    G.speed = 0;
    G.resetBiomeRun();
    G.updateBiome(0);
    const anchor = G.splitCenterS(G.playerS);
    const s = anchor + 150;
    G.playerS = s;
    G.laneOffset = 13.84;
    const rows = [];
    for (let i = 0; i < 5; i++) {
      G.updateBiome(0);
      rows.push({ i, lat: G.laneOffset, onExit: G.onExitLane(), eMin: G.roadEdgeMin, eMax: G.roadEdgeMax });
    }
    return { anchor, rows };
  })()`, true);
  console.log(JSON.stringify(out, null, 2));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
