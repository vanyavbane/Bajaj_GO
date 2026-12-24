/** Per-frame trace of the real loop approaching the fork nose. */
const { connect } = require('./cdp.cjs');

const frame = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';

(async () => {
  const { evaluate, ws } = await connect();
  const out = await evaluate(`(async () => {
    const G = window.__bajaj.G;
    G.forkLabActive = false;
    G.forkLabChoice = -1;
    G.forkLabD = -1000;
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
    G.startGame();
    await ${frame};
    const anchor = G.splitCenterS(G.playerS);
    G.playerS = anchor + 150;
    G.speed = 30;
    G.laneOffset = 13.84;
    G.lateralVelocity = 0;
    const rows = [];
    for (let i = 0; i < 60; i++) {
      await ${frame};
      const s = G.playerS;
      const split = G.splitState;
      rows.push({
        i,
        d: Math.round((s - anchor) * 10) / 10,
        lat: Math.round(G.laneOffset * 100) / 100,
        vlat: Math.round(G.lateralVelocity * 100) / 100,
        speed: Math.round(G.speed * 10) / 10,
        eMin: Math.round(G.roadEdgeMin * 100) / 100,
        eMax: Math.round(G.roadEdgeMax * 100) / 100,
        assist: G.laneAssistTarget == null ? null : Math.round(G.laneAssistTarget * 100) / 100,
        active: split ? split.active : null,
        chosen: split ? split.chosen : null,
        side: split ? split.chosenSide : null,
        modal: !!G.uiModal,
        started: G.started,
        ended: G.ended,
        paused: !!G.paused
      });
    }
    return { anchor, rows };
  })()`, true);
  console.log(JSON.stringify(out, null, 1));
  ws.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
