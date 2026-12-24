/** Frame-by-frame continuity around the exit commit. */
const { connect } = require('./cdp.cjs');
const frame = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';

(async () => {
  const { evaluate, ws } = await connect();
  const out = await evaluate(`(async () => {
    const G = window.__bajaj.G;
    G.forkLabActive = false;
    G.forkLabChoice = -1;
    G.biomeStoredMeters = 0;
    G.biomeOffsetM = 0;
    G.playerS = 0;
    G.currentBiome = 0;
    G.pendingBiome = null;
    G.laneOffset = 2.375;
    G.lateralVelocity = 0;
    G.speed = 0;
    G.resetBiomeRun();
    G.updateBiome(0);
    G.startGame();
    await ${frame};
    const anchor = G.splitCenterS(G.playerS);
    G.playerS = anchor + 170;
    G.speed = 90;
    G.laneOffset = 13.92;
    G.lateralVelocity = 0;
    G.controlMode = 'buttons';
    G.keys.gas = true;
    G.keys.right = false;
    G.updateBiome(0);
    const rows = [];
    let prevLat = G.riderLatAt(G.playerS);
    let prevS = G.playerS;
    let maxJump = 0;
    for (let i = 0; i < 260; i++) {
      await ${frame};
      const s = G.playerS;
      const split = G.splitState;
      const lat = G.riderLatAt(s);
      const jump = Math.abs(lat - prevLat);
      if (jump > maxJump) maxJump = jump;
      rows.push({
        i,
        d: Math.round((s - anchor) * 10) / 10,
        lat: Math.round(lat * 1000) / 1000,
        jump: Math.round(jump * 1000) / 1000,
        off: Math.round(G.laneOffset * 100) / 100,
        eMax: Math.round(G.roadEdgeMax * 100) / 100,
        ds: Math.round((s - prevS) * 1000) / 1000,
        side: split ? split.chosenSide : null,
        chosen: split ? split.chosen : null,
        onExit: G.onExitLane(),
        pending: G.pendingBiome
      });
      prevLat = lat;
      prevS = s;
      if (split && split.chosen && s - anchor > 215) break;
    }
    G.keys.gas = false;
    const split = G.splitState;
    return {
      anchor,
      maxJump,
      chosenSide: split ? split.chosenSide : null,
      pendingBiome: G.pendingBiome,
      rows: rows.filter((r) => r.d > 178 && r.d < 212)
    };
  })()`, true);
  console.log(JSON.stringify(out, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
