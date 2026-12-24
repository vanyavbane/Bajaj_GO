/**
 * End-to-end: drive the real loop through the fork and see what side the bike
 * commits. Straight = no steering; exit = steer right only once the lane opens.
 */
const { connect } = require('./cdp.cjs');

const frame = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))';

async function run(evaluate, label, mode) {
  return evaluate(`(async () => {
    const G = window.__bajaj.G;
    G.forkLabActive = false;
    G.forkLabChoice = -1;
    G.forkLabD = -1000;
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
    G.playerS = anchor - 40;
    G.speed = 45;
    G.laneOffset = 2.375;
    G.lateralVelocity = 0;
    G.controlMode = 'buttons';
    G.keys.gas = true;
    G.keys.right = false;
    G.keys.left = false;
    G.updateBiome(0);
    const rows = [];
    const t0 = performance.now();
    let released = false;
    let ended = 'loop';
    for (let i = 0; i < 700; i++) {
      const dNow = G.playerS - anchor;
      if (${JSON.stringify(mode)} === 'exit') {
        if (!released && dNow >= 4 && G.laneOffset < 13.5) G.keys.right = true;
        else { G.keys.right = false; if (G.laneOffset >= 13.5) released = true; }
      }
      if (G.uiModal) {
        const close = document.querySelector('#overlay #poi-close');
        if (close) close.click();
      }
      await ${frame};
      const s = G.playerS;
      const split = G.splitState;
      const d = s - anchor;
      if (i % 25 === 0 || (split && split.chosen)) {
        rows.push({
          i,
          d: Math.round(d),
          lat: Math.round(G.laneOffset * 100) / 100,
          eMax: Math.round(G.roadEdgeMax * 100) / 100,
          speed: Math.round(G.speed * 10) / 10,
          side: split ? split.chosenSide : null,
          chosen: split ? split.chosen : null,
          onExit: G.onExitLane(),
          modal: !!G.uiModal
        });
      }
      if (split && split.chosen) { ended = 'chosen'; break; }
      if (d > 260) { ended = 'past'; break; }
      if (G.speed < 1.5 && d > 0) { ended = 'stopped'; break; }
      if (performance.now() - t0 > 25000) { ended = 'time'; break; }
    }
    G.keys.gas = false;
    G.keys.right = false;
    const s = G.playerS;
    const split = G.splitState;
    return {
      label: ${JSON.stringify(label)},
      ended,
      anchor,
      playerS: Math.round(s),
      d: Math.round(s - anchor),
      speed: Math.round(G.speed * 10) / 10,
      laneOffset: Math.round(G.laneOffset * 100) / 100,
      chosenSide: split ? split.chosenSide : null,
      chosen: split ? split.chosen : null,
      pendingBiome: G.pendingBiome,
      currentBiome: G.currentBiome,
      onExitLane: G.onExitLane(),
      modal: !!G.uiModal,
      rows
    };
  })()`, true);
}

(async () => {
  const { evaluate, ws } = await connect();
  const straight = await run(evaluate, 'straight', 'straight');
  const exit = await run(evaluate, 'exit', 'exit');
  console.log(JSON.stringify({ straight, exit }, null, 2));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
